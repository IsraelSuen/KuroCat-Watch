import { candidates, validCode, type SymbolItem } from './core.ts';

export type StockHit = SymbolItem & { kind?: string };
const folds = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '');
const kinds: Record<string, string> = {
  'GP-A': 'A股',
  'GP-B': 'B股',
  GP: '股票',
  ZS: '指数',
  ETF: 'ETF',
  LOF: 'LOF',
};
export function searchKey(text: string): string {
  const query = text.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!query || Array.from(query).length > 40 || /[,，、;；\u0000-\u001f]/u.test(query)) return '';
  if (/\p{Script=Han}/u.test(query)) return query;
  if (/^(?:sh|sz|bj)?\d{3,6}(?:\.(?:sh|sz|bj))?$/i.test(query)) return query;
  return /^[a-z][a-z0-9]{1,19}$/i.test(query) ? query : '';
}
export function codeInput(text: string): string | undefined {
  const raw = text.normalize('NFKC').trim();
  return raw && raw.split(/[\s,，、;；]+/).filter(Boolean).every((word) => candidates(word).length)
    ? raw
    : undefined;
}

export function parseStockSuggestions(text: string): StockHit[] {
  // The endpoint returns an assignment; extract and decode the quoted payload as data only.
  const m = /^\s*(?:v_cate_hint\s*=\s*"(?:[^"\\]|\\.)*"\s*;\s*)?v_hint\s*=\s*("(?:[^"\\]|\\.)*")\s*;?\s*$/.exec(text);
  if (!m) throw Error('证券搜索响应格式异常');
  let payload: unknown;
  try {
    payload = JSON.parse(m[1]);
  } catch {
    throw Error('证券搜索响应编码异常');
  }
  if (typeof payload !== 'string' || payload === 'N' || !payload.trim()) return [];
  const out: StockHit[] = [];
  const seen = new Set<string>();
  for (const row of payload.split('^')) {
    const [exchange, symbol, label, , type] = row.split('~');
    const code = exchange + symbol;
    const name = label?.trim();
    if (!validCode(code) || !name || name.length > 70 || /[\u0000-\u001f\u007f]/.test(name) ||
      !Object.hasOwn(kinds, type) || seen.has(code)) continue;
    seen.add(code);
    out.push({ code, name, kind: kinds[type] });
  }
  return out.slice(0, 30);
}
export function rankStockHits(query: string, remote: StockHit[], local: StockHit[]): StockHit[] {
  const q = folds(query);
  if (!q) return [];
  const score = (hit: StockHit) => {
    const name = folds(hit.name);
    if (name === q || hit.code === q || hit.code.slice(2) === q) return 0;
    if (name.startsWith(q) || hit.code.slice(2).startsWith(q)) return 1;
    if (name.includes(q) || hit.code.includes(q)) return 2;
    return 3;
  };
  const hits = new Map<string, StockHit>();
  for (const hit of remote) if (!hits.has(hit.code)) hits.set(hit.code, hit);
  for (const hit of local) {
    if (validCode(hit.code) && score(hit) < 3 && !hits.has(hit.code)) hits.set(hit.code, hit);
  }
  return [...hits.values()].sort((a, b) => score(a) - score(b)).slice(0, 12);
}
