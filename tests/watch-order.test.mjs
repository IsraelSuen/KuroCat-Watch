import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveWatchItem } from '../src/stock/watch-order.ts';

const items = Object.freeze([
  Object.freeze({ code: 'sh600519', name: '贵州茅台' }),
  Object.freeze({ code: 'sz000001', name: '平安银行' }),
  Object.freeze({ code: 'sh510300', name: '沪深300ETF' }),
  Object.freeze({ code: 'sh000001', name: '上证指数' }),
]);
const order = (list) => list.map((o) => o.code);
const [A, B, C, D] = order(items);

test('向上插入并保留其他自选的相对顺序、市场及原对象', () => {
  const output = moveWatchItem(items, D, 1);
  assert.deepEqual(order(output), [A, D, B, C]);
  assert.equal(output[1], items[3]);
  assert.deepEqual(order(items), [A, B, C, D]);
});

test('向下插入按移除后的索引，不少走一步', () => {
  assert.deepEqual(order(moveWatchItem(items, A, 2)), [B, C, A, D]);
  assert.deepEqual(order(moveWatchItem(items, B, 3)), [A, C, D, B]);
});

test('空列表、未知代码、原位及无效位置不会写入新顺序', () => {
  const empty = [];
  assert.equal(moveWatchItem(empty, A, 0), empty);
  assert.equal(moveWatchItem(items, 'sh600000', 1), items);
  assert.equal(moveWatchItem(items, A, -5), items);
  assert.equal(moveWatchItem(items, D, 50), items);
  assert.equal(moveWatchItem(items, B, 1), items);
  assert.equal(moveWatchItem(items, B, 1.5), items);
  assert.equal(moveWatchItem(items, B, Infinity), items);
});

test('既有配置序列化保留调整后的顺序、自选元数据和规则', () => {
  const setting = { list: items, rules: [{ code: B, id: 'rule-01' }], enabled: true };
  const newSettings = { ...setting, list: moveWatchItem(setting.list, B, 0) };
  const loaded = JSON.parse(JSON.stringify(newSettings));
  assert.deepEqual(loaded, { ...setting, list: [items[1], items[0], items[2], items[3]] });
});
