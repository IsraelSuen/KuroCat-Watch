import './chart.css';
import { fmt, signed, type Point, type Quote } from './core.ts';
import { fetchMinutes } from './store.ts';
import type { Session } from './intraday.ts';
import { averages, keys, dailyPlot, minutePlot, nearest, type Plot, type Average } from './plot.ts';

const tone = (v: number) => (v > 0 ? 'red' : v < 0 ? 'green' : '');
const volume = (v: number) =>
  !Number.isFinite(v)
    ? '—'
    : v >= 1e8
      ? fmt(v / 1e8) + ' 亿手'
      : v >= 1e4
        ? fmt(v / 1e4) + ' 万手'
        : fmt(v, 0) + ' 手';
const option = (id: string, text: string, active: boolean) =>
  `<button type="button" data-chart="${id}" aria-pressed="${active}">${text}</button>`;

// Each opened security owns its requests and DOM. Replies for a previous card
// cannot overwrite the current chart or the quote/alert cache in the pet window.
export class StockChart {
  readonly element = document.createElement('div');
  readonly code: string;
  private daily = false;
  private count = 60;
  private enabled: Record<Average, boolean> = { ma20: true, ma60: true };
  private session?: Session;
  private busy = false;
  private failed = false;
  private lastRequest = 0;
  private series: Point[] = [];
  private quote?: Quote;
  private waiting = false;
  private warning = '';
  private plot?: Plot;
  private cursor = '';
  private locked = false;

