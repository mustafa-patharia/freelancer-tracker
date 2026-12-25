import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DbClient } from '../../../src/data/db';
import { firstSync, forgetSync, getSyncState, pendingCount, planFirstSync, projectUrl, publishableKey, setSyncState, syncNow } from '../../../src/data/sync';
import { checkProject, connect, explain, remoteStore } from './supabase';

/** `choose`: this phone and the online copy hold different records, and the person decides what happens. */
type Status = { busy: boolean; error: string; notes: string[]; choose: boolean };
const IDLE: Status = { busy: false, error: '', notes: [], choose: false };
const CHECK_MS = 30_000;

let status = IDLE;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function update(change: Partial<Status>) { status = { ...status, ...change }; listeners.forEach(listener => listener()); }
export function useSyncStatus() { return useSyncExternalStore(subscribe, () => status); }

/** Connection details live beside the sync position, on this phone only and never in a backup. */
export function readConnection(db: DbClient) {
  const [url, key, email, joined, syncedAt] = ['url', 'key', 'email', 'joined', 'synced_at'].map(name => getSyncState(db, name));
  return { url, key, email, joined: joined === '1', syncedAt, waiting: pendingCount(db) };
}

let current: { id: string; client: SupabaseClient } | undefined;
function clientFor(db: DbClient): SupabaseClient {
  const { url, key } = readConnection(db);
  if (!url || !key) throw new Error('Connect a Supabase project first.');
  if (current?.id !== `${url} ${key}`) current = { id: `${url} ${key}`, client: connect(url, key, {
    getItem: name => db.transaction(async tx => getSyncState(tx, name)),
    setItem: (name, value) => db.transaction(async tx => setSyncState(tx, name, value)),
    removeItem: name => db.transaction(async tx => setSyncState(tx, name, null)),
  }) };
  return current.client;
}

export async function saveProject(db: DbClient, project: string, apiKey: string) {
  const url = projectUrl(project), key = publishableKey(apiKey);
  await checkProject(connect(url, key, { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }));
  setSyncState(db, 'url', url);
  setSyncState(db, 'key', key);
  update(IDLE);
}

function credentials(email: string, password: string) {
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Enter your email address.');
  if (password.length < 6) throw new Error('Enter a password of at least 6 characters.');
  return { email: email.trim(), password };
}
export async function signIn(db: DbClient, email: string, password: string) {
  const { data, error } = await clientFor(db).auth.signInWithPassword(credentials(email, password));
  if (error) throw explain(error);
  setSyncState(db, 'email', data.user.email ?? email.trim());
  update({});
}
/** Resolves to false when Supabase wants the email address confirmed first. */
export async function createAccount(db: DbClient, email: string, password: string): Promise<boolean> {
  const { data, error } = await clientFor(db).auth.signUp(credentials(email, password));
  if (error) throw explain(error);
  if (data.user?.identities?.length === 0) throw new Error('This email already has an account. Sign in instead.');
  if (!data.session) return false;
  setSyncState(db, 'email', data.user?.email ?? email.trim());
  update({});
  return true;
}

/** Signs this phone out. Records stay here and online. */
export async function disconnect(db: DbClient) {
  try { await clientFor(db).auth.signOut({ scope: 'local' }); } catch { /* Offline: forgetting the session here is enough. */ }
  current = undefined;
  forgetSync(db);
  update(IDLE);
}

let running: Promise<void> | undefined;
/** One run at a time. `answer` settles the first sync when both sides already have records. */
export function runSync(db: DbClient, answer?: 'merge' | 'receive'): Promise<void> {
  running ??= (async () => {
    update({ busy: true, error: '' });
    try {
      const client = clientFor(db), { data, error } = await client.auth.getSession();
      if (error) throw explain(error);
      if (!data.session) { setSyncState(db, 'email', null); throw new Error('Sign in again to keep syncing.'); }
      const remote = remoteStore(client);
      let result;
      if (readConnection(db).joined) result = await syncNow(db, remote);
      else {
        const plan = answer ?? await planFirstSync(db, remote);
        if (plan === 'ask') { update({ choose: true }); return; }
        result = await firstSync(db, remote, plan);
        setSyncState(db, 'joined', '1');
      }
      update({ choose: false, notes: [...status.notes, ...result.notes].slice(-20) });
    } catch (failure) {
      update({ error: explain(failure).message });
    } finally { update({ busy: false }); running = undefined; }
  })();
  return running;
}
/** Ends syncing for good before the app is emptied, so a run already under way can't bring old records back afterwards. */
export async function stopSync(db: DbClient) {
  await running;
  if (readConnection(db).url) await disconnect(db);
  await running;
  update(IDLE);
}
export function clearNotes() { update({ notes: [] }); }

/** Syncs when the app opens or comes back, and soon after something is saved. */
export function useAutoSync(db: DbClient | undefined) {
  useEffect(() => {
    if (!db) return;
    const run = (onlyIfWaiting: boolean) => {
      const { email, joined, waiting } = readConnection(db);
      if (email && joined && (!onlyIfWaiting || waiting)) void runSync(db);
    };
    run(false);
    const timer = setInterval(() => { if (AppState.currentState === 'active') run(true); }, CHECK_MS);
    const subscription = AppState.addEventListener('change', state => { if (state !== 'inactive') run(state === 'background'); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [db]);
}
