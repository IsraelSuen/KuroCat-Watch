import { fmt, signed, type Point } from './core.ts';
import type { Session } from './intraday.ts';

const up = '#ff827d',
  down = '#55dbb0',
  muted = '#9faabb',
  blue = '#6cbcff';
const ink = (v: number) => (v > 0 ? up : v < 0 ? down : muted);
const width = 264,
  height = 189,
  left = 42,
  top = 8,
  bottom = 126,
  volumeTop = 137,
  volumeBottom = 169;
const n = (x: number) => Number(x.toFixed(2));
const label = (x: number, y: number, value: string, align = 'middle', fill = muted) =>
  `<text x="${n(x)}" y="${n(y)}" text-anchor="${align}" fill="${fill}" font-size="9.5">${value}</text>`;
const line = (x: number, y: number, x2: number, y2: number, stroke = '#ffffff16', dash = '') =>
  `<line x1="${n(x)}" x2="${n(x2)}" y1="${n(y)}" y2="${n(y2)}" stroke="${stroke}" stroke-width=".8" ${dash && `stroke-dasharray="${dash}"`}/>`;
const path = (points: string[], stroke: string, size = 1.25) =>
  `<path d="M${points.join(' L')}" fill="none" stroke="${stroke}" stroke-width="${size}" stroke-linejoin="round" stroke-linecap="round"/>`;

export type Sample = {
  x: number;
  y: number;
  key: string;
  price: number;
  volume: number;
  delta: number;
  bar?: Point;
};
export type Plot = { svg: string; samples: Sample[]; digits: number };

function axes(right: number, low: number, high: number, digits: number, prev = NaN) {
  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const y = top + ((bottom - top) * i) / 4,
      price = high - ((high - low) * i) / 4;
    const base = i === 2 && Number.isFinite(prev);
    const tone = base ? muted : ink(price - prev);
    grid += line(left, y, right, y, base ? '#96a2b7' : '#ffffff17', base ? '3 3' : '');
    grid += label(left - 4, y + 3, fmt(price, digits), 'end', tone);
    if (Number.isFinite(prev))
      grid += label(width, y + 3, (base ? '0.00' : signed(100 * (price / prev - 1))) + '%', 'end', tone);
  }
  for (let i = 0; i <= 4; i++) {
    const x = left + ((right - left) * i) / 4;
    grid += line(x, top, x, volumeBottom, '#ffffff0e');
  }
  return (
    grid + line(left, volumeBottom, right, volumeBottom) + label(left - 4, volumeTop + 10, '成交量', 'end')
  );
}

function frame(
  data: string,
  samples: Sample[],
  digits: number,
  step: number,
  dates: string[],
  right: number,
): Plot {
  const max = Math.max(1, ...samples.map((s) => (Number.isFinite(s.volume) ? s.volume : 0)));
  const bars = samples
    .map((s) => {
      if (!(s.volume > 0)) return '';
      const h = Math.max(0.65, ((volumeBottom - volumeTop) * s.volume) / max);
      const w = Math.max(0.6, step * 0.69);
      return `<rect x="${n(s.x - w / 2)}" y="${n(volumeBottom - h)}" width="${n(w)}" height="${n(h)}" fill="${ink(s.delta)}" opacity=".78"/>`;
    })
    .join('');
  const axis =
    label(left, 184, dates[0], 'start') +
    label((left + right) / 2, 184, dates[1]) +
    label(right, 184, dates[2], 'end');
  const svg = `<svg viewBox="0 0 ${width} ${height}" class="sw-plot" aria-hidden="true">
    ${data}${bars}${axis}
    <g class="sw-cursor" visibility="hidden" stroke="#e0e6ef" stroke-width=".8" stroke-dasharray="2.5 2.5">
      <line y1="${top}" y2="${volumeBottom}"/><line x1="${left}" x2="${right}"/>
      <circle r="3" stroke-dasharray="none" stroke-width="1.5" fill="#141b24"/>
    </g></svg>`;
  return { svg, samples, digits };
}

