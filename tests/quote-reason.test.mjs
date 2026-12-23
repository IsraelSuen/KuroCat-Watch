import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cnClock, compute, defaults, mergedBars } from '../src/stock/core.ts';
import { quoteReason } from '../src/stock/quote-reason.ts';

const code='sh600100', date='2026-12-17', clock=cnClock(Date.parse(date+'T14:00:00+08:00'));
const bar=(date,close)=>({date,open:close,close,high:close+1,low:close-1,vol:200});
const q={...bar(date,94),code,name:'测试证券',prev:100,time:'14:00:00',digits:2};
const st={quotes:{},last:1,scan:0,busy:false,error:'',missing:[],failedBars:[]};
const rule={id:'risk',name:'跌幅规则',first:'fall5',second:'',hold:2,lookback:1,tag:'风险提醒',on:true,code:''};
const s={...defaults(),rules:[rule]};
const before=[bar('2026-12-15',100),bar('2026-12-16',100)];
const card=(quote,bars=before,settings=s,state=st,history=true)=>
  quoteReason(code,quote,compute(mergedBars(bars,quote),code,settings,quote),settings,state,history,clock);
const shown=(a)=>a.lines.join(' ');
test('chooses the actual matched rule with correct precedence, date and numeric evidence',()=>{
  const a=card(q,before,{...s,rules:[rule,{...rule,id:'other',first:'fall3',name:'不是这条'}]});
  assert.equal(a.tag,'风险提醒');
  assert.match(shown(a),/跌幅规则.*2026-12-17.*至少 5%.*-6.00%.*未确认收盘/);
  assert.doesNotMatch(shown(a),/不是这条/);
});
test('retained tag describes prior hit and prior values, never the latest quote',()=>{
  const a=card({...q,close:95,prev:94},[before[0],bar('2026-12-16',94)]);
  assert.equal(a.tag,'风险提醒');
  assert.match(shown(a),/2026-12-16.*-6.00%.*并非本次新触发/);
});
test('combined/custom conditions point to the original triggering and lookback records',()=>{
  const conf={...s,custom:[{id:'p',name:'设定现价',metric:'close',op:'<=',threshold:95,code}],
    rules:[{...rule,first:'p',second:'fall5',lookback:2}]};
  assert.match(shown(card({...q,close:95,prev:94},[before[0],bar('2026-12-16',94)],conf)),/95\.000.*实际 95\.000.*最近 2 根.*2026-12-16.*跌幅/);
});
test('data and neutral states report their actual status rather than a fabricated signal',()=>{
  assert.equal(card(undefined,before,s,{...st,last:0}).tag,'待刷新');
  assert.equal(card(undefined,before,s,{...st,busy:true}).tag,'获取中');
  assert.equal(card(undefined).tag,'无报价');
  const cache=card({...q,time:'12:00:00'},before,s,{...st,failedBars:[code]});
  assert.equal(cache.tag,'缓存');
  assert.match(shown(cache),/日线未更新.*当前有效快照.*不把缓存当成本次新触发/);
  const ok={...q,close:100,prev:100};
  assert.match(shown(card(ok,before,{...s,rules:[{...rule,code:'sz000001'}]})),/没有适用/);
  assert.match(shown(card(ok,[],s,st,false)),/日线历史尚未取得/);
  assert.match(shown(card(ok)),/未命中.*不代表无风险/);
});
