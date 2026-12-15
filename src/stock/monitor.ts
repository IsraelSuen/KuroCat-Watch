import {
  market,
  compute,
  cnClock,
  mergedBars,
  isFresh,
  canSend,
  type Clock,
  type Settings,
  type Quote,
} from './core.ts';
import {
  getState,
  getBars,
  getJournal,
  preferences,
  prefKey,
  stateKey,
  barKey,
  logKey,
  fetchBars,
  fetchQuotes,
  codesFor,
  type Alert,
  type Journal,
  type Cache,
} from './store.ts';

export function evaluate(
  s: Settings,
  quotes: Record<string, Quote>,
  cache: Cache,
  j: Journal,
  c: Clock,
): Alert[] {
  const alerts: Alert[] = [];
  const push = (code: string, text: string, kind: string) =>
    alerts.push({ code, text, kind, at: c.date + ' ' + c.time });
  if (!s.enabled || !s.list.length || !c.workday) return alerts;
  if (
    c.pre &&
    s.pre &&
    j.pre !== c.date &&
    Object.values(quotes).some((q) => q.date === c.date && q.time >= '09:15:00')
  ) {
    push('', '盘前 · 正在关注 ' + s.list.length + ' 只自选', 'pre');
    j.pre = c.date;
  }
  const isClose = c.close && s.close;
  if (!isClose && !(c.live && s.intraday && s.early)) return alerts;
  if (!isFresh(quotes[market], c)) return alerts;
  const days = mergedBars(cache[market]?.bars ?? [], quotes[market]);
  const phase = isClose ? 'close' : 'live';
  for (const { code } of s.list) {
    const q = quotes[code],
      entry = cache[code];
    if (!isFresh(q, c) || !entry || entry.date !== q.date) continue;
    const bars = mergedBars(entry.bars, q);
    const p = compute(bars, code, s, q).at(-1);
    if (!p || p.date !== q.date) continue;
    for (const r of s.rules) {
      if (!r.on || !p.matches.includes(r.id)) continue;
      const key = code + '/' + r.id;
      if (!canSend(j.sent[key], phase, c.date, days, s.cooldown)) continue;
      j.sent[key] = { date: c.date, phase };
      push(code, q.name + ' · ' + r.name + '（' + (isClose ? '收盘确认' : '盘中未确认') + '）', phase);
    }
  }
  return alerts;
}