export function minutePlot(session: Session, prev: number): Plot {
  const { points, digits } = session;
  const prices = points.map((p) => p.price);
  const pivot = Number.isFinite(prev) ? prev : (Math.max(...prices) + Math.min(...prices)) / 2;
  const spread = Math.max(2 * 10 ** -digits, ...prices.map((p) => Math.abs(p - pivot) * 1.06));
  const right = Number.isFinite(prev) ? 226 : 261,
    step = (right - left) / 241;
  const y = (price: number) => top + ((bottom - top) * (pivot + spread - price)) / (spread * 2);
  const samples = points.map(({ slot, time, price, volume }, i) => ({
    key: time,
    price,
    volume,
    delta: price - (points[i - 1]?.price ?? prev),
    x: left + step * slot,
    y: y(price),
  }));
  let svg = axes(right, pivot - spread, pivot + spread, digits, prev);
  const lastPoint = samples.at(-1)!;
  svg +=
    '<defs><linearGradient id="sw-shade" x2="0" y2="1"><stop stop-color="#54a8ff" stop-opacity=".29"/><stop offset="1" stop-color="#54a8ff" stop-opacity=".01"/></linearGradient></defs>';
  // Keep missing periods blank. A partial session always occupies its real time range.
  let start = 0;
  for (let i = 0; i < points.length; i++) {
    if (points[i + 1]?.slot === points[i].slot + 1) continue;
    const chunk = samples.slice(start, i + 1);
    const xy = chunk.map((s) => n(s.x) + ',' + n(s.y));
    svg += `<path fill="url(#sw-shade)" d="M${xy.join(' L')} V${bottom} H${n(chunk[0].x)} Z"/>`;
    svg +=
      chunk.length > 1
        ? path(xy, blue, 1.2)
        : `<circle cx="${n(chunk[0].x)}" cy="${n(chunk[0].y)}" r="1.5" fill="${blue}"/>`;
    start = i + 1;
  }
  svg += `<circle cx="${n(lastPoint.x)}" cy="${n(lastPoint.y)}" r="2.2" fill="${blue}" stroke="#d1eaff" stroke-width=".8"/>`;
  return frame(svg, samples, digits, step, ['09:30', '11:30 / 13:00', '15:00'], right);
}

export const averages = { ma20: '#ffd16e', ma60: '#c59aff' };
export type Average = keyof typeof averages;
export const keys = Object.keys(averages) as Average[];

export function dailyPlot(
  series: Point[],
  count: number,
  digits: number,
  visible: Record<Average, boolean>,
): Plot {
  // Slice only after computing on the entire series, including the warm-up window for MA60.
  const bars = series.slice(-count),
    right = 262,
    step = (right - left) / Math.max(10, bars.length);
  const levels = bars.flatMap((p) => [
    p.low,
    p.high,
    ...keys.filter((k) => visible[k] && Number.isFinite(p[k])).map((k) => p[k]),
  ]);
  const min = Math.min(...levels),
    max = Math.max(...levels);
  const margin = Math.max(2 * 10 ** -digits, (max - min) * 0.05);
  const y = (v: number) => top + ((bottom - top) * (max + margin - v)) / (max - min + margin * 2);
  const samples = bars.map((bar, i) => ({
    x: right - (bars.length - i - 0.5) * step,
    y: y(bar.close),
    bar,
    key: bar.date,
    volume: bar.vol,
    price: bar.close,
    delta: bar.close - bar.open,
  }));
  let svg = axes(right, min - margin, max + margin, digits);
  const w = step * 0.68;
  svg += '<g class="sw-candles">';
  for (const s of samples) {
    const { bar, x, delta } = s;
    const first = y(bar.open),
      last = y(bar.close),
      tone = ink(delta);
    svg += line(x, y(bar.high), x, y(bar.low), tone);
    svg += `<rect x="${n(x - w / 2)}" y="${n(Math.min(first, last))}" width="${n(w)}" height="${n(Math.max(0.8, Math.abs(first - last)))}" fill="${delta > 0 && w > 2 ? '#1c1f25' : tone}" stroke="${tone}" stroke-width=".75"/>`;
  }
  svg += '</g>';
  for (const k of keys) {
    if (!visible[k]) continue;
    const seq = samples.filter((s) => Number.isFinite(s.bar[k]));
    if (!seq.length) continue;
    const last = seq.at(-1)!;
    svg +=
      `<g class="sw-${k}">` +
      path(
        seq.map((s) => n(s.x) + ',' + n(y(s.bar[k]))),
        averages[k],
      ) +
      `<circle cx="${n(last.x)}" cy="${n(y(last.bar[k]))}" r="1.6" fill="${averages[k]}"/></g>`;
  }
  const dates = [
    bars.length >= 10 ? bars[0].date.slice(5) : '',
    bars.length >= 10 ? bars[Math.floor(bars.length / 2)].date.slice(5) : '',
    bars.at(-1)!.date.slice(5),
  ];
  return frame(svg, samples, digits, step, dates, right);
}

export function nearest(plot: Plot, ratio: number) {
  const x = width * ratio;
  return plot.samples.reduce((best, sample) =>
    Math.abs(x - sample.x) < Math.abs(x - best.x) ? sample : best,
  );
}
