import { TOOLS } from './tools'

/** A look-up the AI asks for. */
export interface Call { id: string; name: string; input: string }
/** `said` goes back unchanged with the next request, because some models check it. */
export interface Reply { said: unknown[]; calls: Call[]; text: string; ended?: 'declined' | 'cut' }

/** How one kind of AI is spoken to. Plain `{ role, content }` messages work in all three. */
export interface Format {
  path: string
  body(model: string, instructions: string, messages: readonly unknown[]): object
  read(reply: unknown): Reply | undefined
  results(done: { id: string; output: string }[]): unknown[]
}

const MAX_TOKENS = 16_000
const functions = TOOLS.map(tool => tool.function)

type ClaudeBlock = { type: string; text?: string; id?: string; name?: string; input?: unknown }
/** Anthropic's Messages format. */
export const claudeFormat: Format = {
  path: '/messages',
  // Caching makes the repeated part of a conversation cheaper.
  body: (model, system, messages) => ({ model, system, messages, max_tokens: MAX_TOKENS, cache_control: { type: 'ephemeral' }, tools: functions.map(({ name, description, parameters }) => ({ name, description, input_schema: parameters })) }),
  read(reply) {
    const { content, stop_reason } = reply as { content?: ClaudeBlock[]; stop_reason?: string }
    if (!content) return
    return {
      said: [{ role: 'assistant', content }],
      calls: content.filter(block => block.type === 'tool_use').map(({ id, name, input }) => ({ id: id!, name: name!, input: JSON.stringify(input) })),
      text: content.map(block => block.type === 'text' ? block.text : '').join(''),
      ended: stop_reason === 'refusal' ? 'declined' : stop_reason === 'max_tokens' || stop_reason === 'model_context_window_exceeded' ? 'cut' : undefined,
    }
  },
  results: done => [{ role: 'user', content: done.map(({ id, output }) => ({ type: 'tool_result', tool_use_id: id, content: output })) }],
}

type OutputItem = { type: string; call_id?: string; name?: string; arguments?: string; content?: { type: string; text?: string }[] }
/** OpenAI's Responses format, also used by Grok. Nothing is stored there, so the AI's own notes travel with the conversation. */
export const responsesFormat = (extra: object = {}): Format => ({
  path: '/responses',
  body: (model, instructions, input) => ({ model, instructions, input, store: false, max_output_tokens: MAX_TOKENS, tools: functions.map(tool => ({ type: 'function', ...tool, strict: false })), ...extra }),
  read(reply) {
    const { output, status, incomplete_details: why } = reply as { output?: OutputItem[]; status?: string; incomplete_details?: { reason?: string } | null }
    if (!output) return
    const parts = output.flatMap(item => item.type === 'message' ? item.content ?? [] : [])
    return {
      said: output,
      calls: output.filter(item => item.type === 'function_call').map(item => ({ id: item.call_id!, name: item.name!, input: item.arguments! })),
      text: parts.map(part => part.type === 'output_text' ? part.text : '').join(''),
      ended: why?.reason === 'content_filter' || parts.some(part => part.type === 'refusal') ? 'declined' : status === 'incomplete' ? 'cut' : undefined,
    }
  },
  results: done => done.map(({ id, output }) => ({ type: 'function_call_output', call_id: id, output })),
})

type ChatMessage = { content?: string | null; refusal?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] }
/** The Chat Completions format, which Gemini and Groq accept. */
export const chatFormat: Format = {
  path: '/chat/completions',
  body: (model, instructions, messages) => ({ model, messages: [{ role: 'system', content: instructions }, ...messages], tools: TOOLS }),
  read(reply) {
    const choice = (reply as { choices?: { message?: ChatMessage; finish_reason?: string }[] }).choices?.[0], message = choice?.message
    if (choice?.finish_reason === 'content_filter' || message?.refusal) return { said: [], calls: [], text: '', ended: 'declined' }
    if (!message) return
    return {
      said: [message],
      calls: message.tool_calls?.map(call => ({ id: call.id, name: call.function.name, input: call.function.arguments })) ?? [],
      text: message.content ?? '',
      ended: choice.finish_reason === 'length' ? 'cut' : undefined,
    }
  },
  results: done => done.map(({ id, output }) => ({ role: 'tool', tool_call_id: id, content: output })),
}
