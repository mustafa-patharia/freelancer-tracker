import { chatFormat, claudeFormat, responsesFormat, type Format } from './formats'

export interface Model { id: string; name: string; suggested?: boolean }
interface Ai {
  name: string
  /** Shown under the name until it is connected. */
  maker: string
  /** Where a key is made, and what using it means. */
  keysPage: string
  note: string
  api: string
  headers(key: string): Record<string, string>
  format: Format
  /** The models that can answer here, best first. */
  models: { url: string; read(list: never): Model[] }
  /** A good model for everyday questions. The newest one that matches is offered first. */
  suggest: RegExp
}

const bearer = (key: string) => ({ Authorization: `Bearer ${key}` })
/** "gpt-6.2-sol" becomes "GPT-6.2 Sol", for the makers that give no name. */
export const modelName = (id: string) => id.split('/').pop()!.split('-').map(part => /^(gpt|oss|\d+b)$/.test(part) ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)).join(' ').replace(/^GPT (?=\d)/, 'GPT-')
const newest = (a: { created?: number }, b: { created?: number }) => (b.created ?? 0) - (a.created ?? 0)
const version = (id: string) => Number(/\d+(\.\d+)?/.exec(id)?.[0] ?? 0)

const make = <T extends Record<string, Ai>>(ais: T) => ais as { [Id in keyof T]: Ai }

/** Every AI the app can talk to. Each is reached directly with its own key, and new models appear by themselves. */
export const AIS = make({
  claude: {
    name: 'Claude', maker: 'Anthropic', keysPage: 'https://platform.claude.com/settings/keys', note: 'Uses the credit on your Claude developer account.',
    api: 'https://api.anthropic.com/v1', headers: key => ({ 'x-api-key': key, 'anthropic-version': '2026-10-21' }), format: claudeFormat, suggest: /sonnet/,
    models: {
      url: 'https://api.anthropic.com/v1/models?limit=100',
      read: ({ data }: { data: { id: string; display_name: string; created_at: string }[] }) => [...data].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(({ id, display_name: name }) => ({ id, name })),
    },
  },
  chatgpt: {
    name: 'ChatGPT', maker: 'OpenAI', keysPage: 'https://platform.openai.com/api-keys', note: 'Uses the credit on your OpenAI developer account.',
    api: 'https://api.openai.com/v1', headers: bearer, format: responsesFormat(), suggest: /-sol$/,
    models: {
      url: 'https://api.openai.com/v1/models',
      // The list also holds models for sound, pictures and code, and dated copies of the same model.
      read: ({ data }: { data: { id: string; created: number }[] }) => data.filter(({ id }) => /^gpt-[4-9]/.test(id) && !/^gpt-4(-|$)|audio|realtime|transcribe|tts|image|live|search|codex|cyber|-\d{4}(-|$)/.test(id)).sort(newest).map(({ id }) => ({ id, name: modelName(id) })),
    },
  },
  gemini: {
    name: 'Gemini', maker: 'Google, free to start', keysPage: 'https://aistudio.google.com/apikey', note: 'Free to start on many models. Google may use questions asked for free to improve its products.',
    api: 'https://generativelanguage.googleapis.com/v1beta/openai', headers: bearer, format: chatFormat, suggest: /-flash$/,
    models: {
      // Google's own list says which models write text. The one next to `api` does not.
      url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
      read: ({ models }: { models: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] }) => models.map(model => ({ ...model, id: model.name.replace('models/', '') }))
        .filter(({ id, supportedGenerationMethods: can }) => id.startsWith('gemini-') && can?.includes('generateContent') && !/image|banana|tts|audio|live|transcribe|translate|embedding|robotics|computer|omni/.test(id))
        .sort((a, b) => version(b.id) - version(a.id)).map(({ id, displayName }) => ({ id, name: displayName ?? modelName(id) })),
    },
  },
  grok: {
    name: 'Grok', maker: 'xAI', keysPage: 'https://console.x.ai', note: 'Uses the credit on your xAI developer account.',
    api: 'https://api.grok.com/v1', headers: bearer, format: responsesFormat({ include: ['reasoning.encrypted_content'] }), suggest: /^grok-[\d.]+$/,
    models: {
      url: 'https://api.grok.com/v1/language-models',
      read: ({ models }: { models: { id: string; created: number; output_modalities?: string[] }[] }) => models.filter(({ id, output_modalities: gives }) => (!gives || gives.includes('text')) && !/multi-agent/.test(id)).sort(newest).map(({ id }) => ({ id, name: modelName(id) })),
    },
  },
  groq: {
    name: 'Groq', maker: 'Open models from many makers', keysPage: 'https://console.groq.com/keys', note: 'Runs open models, such as GPT OSS and Qwen. By default it does not keep your questions.',
    api: 'https://api.groq.com/openai/v1', headers: bearer, format: chatFormat, suggest: /gpt-oss-120b/,
    models: {
      url: 'https://api.groq.com/openai/v1/models',
      read: ({ data }: { data: { id: string; created: number; active?: boolean }[] }) => data.filter(({ id, active }) => active !== false && !/whisper|tts|orpheus|guard/.test(id)).sort(newest).map(({ id }) => ({ id, name: modelName(id) })),
    },
  },
})
export type AiId = keyof typeof AIS
export const AI_IDS = Object.keys(AIS) as AiId[]
