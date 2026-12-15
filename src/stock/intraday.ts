export type Minute = {
  time: string;
  slot: number;
  price: number;
  volume: number;
};
export type Session = { date: string; prev: number; digits: number; points: Minute[] };

// Keep both the 11:30 close and the 13:00 opening tick, without plotting a 90-minute gap.
function marketSlot(hhmm: string) {
  if (!/^\d{4}$/.test(hhmm)) return -1;
  const m = Number(hhmm.slice(2));
  if (m >= 60) return -1;
  const time = Number(hhmm.slice(0, 2)) * 60 + m;
  if (time >= 570 && time <= 690) return time - 570;
  if (time >= 780 && time <= 900) return time - 780 + 121;
  return -1;
}

export function parseMinutes(text: string, code: string): Session {
  const source = JSON.parse(text)?.data?.[code];
  const raw = source?.data;
  const stamp = String(raw?.date ?? '');
  const date = stamp.slice(0, 4) + '-' + stamp.slice(4, 6) + '-' + stamp.slice(6);
  if (
    !/^\d{8}$/.test(stamp) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date ||
    !Array.isArray(raw?.data)
  )
    throw Error('无分时数据');
  const rows = new Map<number, { time: string; price: number; total: number }>();
  let digits = 2;
  for (const line of raw.data) {
    if (typeof line !== 'string') continue;
    const [t, p, v] = line.trim().split(/\s+/);
    const slot = marketSlot(t),
      price = Number(p),
      total = Number(v);
    if (slot < 0 || !Number.isFinite(price) || price <= 0 || !Number.isFinite(total) || total < 0) continue;
    if ((p.split('.')[1]?.length ?? 0) >= 3) digits = 3;
    rows.set(slot, { time: t.slice(0, 2) + ':' + t.slice(2), price, total });
  }
  const points: Minute[] = [];
  let last = 0;
  for (const [slot, { time, price, total }] of [...rows].sort(([a], [b]) => a - b)) {
    // The feed reports cumulative volume. Leave gaps unknown instead of displaying a multi-minute spike.
    const contiguous = slot === (points.at(-1)?.slot ?? -1) + 1;
    points.push({ slot, time, price, volume: contiguous && total >= last ? total - last : NaN });
    last = total;
  }
  if (!points.length) throw Error('无有效分时点');
  const q = source.qt?.[code];
  const prev = Number(q?.[4]);
  const aligned = !q?.[30] || String(q[30]).startsWith(stamp);
  return { date, prev: aligned && Number.isFinite(prev) && prev > 0 ? prev : NaN, digits, points };
}
