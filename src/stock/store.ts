import { parseMinutes } from './intraday.ts';
import { parseStockSuggestions } from './stock-search.ts';
import { invoke } from '@tauri-apps/api/core';
import {
  defaults,
  validCode,
  parseQuotes,
  parseBars,
  market,
  type Settings,
  type Quote,
  type Bar,
  type Sent,
} from './core.ts';

export const prefKey = 'watch.pref.v1',
  stateKey = 'watch.state.v1',
  barKey = 'watch.daily.v1',
  logKey = 'watch.log.v1';
export type Tick = {
  quotes: Record<string, Quote>;
  last: number;
  scan: number;
  busy: boolean;
  error: string;
  missing: string[];
  failedBars: string[];
};
export type Cache = Record<string, { date: string; bars: Bar[] }>;
export type Alert = { code: string; text: string; at: string; kind: string };
export type Journal = { logs: Alert[]; sent: Record<string, Sent>; pre?: string };
export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
export const getState = (): Tick =>
  read(stateKey, { quotes: {}, last: 0, scan: 0, busy: false, error: '', missing: [], failedBars: [] });
export const getBars = (): Cache => read(barKey, {});
export const getJournal = (): Journal => read(logKey, { logs: [], sent: {} });
export function preferences(): Settings {
  const p = defaults();
  const saved = read<Partial<Settings>>(prefKey, {});
  if (
    !Array.isArray(saved.list) ||
    !Array.isArray(saved.custom) ||
    !Array.isArray(saved.rules) ||
    !Array.isArray(saved.indicators)
  )
    return p;
  return { ...p, ...saved, list: saved.list.filter((s) => validCode(s.code)).slice(0, 50) };
}
async function fetchText(codes: string[], daily: boolean, minute = false) {
  const data = await invoke<ArrayBuffer>('market_data', { codes, daily, minute });
  return new TextDecoder(daily || minute ? 'utf-8' : 'gb18030').decode(new Uint8Array(data));
}
export async function fetchStockSuggestions(query: string) {
  const data = await invoke<ArrayBuffer>('market_search', { keyword: query });
  return parseStockSuggestions(new TextDecoder('utf-8').decode(new Uint8Array(data)));
}
export const fetchQuotes = async (codes: string[]) => parseQuotes(await fetchText(codes, false));
export const fetchBars = async (code: string) => parseBars(await fetchText([code], true), code);
export const fetchMinutes = async (code: string) => parseMinutes(await fetchText([code], false, true), code);
export function codesFor(s: Settings) {
  return [...new Set([market, ...s.list.map((x) => x.code)])];
}