// The pet is the sole polling owner. The settings webview is destroyed when
// closed. All persistent data can be re-read after a new webview is created.
export function startMonitor(show: (lines: string[], s: Settings, test?: boolean) => void) {
  const channel = new BroadcastChannel('kurocat-stock-v1');
  let prefs = preferences(),
    state = getState(),
    cache = getBars(),
    journal = getJournal();
  let running = false,
    queued = false,
    forceHistory = false,
    nextPoll = 0,
    nextScan = 0;
  let failedUntil = 0,
    lastPhase = '',
    errors = 0;
  state.busy = false;
  const persist = (key: string, v: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      state.error = '本地空间不足，无法保存盯盘记录';
    }
  };
  const publish = () => persist(stateKey, state);
  publish();
  function record(alerts: Alert[]) {
    if (!alerts.length) return;
    journal.logs = [...alerts, ...journal.logs].slice(0, 200);
    persist(logKey, journal);
    show(
      alerts.map((a) => a.text),
      prefs,
    );
  }
  function schedule(manual = false, daily = false) {
    if (running) {
      if (manual) {
        queued = true;
        forceHistory ||= daily;
      }
      return;
    }
    const now = Date.now(),
      c = cnClock(now);
    const slot =
      c.pre && prefs.pre
        ? 'pre'
        : c.live && prefs.intraday
          ? 'live'
          : c.close && prefs.close && c.minute <= 905
            ? 'close'
            : c.close && prefs.close && c.minute >= 1080 && c.minute < 1085
              ? 'evening'
              : 'idle';
    if (slot !== lastPhase) {
      lastPhase = slot;
      nextPoll = 0;
      nextScan = 0;
    }
    if (!manual && (!prefs.enabled || slot === 'idle' || now < nextPoll)) return;
    if (!prefs.list.length) return;
    running = true;
    void poll(daily).finally(() => {
      running = false;
      if (queued) {
        const force = forceHistory;
        queued = false;
        forceHistory = false;
        schedule(true, force);
      }
    });
  }
  async function poll(daily: boolean) {
    const codes = codesFor(prefs);
    const keep = new Set(codes);
    if (daily || !state.last) {
      state.busy = true;
      publish();
    }
    try {
      const fresh = await fetchQuotes(codes);
      if (!Object.keys(fresh).length) throw Error('未收到有效行情');
      if (codes.join() !== codesFor(prefs).join()) return;
      state.last = Date.now();
      state.missing = codes.filter((code) => !fresh[code]);
      state.error = '';
      errors = 0;
      state.quotes = Object.fromEntries(
        codes.filter((x) => fresh[x] || state.quotes[x]).map((x) => [x, fresh[x] ?? state.quotes[x]]),
      );
      const needed = codes.filter(
        (x) => fresh[x] && (daily || state.failedBars.includes(x) || cache[x]?.date !== fresh[x].date),
      );
      const keys = Object.keys(cache).filter((k) => !keep.has(k));
      keys.forEach((k) => delete cache[k]);
      if (needed.length && (daily || Date.now() >= failedUntil)) {
        state.busy = true;
        publish();
        const failed: string[] = [];
        // Limit simultaneous HTTP connections, including after sleep/resume.
        const worker = async () => {
          while (needed.length) {
            const code = needed.shift()!;
            try {
              const bars = await fetchBars(code);
              if (bars.at(-1)!.date > fresh[code].date) throw Error('行情与日线日期不符');
              cache[code] = { bars, date: fresh[code].date };
            } catch {
              failed.push(code);
            }
          }
        };
        await Promise.all([worker(), worker(), worker()]);
        failedUntil = failed.length ? Date.now() + 60000 : 0;
        state.failedBars = failed;
        persist(barKey, cache);
      } else if (keys.length) persist(barKey, cache);
      if (codes.join() !== codesFor(prefs).join()) return;
      if (prefs.enabled && (daily || Date.now() >= nextScan)) {
        const current = cnClock();
        const usable = { ...fresh };
        state.failedBars.forEach((code) => delete usable[code]);
        const alerts = evaluate(prefs, usable, cache, journal, current);
        state.scan = Date.now();
        nextScan = state.scan + prefs.scanSec * 1000;
        record(alerts);
      }
    } catch (e) {
      errors++;
      state.error = '行情暂不可用 · ' + String(e instanceof Error ? e.message : e).slice(0, 54);
    } finally {
      state.busy = false;
      publish();
      const ms = Date.now();
      const dormant = lastPhase === 'live' && state.quotes[market]?.date !== cnClock().date;
      const base = dormant ? 120 : lastPhase === 'live' ? prefs.quoteSec : lastPhase === 'pre' ? 30 : 60;
      nextPoll = errors
        ? ms + Math.min(60000, 5000 * 2 ** Math.min(4, errors))
        : Math.min(
            ms + base * 1000,
            !dormant && lastPhase === 'live' && nextScan > ms ? nextScan : Infinity,
          );
    }
  }
  function sync() {
    const prev = prefs;
    prefs = preferences();
    const changed = prev.list.map((x) => x.code).join() !== prefs.list.map((x) => x.code).join();
    if (changed || prev.rules.length !== prefs.rules.length) {
      const valid = new Set(prefs.list.flatMap((x) => prefs.rules.map((r) => x.code + '/' + r.id)));
      Object.keys(journal.sent).forEach((k) => {
        if (!valid.has(k)) delete journal.sent[k];
      });
      journal.logs = journal.logs.filter((l) => !l.code || prefs.list.some((x) => x.code === l.code));
      persist(logKey, journal);
    }
    if (changed) nextScan = 0;
    if (prev.enabled !== prefs.enabled) {
      show([prefs.enabled ? '监控已开启' : '监控已暂停'], prefs);
      nextScan = 0;
      if (prefs.enabled) schedule(true);
    } else if (prefs.enabled && changed) schedule(true);
    if (
      JSON.stringify(prev.rules) !== JSON.stringify(prefs.rules) ||
      JSON.stringify(prev.custom) !== JSON.stringify(prefs.custom)
    )
      nextScan = 0;
    if (!prefs.list.length) {
      cache = {};
      state.quotes = {};
      state.last = 0;
      state.scan = 0;
      state.missing = [];
      state.failedBars = [];
      state.error = '';
      persist(barKey, cache);
      publish();
    } else if (changed && !prefs.enabled) {
      const keep = new Set(codesFor(prefs));
      for (const code of Object.keys(cache)) if (!keep.has(code)) delete cache[code];
      for (const code of Object.keys(state.quotes)) if (!keep.has(code)) delete state.quotes[code];
      persist(barKey, cache);
      publish();
    }
    if (prev.scanSec !== prefs.scanSec || prev.quoteSec !== prefs.quoteSec) {
      nextScan = 0;
      nextPoll = 0;
    }
  }
  window.addEventListener('storage', (e) => {
    if (e.key === prefKey) sync();
  });
  channel.onmessage = (ev) => {
    if (ev.data === 'test') show(['测试提醒 · 长江电力', '放量突破（示例）'], preferences(), true);
    if (ev.data === 'refresh') schedule(true, true);
    if (ev.data === 'clear') {
      journal.logs = [];
      persist(logKey, journal);
    }
  };
  window.setInterval(() => schedule(), 1000);
  window.addEventListener('online', () => {
    if (prefs.enabled) schedule(true);
  });
  if (prefs.enabled) schedule(true);
}
