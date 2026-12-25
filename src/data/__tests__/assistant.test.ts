// @ts-ignore Bun provides bun:test for repository tests.
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { AI_IDS, AIS, assistantInstructions, buildChart, converse, DATASET_NAMES, describeChart, listModels, lookUp, runTool, starterQuestions, type AiId, type ChartSpec, type Fetch } from '../assistant'
import { makeBackup } from '../backup'
import { openDatabase, setDbDriver, type DbClient } from '../db'
import { runMigrations } from '../migrations'
import { createRepositories, type Repositories } from '../repositories'
import { firstSync, type OutgoingRow } from '../sync'
import { createBunSqliteDriver } from './bunSqliteDriver'

let db: DbClient
let r: Repositories
const TODAY = '2026-12-20'
beforeEach(async () => { setDbDriver(createBunSqliteDriver()); db = openDatabase(':memory:'); await runMigrations(db); r = createRepositories(db) })
afterEach(() => { db.close(); setDbDriver(null) })

async function seed() {
  const inr = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Sample', currency: 'INR', opening_balance: 100_000, account_number: 'SECRET-ACCOUNT', iban: 'SECRET-IBAN', upi_id: 'SECRET-UPI', ifsc_swift: 'SECRET-IFSC' })
  const aed = r.bankAccounts.create({ holder: 'Alex', bank_name: 'Gulf', currency: 'AED', nickname: 'Dubai' })
  const customer = r.customers.create({ client_name: 'Acme', tax_id: 'SECRET-TAX', billing_email: 'SECRET-MAIL', mobile: 'SECRET-PHONE', billing_address: 'SECRET-ADDRESS' })
  const other = r.customers.create({ client_name: 'Birch' })
  const pay = async (who: string, name: string, bank: typeof inr, amount: number, received: number, date: string) => {
    const project = r.projects.create({ name, status: 'In Progress', customer_id: who, fixed_fee: amount, contract_currency: bank.currency })
    const invoice = await r.invoices.create({ customer_id: who, project_id: project.id, invoice_date: '2026-09-01', currency: bank.currency, billed_amount: amount, pay_to_bank_id: bank.id, service_ids: [] })
    if (received) await r.payments.create({ invoice_id: invoice.id, bank_account_id: bank.id, amount: received, status: 'Received', date_received: date })
  }
  await pay(customer.id, 'Site', inr, 60_050, 60_050, '2026-09-10')
  await pay(customer.id, 'App', inr, 100_000, 40_000, '2026-12-02')
  await pay(other.id, 'Logo', aed, 50_000, 50_000, '2026-12-05')
  r.expenseItems.create({ expense_date: '2026-12-03', description: 'Hosting', bank_account_id: inr.id, amount: 1_025, kind: 'freelance' } as never)
  r.expenseItems.create({ expense_date: '2026-12-04', description: 'Lunch', bank_account_id: inr.id, amount: 2_000, kind: 'personal' } as never)
  return { inr, aed }
}

test('figures match the app, in ordinary amounts, and currencies are never added together', async () => {
  await seed()
  expect(lookUp(db, { dataset: 'payments' }, TODAY).totals).toEqual([{ currency: 'INR', amount: 1000.5, count: 2 }, { currency: 'AED', amount: 500, count: 1 }].sort((a, b) => b.amount - a.amount))
  expect(lookUp(db, { dataset: 'payments', group_by: 'customer', from: '2026-12' }, TODAY)).toMatchObject({ matching_records: 2, groups: [{ customer: 'Birch', currency: 'AED', amount: 500 }, { customer: 'Acme', currency: 'INR', amount: 400 }] })
  expect(lookUp(db, { dataset: 'invoices', measures: ['left_to_receive'], filters: [{ field: 'customer', contains: 'acme' }] }, TODAY).totals).toEqual([{ currency: 'INR', left_to_receive: 600, count: 2 }])
  expect(lookUp(db, { dataset: 'spending', from: '2026-12-01', to: '2026-12-31', currency: 'INR' }, TODAY).totals).toEqual([{ currency: 'INR', amount: 30.25, count: 2 }])
  expect(lookUp(db, { dataset: 'accounts', currency: 'INR' }, TODAY)).toMatchObject({ records: [{ name: 'Sample', kind: 'Bank', currency: 'INR', balance: 1970.25 }] })
  expect(lookUp(db, { dataset: 'monthly_summary', from: '2026-12', currency: 'INR' }, TODAY)).toMatchObject({ records: [{ month: '2026-12', currency: 'INR', income: 400, business_spending: 10.25, personal_spending: 20, total_spending: 30.25, left_over: 369.75 }] })
})

