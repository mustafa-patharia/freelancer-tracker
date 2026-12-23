export function getExchangeApiKey(): string {
  const env = (
    globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }
  ).process?.env
  return env?.EXCHANGE_API_KEY ?? ''
}
