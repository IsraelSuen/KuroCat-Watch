// node --test tests/stock.test.mjs (Node 24+). No network, credentials or clock dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaults,
  parseQuotes,
  parseBars,
  compute,
  mergedBars,
  cnClock,
  isFresh,
  canSend,
  candidates,
  market,
  pct,
} from '../src/stock/core.ts';
import { evaluate } from '../src/stock/monitor.ts';
const code = 'sh600900';
const day = (i) => new Date(Date.UTC(2026, 1, i - 40)).toISOString().slice(0, 10);
const series = Array.from({ length: 41 }, (_, i) => ({
  date: day(i),
  open: 10,
  close: 10,
  low: 9.9,
  high: 10.1,
  vol: 500,
}));
const date = '2026-02-02';
const time = (t) => cnClock(Date.parse(date + 'T' + t + ':00+08:00'));
const q = {
  name: '长江电力',
  code,
  date,
  time: '09:43:01',
  open: 10,
  prev: 10,
  close: 11,
  high: 11,
  low: 10,
  vol: 1100,
  digits: 2,
};
const cache = { [market]: { date, bars: series }, [code]: { date, bars: series } };
const quotes = (d = {}) => ({ [market]: { ...q, code: market, ...d }, [code]: { ...q, ...d } });
const setup = () => ({ ...defaults(), enabled: true, list: [{ code, name: q.name }] });
const journal = () => ({ logs: [], sent: {} });
test('代码推断、同码选择和无效输入', () => {
  assert.deepEqual(candidates('000001'), ['sz000001', 'sh000001']);
  assert.deepEqual(candidates('600900.SH'), [code]);
  assert.deepEqual(candidates('510300'), ['sh510300']);
  assert.deepEqual(candidates('920001'), ['bj920001']);
  assert.deepEqual(candidates('sh999999?x'), []);
});
test('解析腾讯返回，跳过缺项，保留 ETF 三位精度', () => {
  const f = ['1', '300ETF', '510300', '4.065', '4.070', '4.050', '8967281'];
  f[30] = '20260202094300';
  f[33] = '4.080';
  f[34] = '4.048';
  const x = parseQuotes('v_sh510300="' + f.join('~') + '";v_sz000001="0";v_pv_none_match="1";');
  assert.equal(x.sh510300.digits, 3);
  assert.equal(x.sh510300.time, '09:43:00');
  assert.equal(x.sh510300.date, date);
  assert.equal(Object.keys(x).length, 1);
  assert.equal(pct(x.sh510300).toFixed(2), '-0.12');
});
test('指数 day、股票 qfqday、错误日线与复用当天 K 线', () => {
  for (const key of ['day', 'qfqday']) {
    const bars = parseBars(
      JSON.stringify({
        data: { [code]: { [key]: [[date, 10, 11, 12, 9, 40], [date, 10, 12, 12, 9, 40], ['x']] } },
      }),
      code,
    );
    const r = mergedBars(bars, q);
    assert.equal(r.length, 1);
    assert.equal(r[0].vol, 1100);
    assert.equal(bars[0].vol, 40);
  }
  assert.throws(() => parseBars('{}', code));
});
test('均线、MACD、RSI、KDJ、BOLL 和量价交叉的数值', () => {
  const s = setup(),
    points = compute(mergedBars(series, q), code, s, q),
    p = points.at(-1);
  assert.equal(p.ma5, 10.2);
  assert.equal(p.ma10, 10.1);
  assert.equal(p.ma20, 10.05);
  assert.equal(p.ratio, 2.2);
  assert.equal(p.rsi, 100);
  assert.equal(p.k, 200 / 3);
  assert(Math.abs(p.dif - (2 / 13 - 2 / 27)) < 1e-12);
  assert.equal(p.dea, p.dif / 5);
  assert(Math.abs(p.upper - (10.05 + 2 * Math.sqrt(0.0475))) < 1e-9);
  for (const id of [
    'ready',
    'break',
    'double',
    'maUp',
    'above',
    'macdUp',
    'kdjUp',
    'hot',
    'upper',
    'rise3',
    'rise5',
  ])
    assert(p.hits.includes(id), id);
  assert(p.matches.includes('r3'));
  assert(!p.matches.includes('r2'));
  assert.equal(points.at(-2).rsi, 50);
});
test('到价阈值与组合条件在所选证券生效，不能引用未来数据', () => {
  const s = setup();
  s.custom = [{ id: 'target', name: '突破', code, metric: 'close', op: 'up', threshold: 10.5 }];
  s.rules = [{ ...s.rules[1], id: 'custom', first: 'target', second: 'double', lookback: 2 }];
  const bars = mergedBars(series, q);
  assert.equal(compute(bars, code, s).at(-1).matches[0], 'custom');
  assert.equal(compute(bars, market, s).at(-1).matches.length, 0);
  assert(
    !compute(bars, code, s)
      .slice(0, -1)
      .some((p) => p.matches.length),
  );
});
test('北京时间午休、周末、过期报价和停牌均不发送盘中信号', () => {
  assert(time('09:25').live);
  assert(time('11:30').live);
  assert(!time('11:31').live);
  assert(time('13:00').live);
  assert(!cnClock(Date.parse('2026-02-01T10:00:00+08:00')).workday);
  assert(!isFresh(q, time('10:00')));
  for (const [snapshot, now] of [
    [quotes(), '10:00'],
    [quotes({ time: '12:00:00' }), '12:00'],
    [quotes({ vol: 0 }), '09:43'],
    [quotes({ date: '2026-01-30' }), '09:43'],
    [{}, '09:43'],
  ]) {
    assert.equal(evaluate(setup(), snapshot, cache, journal(), time(now)).length, 0);
  }
});
test('同一信号盘中一次、收盘重新核算一次，重启保留去重', () => {
  const s = setup(),
    j = journal();
  const early = evaluate(s, quotes(), cache, j, time('09:44'));
  assert(early.length > 1);
  assert(early.every((a) => a.kind === 'live'));
  assert.equal(evaluate(s, quotes(), cache, structuredClone(j), time('09:45')).length, 0);
  assert.equal(evaluate(s, quotes(), cache, j, time('15:01')).length, 0);
  const late = quotes({ time: '15:00:01' });
  assert.equal(evaluate(s, late, cache, j, time('15:01')).length, early.length);
  assert.equal(evaluate(s, late, cache, j, time('18:00')).length, 0);
});
test('未确认信号消失时不补确认。独立开关与盘前去重', () => {
  const j = journal(),
    s = setup();
  s.early = false;
  assert.equal(evaluate(s, quotes(), cache, j, time('09:43')).length, 0);
  s.early = true;
  evaluate(s, quotes(), cache, j, time('09:43'));
  assert.equal(
    evaluate(s, quotes({ close: 10, vol: 500, time: '15:01:00' }), cache, j, time('15:05')).length,
    0,
  );
  const open = quotes({ time: '09:17:00' });
  assert.equal(evaluate(s, open, cache, j, time('09:17')).length, 1);
  assert.equal(evaluate(s, open, cache, j, time('09:20')).length, 0);
  s.enabled = false;
  assert.equal(evaluate(s, quotes(), cache, journal(), time('09:43')).length, 0);
});
test('冷却按交易日计数，收盘确认不受盘中冷却限制', () => {
  const last = { date: '2026-01-30', phase: 'live' },
    days = ['2026-02-02', '2026-02-03', '2026-02-04'].map((date) => ({ date }));
  assert(!canSend(last, 'live', '2026-02-03', days, 2));
  assert(canSend(last, 'live', '2026-02-04', days, 2));
  assert(canSend(last, 'close', last.date, days, 20));
  assert(canSend(last, 'live', '2026-02-02', days, 0));
});