test('private details, keys and deleted records never reach the assistant', async () => {
  const { aed } = await seed()
  r.settings.set('ai_connection', 'SECRET-KEY')
  r.settings.set('exchange_api_key', 'SECRET-RATES')
  r.customers.create({ client_name: 'Removed One' })
  r.customers.softDelete(r.customers.list().find(row => row.client_name === 'Removed One')!.id)
  const everything = DATASET_NAMES.map(dataset => JSON.stringify(lookUp(db, { dataset, limit: 60 }, TODAY))).join() + assistantInstructions(db, TODAY)
  expect(everything).toContain('Dubai')
  expect(everything).not.toContain('SECRET')
  expect(everything).not.toContain('Removed One')
  expect(everything).not.toContain(aed.id)
})

test('the AI key stays on the phone: not in a backup and not in sync', async () => {
  r.settings.set('ai_connection', 'phone-only-key')
  expect(JSON.stringify(await makeBackup(db))).not.toContain('phone-only-key')
  const sent: OutgoingRow[] = []
  await firstSync(db, { pull: async () => [], file: async () => null, push: async rows => { sent.push(...rows); return rows.length } }, 'send')
  expect(sent.length).toBeGreaterThan(0)
  expect(JSON.stringify(sent)).not.toContain('phone-only-key')
})

test('a chart is drawn from the records, with empty months kept and currencies apart', async () => {
  await seed()
  const chart = buildChart(db, { dataset: 'payments', group_by: 'month', currency: 'INR', type: 'line', title: 'Income' }, TODAY)
  expect(chart).toEqual({ type: 'line', title: 'Income', currency: 'INR', series: ['Amount'], points: [
    { label: '2026-09', values: [60_050] }, { label: '2026-10', values: [0] }, { label: '2026-11', values: [0] }, { label: '2026-12', values: [40_000] }] })
  expect(describeChart(chart).points[0]).toEqual({ label: '2026-09', Amount: 600.5 })
  expect(() => buildChart(db, { dataset: 'payments', group_by: 'customer', type: 'bar', title: 'x' }, TODAY)).toThrow('never added together')
  expect(buildChart(db, { dataset: 'monthly_summary', group_by: 'month', currency: 'INR', measures: ['income', 'total_spending'], type: 'bar', title: 'In and out' }, TODAY)).toMatchObject({ series: ['Income', 'Total spending'] })
  // One slice says nothing, so it becomes a bar.
  expect(buildChart(db, { dataset: 'payments', group_by: 'customer', currency: 'AED', type: 'pie', title: 'x' }, TODAY).type).toBe('bar')
  expect(buildChart(db, { dataset: 'invoices', group_by: 'status', measures: ['records'], type: 'pie', title: 'x' }, TODAY)).toMatchObject({ type: 'pie', currency: null })
  expect(() => buildChart(db, { dataset: 'hours', group_by: 'month', type: 'bar', title: 'x' }, TODAY)).toThrow('nothing to show')
  for (let n = 0; n < 14; n++) r.expenseItems.create({ expense_date: '2026-12-06', description: `Item ${n}`, bank_account_id: r.bankAccounts.list()[0]!.id, amount: 100, kind: 'personal' } as never)
  const many = buildChart(db, { dataset: 'spending', group_by: 'description', currency: r.bankAccounts.list()[0]!.currency, type: 'bar', title: 'x' }, TODAY)
  expect(many.points).toHaveLength(10)
  expect(many.points.at(-1)!.label).toBe('Others')
  const pie = buildChart(db, { dataset: 'spending', group_by: 'description', currency: r.bankAccounts.list()[0]!.currency, type: 'pie', title: 'x' }, TODAY)
  expect(pie).toMatchObject({ type: 'pie' })
  expect(pie.points).toHaveLength(5)
  const sum = (chart: ChartSpec) => chart.points.reduce((total, point) => total + point.values[0]!, 0)
  expect(sum(pie)).toBe(sum(many))
})

test('suggested questions come from the records', async () => {
  expect(starterQuestions(db, TODAY)).toEqual([])
  await seed()
  expect(starterQuestions(db, TODAY)).toEqual(['What does Acme still owe me?', 'How has my income changed over time?', 'Where did my money go this month?', 'Which customers pay me the most?', 'How much do I keep of what I earn?'])
  expect(starterQuestions(db, '2027-02-01')).toContain('What do I spend the most on?')
})

