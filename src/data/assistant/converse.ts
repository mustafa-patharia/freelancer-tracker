import { AIS, type AiId, type Model } from './ais'

const MAX_STEPS = 10

export type Fetch = (url: string, init: { method?: string; headers: Record<string, string>; body?: string; signal?: never }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

/** Says what went wrong and what to do about it. The makers use different codes for the same problem, so their words count too. */
export function explainProblem(name: string, status: number, detail = '') {
  if (status === 402 || /credit|quota|billing/i.test(detail)) return `${name} has no credit or free questions left for now. Check your account there, or ask another AI.`
  if (status === 401 || (status < 429 && /api key/i.test(detail))) return `${name} did not accept the key. Check it, or create a new one.`
  if (status === 403 || status === 404) return 'This model is not open to your account. Choose another one.'
  if (status === 408 || status === 504) return `${name} took too long. Try again, or choose a faster model.`
  if (status === 413) return 'This question needs more than your account allows at once. Ask for something smaller.'
  if (status === 429) return 'Too many questions at once. Wait a minute, then try again.'
  if (status >= 500) return `${name} is having problems. Try again in a little while, or ask another AI.`
  return detail.slice(0, 200) || 'The question was not accepted. Try again.'
}

async function call(fetch: Fetch, ai: AiId, key: string, url: string, body?: object, signal?: unknown): Promise<unknown> {
  const { name, headers } = AIS[ai]
  let reply: Awaited<ReturnType<Fetch>>, content: unknown
  try {
    reply = await fetch(url, { method: body ? 'POST' : 'GET', headers: { ...headers(key), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: signal as never })
    content = await reply.json().catch(() => null)
  } catch { throw new Error(`${name} could not be reached. Check the internet.`) }
  // Gemini can wrap a problem in a list, and Grok sends it as plain text.
  const problem = ((Array.isArray(content) ? content[0] : content) as { error?: string | { message?: string } } | null)?.error
  if (!reply.ok || problem) throw new Error(explainProblem(name, reply.ok ? 500 : reply.status, typeof problem === 'string' ? problem : problem?.message))
  return content
}

/** Checks the key by asking for the models it can use, with the suggested one first. */
export async function listModels(fetch: Fetch, ai: AiId, key: string): Promise<Model[]> {
  const { name, models: { url, read }, suggest } = AIS[ai]
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Error(`Paste your ${name} key.`)
  const list = await call(fetch, ai, key, url)
  let models: Model[]
  try { models = read(list as never) } catch { models = [] }
  if (!models.length) throw new Error(`${name} did not list any models for this key. Try again later.`)
  const best = models.find(model => suggest.test(model.id))
  return best ? [{ ...best, suggested: true }, ...models.filter(model => model !== best)] : models
}

/**
 * Asks until the AI has its answer, running each look-up it requests on this phone.
 * Returns the answer and every new message, in that AI's own format, to send back with the next question.
 */
export async function converse({ fetch, ai, key, model, instructions, messages, run, signal }: {
  fetch: Fetch; ai: AiId; key: string; model: string; instructions: string; messages: readonly unknown[]; run: (name: string, input: string) => string; signal?: { readonly aborted: boolean }
}): Promise<{ answer: string; added: unknown[] }> {
  const { name, api, format } = AIS[ai], added: unknown[] = []
  for (let step = 0; step < MAX_STEPS; step++) {
    const reply = format.read(await call(fetch, ai, key, api + format.path, format.body(model, instructions, [...messages, ...added]), signal))
    if (signal?.aborted) throw new Error('Stopped.')
    if (reply?.ended === 'declined') throw new Error(`${name} declined to answer this. Ask in another way, or ask another AI.`)
    if (reply?.ended === 'cut') throw new Error('The answer was too long to finish. Ask for something smaller.')
    if (!reply || (!reply.calls.length && !reply.text.trim())) throw new Error('No answer came back. Try again.')
    added.push(...reply.said)
    if (!reply.calls.length) return { answer: reply.text.trim(), added }
    added.push(...format.results(reply.calls.map(({ id, name: tool, input }) => ({ id, output: run(tool, input) }))))
  }
  throw new Error('This needed too many look-ups. Ask a smaller question.')
}