  constructor(code: string) {
    this.code = code;
    const el = this.element;
    el.className = 'sw-chart';
    el.addEventListener('click', (e) => {
      const target = e.target as Element;
      const id = target.closest<HTMLButtonElement>('button[data-chart]')?.dataset.chart;
      if (!id) {
        if (!target.closest('.sw-stage') || !this.plot) return;
        this.locked = !this.locked;
        this.point(e);
        return;
      }
      if (id === 'retry') {
        void this.load(true);
        return;
      }
      if (id === 'ma20' || id === 'ma60') {
        this.enabled[id] = !this.enabled[id];
      } else {
        this.unlock();
        if (id === 'daily' || id === 'minute') this.daily = id === 'daily';
        else this.count = Number(id);
      }
      this.draw();
      if (id === 'minute') void this.load();
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.locked && (e.target as Element).closest('.sw-stage')) this.point(e);
    });
    el.addEventListener('pointerout', (e) => {
      const stage = (e.target as Element).closest('.sw-stage');
      if (stage && !this.locked && !stage.contains(e.relatedTarget as Node | null)) {
        this.cursor = '';
        this.readout();
      }
    });
    el.addEventListener('keydown', (e) => {
      if (!this.plot || !(e.target as Element).matches('.sw-stage')) return;
      if (e.key === 'Escape') {
        this.unlock();
        this.readout();
        return;
      }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const samples = this.plot.samples,
        ix = samples.findIndex((p) => p.key === this.cursor);
      const index = (ix < 0 ? samples.length - 1 : ix) + (e.key === 'ArrowLeft' ? -1 : 1);
      this.cursor = samples[Math.max(0, Math.min(index, samples.length - 1))].key;
      this.locked = true;
      this.readout();
    });
  }

  private unlock() {
    this.cursor = '';
    this.locked = false;
  }

  private point(e: MouseEvent) {
    if (!this.plot) return;
    const rect = this.element.querySelector('.sw-plot')!.getBoundingClientRect();
    this.cursor = nearest(this.plot, (e.clientX - rect.left) / rect.width).key;
    this.readout();
  }

  update(series: Point[], quote: Quote | undefined, waiting: boolean, warning: string) {
    this.series = series;
    this.quote = quote;
    this.waiting = waiting;
    this.warning = warning;
    this.draw();
  }

  async load(force = false) {
    if (this.daily || this.busy || !this.element.isConnected) return;
    if (
      !force &&
      (Date.now() - this.lastRequest < 15000 || !this.element.getClientRects().length || document.hidden)
    )
      return;
    this.busy = true;
    this.lastRequest = Date.now();
    this.draw();
    try {
      const fresh = await fetchMinutes(this.code);
      if (this.session && fresh.date < this.session.date) throw Error('过期分时');
      if (this.session?.date !== fresh.date && !this.daily) this.unlock();
      this.session = fresh;
      this.failed = false;
    } catch {
      this.failed = true;
    } finally {
      this.busy = false;
      if (this.element.isConnected && !this.daily) this.draw();
    }
  }

  private previousClose() {
    const d = this.session;
    if (d && Number.isFinite(d.prev)) return d.prev;
    return d && this.quote?.date === d.date ? this.quote.prev : NaN;
  }

  private draw() {
    const el = this.element;
    const { series, daily, session, quote: q } = this;
    const last = series.at(-1);
    const pending = daily ? this.waiting : this.busy;
    const focused = el.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    this.plot = daily
      ? last
        ? dailyPlot(series, this.count, q?.digits ?? session?.digits ?? 2, this.enabled)
        : undefined
      : session
        ? minutePlot(session, this.previousClose())
        : undefined;
    const tabs = option('minute', '分时', !daily) + option('daily', '日 K', daily);
    const spans = [30, 60, 100].map((i) => option(String(i), i + ' 日', i === this.count)).join('');
    const date = daily ? last?.date : session?.date;
    const stamp = !daily && session ? session.points.at(-1)!.time : '';
    const timeLabel = date ? `${date} ${stamp}` : '';
    const controls = `<div class="sw-row"><div class="sw-choice">${tabs}</div>${daily ? `<div class="sw-range">${spans}</div>` : `<small>${timeLabel}</small>`}</div>`;
    const avg = keys
      .map(
        (
          k,
        ) => `<button type="button" class="sw-average" data-chart="${k}" aria-pressed="${this.enabled[k]}" style="--ink:${averages[k]}">
      ${k.toUpperCase()} <b></b></button>`,
      )
      .join('');
    let note = '';
    if (!daily && this.failed)
      note = session ? '分时更新失败，保留上次数据' : '暂时没有分时数据，可切换到日 K';
    else if (!daily && date && ((q?.date && q.date !== date) || (last && last.date !== date)))
      note = '分时与日线日期不同，请按各自日期查看';
    else if (this.warning) note = this.warning;
    else if (daily && last && series.length < 60)
      note = `仅有 ${series.length} 根日 K，满 20 / 60 根后显示对应均线`;
    const info = note
      ? `<div class="sw-chart-note">${note}${!daily && this.failed ? '<button type="button" data-chart="retry">重试</button>' : ''}</div>`
      : '';
    const plot = this.plot
      ? `<div class="sw-stage" role="group" tabindex="0" aria-label="${daily ? '日 K' : '分时'}图，可用左右键查看数据">${this.plot.svg}</div>
      <div class="sw-readout"></div>`
      : `<div class="sw-chart-empty">${pending ? '正在获取行情…' : daily ? '暂无日线，请点击顶部刷新' : '暂无可用分时'}</div>`;
    el.innerHTML =
      controls +
      `<section class="menu-card sw-graph">
      ${daily ? `<div class="sw-row sw-averages">${avg}</div>` : ''}
      ${plot}</section>${info}
      ${
        !daily && last
          ? `<div class="sw-row sw-day-values"><small>${last.date.slice(5)} 日线</small>
        ${keys.map((k) => `<span style="color:${averages[k]}">${k.toUpperCase()} <b>${fmt(last[k], q?.digits ?? 2)}</b></span>`).join('')}</div>`
          : ''
      }
      <p class="sw-note sw-chart-help"></p>`;
    this.readout();
    if (focused) {
      const id = focused.dataset.chart;
      const item = id
        ? el.querySelector<HTMLElement>(`[data-chart="${id}"]`)
        : el.querySelector<HTMLElement>('.sw-stage');
      item?.focus({ preventScroll: true });
    }
  }

  private readout() {
    const plot = this.plot;
    if (!plot) return;
    const el = this.element;
    const selected = plot.samples.find((p) => p.key === this.cursor);
    if (!selected) this.unlock();
    const p = selected ?? plot.samples.at(-1)!;
    const { bar } = p;
    const cursor = el.querySelector('.sw-cursor')!;
    cursor.setAttribute('visibility', selected ? 'visible' : 'hidden');
    if (selected) {
      cursor.children[0].setAttribute('transform', `translate(${p.x} 0)`);
      cursor.children[1].setAttribute('transform', `translate(0 ${p.y})`);
      cursor.children[2].setAttribute('transform', `translate(${p.x} ${p.y})`);
    }
    const f = (v: number) => fmt(v, plot.digits);
    const rate = bar ? bar.pct : (p.price / this.previousClose() - 1) * 100;
    const prev = this.previousClose();
    const pct = Number.isFinite(rate) ? signed(rate) + '%' : '—';
    const primary = `<div class="sw-row"><b>${p.key}</b><b class="${tone(rate)}">${bar ? '收 ' : ''}${f(p.price)}　${pct}</b><span>${bar ? '' : '分时量 '}${volume(p.volume)}</span></div>`;
    el.querySelector('.sw-readout')!.innerHTML =
      primary +
      (bar
        ? `<div class="sw-row"><span>开 ${f(bar.open)}</span><span>高 ${f(bar.high)}</span><span>低 ${f(bar.low)}</span></div>`
        : `<div class="sw-row"><span>昨收 ${f(prev)}</span><span>涨跌 ${Number.isFinite(prev) ? signed(p.price - prev, plot.digits) : '—'}</span></div>`);
    if (bar)
      for (const key of keys) {
        const b = el.querySelector(`[data-chart="${key}"] b`)!;
        b.textContent = f(bar[key]);
      }
    el.querySelector('.sw-chart-help')!.textContent = this.locked
      ? '已锁定 · ← → 逐点查看，点击图表解除'
      : this.daily
        ? '悬停查看，点击锁定 · 点均线名称可隐藏或显示'
        : '悬停查看，点击锁定 · 日 K 可查看均线走势';
  }
}