test('a request it cannot answer is refused with the choices it does have', async () => {
  await seed()
  expect(() => lookUp(db, { dataset: 'secrets' as never }, TODAY)).toThrow('Use one of')
  expect(() => lookUp(db, { dataset: 'accounts', filters: [{ field: 'iban', contains: '' }] }, TODAY)).toThrow('no field "iban"')
  expect(() => lookUp(db, { dataset: 'payments', measures: ['profit'] }, TODAY)).toThrow('Use one of: amount')
  expect(() => lookUp(db, { dataset: 'payments', from: 'last month' }, TODAY)).toThrow('YYYY-MM')
  expect(() => lookUp(db, { dataset: 'accounts', from: '2026-12' }, TODAY)).toThrow('no dates')
})

/** Stands in for an AI: gives the prepared replies in order and keeps what it was sent. */
function standIn(...replies: { status?: number; body: unknown }[]) {
  const sent: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = []
  const fetch: Fetch = async (url, init) => {
    sent.push({ url, headers: init.headers, body: init.body ? JSON.parse(init.body) : null })
    const { status = 200, body } = replies.shift()!
    return { ok: status < 400, status, json: async () => body }
  }
  return { fetch, sent }
}
type Want = { id: string; name: string; input: object }
/** The same reply as each maker writes it, with the private notes that must come back unchanged. */
const chat = (text: string, wants: Want[] = [], finish_reason = 'stop') => ({ body: { choices: [{ finish_reason, message: { role: 'assistant', content: text || null, ...(wants.length ? { tool_calls: wants.map(({ id, name, input }) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(input) }, extra_content: { google: { thought_signature: 'notes' } } })) } : {}) } }] } })
const responses = (text: string, wants: Want[] = [], more: object = {}) => ({ body: { error: null, status: 'completed', output: [{ type: 'reasoning', id: 'r', encrypted_content: 'notes', summary: [] }, ...wants.map(({ id, name, input }) => ({ type: 'function_call', call_id: id, name, arguments: JSON.stringify(input) })), ...(text ? [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }] : [])], ...more } })
const claude = (text: string, wants: Want[] = [], stop_reason = 'end_turn') => ({ body: { type: 'message', stop_reason, content: [{ type: 'thinking', thinking: '', signature: 'notes' }, ...(text ? [{ type: 'text', text }] : []), ...wants.map(({ id, name, input }) => ({ type: 'tool_use', id, name, input }))] } })
const WRITES = { claude, chatgpt: responses, gemini: chat, grok: responses, groq: chat }
const ADDRESS = { claude: 'https://api.anthropic.com/v1/messages', chatgpt: 'https://api.openai.com/v1/responses', gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', grok: 'https://api.grok.com/v1/responses', groq: 'https://api.groq.com/openai/v1/chat/completions' }

for (const ai of AI_IDS) test(`${AIS[ai].name}: look-ups run on the phone, the chart is drawn, and everything goes back unchanged`, async () => {
  await seed()
  const says = WRITES[ai], charts: ChartSpec[] = [], chart = { type: 'bar', title: 'Income', dataset: 'payments', group_by: 'customer' }
  const { fetch, sent } = standIn(says('', [{ id: '1', name: 'look_up', input: { dataset: 'payments', currency: 'INR' } }, { id: '2', name: 'show_chart', input: chart }]), says('', [{ id: '3', name: 'show_chart', input: { ...chart, currency: 'INR' } }]), says(' You received INR 1,000.50. '))
  const messages = [{ role: 'user', content: 'How much?' }]
  const { answer, added } = await converse({ fetch, ai, key: 'k', model: 'm', instructions: 'Be exact.', messages, run: (name, input) => runTool(db, name, input, TODAY, drawn => charts.push(drawn)) })
  expect(answer).toBe('You received INR 1,000.50.')
  expect(charts).toHaveLength(1)
  expect(charts[0]!.points).toEqual([{ label: 'Acme', values: [100_050] }])

  // Each request is the one before it with more added at the end.
  const heard = sent.map(({ body }) => (body.input ?? body.messages) as unknown[])
  heard.slice(1).forEach((list, at) => expect(list.slice(0, heard[at]!.length)).toEqual(heard[at]!))
  const all = JSON.stringify(heard[2])
  expect(all.match(/notes/g)!.length).toBeGreaterThan(1)
  expect(all).toContain('1000.5')
  expect(all).toContain('never added together')
  expect(JSON.stringify([...messages, ...added])).toContain('You received INR 1,000.50.')
  expect(sent[0]!.url).toBe(ADDRESS[ai])
  expect(JSON.stringify(sent[0]!.body)).toContain('Be exact.')
  expect((sent[0]!.body.tools as unknown[]).length).toBe(2)
  expect(sent[0]!.headers).toMatchObject(ai === 'claude' ? { 'x-api-key': 'k', 'anthropic-version': '2026-10-21' } : { Authorization: 'Bearer k' })
})

test('look-up results are matched to their requests the way each maker expects', async () => {
  const wants = [{ id: 'a', name: 'look_up', input: {} }, { id: 'b', name: 'look_up', input: {} }]
  const added = async (ai: AiId) => (await converse({ fetch: standIn(WRITES[ai]('', wants), WRITES[ai]('Done')).fetch, ai, key: 'k', model: 'm', instructions: '', messages: [], run: () => 'x' })).added
  expect((await added('claude'))[1]).toEqual({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'x' }, { type: 'tool_result', tool_use_id: 'b', content: 'x' }] })
  expect((await added('chatgpt')).slice(3, 5)).toEqual([{ type: 'function_call_output', call_id: 'a', output: 'x' }, { type: 'function_call_output', call_id: 'b', output: 'x' }])
  expect((await added('gemini')).slice(1, 3)).toEqual([{ role: 'tool', tool_call_id: 'a', content: 'x' }, { role: 'tool', tool_call_id: 'b', content: 'x' }])
})

