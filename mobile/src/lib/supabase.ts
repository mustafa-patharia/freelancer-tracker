import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { OutgoingRow, RemoteRow, RemoteStore } from '../../../src/data/sync';

const TABLE = 'tracker_records';
const TIMEOUT_MS = 60_000;

export interface SessionStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** Without a limit, one lost reply would leave sync waiting for ever. */
const limitedFetch: typeof fetch = async (input, init) => {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), TIMEOUT_MS);
  try { return await fetch(input, { ...init, signal: control.signal }); } finally { clearTimeout(timer); }
};

export function connect(url: string, key: string, storage: SessionStore): SupabaseClient {
  return createClient(url, key, {
    // The session renews itself whenever sync uses it, so no timer has to run.
    auth: { storage, storageKey: 'session', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: limitedFetch },
  });
}

/** Says what to do about a failure in the person's own words, not Supabase's. */
export function explain(error: unknown): Error {
  const { message = '', code = '', status } = (error ?? {}) as { message?: string; code?: string; status?: number };
  if (code === 'PGRST205' || code === '42P01') return new Error('The setup script has not been run in this Supabase project yet.');
  if (code === 'invalid_credentials') return new Error('The email or password is not right.');
  if (code === 'email_not_confirmed') return new Error('Open the email from Supabase and confirm your address, then sign in.');
  if (code === 'over_email_send_rate_limit') return new Error('Supabase sends only a few emails an hour. Wait a while, then try again.');
  if (code === 'email_address_not_authorized') return new Error('Supabase only emails the address that owns the project. Use that one.');
  if (/invalid api key|no api key/i.test(message)) return new Error('The publishable key does not belong to this project.');
  if (/network|failed to fetch|fetch failed|abort|timed? ?out|unable to resolve/i.test(message) || status === 540) {
    return new Error('Supabase could not be reached. Check the internet. If the project was paused, resume it on the Supabase website.');
  }
  return new Error(message || 'Supabase did not accept this. Try again.');
}

/** Before anyone signs in the table refuses to be read, which proves that the project, the key and the setup script are all right. */
export async function checkProject(client: SupabaseClient) {
  const { error } = await client.from(TABLE).select('record_id').limit(1);
  if (error && error.code !== '42501') throw explain(error);
}

export function remoteStore(client: SupabaseClient): RemoteStore {
  return {
    async pull(after, limit) {
      const { data, error } = await client.from(TABLE).select('table_name, record_id, data, schema_version, seq')
        .gt('seq', after).order('seq', { ascending: true }).limit(limit);
      if (error) throw explain(error);
      return data as RemoteRow[];
    },
    async file(table, id) {
      const { data, error } = await client.from(TABLE).select('file').eq('table_name', table).eq('record_id', id).maybeSingle();
      if (error) throw explain(error);
      return (data?.file as string | null | undefined) ?? null;
    },
    async push(rows: OutgoingRow[]) {
      const { data, error } = await client.from(TABLE).upsert(rows, { onConflict: 'owner_id,table_name,record_id' }).select('record_id');
      if (error) throw explain(error);
      return data.length;
    },
  };
}
