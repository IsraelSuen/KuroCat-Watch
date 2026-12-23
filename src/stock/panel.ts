import './panel.css';
import { quoteReason, type QuoteReason } from './quote-reason.ts';
import { bindQuoteReason } from './quote-reason-ui.ts';
import { StockChart } from './chart.ts';
import { bindStockSearch } from './stock-search-ui.ts';
import { codeInput } from './stock-search.ts';
import { bindWatchOrder, moveWatchItem } from './watch-order.ts';
import {
  market,
  candidates,
  groups,
  events,
  metrics,
  ops,
  tags,
  descriptions,
  values,
  eventName,
  compute,
  mergedBars,
  fmt,
  signed,
  pct,
  cnClock,
  isFresh,
  defaults,
  type SymbolItem,
  type Settings,
  type Custom,
  type Rule,
  type Point,
} from './core.ts';
import {
  preferences,
  getState,
  getBars,
  getJournal,
  stateKey,
  barKey,
  logKey,
  prefKey,
  fetchQuotes,
  fetchStockSuggestions,
} from './store.ts';

const labels = ['行情', '自选', '指标', '信号', '提醒', '设置'];
const esc = (a: unknown) =>
  String(a)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const color = (x: number) => (x > 0 ? 'red' : x < 0 ? 'green' : '');
const row = (a: string, b = '', cl = '') => `<div class="sw-row ${cl}">${a}${b}</div>`;
const tip = (a: string) => `<p class="sw-note">${a}</p>`;
const box = (a: string, cls = '') => `<section class="menu-card ${cls}">${a}</section>`;
const badge = (a: string, cl = '') => `<span class="sw-badge ${cl}">${esc(a)}</span>`;
const btn = (title: string, action: string, id = '', cl = '') =>
  `<button type="button" class="${cl}" data-sw="${action}" data-id="${esc(id)}">${esc(title)}</button>`;
const toggle = (title: string, key: string, checked: boolean, id = '') =>
  `<button type="button" aria-label="${esc(title)}" role="switch" aria-checked="${checked}" class="sw-toggle" data-sw="${key}" data-id="${esc(id)}"></button>`;
const opt = (v: string, t: string, selected: string) =>
  `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(t)}</option>`;
const select = (key: string, choices: Record<string, string>, selected: string, title: string) =>
  `<select aria-label="${title}" name="${key}">${Object.entries(choices)
    .map(([id, v]) => opt(id, v, selected))
    .join('')}</select>`;
const line = (title: string, control: string) => row(`<label>${title}</label>`, control, 'sw-field');
const field = (name: string, value: string, placeholder: string) =>
  `<input type="text" required name="${name}" value="${esc(value)}" maxlength="24" placeholder="${esc(placeholder)}" autocomplete="off">`;
const choices = (n: number) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, i + 1 + ' 日']));
const warning = '行情可能延迟。计算结果仅供参考，不构成投资建议。';
const generateId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const refreshIcon =
  '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6v5h-5M4 18v-5h5M5 9a7.5 7.5 0 0 1 13-2l2 4M4 13l2 4a7.5 7.5 0 0 0 13-2"/></svg>';
const displayTime = (t: number) => (t ? cnClock(t).time : '—');
const durations = (sec: number) => (sec === 3600 ? '1 小时' : sec >= 60 ? sec / 60 + ' 分' : sec + ' 秒');
const watchGrip = '<svg width="14" height="16" viewBox="0 0 16 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 4h.01m5.99 0h.01M5 9h.01m5.99 0h.01M5 14h.01m5.99 0h.01"/></svg>';
const stockKey = 'watch.view.v1';
let mounted = false;
export function stockTabPreferred() {
  return preferences().firstTab;
}

