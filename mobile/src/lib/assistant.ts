import { useSyncExternalStore } from 'react';
import type { DbClient } from '../../../src/data/db';
import { AIS, assistantInstructions, converse, describeTool, runTool, type AiId, type ChartSpec, type Fetch, type Model } from '../../../src/data/assistant';
import { today } from './form';

/** One setting that stays on this phone: never in a backup, never synced. */
const AI_KEY = 'ai_connection';
export interface AiConnection { ai: AiId; key: string; model: string; name: string }
/** `by` is the name of the model that answered. */
export interface Turn { id: number; question: string; answer: string; by: string; charts: ChartSpec[]; error: string }
/** `doing` says what is happening while a question is being answered, and is empty the rest of the time. */
interface Chat { turns: Turn[]; doing: string }

const TIMEOUT_MS = 180_000;
export const request = fetch as unknown as Fetch;
// The conversation lives in memory only: closing the app forgets it.
let chat: Chat = { turns: [], doing: '' };
let history: { ai: AiId; model: string; instructions: string; messages: unknown[] } | undefined, stopper: AbortController | undefined, count = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function update(change: Partial<Chat>) { chat = { ...chat, ...change }; listeners.forEach(listener => listener()); }
export function useChat() { return useSyncExternalStore(subscribe, () => chat); }

export function stopAnswer() { stopper?.abort(); }
export function newChat() {
  stopAnswer();
  stopper = undefined; history = undefined;
  update({ turns: [], doing: '' });
}

type Settings = { get(key: string): string | null; set(key: string, value: string | null): unknown };
/** The connected AIs, with the one that answers now first. */
export function readAis(settings: Settings): AiConnection[] {
  try {
    const saved = JSON.parse(settings.get(AI_KEY) ?? '') as AiConnection[];
    return Array.isArray(saved) ? saved.filter(item => item.ai in AIS && item.key && item.model) : [];
  } catch { return []; }
}
function writeAis(settings: Settings, list: AiConnection[]) { settings.set(AI_KEY, list.length ? JSON.stringify(list) : null); }
/** Connects an AI, or changes its model. It answers from now on. */
export function saveAi(settings: Settings, ai: AiId, key: string, { id, name }: Model) {
  writeAis(settings, [{ ai, key, model: id, name }, ...readAis(settings).filter(item => item.ai !== ai)]);
}
/** "Sonnet 5.6", for places that already say Claude. */
export const shortName = ({ ai, name }: AiConnection) => name.replace(`${AIS[ai].name} `, '');
export function switchAi(settings: Settings, ai: AiId) {
  const list = readAis(settings);
  writeAis(settings, [...list.filter(item => item.ai === ai), ...list.filter(item => item.ai !== ai)]);
}
export function forgetAi(settings: Settings, ai: AiId) { stopAnswer(); writeAis(settings, readAis(settings).filter(item => item.ai !== ai)); }

/** Each AI has its own format and private notes, so another one continues from the plain words of the conversation. */
function retell(turns: Turn[]) {
  return turns.filter(turn => turn.answer).flatMap(({ question, answer, charts }) => [
    { role: 'user', content: charts.length ? `${question}\n\n(The app also showed: ${charts.map(chart => chart.title).join(', ')}.)` : question },
    { role: 'assistant', content: answer },
  ]);
}

/** Asks a question. `again` replaces the turn that failed. */
export async function ask(db: DbClient, { ai, key, model, name: by }: AiConnection, text: string, again?: number) {
  const question = text.trim();
  if (!question || stopper) return;
  const mine = new AbortController(), day = today(), turn: Turn = { id: ++count, question, answer: '', by, charts: [], error: '' };
  stopper = mine;
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; mine.abort(); }, TIMEOUT_MS);
  // New Chat can empty the screen while this is still finishing, and then nothing of it may come back.
  const show = (change: Partial<Turn>) => { Object.assign(turn, change); if (stopper === mine) update({ turns: chat.turns.map(item => item.id === turn.id ? { ...turn } : item) }); };
  const earlier = chat.turns.filter(item => item.id !== again);
  update({ turns: [...earlier, { ...turn }], doing: 'Thinking…' });
  try {
    const { instructions, messages } = history?.ai === ai && history.model === model ? history : { instructions: assistantInstructions(db, day), messages: retell(earlier) };
    const asked = [...messages, { role: 'user', content: question }];
    const { answer, added } = await converse({
      fetch: request, ai, key, model, instructions, messages: asked, signal: mine.signal,
      run: (name, input) => {
        if (stopper === mine) update({ doing: describeTool(name, input) });
        return runTool(db, name, input, day, chart => show({ charts: [...turn.charts, chart] }));
      },
    });
    if (stopper === mine) history = { ai, model, instructions, messages: [...asked, ...added] };
    show({ answer: answer.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+ /gm, '') });
  } catch (failure) {
    show({ error: mine.signal.aborted ? timedOut ? 'This took too long. Try again, or choose a faster model.' : 'Stopped.' : failure instanceof Error ? failure.message : 'No answer came back. Try again.' });
  } finally {
    clearTimeout(timer);
    if (stopper === mine) { stopper = undefined; update({ doing: '' }); }
  }
}