test('ChatGPT and Grok are asked not to store the conversation', async () => {
  for (const ai of ['chatgpt', 'grok'] as const) {
    const { fetch, sent } = standIn(responses('Hi'))
    await converse({ fetch, ai, key: 'k', model: 'm', instructions: '', messages: [], run: () => '' })
    expect(sent[0]!.body.store).toBe(false)
  }
})

test('the AI has no way to change a record, and a broken request gets an explanation', async () => {
  await seed()
  const before = JSON.stringify(DATASET_NAMES.map(dataset => lookUp(db, { dataset }, TODAY)))
  const run = (name: string, input: string) => runTool(db, name, input, TODAY, () => {})
  expect(run('delete_payment', '{}')).toContain('no tool called')
  expect(run('look_up', '{oops')).toContain('not valid JSON')
  expect(run('look_up', '{"dataset":"payments; DROP TABLE payments"}')).toContain('Unknown dataset')
  expect(run('show_chart', '{"type":"bar","dataset":"payments"}')).toContain('group_by')
  expect(JSON.stringify(DATASET_NAMES.map(dataset => lookUp(db, { dataset }, TODAY)))).toBe(before)
})

test('problems are explained in plain words, and a stopped or endless question ends', async () => {
  const ask = (ai: AiId, ...replies: Parameters<typeof standIn>) => converse({ fetch: standIn(...replies).fetch, ai, key: 'k', model: 'm', instructions: '', messages: [], run: () => '{}' })
  // Wrong-key replies exactly as each service sent them on 23 Dec 2026.
  await expect(ask('claude', { status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } })).rejects.toThrow('Claude did not accept the key')
  await expect(ask('chatgpt', { status: 401, body: { error: { message: 'Incorrect API key provided: wrong.', code: 'invalid_api_key' } } })).rejects.toThrow('ChatGPT did not accept the key')
  await expect(ask('gemini', { status: 400, body: [{ error: { code: 400, message: 'Please pass a valid API key', status: 'INVALID_ARGUMENT' } }] })).rejects.toThrow('Gemini did not accept the key')
  await expect(ask('grok', { status: 400, body: { code: 'invalid-argument', error: 'Incorrect API key provided. You can obtain an API key from https://console.x.ai.' } })).rejects.toThrow('Grok did not accept the key')
  await expect(ask('groq', { status: 401, body: { error: { message: 'Invalid API Key' } } })).rejects.toThrow('Groq did not accept the key')

  await expect(ask('claude', { status: 400, body: { error: { message: 'Your credit balance is too low to access the Claude API.' } } })).rejects.toThrow('no credit')
  await expect(ask('chatgpt', { status: 429, body: { error: { message: 'You exceeded your current quota.' } } })).rejects.toThrow('no credit')
  await expect(ask('groq', { status: 429, body: null })).rejects.toThrow('Wait a minute')
  await expect(ask('claude', { status: 529, body: { error: { message: 'Overloaded' } } })).rejects.toThrow('having problems')
  await expect(ask('chatgpt', { body: { status: 'failed', error: { code: 'server_error', message: 'x' }, output: [] } })).rejects.toThrow('having problems')

  await expect(ask('claude', claude('half', [], 'max_tokens'))).rejects.toThrow('too long')
  await expect(ask('chatgpt', responses('half', [], { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }))).rejects.toThrow('too long')
  await expect(ask('gemini', chat('half', [], 'length'))).rejects.toThrow('too long')
  await expect(ask('claude', claude('', [], 'refusal'))).rejects.toThrow('declined')
  await expect(ask('grok', { body: { status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'No' }] }] } })).rejects.toThrow('declined')
  await expect(ask('gemini', { body: { choices: [{ finish_reason: 'content_filter' }] } })).rejects.toThrow('declined')
  for (const ai of AI_IDS) {
    await expect(ask(ai, WRITES[ai](''))).rejects.toThrow('No answer')
    await expect(ask(ai, { body: {} })).rejects.toThrow('No answer')
  }
  await expect(ask('claude', ...Array.from({ length: 10 }, () => claude('', [{ id: '1', name: 'look_up', input: {} }])))).rejects.toThrow('too many look-ups')
  const base = { ai: 'claude', key: 'k', model: 'm', instructions: '', messages: [], run: () => '' } as const
  await expect(converse({ ...base, fetch: async () => { throw new Error('offline') } })).rejects.toThrow('Check the internet')
  await expect(converse({ ...base, fetch: standIn(claude('late')).fetch, signal: { aborted: true } })).rejects.toThrow('Stopped')
})

