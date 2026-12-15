// Dates are always exchange-local ISO strings. Price and volume are from the
// same provider and the quote and K-line interfaces both use lots.
export type SymbolItem = { code: string; name: string };
export type Bar = { date: string; open: number; close: number; high: number; low: number; vol: number };
export type Quote = Bar & SymbolItem & { time: string; prev: number; digits: number };
export type Metric = 'close' | 'pct' | 'ratio' | 'ma5' | 'ma20' | 'ma60' | 'rsi' | 'dif' | 'k';
export type Operator = '>=' | '<=' | 'up' | 'down';
export type Custom = {
  id: string;
  name: string;
  metric: Metric;
  op: Operator;
  threshold: number;
  code: string;
};
export type Rule = {
  id: string;
  name: string;
  first: string;
  second: string;
  lookback: number;
  hold: number;
  tag: string;
  on: boolean;
  code: string;
};
export type Settings = {
  enabled: boolean;
  list: SymbolItem[];
  indicators: string[];
  custom: Custom[];
  rules: Rule[];
  quoteSec: number;
  scanSec: number;
  cooldown: number;
  early: boolean;
  intraday: boolean;
  pre: boolean;
  close: boolean;
  bubbles: boolean;
  sound: boolean;
  seconds: number;
  firstTab: boolean;
};
export const market = 'sh000001';
export const presets = [
  ['sh600900', '长江电力'],
  ['sz000425', '徐工机械'],
  ['sz002199', '东晶电子'],
  ['sh600048', '保利发展'],
  ['sz002793', '罗欣药业'],
  ['sz002739', '儒意电影'],
  ['sz002515', '金字火腿'],
].map(([code, name]) => ({ code, name }));
export const groups: Record<string, string> = {
  flow: '大盘资金进场',
  volume: '量能',
  ma: '均线',
  macd: 'MACD',
  kdj: 'KDJ',
  rsi: 'RSI',
  boll: 'BOLL',
  pct: '涨跌幅',
};
export const metrics: Record<Metric, string> = {
  close: '现价',
  pct: '涨跌幅 (%)',
  ratio: '成交量 / 前5日均量',
  ma5: 'MA5',
  ma20: 'MA20',
  ma60: 'MA60',
  rsi: 'RSI(14)',
  dif: 'MACD · DIF',
  k: 'KDJ · K',
};
export const ops: Record<Operator, string> = {
  '>=': '大于等于',
  '<=': '小于等于',
  up: '向上突破',
  down: '向下跌破',
};
export const tags = ['先观察', '准备入场', '突破提示', '风险提醒', '减仓观察', '关注'];
export const descriptions: Record<string, string> = {
  flow: '量价估算，非真实资金流。准备＝收盘价站上 MA5 且成交量高于前 5 日均量。突破＝量比达 1.5 且突破前 20 日最高价。转弱＝放量跌破 MA5。',
  volume: '今日成交量除以前 5 日均量。达到 2 倍为倍量，低于 0.7 倍为缩量。盘中成交量尚未累积完整。',
  ma: '收盘价的 5、10、20、60 日简单移动平均线。计算 MA5 与 MA10 的交叉、股价对 MA20 的穿越及连续三日收阴。',
  macd: 'DIF = EMA12 − EMA26，DEA = DIF 的 9 日指数均线。柱值为两者差的 2 倍。检测 DIF 与 DEA 交叉。',
  kdj: '以 9 日最高及最低价计算 RSV。K、D 按 1/3 平滑，初值 50，J = 3K − 2D。检测 K 与 D 交叉。',
  rsi: '14 日 Wilder 相对强弱指数，检测首次进入 70 以上或 30 以下区间。',
  boll: '布林带中轨为 MA20，上下轨为中轨加减 2 倍总体标准差。检测收盘价突破上轨或跌破下轨。',
  pct: '以昨收为基准，检测涨跌幅达到 ±3% 或 ±5%。可添加自定义阈值。',
};
export const events: Record<string, [string, string]> = {
  ready: ['flow', '量价转强'],
  break: ['flow', '放量突破'],
  weak: ['flow', '放量转弱'],
  double: ['volume', '倍量'],
  shrink: ['volume', '缩量'],
  maUp: ['ma', '均线金叉'],
  maDown: ['ma', '均线死叉'],
  above: ['ma', '站上20日线'],
  below: ['ma', '跌破20日线'],
  three: ['ma', '三连阴'],
  macdUp: ['macd', 'MACD 金叉'],
  macdDown: ['macd', 'MACD 死叉'],
  kdjUp: ['kdj', 'KDJ 金叉'],
  kdjDown: ['kdj', 'KDJ 死叉'],
  hot: ['rsi', 'RSI 超买'],
  cold: ['rsi', 'RSI 超卖'],
  upper: ['boll', '突破上轨'],
  lower: ['boll', '跌破下轨'],
  rise3: ['pct', '涨幅达3%'],
  fall3: ['pct', '跌幅达3%'],
  rise5: ['pct', '涨幅达5%'],
  fall5: ['pct', '跌幅达5%'],
};
export function defaults(): Settings {
  return {
    list: presets.map((s) => ({ ...s })),
    enabled: false,
    indicators: ['flow', 'volume', 'ma'],
    custom: [],
    rules: [
      ['ready', '量价转强', '准备入场', ''],
      ['break', '放量突破', '突破提示', ''],
      ['weak', '放量转弱', '风险提醒', ''],
      ['break', '5日内倍量 + 放量突破', '突破提示', 'double'],
      ['maUp', '均线金叉', '关注', ''],
      ['below', '跌破20日线', '风险提醒', ''],
    ].map(([first, name, tag, second], i) => ({
      id: 'r' + i,
      name,
      tag,
      first,
      second,
      lookback: 5,
      hold: 3,
      code: '',
      on: true,
    })),
    quoteSec: 5,
    scanSec: 15,
    cooldown: 0,
    intraday: true,
    early: true,
    pre: true,
    close: true,
    bubbles: true,
    sound: false,
    seconds: 9,
    firstTab: true,
  };
}
export const validCode = (x: string) => /^(sh|sz|bj)\d{6}$/.test(x);
export function candidates(raw: string): string[] {
  const s = raw
    .toLowerCase()
    .trim()
    .replace(/^(\d{6})\.(sh|sz|bj)$/, '$2$1');
  if (validCode(s)) return [s];
  if (!/^\d{6}$/.test(s)) return [];
  if (/^000/.test(s)) return ['sz' + s, 'sh' + s];
  return [(/^[56]|^90/.test(s) ? 'sh' : /^[48]|^92/.test(s) ? 'bj' : 'sz') + s];
}
export function parseQuotes(text: string): Record<string, Quote> {
  const out: Record<string, Quote> = {};
  for (const row of text.matchAll(/v_((?:sh|sz|bj)\d{6})="([^"]+)"/g)) {
    const code = row[1],
      f = row[2].split('~'),
      t = f[30];
    if (f.length < 35 || code.slice(2) !== f[2] || !/^\d{14}$/.test(t) || !f[1]) continue;
    const date = t.slice(0, 4) + '-' + t.slice(4, 6) + '-' + t.slice(6, 8);
    const time = t.slice(8, 10) + ':' + t.slice(10, 12) + ':' + t.slice(12);
    const [close, prev, open, high, low, vol] = [3, 4, 5, 33, 34, 6].map((i) => Number(f[i]));
    if (![close, prev, open, high, low, vol].every(Number.isFinite) || prev <= 0 || close <= 0 || vol < 0)
      continue;
    out[code] = {
      code,
      name: f[1].trim().slice(0, 24),
      date,
      time,
      close,
      prev,
      open,
      high,
      low,
      vol,
      digits: f[3].split('.')[1]?.length >= 3 ? 3 : 2,
    };
  }
  return out;
}
export function parseBars(text: string, code: string): Bar[] {
  const d = JSON.parse(text)?.data?.[code];
  const rows = d?.qfqday ?? d?.day;
  if (!Array.isArray(rows)) throw Error('无日线数据');
  const bars: Bar[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || !/^\d{4}-\d\d-\d\d$/.test(row[0])) continue;
    const [open, close, high, low, vol] = row.slice(1, 6).map(Number);
    if (
      ![open, close, high, low, vol].every(Number.isFinite) ||
      low <= 0 ||
      high < Math.max(open, close) ||
      low > Math.min(open, close) ||
      vol < 0
    )
      continue;
    if (bars.length && bars.at(-1)!.date >= row[0]) continue;
    bars.push({ date: row[0], open, close, high, low, vol });
  }
  if (!bars.length) throw Error('日线为空');
  return bars.slice(-160);
}
export function mergedBars(bars: Bar[], q?: Quote): Bar[] {
  if (!q || !q.vol || !q.open || !q.low || !q.high || q.date < (bars.at(-1)?.date ?? '')) return bars;
  const { date, open, close, high, low, vol } = q;
  return [
    ...bars.filter((b) => b.date < date),
    { date, open, close, high: Math.max(high, close), low: Math.min(low, close), vol },
  ];
}
export function cnClock(ms = Date.now()) {
  const d = new Date(ms + 8 * 3600000),
    str = d.toISOString(),
    minute = d.getUTCHours() * 60 + d.getUTCMinutes();
  const workday = d.getUTCDay() > 0 && d.getUTCDay() < 6;
  const pre = workday && minute >= 555 && minute < 565;
  const live = workday && ((minute >= 565 && minute <= 690) || (minute >= 780 && minute < 900));
  const close = workday && minute >= 900;
  return { date: str.slice(0, 10), time: str.slice(11, 19), minute, workday, pre, live, close };
}
export type Clock = ReturnType<typeof cnClock>;
export function isFresh(q: Quote | undefined, c: Clock) {
  if (!q || q.date !== c.date || !q.vol || !q.open || !q.high || !q.low) return false;
  const m = +q.time.slice(0, 2) * 60 + +q.time.slice(3, 5);
  return c.close ? m >= 900 : c.live && m >= 565 && m <= c.minute + 1 && c.minute - m <= 5;
}
export const pct = (q: Quote) => (q.close / q.prev - 1) * 100;
export const fmt = (n: number, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : '—');
export const signed = (v: number, d = 2) => (v > 0 ? '+' : '') + fmt(v, d);
export function eventName(id: string, s: Settings) {
  return events[id]?.[1] ?? s.custom.find((c) => c.id === id)?.name ?? '已删除';
}
export type Point = Bar &
  Record<Metric, number> & {
    ma10: number;
    dea: number;
    d: number;
    upper: number;
    lower: number;
    hits: string[];
    matches: string[];
  };
