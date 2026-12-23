// E2E: npm run build; npm install --no-save --package-lock=false playwright;
// npx playwright install chromium; node --test tests/watch-order.browser.mjs
// PLAYWRIGHT_MODULE and CHROMIUM_BINARY can point to tools installed outside the repo.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { resolve, sep, extname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { defaults } from '../src/stock/core.ts';

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href : 'playwright'
);
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const files = {
  '.html': 'text/html;charset=utf-8', '.js': 'application/javascript;charset=utf-8',
  '.css': 'text/css;charset=utf-8', '.json': 'application/json;charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
};
const server = createServer(async (req, res) => {
  const path = resolve(dist, '.' + new URL(req.url, 'http://localhost').pathname);
  if (!path.startsWith(resolve(dist) + sep)) return res.writeHead(403).end();
  try {
    const bytes = await readFile(path);
    res.writeHead(200, { 'Content-Type': files[extname(path)] || 'application/octet-stream' }).end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const href = origin + '/menu.html?tab=stock&lang=zh-CN';
let browser;
const listOf = (n) => Array.from({ length: n }, (_, i) => ({ code: 'sh' + (600100 + i), name: '测试证券 ' + (i + 1) }));
const codes = (list) => list.map((o) => o.code);
const watchSel = '[data-watch-code]';
const handle = (page, code) => watchRow(page, code).locator('[data-watch-grip]');
const watchRow = (page, code) => page.locator('[data-watch-code="' + code + '"]');
const order = (page) => page.locator(watchSel).evaluateAll((rows) => rows.map((row) => row.dataset.watchCode));
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('watch.pref.v1')));
const switchPage = (page, id) => page.locator('#stock-panel [data-sw="page"][data-id="' + id + '"]').click();
const chart = (page) => page.locator('#stock-panel .sw-chart');
const confirmation = (page) => page.locator('#stock-panel .sw-confirm');

async function open(context) {
  const page = await context.newPage();
  await page.goto(href);
  await page.locator('#stock-panel .sw-top').waitFor();
  await switchPage(page, 1);
  await page.locator(watchSel).first().waitFor();
  return page;
}
async function startDrag(page, code) {
  const grip = handle(page, code);
  await grip.scrollIntoViewIfNeeded();
  const p = await grip.boundingBox();
  await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
  await page.mouse.down();
  return p.x + p.width / 2;
}
async function aim(page, code, fraction, overDelete = false) {
  const row = watchRow(page, code);
  const dest = await row.boundingBox();
  const target = await row.locator(overDelete ? '[data-sw="remove"]' : '[data-watch-grip]').boundingBox();
  await page.mouse.move(target.x + target.width / 2, dest.y + fraction * dest.height, { steps: 10 });
}
async function newContext(n, same) {
  const list = listOf(n);
  const context = await browser.newContext({ viewport: { width: 380, height: same ? 540 : 630 } });
  await context.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const current = defaults();
  const fixture = { ...current, list, enabled: true, custom: [{ id: 'aa', code: list[0].code, name: '示例试算', metric: 'price', op: 'gte', threshold: 12 }],
    rules: [...current.rules, { id: 'bb', code: list[0].code, name: '示例提醒', first: 'aa', second: '', lookback: 1, hold: 1, tag: '关注', on: true }] };
  await context.addInitScript((data) => {
    if (!localStorage.getItem('watch.pref.v1')) localStorage.setItem('watch.pref.v1', JSON.stringify(data));
  }, fixture);
  return { context, fixture, stockCodes: codes(list) };
}
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BINARY || undefined });
  await test('built menu: drag both ways; concurrent quote update; chart/delete stay separate; order survives reopening', async () => {
    const { context, fixture, stockCodes } = await newContext(6);
    try {
      let page = await open(context);
      const [a,b,c,d,e,f] = stockCodes;
      assert.deepEqual(await order(page), stockCodes);
      await handle(page, a).click();
      assert.deepEqual(await order(page), stockCodes);
      assert.equal(await chart(page).count(), 0);

      await startDrag(page, f);
      // Send the same storage notification shape used by the pet's monitor.
      await page.evaluate(() => {
        const frame = document.createElement('iframe');
        frame.style.display = 'none';
        document.body.appendChild(frame);
        frame.contentWindow.localStorage.setItem('watch.state.v1', JSON.stringify({
          quotes: {}, last: Date.now(), scan: 0, busy: true, error: '', missing: [], failedBars: [],
        }));
        frame.remove();
      });
      await page.getByText(/同步中/).waitFor();
      await aim(page, b, 0.12);
      assert.equal(await watchRow(page, b).getAttribute('data-watch-drop'), 'before');
      await page.mouse.up();
      assert.deepEqual(await order(page), [a,f,b,c,d,e]);
      assert.equal(await chart(page).count(), 0);

      await startDrag(page, a);
      await aim(page, e, 0.87, true);
      assert.equal(await watchRow(page, e).getAttribute('data-watch-drop'), 'after');
      await page.mouse.up();
      assert.deepEqual(await order(page), [f,b,c,d,e,a]);
      assert.equal(await confirmation(page).count(), 0);
      assert.equal(await chart(page).count(), 0);

      await startDrag(page, f);
      await aim(page, c, 0.85, true);
      await page.keyboard.press('Escape');
      await page.mouse.up();
      assert.deepEqual(await order(page), [f,b,c,d,e,a]);
      assert.equal(await confirmation(page).count(), 0);

      await startDrag(page, f);
      await aim(page, d, 0.85);
      await page.mouse.move(377, 12, { steps: 4 });
      await page.mouse.up();
      assert.deepEqual(await order(page), [f,b,c,d,e,a]);
      assert.equal(await page.locator('[data-watch-drop], .sw-watch-moving').count(), 0);

      await handle(page, b).press('ArrowUp');
      assert.deepEqual(await order(page), [b,f,c,d,e,a]);
      assert.equal(await handle(page, b).evaluate((button) => button === document.activeElement), true);
      await handle(page, b).press('ArrowUp');
      assert.deepEqual(await order(page), [b,f,c,d,e,a]);
      const persisted = await saved(page);
      assert.deepEqual(codes(persisted.list), [b,f,c,d,e,a]);
      assert.deepEqual(persisted.rules, fixture.rules);
      assert.deepEqual(persisted.custom, fixture.custom);
      assert.equal(persisted.enabled, true);

      await switchPage(page, 0);
      assert.deepEqual(await page.locator('#stock-panel button[data-sw="chart"]').evaluateAll(
        (items) => items.map((button) => button.dataset.id)), [b,f,c,d,e,a]);
      await page.close();
      page = await open(context);
      assert.deepEqual(await order(page), [b,f,c,d,e,a]);

      await watchRow(page, c).locator('[data-sw="chart"]').click();
      await chart(page).waitFor();
      assert.equal(await page.locator('[data-chart="minute"]').getAttribute('aria-pressed'), 'true');
      await page.locator('[data-chart="daily"]').click();
      assert.equal(await page.locator('[data-chart="daily"]').getAttribute('aria-pressed'), 'true');
      await page.locator('[data-sw="back"]').click();
      await watchRow(page, c).locator('[data-sw="remove"]').click();
      await confirmation(page).waitFor();
      await confirmation(page).locator('[data-sw="cancel"]').click();
      assert.deepEqual(await order(page), [b,f,c,d,e,a]);
    } finally {
      await context.close();
    }
  });
  await test('built menu: auto-scroll while dragging among 50 existing stocks', async () => {
    const { context, stockCodes } = await newContext(50, true);
    try {
      const page = await open(context);
      const x = await startDrag(page, stockCodes[0]);
      const body = page.locator('#menu-tab-body');
      const box = await body.boundingBox();
      await page.mouse.move(x, box.y + box.height - 9, { steps: 10 });
      await page.waitForFunction(() => document.getElementById('menu-tab-body').scrollTop > 430, undefined, { timeout: 5000 });
      await page.mouse.up();
      const out = await order(page);
      assert.ok(out.indexOf(stockCodes[0]) >= 17, 'auto-scroll moved the stock beyond the initial viewport');
      assert.deepEqual(out.filter((code) => code !== stockCodes[0]), stockCodes.slice(1));
      assert.deepEqual(codes((await saved(page)).list), out);
      assert.equal(await chart(page).count(), 0);
      assert.equal(await confirmation(page).count(), 0);
    } finally {
      await context.close();
    }
  });
  await test('built menu: Chinese IME, actual input dropdown behavior, out-of-order lookups, click/keyboard, and batch codes', async () => {
    const { context, stockCodes } = await newContext(6);
    await context.addInitScript(() => {
      const requests = [];
      window._watchSearchRequests = requests;
      const decode = (s) => Array.from(new TextEncoder().encode(s));
      window.__TAURI_INTERNALS__ = {
        invoke(command, args) {
          if (command === 'market_search') {
            const q = args.keyword;
            requests.push(q);
            if (q === '茅台') return new Promise((resolve) => {
              window._finishOldSearch = () => resolve(decode('v_hint="sh~600519~贵州茅台~gzmt~GP-A"'));
            });
            if (q === '东方海') return Promise.resolve(decode('v_hint="sz~002086~东方海洋~dfhy~GP-A^hk~00316~东方海外国际~dfhwgj~GP"'));
            if (q === '半导体设备') return Promise.resolve(decode('v_hint="sh~561980~半导体设备ETF招商~etf~ETF"'));
            if (q === '断网') return Promise.reject('test: unavailable');
            return Promise.resolve(decode('v_hint="N";'));
          }
          if (command === 'market_data' && !args.daily && !args.minute) {
            const f = (code, label) => {
              const fields = new Array(35).fill('0');
              [fields[1],fields[2],fields[3],fields[4],fields[5],fields[6],fields[30],fields[33],fields[34]] =
                [label,code.slice(2),'10','9','9.5','100','20261217150000','11','9'];
              return 'v_' + code + '="' + fields.join('~') + '";';
            };
            const names = {sh600519:'MOUTAI',sh510300:'HS300ETF'};
            return Promise.resolve(decode(args.codes.filter((code)=>names[code]).map((code)=>f(code,names[code])).join('\n')));
          }
          return Promise.reject('native API unavailable for menu regression test');
        },
      };
    });
    try {
      let page = await open(context);
      const field = () => page.getByRole('combobox', { name:'中文证券名称或代码' });
      const options = () => page.locator('#sw-suggestions');
      const waitCalls = (term) => page.waitForFunction((keyword) => window._watchSearchRequests.includes(keyword), term);
      const oldAmv = JSON.stringify([{date:'2026-02-02',close:'99.00'}]);
      await page.evaluate((data) => localStorage.setItem('watch.0amv.daily.v1',data),oldAmv);
      assert.equal(await page.getByText(/活跃市值|0AMV/).count(),0);
      await field().focus();
      await field().dispatchEvent('compositionstart', {data:''});
      await field().evaluate((el) => {
        el.value = '茅台';
        el.dispatchEvent(new InputEvent('input', {bubbles:true,isComposing:true,data:'茅台'}));
      });
      await field().press('Enter');
      await new Promise(resolve => setTimeout(resolve, 330));
      assert.deepEqual(await page.evaluate(() => window._watchSearchRequests), []);
      await field().dispatchEvent('compositionend', {data:'茅台'});
      await waitCalls('茅台');
      await field().fill('东方海');
      await options().getByRole('option', {name:/东方海洋.*002086/}).waitFor();
      await page.evaluate(() => window._finishOldSearch());
      assert.equal(await options().getByRole('option', {name:/茅台|东方海外/}).count(),0);

      await field().press('ArrowDown');
      assert.equal(await options().getByRole('option',{name:/东方海洋/}).getAttribute('aria-selected'),'true');
      await field().press('Enter');
      await page.getByText('已添加 东方海洋', {exact:true}).waitFor();
      assert.deepEqual(await order(page), [...stockCodes,'sz002086']);

      await field().fill('半导体设备');
      await options().getByRole('option', {name:/半导体设备ETF招商.*561980/}).click();
      assert.deepEqual(await order(page), [...stockCodes,'sz002086','sh561980']);
      await field().fill('东方海');
      await options().getByRole('option',{name:/东方海洋.*已自选/}).click();
      await page.getByText('东方海洋 已在自选。',{exact:true}).waitFor();
      assert.deepEqual(await order(page), [...stockCodes,'sz002086','sh561980']);
      await field().fill('半导体设备');
      await options().getByRole('option',{name:/561980/}).waitFor();
      await field().press('Escape');
      assert.equal(await field().getAttribute('aria-expanded'),'false');

      await field().fill('断网');
      await page.getByText(/在线搜索暂不可用/).waitFor();
      await field().fill('600519、510300');
      await field().press('Enter');
      await page.getByText(/^已添加 2 只/).waitFor();
      const final = [...stockCodes,'sz002086','sh561980','sh600519','sh510300'];
      assert.deepEqual(await order(page), final);
      assert.equal(await page.evaluate(() => localStorage.getItem('watch.0amv.daily.v1')),oldAmv);
      await page.close();
      page=await open(context);
      assert.deepEqual(await order(page),final);
      assert.equal(await page.getByText(/活跃市值|0AMV/).count(),0);
    } finally {
      await context.close();
    }
  });
  await test('built menu: narrow-window status tooltip uses per-stock rule, retains prior dates, supports keyboard and does not open chart', async () => {
    const context=await browser.newContext({viewport:{width:355,height:410}});
    try {
      const list=listOf(4), [a,b,c,d]=codes(list), date='2026-12-17';
      const bar=(date,close)=>({date,open:close,close,high:close+1,low:close-1,vol:200});
      const q=(i,price,prev)=>({...bar(date,price),...list[i],prev,time:'14:00:00',digits:2});
      const fixture={...defaults(),list,rules:[{id:'r',name:'自定义风险规则',first:'fall5',second:'',hold:2,lookback:1,tag:'风险提醒',on:true,code:''}]};
      const state={quotes:{[a]:q(0,94,100),[b]:q(1,95,94),[c]:q(2,100,100)},last:1,scan:0,busy:false,error:'',missing:[],failedBars:[]};
      const bars=Object.fromEntries([a,b,c].map(code=>[code,{date,bars:[bar('2026-12-15',100),bar('2026-12-16',code===b?94:100)]}]));
      await context.addInitScript(({fixture,state,bars})=>{
        localStorage.setItem('watch.pref.v1',JSON.stringify(fixture));
        localStorage.setItem('watch.state.v1',JSON.stringify(state));
        localStorage.setItem('watch.daily.v1',JSON.stringify(bars));
      },{fixture,state,bars});
      const page=await context.newPage();
      await page.clock.setFixedTime(new Date(date+'T06:00:00Z'));
      await page.goto(href);
      const badge=(code)=>page.locator('[data-quote-reason="'+code+'"]');
      const risk=badge(a), pop=page.getByRole('tooltip');
      await risk.hover();
      await pop.getByText(/自定义风险规则.*2026-12-17/).waitFor();
      await pop.getByText(/-6.00%/).waitFor();
      const bounds=await pop.boundingBox();
      assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=355&&bounds.y+bounds.height<=410);
      await risk.click();
      assert.equal(await chart(page).count(),0);
      await page.keyboard.press('Escape');
      await pop.waitFor({state:'hidden'});
      await badge(b).hover();
      await pop.getByText(/触发日 2026-12-16/).waitFor();
      await pop.getByText(/并非本次新触发/).waitFor();
      await badge(c).scrollIntoViewIfNeeded();
      await badge(c).focus();
      await pop.getByText(/未命中适用/).waitFor();
      await page.keyboard.press('Escape');
      await badge(d).hover();
      await pop.getByText(/没有这只证券的有效报价/).waitFor();
      await risk.hover();
      await page.evaluate((changed)=>{
        localStorage.setItem('watch.state.v1',JSON.stringify(changed));
        window.dispatchEvent(new StorageEvent('storage',{key:'watch.state.v1'}));
      },{...state,failedBars:[a]});
      await page.waitForFunction((code)=>document.querySelector('[data-quote-reason="'+code+'"]')?.textContent==='缓存',a);
      await risk.focus();
      await pop.getByText(/本次日线未更新成功/).waitFor();
      assert.equal(await pop.getByText(/自定义风险规则/).count(),0);
      await page.keyboard.press('Escape');
      await page.locator('[data-sw="chart"][data-id="'+a+'"]').click();
      await chart(page).waitFor();
    } finally { await context.close(); }
  });
} finally {
  await browser?.close();
  server.close();
}