test('each AI offers only models that can answer, a good everyday one first and then the newest', async () => {
  const names = async (ai: AiId, body: unknown) => (await listModels(standIn({ body }).fetch, ai, 'k')).map(model => model.name + (model.suggested ? ' *' : ''))
  expect(await names('claude', { data: [{ id: 'claude-old', display_name: 'Claude Old', created_at: '2025-01-01T00:00:00Z' }, { id: 'claude-opus-5-6', display_name: 'Claude Opus 5.6', created_at: '2026-12-01T00:00:00Z' }, { id: 'claude-sonnet-5-6', display_name: 'Claude Sonnet 5.6', created_at: '2026-11-01T00:00:00Z' }] })).toEqual(['Claude Sonnet 5.6 *', 'Claude Opus 5.6', 'Claude Old'])
  const dated = (...ids: string[]) => ({ data: ids.map((id, at) => ({ id, created: at })) })
  expect(await names('chatgpt', dated('gpt-3.5-turbo', 'gpt-4', 'gpt-4.1-2025-04-14', 'gpt-5.4-mini', 'gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-image-3', 'gpt-6-cyber', 'gpt-realtime-2', 'whisper-1', 'text-embedding-3-large', 'gpt-4o-transcribe'))).toEqual(['GPT-6.2 Sol *', 'GPT-6.3 Astra', 'GPT-5.4 Mini'])
  const google = (id: string, displayName: string, can = 'generateContent') => ({ name: `models/${id}`, displayName, supportedGenerationMethods: [can] })
  expect(await names('gemini', { models: [google('gemini-3.6-flash', 'Gemini 3.6 Flash'), google('gemini-3.8-flash', 'Gemini 3.8 Flash'), google('gemini-3.8-flash-tts', 'Speech'), google('gemini-4-argon', 'Gemini 4 Argon'), google('gemini-embedding-2', 'Embedding', 'embedContent'), google('gemma-4', 'Gemma 4')] })).toEqual(['Gemini 3.8 Flash *', 'Gemini 4 Argon', 'Gemini 3.6 Flash'])
  expect(await names('grok', { models: [{ id: 'grok-4.6', created: 1, output_modalities: ['text'] }, { id: 'grok-4.7', created: 2, output_modalities: ['text'] }, { id: 'grok-4.20-multi-agent-0309', created: 3, output_modalities: ['text'] }] })).toEqual(['Grok 4.7 *', 'Grok 4.6'])
  expect(await names('groq', dated('whisper-large-v3', 'openai/gpt-oss-120b', 'meta-llama/llama-prompt-guard-2-22m', 'llama-3.3-70b-versatile'))).toEqual(['GPT OSS 120B *', 'Llama 3.3 70B Versatile'])

  await expect(listModels(standIn({ body: { data: [] } }).fetch, 'claude', 'k')).rejects.toThrow('did not list any models')
  await expect(listModels(standIn({ body: 'odd' }).fetch, 'gemini', 'k')).rejects.toThrow('did not list any models')
  for (const key of ['', 'two words', 'key\u200b']) await expect(listModels(standIn().fetch, 'claude', key)).rejects.toThrow('Paste your Claude key')
})
