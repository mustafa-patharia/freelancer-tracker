/** Accepts the project ID on its own or the full project URL, and returns the URL. */
export function projectUrl(input: string): string {
  const text = input.trim()
  if (/^[a-z0-9]{20}$/.test(text)) return `https://${text}.supabase.co`
  const dashboard = text.match(/^https:\/\/supabase\.com\/dashboard\/project\/([a-z0-9]{20})(?:[/?#].*)?$/)
  if (dashboard) return `https://${dashboard[1]}.supabase.co`
  const host = text.match(/^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/?$/i)
  if (host) return `https://${host[1]!.toLowerCase()}`
  throw new Error('Enter the project ID or the project URL from Supabase.')
}

declare const atob: (text: string) => string

function jwtRole(key: string): string | null {
  const part = key.split('.')[1]
  if (!part) return null
  try {
    const text = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))
    return (JSON.parse(text) as { role?: string }).role ?? null
  } catch { return null }
}

/** Only the key made for apps is accepted. The secret one skips every access rule, so it must never be on a phone. */
export function publishableKey(input: string): string {
  const key = input.trim()
  const role = jwtRole(key)
  if (key.startsWith('sb_secret_') || role === 'service_role') {
    throw new Error('This is the secret key, which opens everything in your project. Use the publishable key instead.')
  }
  if (/^sb_publishable_[\w-]+$/.test(key) || role === 'anon') return key
  throw new Error('Enter the publishable key from Supabase. It starts with sb_publishable_.')
}