const mean = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / ns.length;
const crosses = (a: number, b: number, pa: number, pb: number) => a > b && pa <= pb;
export function compute(bars: Bar[], code: string, s: Settings, quote?: Quote): Point[] {
  let fast = bars[0]?.close,
    slow = fast,
    dea = 0,
    k = 50,
    d = 50,
    gain = 0,
    loss = 0;
  const points: Point[] = [];
  const custom = s.custom.filter((c) => !c.code || c.code === code);
  for (const [i, bar] of bars.entries()) {
    const price = bar.close,
      prev = points[i - 1];
    const change = price - (prev?.close ?? price);
    const recent = (n: number, skip = 0) => bars.slice(Math.max(0, i + 1 - n - skip), i + 1 - skip);
    const ma = (n: number) => (i >= n - 1 ? mean(recent(n).map((b) => b.close)) : NaN);
    const ma5 = ma(5),
      ma10 = ma(10),
      ma20 = ma(20),
      ma60 = ma(60);
    const sd = Math.sqrt(mean(recent(20).map((b) => (b.close - ma20) ** 2)));
    const upper = ma20 + 2 * sd,
      lower = ma20 - 2 * sd;
    const v5 = i >= 5 ? mean(recent(5, 1).map((b) => b.vol)) : NaN;
    const ratio = v5 > 0 ? bar.vol / v5 : NaN;
    fast += ((price - fast) * 2) / 13;
    slow += ((price - slow) * 2) / 27;
    const dif = fast - slow;
    dea += ((dif - dea) * 2) / 10;
    const high = Math.max(...recent(9).map((b) => b.high)),
      low = Math.min(...recent(9).map((b) => b.low));
    if (i >= 8) {
      k = (2 * k + (high === low ? 50 : (100 * (price - low)) / (high - low))) / 3;
      d = (2 * d + k) / 3;
    }
    gain = (i <= 14 ? gain : (gain * 13) / 14) + Math.max(change, 0) / 14;
    loss = (i <= 14 ? loss : (loss * 13) / 14) + Math.max(-change, 0) / 14;
    const rsi = i < 14 ? NaN : gain + loss ? (100 * gain) / (gain + loss) : 50;
    const rate = quote?.date === bar.date ? pct(quote) : prev ? (change / prev.close) * 100 : NaN;
    const hits: string[] = [],
      matches: string[] = [];
    const p: Point = {
      ...bar,
      ma5,
      ma10,
      ma20,
      ma60,
      ratio,
      upper,
      lower,
      dif,
      dea,
      k: i < 8 ? NaN : k,
      d: i < 8 ? NaN : d,
      rsi,
      pct: rate,
      hits,
      matches,
    };
    function add(id: string, ok: boolean) {
      if (ok) hits.push(id);
    }
    if (prev) {
      add('ready', crosses(price, ma5, prev.close, prev.ma5) && ratio > 1);
      add('break', i >= 20 && ratio >= 1.5 && price > Math.max(...recent(20, 1).map((b) => b.high)));
      add('weak', crosses(ma5, price, prev.ma5, prev.close) && ratio > 1);
      add('double', ratio >= 2);
      add('shrink', ratio < 0.7);
      add('maUp', crosses(ma5, ma10, prev.ma5, prev.ma10));
      add('maDown', crosses(ma10, ma5, prev.ma10, prev.ma5));
      add('above', crosses(price, ma20, prev.close, prev.ma20));
      add('below', crosses(ma20, price, prev.ma20, prev.close));
      add('three', i >= 2 && recent(3).every((b) => b.close < b.open));
      add('macdUp', i >= 33 && crosses(dif, dea, prev.dif, prev.dea));
      add('macdDown', i >= 33 && crosses(dea, dif, prev.dea, prev.dif));
      add('kdjUp', crosses(k, d, prev.k, prev.d));
      add('kdjDown', crosses(d, k, prev.d, prev.k));
      add('hot', rsi >= 70 && prev.rsi < 70);
      add('cold', rsi <= 30 && prev.rsi > 30);
      add('upper', crosses(price, upper, prev.close, prev.upper));
      add('lower', crosses(lower, price, prev.lower, prev.close));
      add('rise3', rate >= 3 - 1e-8);
      add('rise5', rate >= 5 - 1e-8);
      add('fall3', rate <= -3 + 1e-8);
      add('fall5', rate <= -5 + 1e-8);
    }
    for (const c of custom) {
      const val = p[c.metric],
        last = prev?.[c.metric],
        t = c.threshold;
      add(
        c.id,
        c.op === '>='
          ? val >= t - 1e-9
          : c.op === '<='
            ? val <= t + 1e-9
            : c.op === 'up'
              ? val > t && last <= t
              : val < t && last >= t,
      );
    }
    points.push(p);
    for (const r of s.rules) {
      if (r.code && r.code !== code) continue;
      if (
        hits.includes(r.first) &&
        (!r.second || points.slice(-r.lookback).some((b) => b.hits.includes(r.second)))
      )
        matches.push(r.id);
    }
  }
  return points;
}
export function values(p: Point, id: string, s: Settings): string {
  const f = fmt;
  switch (id) {
    case 'flow':
      return '收盘价 ' + f(p.close, 3) + ' · MA5 ' + f(p.ma5, 3) + ' · 量比 ' + f(p.ratio);
    case 'volume':
      return f(p.vol / 1e4, 2) + ' 万手 · 前5日均量的 ' + f(p.ratio) + ' 倍';
    case 'ma':
      return 'MA5 ' + f(p.ma5) + ' · MA10 ' + f(p.ma10) + ' · MA20 ' + f(p.ma20) + ' · MA60 ' + f(p.ma60);
    case 'macd':
      return 'DIF ' + f(p.dif, 3) + ' · DEA ' + f(p.dea, 3) + ' · 柱 ' + f((p.dif - p.dea) * 2, 3);
    case 'kdj':
      return 'K ' + f(p.k) + ' · D ' + f(p.d) + ' · J ' + f(3 * p.k - 2 * p.d);
    case 'rsi':
      return 'RSI(14) ' + f(p.rsi);
    case 'boll':
      return '上 ' + f(p.upper) + ' · 中 ' + f(p.ma20) + ' · 下 ' + f(p.lower);
    case 'pct':
      return '涨跌幅 ' + signed(p.pct) + '%';
    default: {
      const c = s.custom.find((c) => c.id === id);
      return c ? metrics[c.metric] + ' ' + f(p[c.metric], 3) + ' · ' + ops[c.op] + ' ' + c.threshold : '';
    }
  }
}
export type Sent = { date: string; phase: 'live' | 'close' };
export function canSend(
  last: Sent | undefined,
  phase: Sent['phase'],
  date: string,
  days: Bar[],
  cooldown: number,
) {
  if (!last) return true;
  if (last.date === date) return last.phase === 'live' && phase === 'close';
  if (last.date > date) return false;
  return cooldown === 0 || days.filter((b) => b.date > last.date && b.date <= date).length > cooldown;
}
