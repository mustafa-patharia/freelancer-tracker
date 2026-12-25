import { useDeferredValue, useSyncExternalStore } from 'react';

/** One frame or two: long enough for a screen that saved and closed to go first, too short to notice. */
const SETTLE_MS = 32;

let version = 0, waiting = false;
const listeners = new Set<() => void>();
// Asks at once too: a paused screen was not listening, and may have missed a change.
const subscribe = (listener: () => void) => { listeners.add(listener); listener(); return () => { listeners.delete(listener); }; };
const current = () => version;

/** The database calls this after every saved change, so no screen has to remember to. Several changes at once count as one. */
export function dataChanged() {
  if (waiting) return;
  waiting = true;
  setTimeout(() => { waiting = false; version++; listeners.forEach(listener => listener()); }, SETTLE_MS);
}

/** Goes up whenever saved data changes. The router pauses screens that are covered; one that missed a change catches up as it is uncovered. */
export const useDataVersion = () => useSyncExternalStore(subscribe, current, current);

/** For a tab, which stays open behind other screens: it redraws in the background, without holding up the screen in front. */
export const useBackgroundVersion = () => useDeferredValue(useDataVersion());

const WRITES = /^\s*(?:insert|update|delete|replace)\b/i, SYNC_ONLY = /\bsync_(?:queue|state)\b/i;
/** Whether a statement changed something a screen shows. Sync's own bookkeeping doesn't count. */
export const changesData = (query: string, rows: number) => rows > 0 && WRITES.test(query) && !SYNC_ONLY.test(query);
