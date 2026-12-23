import {
  cnClock, eventName, events, fmt, isFresh, metrics, ops, signed, values,
  type Clock, type Point, type Quote, type Settings,
} from './core.ts';
import type { Tick } from './store.ts';

export type QuoteReason = { tag: string; tone: string; lines: string[] };
const short = (p: number) => fmt(p, 3);
const descriptions: Record<string, string> = {
  ready: '价格站上 MA5，且成交量大于前 5 根均量',
  break: '价格超过前 20 根日线最高价，量比达到 1.50 倍',
  weak: '价格跌破 MA5，且成交量大于前 5 根均量',
  double: '成交量达到前 5 根均量的 2 倍',
  shrink: '成交量低于前 5 根均量的 0.70 倍',
  maUp: 'MA5 向上穿越 MA10', maDown: 'MA5 向下穿越 MA10',
  above: '价格站上 MA20', below: '价格跌破 MA20',
  three: '连续三根日线的收盘价低于各自开盘价',
  macdUp: 'DIF 向上穿越 DEA', macdDown: 'DIF 向下穿越 DEA',
  kdjUp: 'K 向上穿越 D', kdjDown: 'K 向下穿越 D',
  hot: 'RSI 由低于 70 上升到至少 70', cold: 'RSI 由高于 30 下降到不高于 30',
  upper: '价格突破布林上轨', lower: '价格跌破布林下轨',
  rise3: '较昨收上涨至少 3%', rise5: '较昨收上涨至少 5%',
  fall3: '较昨收下跌至少 3%', fall5: '较昨收下跌至少 5%',
};
function evidence(id: string, series: Point[], i: number, s: Settings) {
  const p = series[i], label = eventName(id, s), custom = s.custom.find((c) => c.id === id);
  if (custom) {
    const shown = (v: number) => short(v) + (custom.metric === 'pct' ? '%' : '');
    const prev = series[i - 1]?.[custom.metric];
    return label + '：' + metrics[custom.metric] + ' ' + ops[custom.op] + ' ' + shown(custom.threshold)
      + '。实际 ' + shown(p[custom.metric])
      + ((custom.op === 'up' || custom.op === 'down') && prev !== undefined ? '（前一根 ' + shown(prev) + '）' : '') + '。';
  }
  const group = events[id]?.[0] ?? '';
  const reading = id === 'break'
    ? '价格 ' + short(p.close) + ' · 前 20 根最高 ' + short(Math.max(...series.slice(i - 20, i).map((b) => b.high))) + ' · 量比 ' + fmt(p.ratio)
    : id === 'ready' || id === 'weak'
      ? '价格 ' + short(p.close) + ' · MA5 ' + short(p.ma5) + ' · 量比 ' + fmt(p.ratio)
      : id === 'above' || id === 'below'
        ? '价格 ' + short(p.close) + ' · MA20 ' + short(p.ma20)
        : id === 'upper' || id === 'lower'
          ? '价格 ' + short(p.close) + ' · ' + (id === 'upper' ? '上轨 ' + short(p.upper) : '下轨 ' + short(p.lower))
          : id === 'three'
            ? series.slice(i - 2, i + 1).map((b) => b.date.slice(5) + ' ' + short(b.open) + '→' + short(b.close)).join('；')
            : group === 'pct' ? '涨跌幅 ' + signed(p.pct) + '%' : values(p, group, s);
  return label + (descriptions[id] ? '：' + descriptions[id] : '') + '。' + (reading ? '实际：' + reading + '。' : '');
}

export function quoteReason(
  code: string, q: Quote | undefined, series: Point[], s: Settings, st: Tick,
  hasHistory: boolean, clock: Clock = cnClock(),
): QuoteReason {
  const neutral = (tag: string, ...lines: string[]): QuoteReason => ({ tag, tone: '', lines });
  if (!q) {
    if (st.busy) return neutral('获取中', '正在获取这只证券的报价，尚未生成状态判断。');
    if (st.last) return neutral('无报价', st.error ? '上次行情更新失败，未取得这只证券的有效报价。' : '已请求行情，但本次没有这只证券的有效报价。');
    return neutral('待刷新', st.error ? '尚未成功获取报价，可尝试刷新行情。' : '尚未获取报价，刷新后才会判断。');
  }
  const issues = [
    st.missing.includes(code) ? '本次未取得这只证券的新报价。' : '',
    st.error ? '最近一次行情更新有错误。' : '',
    st.failedBars.includes(code) ? '本次日线未更新成功。' : '',
    clock.live && !isFresh(q, clock) ? '盘中报价不是当前有效快照（日期、时间或成交数据不符合刷新条件）。' : '',
  ].filter(Boolean);
  if (issues.length) return neutral('缓存', ...issues, '报价时间 ' + q.date + ' ' + q.time + '；不把缓存当成本次新触发。');

  // Point.matches is the same decision record used by the alert engine.
  const rules = s.rules.filter((r) => r.on && (!r.code || r.code === code));
  for (const r of rules) {
    const held = series.slice(-r.hold);
    let hit = held.length - 1;
    while (hit >= 0 && !held[hit].matches.includes(r.id)) hit--;
    if (hit < 0) continue;
    const i = series.length - held.length + hit, p = series[i];
    const lines = [r.name + ' · 触发日 ' + p.date, evidence(r.first, series, i, s)];
    if (r.second) {
      let j = i;
      const start = r.lookback > 0 ? Math.max(0, i + 1 - r.lookback) : 0;
      while (j >= start && !series[j].hits.includes(r.second)) j--;
      if (j >= start) lines.push('组合条件：最近 ' + r.lookback + ' 根内（含触发日），' + series[j].date + ' 出现 ' + evidence(r.second, series, j, s));
    }
    if (i < series.length - 1) lines.push('这是此前的触发记录，仍在 ' + r.hold + ' 根日线的标签保留期内，并非本次新触发。');
    else if (p.date === q.date && p.date === clock.date && (!clock.close || q.time < '15:00:00'))
      lines.push('当前依据含未确认收盘的报价，后续可能变化。');
    return { tag: r.tag || '先观察', tone: r.tag.includes('风险') ? 'green' : r.tag.includes('突破') ? 'red' : 'gold', lines };
  }
  if (!rules.length) return neutral('先观察', '这只证券没有适用的已启用信号规则。');
  if (!hasHistory || !series.length) return neutral('先观察', '日线历史尚未取得或不足；现有数据未命中已启用的规则。');
  return neutral('先观察', '按已有行情和日线，这只证券未命中适用的已启用规则（含各规则的标签保留期）。', '这不代表无风险或建议买入。');
}