export function mountStocks() {
  if (mounted) return;
  mounted = true;
  const root = document.getElementById('stock-panel')!;
  const scroll = document.getElementById('menu-tab-body')!;
  const channel = new BroadcastChannel('kurocat-stock-v1');
  let s = preferences(),
    st = getState(),
    cache = getBars(),
    journal = getJournal();
  let page = Math.max(0, labels.indexOf(localStorage.getItem(stockKey) ?? ''));
  let testCode = s.list[0]?.code ?? '',
    detail = '',
    editId = '',
    mode = '',
    error = '',
    pending = false,
    confirmId = '';
  let matches: SymbolItem[] = [],
    draft = '',
    notice = '';
  let memo: Record<string, Point[]> = {};
  let chart: StockChart | undefined;
  let returnScroll = 0;
  const reasons = bindQuoteReason(root, scroll);
  const suggestion = bindStockSearch(
    root, scroll, fetchStockSuggestions,
    () => [...s.list, ...Object.values(st.quotes)],
    (code) => s.list.some((item) => item.code === code),
    (item) => {
      error = '';
      matches = [];
      if (add({ code: item.code, name: item.name })) {
        notice = '已添加 ' + item.name;
        draft = '';
        save();
        if (!error) channel.postMessage('refresh');
      } else if (!error) {
        notice = item.name + ' 已在自选。';
      }
      paint();
      root.querySelector<HTMLInputElement>('#sw-add input')?.focus({ preventScroll: true });
    },
  );
  function chartLink(code: string, suffix = '') {
    return `<button type="button" class="sw-name sw-open-chart" data-sw="chart" data-id="${esc(code)}" title="${esc(name(code))} · ${esc(code)} · 查看分时和日 K">${esc(name(code))}${suffix}</button>`;
  }
  function updateChart() {
    if (!chart) return;
    const code = chart.code;
    const warning =
      st.error || st.missing.includes(code) || st.failedBars.includes(code)
        ? '行情更新失败，日线可能为缓存'
        : '';
    chart.update(points(code), st.quotes[code], st.busy, warning);
  }
  function save() {
    memo = {};
    try {
      localStorage.setItem(prefKey, JSON.stringify(s));
    } catch {
      s = preferences();
      error = '保存失败，请检查本地存储空间。';
    }
  }
  const name = (code: string) => st.quotes[code]?.name ?? s.list.find((x) => x.code === code)?.name ?? code;
  const secOptions = (any = false) =>
    Object.fromEntries([
      ...(any ? [['', '全部自选']] : []),
      ...s.list.map((x) => [x.code, name(x.code) + '（' + x.code + '）']),
    ]);
  const points = (code: string) =>
    (memo[code] ??= compute(mergedBars(cache[code]?.bars ?? [], st.quotes[code]), code, s, st.quotes[code]));
  const touches = (p: Point) => p.hits.filter((id) => s.indicators.includes(events[id]?.[0] ?? id));
  function reasonBadge(code: string, summary: QuoteReason) {
    return '<button type="button" class="sw-badge sw-reason-badge ' + summary.tone + '" data-quote-reason="' +
      esc(code) + '" data-reason-name="' + esc(name(code)) + '" data-reason-lines="' +
      esc(summary.lines.join('\n')) + '" aria-label="' + esc(summary.tag + '：查看原因') + '">' + esc(summary.tag) + '</button>';
  }
  function swing(series: Point[]) {
    const data = series.slice(-20).map((v) => v.close);
    if (data.length < 2) return '';
    const min = Math.min(...data),
      max = Math.max(...data);
    const pts = data.map(
      (v, i) =>
        fmt((54 * i) / (data.length - 1), 1) +
        ',' +
        fmt(max === min ? 9 : 16 - ((v - min) * 14) / (max - min), 1),
    );
    const shade = color(data.at(-1)! - data[0]);
    return `<svg class="sw-mini ${shade}" viewBox="-1 0 56 19" aria-label="近20日收盘走势"><path d="M${pts.join(' L')} V19 H0 Z" fill="currentColor" opacity=".09"/><polyline points="${pts.join(' ')}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }
  function quoteCard(code: string) {
    const q = st.quotes[code],
      series = points(code),
      summary = quoteReason(code, q, series, s, st, !!cache[code]?.bars.length);
    const recent = series
      .slice(-30)
      .reverse()
      .flatMap((p) => touches(p).map((id) => eventName(id, s) + ' ' + p.date.slice(5)))
      .slice(0, 3);
    if (!q)
      return box(
        row(chartLink(code), reasonBadge(code, summary)) + tip(code),
        'sw-wait sw-click-card',
      );
    const change = pct(q),
      tone = color(change);
    return box(
      row(
        chartLink(code) + `<b class="sw-price ${tone}">${fmt(q.close, q.digits)}</b>`,
        reasonBadge(code, summary),
      ) +
        row(
          `<b class="${tone}">${signed(q.close - q.prev, q.digits)}　${signed(change)}%</b>${swing(series)}`,
          `<time title="${q.date}">${q.time}</time>`,
        ) +
        tip(
          st.failedBars.includes(code)
            ? '日线更新失败，暂停本次信号'
            : !series.length
              ? '正在读取日线'
              : recent.length
                ? '最新信号　' + esc(recent.join('、'))
                : '近 30 日无已选指标信号',
        ) +
        btn('信号历史', 'history', code, 'wide'),
      'sw-quote sw-click-card',
    );
  }
  function overview() {
    const q = st.quotes[market],
      avg = points(market).at(-1)?.ma5;
    const c = cnClock();
    const status = st.busy
      ? '正在同步'
      : !s.enabled
        ? '监控已暂停'
        : c.live
          ? s.intraday
            ? isFresh(q, c)
              ? '监控已开启'
              : '等待当日报价'
            : '盘中休息'
          : c.pre
            ? '盘前'
            : c.close
              ? '已收盘'
              : '休市';
    const indicator = q && Number.isFinite(avg) ? (q.close >= avg! ? '5 日线上' : '5 日线下') : '';
    const warn =
      st.error ||
      (st.missing.length
        ? '部分报价暂缺，暂停对应提醒'
        : st.failedBars.length
          ? '部分日线暂缺，暂停对应提醒'
          : '');
    if (!s.list.length)
      return box(
        '<strong>自选列表为空</strong>' +
          tip('添加股票、指数或 ETF 后即可查看行情。') +
          btn('添加自选', 'page', '1', 'primary'),
      );
    return (
      `<div class="sw-status ${s.enabled ? 'on' : ''}"><span>${status}</span><span>${q ? '报价 ' + q.date : '北京时间'}</span></div>` +
      (warn ? '<div class="sw-error">' + esc(warn) + '。数据可能为缓存。</div>' : '') +
      (q
        ? row(
            '<span>上证指数</span><b class="' +
              color(pct(q)) +
              '">' +
              fmt(q.close) +
              '　' +
              signed(pct(q)) +
              '%</b>',
            '<span>' + indicator + '</span>',
            'sw-market',
          )
        : '') +
      (!st.last && !st.busy
        ? box(
            '<strong>让小猫帮你盯盘</strong>' +
              tip('开启监控后，信号会出现在猫咪头顶。可以收起面板，保留小猫在桌面上。') +
              row(
                btn('仅刷新一次', 'refresh'),
                btn(s.enabled ? '重试行情' : '开启监控', 'enable', '', 'primary'),
                'sw-actions',
              ),
            'sw-intro',
          )
        : '') +
      (st.last && !s.enabled ? tip('当前展示上次获取的报价，打开监控可自动刷新。') : '') +
      s.list.map((x) => quoteCard(x.code)).join('') +
      tip('来源 · 腾讯行情　' + warning)
    );
  }
  function history(code: string) {
    const series = points(code),
      logs = journal.logs.filter((l) => l.code === code);
    const list = series
      .slice(-60)
      .reverse()
      .map((p) => {
        const names = touches(p).map((id) => eventName(id, s));
        const seen = s.rules.filter((r) => r.on && p.matches.includes(r.id));
        if (!names.length && !seen.length) return '';
        const pending = p.date === cnClock().date && !cnClock().close;
        return box(
          row('<b>' + p.date + '</b>', badge(pending ? '盘中未确认' : '日线回看')) +
            (names.length ? tip(esc(names.join('、'))) : '') +
            seen.map((r) => row(esc(r.name), badge(r.tag, 'gold'))).join(''),
        );
      })
      .join('');
    return (
      row('<strong>' + esc(name(code)) + '</strong>', btn('返回行情', 'back')) +
      tip(code + ' · 最近 60 根日 K，按当前规则重算') +
      (logs.length
        ? box(
            '<b>实际提醒</b>' +
              logs
                .slice(0, 6)
                .map((l) => tip(l.at + '<br>' + esc(l.text)))
                .join(''),
          )
        : '') +
      (list || box(tip('暂无符合条件的信号。'))) +
      tip(warning)
    );
  }
  function watchlist() {
    return (
      box(
        row('<b>自选股</b>', badge(s.list.length + ' 只')) +
          (s.list.length > 1 ? tip('拖住左侧手柄上下排序，也可聚焦手柄后按 ↑↓ 键。行情页会同步。') : '') +
          (s.list.length
            ? '<div class="sw-watch-list" data-watch-list role="list" aria-label="自选股排序">' +
              s.list.map((o, index) => {
                const label = `排序 ${name(o.code)}，第 ${index + 1} / ${s.list.length} 位，按上下方向键移动`;
                return `<div class="sw-row sw-watch" role="listitem" data-watch-code="${esc(o.code)}">` +
                  (s.list.length > 1 ? `<button type="button" class="sw-watch-grip" data-watch-grip title="按住上下拖动，或使用 ↑↓ 键" aria-label="${esc(label)}">${watchGrip}</button>` : '') +
                  chartLink(o.code, ` <small>（${esc(o.code)}）</small>`) +
                  btn('删除', 'remove', o.code) + '</div>';
              }).join('') + '</div>'
            : tip('暂无自选股')),
      ) +
      box(
        '<b>添加</b>' +
          `<form id="sw-add">${row(
            '<input type="text" name="codes" required maxlength="500" role="combobox" aria-label="中文证券名称或代码" aria-autocomplete="list" aria-controls="sw-suggestions" aria-expanded="false" autocomplete="off" spellcheck="false" value="' + esc(draft) + '" placeholder="中文名称或证券代码">',
            '<button type="submit" ' + (pending ? 'disabled' : '') + '>' + (pending ? '查询中' : '搜索 / 添加') + '</button>',
          )}<div id="sw-suggestions" class="sw-suggestions" role="listbox" aria-label="证券搜索结果" hidden></div><p id="sw-search-status" class="sw-note" role="status" hidden></p></form>` +
          tip(
            '试试「茅台」「东方海」「半导体设备」，从下方结果选择。代码仍可用空格或逗号批量输入；同码时区分市场。搜索词会发给腾讯行情。',
          ) +
          (notice ? '<p class="sw-alert">' + esc(notice) + '</p>' : '') +
          matches.map((o) => row(esc(o.name) + ' (' + o.code + ')', btn('加入', 'choose', o.code))).join(''),
      )
    );
  }
  const testPicker = () =>
    s.list.length
      ? line('试算用', select('security', secOptions(), testCode, '试算标的'))
      : tip('请先添加自选股。');
  function indicators() {
    const names: Record<string, string> = {
      ...groups,
      ...Object.fromEntries(s.custom.map((c) => [c.id, c.name])),
    };
    return (
      testPicker() +
      box(
        '<b>内置指标</b>' +
          Object.entries(names)
            .map(([id, title]) => {
              const custom = s.custom.find((c) => c.id === id);
              return row(
                '<span class="sw-name">' +
                  esc(title) +
                  (id === 'flow' ? ' <small>估算</small>' : '') +
                  '</span>',
                (custom ? btn('编辑', 'custom', id) : '') +
                  toggle(title, 'indicator', s.indicators.includes(id), id) +
                  btn('试算', 'test-ind', id),
                'sw-ind',
              );
            })
            .join(''),
      ) +
      btn('＋ 添加自定义指标', 'custom', '', 'primary') +
      tip('勾选的指标显示在行情卡与历史中。是否弹出提醒，单独在「信号」里设置。')
    );
  }
  function ruleDesc(r: Rule) {
    return (
      (events[r.first] ? esc(groups[events[r.first][0]]) + ' · ' : '') +
      esc(eventName(r.first, s)) +
      (r.second ? ' ＋ ' + r.lookback + ' 日内出现「' + esc(eventName(r.second, s)) + '」' : '')
    );
  }
  function rules() {
    return (
      testPicker() +
      btn('＋ 添加信号', 'rule', '', 'primary') +
      tip('满足条件时提醒，标签可保留若干交易日。' + warning) +
      s.rules
        .map((r) =>
          box(
            row(
              '<b class="sw-name" title="' + esc(r.name) + '">' + esc(r.name) + '</b>',
              toggle(r.name, 'rule-on', r.on, r.id) + badge(r.tag, 'gold'),
            ) +
              tip((r.code ? esc(name(r.code)) + ' · ' : '') + ruleDesc(r)) +
              tip('触发当日提醒，标签保留 ' + r.hold + ' 根日 K') +
              row(
                btn('试算', 'test-rule', r.id) + btn('编辑', 'rule', r.id) + btn('删除', 'delete', r.id),
                '',
                'sw-actions',
              ),
          ),
        )
        .join('') +
      btn('补回默认信号', 'restore')
    );
  }
  function editor() {
    const isRule = mode === 'rule';
    const r = s.rules.find((o) => o.id === editId),
      u = s.custom.find((o) => o.id === editId);
    const existing = isRule ? r : u;
    const options: Record<string, string> = Object.fromEntries([
      ...Object.entries(events).map(([id, [g, n]]) => [id, groups[g] + ' · ' + n]),
      ...s.custom.map((c) => [c.id, '自定义 · ' + c.name]),
    ]);
    const title = (editId ? '编辑' : '添加') + (isRule ? '信号' : '自定义指标');
    const body = isRule
      ? line('当前条件', select('first', options, r?.first ?? 'break', '当前条件')) +
        line('同时满足', select('second', { '': '无附加条件', ...options }, r?.second ?? '', '附加条件')) +
        line('附加条件回看', select('lookback', choices(20), String(r?.lookback ?? 5), '回看交易日数')) +
        line(
          '行情标签',
          select('tag', Object.fromEntries(tags.map((t) => [t, t])), r?.tag ?? '关注', '行情标签'),
        ) +
        line('标签保留', select('hold', choices(20), String(r?.hold ?? 3), '保留交易日数')) +
        tip('回看天数包含当天。关闭指标展示不影响信号的独立计算。')
      : line('数值', select('metric', metrics, u?.metric ?? 'close', '指标数值')) +
        line('判断', select('op', ops, u?.op ?? '>=', '判断方式')) +
        line(
          '阈值',
          `<input type="number" name="threshold" required step="any" min="-1000000000" max="1000000000" value="${u?.threshold ?? ''}" placeholder="例如 30.50">`,
        ) +
        tip('选择具体股票可设置到价提醒。「向上突破」与上一交易日比较。保存后可在「信号」组合使用。');
    return (
      '<form id="sw-edit">' +
      box(
        '<strong>' +
          title +
          '</strong>' +
          line('名称', field('name', existing?.name ?? '', isRule ? '如 放量且金叉' : '如 长江电力到价')) +
          line('范围', select('scope', secOptions(true), existing?.code ?? '', '适用范围')) +
          body +
          row(btn('取消', 'back'), '<button class="primary" type="submit">保存</button>', 'sw-actions') +
          (!isRule && !editId
            ? '<label class="sw-check"><input type="checkbox" name="alert" checked> 同时创建同名提醒信号</label>'
            : '') +
          (!isRule && editId ? btn('删除自定义指标', 'del-custom', editId, 'danger') : ''),
      ) +
      '</form>'
    );
  }
  function test() {
    const isRule = mode === 'test-rule',
      series = points(testCode),
      p = series.at(-1);
    const r = s.rules.find((o) => o.id === editId),
      u = s.custom.find((o) => o.id === editId);
    const nameText = isRule ? r?.name : (groups[editId] ?? u?.name);
    const matching = (item: Point) =>
      isRule ? item.matches.includes(editId) : item.hits.some((id) => (events[id]?.[0] ?? id) === editId);
    const recent = series.slice(-60).filter(matching).reverse();
    const title = row('<strong>试算 · ' + esc(nameText) + '</strong>', btn('返回', 'back'));
    const view = r ? ruleDesc(r) : descriptions[editId];
    const scope = (r ?? u)?.code;
    const groupsToShow = r
      ? [r.first, r.second].filter(Boolean).map((id) => events[id]?.[0] ?? id)
      : [editId];
    return (
      title +
      testPicker() +
      (view ? tip(view) : '') +
      (scope && scope !== testCode
        ? tip('该条件只适用于 ' + esc(name(scope)))
        : !p
          ? box(tip('暂无日线数据，请先刷新行情。') + btn('刷新行情', 'refresh'))
          : box(
              row(
                '<b>' + p.date + '</b>',
                badge(matching(p) ? '条件成立' : '未触发', matching(p) ? 'gold' : ''),
              ) +
                groupsToShow.map((id) => tip(esc(values(p, id, s)))).join('') +
                tip('基于 ' + series.length + ' 根日 K，盘中结果可能变化。'),
            ) +
            box(
              '<b>近 60 根日 K · ' +
                recent.length +
                ' 次</b>' +
                recent
                  .slice(0, 15)
                  .map((item) =>
                    row(
                      item.date,
                      '<span>' +
                        esc(
                          r?.tag ??
                            item.hits
                              .filter((id) => (events[id]?.[0] ?? id) === editId)
                              .map((id) => eventName(id, s))
                              .join('、'),
                        ) +
                        '</span>',
                    ),
                  )
                  .join(''),
            )) +
      tip('试算只显示结果，不发送提醒。')
    );
  }
  function setting(key: keyof Settings, title: string, desc = '') {
    return (
      '<div class="sw-setting">' +
      row('<b>' + title + '</b>', toggle(title, 'pref', !!s[key], key)) +
      (desc ? tip(desc) : '') +
      '</div>'
    );
  }
  const steps = [15, 30, 45, 60, 90, 120, 180, 300, 600, 900, 1200, 1800, 2700, 3600];
  const valLabel = (key: string, n: number) =>
    key === 'scanSec'
      ? durations(steps[n])
      : key === 'seconds'
        ? durations(n)
        : n
          ? '隔 ' + n + ' 个交易日'
          : '每天都提醒';
  function range(key: string, title: string, n: number, min: number, max: number, desc = '') {
    return (
      '<div class="sw-slider">' +
      row('<b>' + title + '</b>', '<output class="sw-badge gold">' + valLabel(key, n) + '</output>') +
      `<input type="range" aria-label="${title}" name="${key}" min="${min}" max="${max}" value="${n}">` +
      row('<small>' + valLabel(key, min) + '</small>', '<small>' + valLabel(key, max) + '</small>') +
      (desc ? tip(desc) : '') +
      '</div>'
    );
  }
  function reminders() {
    return (
      box(
        range(
          'scanSec',
          '多久检查一次新信号',
          steps.indexOf(s.scanSec),
          0,
          steps.length - 1,
          '按此间隔重新检查信号。实时价格按「设置」中的频率刷新。',
        ) +
          range(
            'cooldown',
            '同一条信号隔多久再提醒',
            s.cooldown,
            0,
            20,
            '每只股票分别去重。盘中已提醒的信号，收盘仍成立时可再确认一次。',
          ),
      ) +
      box(
        '<b>取数和提醒</b>' +
          setting('intraday', '盘中提醒', '北京时间 09:25–11:30、13:00–15:00 检查，午间休息。') +
          setting('early', '没收盘先提醒', '盘中满足条件时标注「未确认」。关闭后只在收盘时确认。') +
          setting('pre', '盘前提醒', '09:15–09:24 收到当日竞价数据后提醒一次。') +
          setting('close', '收盘确认', '15:00–15:05 检查，18:00 补查，需当日收盘报价。'),
      ) +
      box(
        row('<b>提醒记录</b>', journal.logs.length ? btn('清空', 'clear') : '') +
          (journal.logs.map((l) => '<div class="sw-entry">' + esc(l.text) + tip(l.at) + '</div>').join('') ||
            tip('还没有提醒。可在设置中发送测试气泡。')),
      )
    );
  }
  function settings() {
    return (
      box(
        '<b>行情</b>' +
          line(
            '盘中报价间隔',
            select(
              'quoteSec',
              { '5': '5 秒', '10': '10 秒', '15': '15 秒', '30': '30 秒', '60': '1 分钟' },
              String(s.quoteSec),
              '报价刷新间隔',
            ),
          ) +
          tip('使用腾讯公开行情和前复权日线。缺失、过期或休市的报价不触发盘中信号。') +
          tip('最近取数　' + displayTime(st.last) + '　检查　' + displayTime(st.scan)) +
          btn('刷新行情与日线', 'refresh'),
      ) +
      box(
        '<b>桌宠通知</b>' +
          setting('bubbles', '猫咪头顶气泡', '关闭后仅保留提醒记录。') +
          setting('sound', '提示音', '跟随桌宠音量及静音设置。') +
          range('seconds', '气泡停留时间', s.seconds, 3, 30) +
          btn('发送测试气泡', 'bubble', '', 'primary'),
      ) +
      box(
        setting('firstTab', '右键优先打开股票页') +
          tip(
            '自选、规则和提醒记录保存在本机。查看图表、开启监控、手动刷新或查找代码时会向行情源请求证券数据。',
          ) +
          tip('KuroCat 盯盘版 · 基于开源 v5.2.2 修改，非官方发行。' + warning),
      )
    );
  }
  function header() {
    return (
      row(
        '<b>监控</b>' + toggle('监控', 'enable', s.enabled),
        `<small class="sw-stamp">${s.list.length} 只自选 · ${st.busy ? '同步中…' : st.last ? '取数 ' + displayTime(st.last) : '尚未取数'}</small><button type="button" data-sw="refresh" class="sw-refresh" aria-label="刷新行情" title="立即刷新行情和日线" ${st.busy ? 'disabled' : ''}>${refreshIcon}</button>`,
        'sw-bar',
      ) +
      '<nav>' +
      labels.map((l, i) => btn(l, 'page', String(i), page === i ? 'current' : '')).join('') +
      '</nav>'
    );
  }
  const pages = [overview, watchlist, indicators, rules, reminders, settings];
  const stopWatchDrag = bindWatchOrder(root, scroll, (code, to, keyboard) => {
    const next = moveWatchItem(s.list, code, to);
    if (next === s.list) return;
    error = '';
    s.list = next;
    save();
    paint();
    if (keyboard && !error) {
      const row = Array.from(root.querySelectorAll<HTMLElement>('[data-watch-code]')).find(
        (el) => el.dataset.watchCode === code,
      );
      row?.querySelector<HTMLButtonElement>('[data-watch-grip]')?.focus({ preventScroll: true });
      if (row) {
        const r = row.getBoundingClientRect(), body = scroll.getBoundingClientRect();
        const top = Math.max(body.top, root.querySelector('.sw-top')!.getBoundingClientRect().bottom);
        if (r.top < top) scroll.scrollTop -= top - r.top + 3;
        else if (r.bottom > body.bottom) scroll.scrollTop += r.bottom - body.bottom + 3;
      }
    }
  });
  function paint(top = false) {
    stopWatchDrag();
    const reasonFocus = reasons.beforePaint();
    suggestion.reset();
    const saved = scroll.scrollTop;
    if (!s.list.some((x) => x.code === testCode)) testCode = s.list[0]?.code ?? '';
    const content = chart
      ? row(
          btn('‹ 返回', 'back') + '<strong class="sw-name">' + esc(name(chart.code)) + '</strong>',
          '<small>' + esc(chart.code) + '</small>',
          'sw-chart-title',
        )
      : detail
        ? history(detail)
        : mode.startsWith('test-')
          ? test()
          : mode
            ? editor()
            : pages[page]();
    root.innerHTML =
      '<div class="sw-top">' +
      header() +
      '</div><div class="sw-error" role="status">' +
      esc(error) +
      '</div>' +
      (confirmId
        ? box(
            '<b>' +
              esc(
                confirmId === 'clear'
                  ? '清空全部提醒记录？'
                  : confirmId.startsWith('remove:')
                    ? '移除此自选及其专用规则和提醒？'
                    : '确定删除这个条件？',
              ) +
              '</b>' +
              row(btn('取消', 'cancel'), btn('确认删除', 'confirm', '', 'danger'), 'sw-actions'),
            'sw-confirm',
          )
        : '') +
      content;
    if (chart) {
      root.append(chart.element);
      updateChart();
    }
    scroll.scrollTop = top || error || confirmId ? 0 : saved;
    reasons.afterPaint(reasonFocus);
  }
  function updateView(e: StorageEvent) {
    if (e.key === stateKey) st = getState();
    else if (e.key === barKey) cache = getBars();
    else if (e.key === logKey) journal = getJournal();
    else return;
    memo = {};
    // Never reset an in-progress edit, open selector or slider drag on a quote tick.
    const bar = root.querySelector<HTMLElement>('.sw-top');
    if (chart) {
      if (bar) bar.innerHTML = header();
      if (e.key !== logKey) updateChart();
      if (s.enabled && e.key === stateKey && !st.busy && !st.error) void chart.load();
      return;
    }
    if (
      (page === 0 || mode.startsWith('test-') || (page === 4 && e.key === logKey)) &&
      !confirmId &&
      !root.querySelector('input:focus, select:focus, input:active')
    )
      paint();
    else if (bar) bar.innerHTML = header();
  }
  function reset() {
    chart = undefined;
    detail = mode = editId = error = confirmId = '';
  }
  function add(o: SymbolItem) {
    if (s.list.some((x) => x.code === o.code)) return false;
    if (s.list.length >= 50) {
      error = '最多关注 50 只证券。';
      return false;
    }
    s.list.push(o);
    return true;
  }
  async function search(raw: string) {
    if (pending) return;
    const tokens = [
      ...new Set(
        raw
          .trim()
          .split(/[\s,，、;；]+/)
          .filter(Boolean),
      ),
    ];
    if (!tokens.length || tokens.length > 25) {
      error = '请一次输入 1–25 个代码。';
      paint();
      return;
    }
    const codes = [...new Set(tokens.flatMap(candidates))];
    if (!codes.length) {
      error = '请输入六位证券代码。';
      paint();
      return;
    }
    pending = true;
    notice = '';
    matches = [];
    paint();
    try {
      const results = await fetchQuotes(codes);
      let count = 0,
        duplicates = 0;
      const missing: string[] = [];
      for (const token of tokens) {
        const found = candidates(token)
          .map((x) => results[x])
          .filter(Boolean)
          .map(({ name, code }) => ({ name, code }));
        if (found.length > 1) {
          for (const o of found)
            if (!matches.some((x) => x.code === o.code) && !s.list.some((x) => x.code === o.code))
              matches.push(o);
        } else if (!found.length) missing.push(token);
        else if (add(found[0])) count++;
        else duplicates++;
      }
      notice = [
        '已添加 ' + count + ' 只',
        duplicates ? '跳过 ' + duplicates + ' 只' : '',
        missing.length ? '无报价或无效 ' + missing.join('、') : '',
        matches.length ? '同码，请选择市场' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      draft = missing.join(' ');
      save();
      if (count && !s.enabled) channel.postMessage('refresh');
    } catch {
      error = '行情查询失败，请检查网络后重试。';
    } finally {
      pending = false;
      if (page === 1) paint();
    }
  }
  function saveEdit(form: HTMLFormElement) {
    const f = new FormData(form),
      get = (key: string) => String(f.get(key) ?? '').trim();
    const name = get('name'),
      code = get('scope'),
      id = editId || generateId();
    if (!name) {
      error = '请输入名称。';
      return;
    }
    if (mode === 'rule') {
      if (s.rules.length >= 64 && !editId) {
        error = '信号最多 64 条';
        return;
      }
      const first = get('first'),
        second = get('second');
      const scopes = [
        code,
        ...s.custom.filter((c) => c.id === first || c.id === second).map((c) => c.code),
      ].filter(Boolean);
      if (new Set(scopes).size > 1) {
        error = '各条件须适用于同一只证券。';
        return;
      }
      const item: Rule = {
        id,
        code: scopes[0] ?? '',
        name,
        first,
        second,
        tag: get('tag'),
        on: s.rules.find((r) => r.id === id)?.on ?? true,
        lookback: +get('lookback'),
        hold: +get('hold'),
      };
      if (editId) s.rules = s.rules.map((r) => (r.id === id ? item : r));
      else s.rules.unshift(item);
    } else {
      if (s.custom.length >= 32 && !editId) {
        error = '自定义指标最多 32 条';
        return;
      }
      if (f.has('alert') && s.rules.length >= 64) {
        error = '信号最多 64 条';
        return;
      }
      const item: Custom = {
        id,
        code,
        name,
        metric: get('metric') as Custom['metric'],
        op: get('op') as Custom['op'],
        threshold: +get('threshold'),
      };
      if (editId) {
        if (
          s.custom.find((c) => c.id === id)?.code !== code &&
          s.rules.some((r) => r.first === id || r.second === id)
        ) {
          error = '该指标正在被信号引用，请先删除相应信号再改范围。';
          return;
        }
        s.custom = s.custom.map((c) => (c.id === id ? item : c));
      } else {
        s.custom.push(item);
        s.indicators.push(id);
        if (f.has('alert'))
          s.rules.unshift({
            id: generateId(),
            name,
            first: id,
            second: '',
            lookback: 1,
            hold: 1,
            tag: '关注',
            on: true,
            code,
          });
      }
    }
    reset();
    save();
    paint(true);
  }
  function remove() {
    const [action, id] = confirmId.split(':');
    if (action === 'remove') {
      s.list = s.list.filter((o) => o.code !== id);
      if (!s.list.length) s.enabled = false;
      const ids = s.custom.filter((o) => o.code === id).map((o) => o.id);
      s.custom = s.custom.filter((o) => o.code !== id);
      s.indicators = s.indicators.filter((k) => !ids.includes(k));
      s.rules = s.rules.filter((r) => r.code !== id && !ids.includes(r.first) && !ids.includes(r.second));
    } else if (action === 'delete') s.rules = s.rules.filter((r) => r.id !== id);
    else if (action === 'del-custom') {
      s.custom = s.custom.filter((c) => c.id !== id);
      s.indicators = s.indicators.filter((k) => k !== id);
    } else if (action === 'clear') {
      journal.logs = [];
      channel.postMessage('clear');
    }
    reset();
    save();
  }
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    if (form.id === 'sw-add') {
      if (suggestion.composing()) return;
      draft = String(new FormData(form).get('codes'));
      const codes = codeInput(draft);
      if (codes) void search(codes);
      else if (!suggestion.submit(draft)) {
        error = '请输入中文证券名称（可用一部分），或六位代码。';
        paint();
      }
    } else {
      saveEdit(form);
      root.querySelector('.sw-error')!.textContent = error;
      if (error) scroll.scrollTop = 0;
    }
  });
  root.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.name === 'codes') draft = el.value;
    if (el.type === 'range')
      el.closest('.sw-slider')!.querySelector('output')!.textContent = valLabel(el.name, +el.value);
  });
  root.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.name === 'security') {
      testCode = el.value;
      paint();
      return;
    }
    if (el.name === 'scanSec') s.scanSec = steps[+el.value];
    else if (el.name === 'cooldown' || el.name === 'seconds' || el.name === 'quoteSec')
      s[el.name] = +el.value;
    else return;
    save();
  });
  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-sw]');
    if (!b) return;
    const a = b.dataset.sw!,
      id = b.dataset.id ?? '';
    error = '';
    if (a === 'refresh') {
      void chart?.load(true);
      channel.postMessage('refresh');
      return;
    }
    if (a === 'bubble') {
      channel.postMessage('test');
      return;
    }
    if (a === 'page') {
      reset();
      page = Number(id);
      localStorage.setItem(stockKey, labels[page]);
      paint(true);
      return;
    }
    if (a === 'back') {
      const restore = chart || detail;
      reset();
      paint(true);
      if (restore) scroll.scrollTop = returnScroll;
      return;
    }
    if (a === 'chart') {
      returnScroll = scroll.scrollTop;
      chart = new StockChart(id);
      paint(true);
      void chart.load(true);
      if (
        !st.busy &&
        (!st.quotes[id] ||
          !cache[id] ||
          st.failedBars.includes(id) ||
          (Date.now() - st.last > 60000 && !s.enabled))
      )
        channel.postMessage('refresh');
      return;
    }
    if (a === 'history') {
      returnScroll = scroll.scrollTop;
      detail = id;
      paint(true);
      return;
    }
    if (['test-ind', 'test-rule', 'custom', 'rule'].includes(a)) {
      editId = id;
      mode = a;
      paint(true);
      return;
    }
    if (a === 'remove' || a === 'delete' || a === 'del-custom' || a === 'clear') {
      if (a === 'del-custom' && s.rules.some((r) => r.first === id || r.second === id))
        error = '请先从「信号」删除引用此指标的规则。';
      else confirmId = a === 'clear' ? a : a + ':' + id;
      paint();
      return;
    }
    if (a === 'cancel') {
      confirmId = '';
      paint();
      return;
    }
    if (a === 'confirm') {
      remove();
      paint();
      return;
    }
    if (a === 'enable') {
      if (!s.enabled && !s.list.length) {
        error = '先在「自选」中添加证券。';
        paint();
        return;
      }
      s.enabled = !s.enabled;
    }
    if (a === 'pref') Object.assign(s, { [id]: !s[id as keyof Settings] });
    if (a === 'indicator')
      s.indicators = s.indicators.includes(id) ? s.indicators.filter((v) => v !== id) : [...s.indicators, id];
    if (a === 'choose') {
      const o = matches.find((m) => m.code === id);
      if (o && add(o)) {
        notice = '已添加 ' + o.name;
        matches = matches.filter((m) => m !== o);
        if (!s.enabled) setTimeout(() => channel.postMessage('refresh'), 100);
      }
    }
    if (a === 'rule-on') {
      const r = s.rules.find((o) => o.id === id);
      if (r) r.on = !r.on;
    }
    if (a === 'restore')
      for (const r of defaults().rules) if (!s.rules.some((o) => o.id === r.id)) s.rules.push(r);
    save();
    if (mode && a === 'enable') {
      root.querySelector('.sw-top')!.innerHTML = header();
      return;
    }
    paint();
  });
  window.addEventListener('storage', updateView);
  paint();
}
