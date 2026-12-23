import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeInput, parseStockSuggestions, rankStockHits, searchKey } from '../src/stock/stock-search.ts';

test('Chinese and full-width fragments trigger lookup; original exact and batch codes survive', () => {
  assert.equal(searchKey(' 　半导体设备　 '), '半导体设备');
  assert.equal(searchKey('茅'), '茅');
  assert.equal(searchKey('６００５１９'), '600519');
  assert.equal(searchKey('sh600519'), 'sh600519');
  assert.equal(searchKey('６００５１９、５１０３００'), '');
  assert.equal(searchKey('华'.repeat(41)), '');
  assert.equal(searchKey(''), '');
  assert.equal(codeInput('sh600519 510300、０００００１'), 'sh600519 510300、000001');
  assert.equal(codeInput('600519.SH'), '600519.SH');
  assert.equal(codeInput('东方海洋'), undefined);
});
test('Decodes Chinese Tencent smartbox, same-number symbols, and supported markets/categories', () => {
  const raw = String.raw`v_hint="sh~000001~\u4e0a\u8bc1\u6307\u6570~szzs~ZS^sz~000001~\u5e73\u5b89\u94f6\u884c~payh~GP-A^jj~000001~offshore~k~KJ^hk~00001~HK~h~GP^sz~000001~same-code-duplicate~p~GP-A^sh~561980~ETF招商~hs~ETF^sh~00000X~invalid~x~GP-A"`;
  assert.deepEqual(parseStockSuggestions(raw), [
    {code:'sh000001',name:'上证指数',kind:'指数'},
    {code:'sz000001',name:'平安银行',kind:'A股'},
    {code:'sh561980',name:'ETF招商',kind:'ETF'},
  ]);
});
test('Handles zero results and optional index category hint without evaluating JavaScript', () => {
  assert.deepEqual(parseStockSuggestions('v_hint="N";'), []);
  const source = 'v_cate_hint="idx_sz399001~深证成指~SZCZ";\nv_hint="sz~399001~深证成指~szcz~ZS"';
  assert.deepEqual(parseStockSuggestions(source), [{code:'sz399001',name:'深证成指',kind:'指数'}]);
  assert.throws(() => parseStockSuggestions('v_hint="N"; console.log("unexpected script");'), /格式/);
  assert.throws(() => parseStockSuggestions(String.raw`v_hint="\x00"`), /编码/);
  assert.throws(() => parseStockSuggestions('<html>not a provider response</html>'), /格式/);
});
test('Ranks direct matches, deduplicates by market and code, and labels local fallback independently', () => {
  const remote=[
    {code:'sz002086',name:'东方海洋'},
    {code:'sh600000',name:'浦发银行'},
    {code:'sh600001',name:'东方'},
  ];
  const local=[
    {code:'sz002086',name:'东方海洋旧'},
    {code:'sz000001',name:'平安银行'},
    {code:'sh000001',name:'上证指数'},
  ];
  assert.deepEqual(rankStockHits('东方',remote,local).map(x=>x.code), ['sh600001','sz002086','sh600000']);
  assert.deepEqual(rankStockHits('000001',[],local).map(x=>x.code), ['sz000001','sh000001']);
  assert.deepEqual(rankStockHits('no local hit',[],local), []);
});
