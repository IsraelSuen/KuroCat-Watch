export function moveWatchItem<T extends { code: string }>(items: T[], code: string, to: number): T[] {
  const from = items.findIndex((item) => item.code === code);
  if (from < 0 || !Number.isInteger(to)) return items;
  to = Math.max(0, Math.min(items.length - 1, to));
  if (from === to) return items;
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

type Drag = {
  pointer: number;
  handle: HTMLButtonElement;
  list: HTMLElement;
  row: HTMLElement;
  others: HTMLElement[];
  index: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moving: boolean;
  marker?: HTMLElement;
};

const handleSelector = 'button[data-watch-grip]';
const rowSelector = '[data-watch-code]';

export function bindWatchOrder(
  root: HTMLElement,
  scroll: HTMLElement,
  move: (code: string, to: number, keyboard: boolean) => void,
) {
  let drag: Drag | undefined;
  let frame = 0;
  let suppressClickUntil = 0;

  function stop() {
    const d = drag;
    if (!d) return;
    drag = undefined;
    cancelAnimationFrame(frame);
    d.row.classList.remove('sw-watch-moving');
    d.marker?.removeAttribute('data-watch-drop');
    if (d.moving) suppressClickUntil = performance.now() + 350;
    if (d.handle.hasPointerCapture(d.pointer)) d.handle.releasePointerCapture(d.pointer);
  }
  function visibleBounds() {
    const body = scroll.getBoundingClientRect();
    const header = root.querySelector('.sw-top')?.getBoundingClientRect();
    return { top: Math.max(body.top, header?.bottom ?? body.top), bottom: body.bottom };
  }
  function preview(d: Drag) {
    const bounds = d.list.getBoundingClientRect();
    const visible = visibleBounds();
    let to = -1;
    if (
      bounds.width > 0 && d.x >= bounds.left - 14 && d.x <= bounds.right + 14 &&
      d.y >= Math.max(visible.top, bounds.top - 12) && d.y <= Math.min(visible.bottom, bounds.bottom + 12)
    ) {
      const next = d.others.findIndex((row) => {
        const r = row.getBoundingClientRect();
        return d.y < r.top + r.height / 2;
      });
      to = next < 0 ? d.others.length : next;
    }
    const marker = to >= 0 && to !== d.index ? d.others[to] ?? d.others.at(-1) : undefined;
    if (marker !== d.marker) {
      d.marker?.removeAttribute('data-watch-drop');
      d.marker = marker;
    }
    marker?.setAttribute('data-watch-drop', to === d.others.length ? 'after' : 'before');
    return to;
  }
  function autoScroll() {
    const d = drag;
    if (!d?.moving) return;
    const list = d.list.getBoundingClientRect();
    if (!list.width) return stop();
    const { top, bottom } = visibleBounds();
    const edge = Math.min(34, (bottom - top) / 3);
    if (edge > 0 && d.x >= list.left - 14 && d.x <= list.right + 14 && d.y >= top && d.y <= bottom) {
      const dy =
        d.y < top + edge && list.top < top ? -(top + edge - d.y)
        : d.y > bottom - edge && list.bottom > bottom ? d.y - (bottom - edge)
        : 0;
      if (dy) scroll.scrollTop += Math.sign(dy) * Math.ceil(Math.abs(dy) / 3);
    }
    frame = requestAnimationFrame(autoScroll);
  }

  root.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    suppressClickUntil = 0;
    const handle = (e.target as Element).closest<HTMLButtonElement>(handleSelector);
    const row = handle?.closest<HTMLElement>(rowSelector);
    const list = row?.closest<HTMLElement>('[data-watch-list]');
    if (!handle || !row || !list || drag) return;
    const rows = Array.from(list.querySelectorAll<HTMLElement>(rowSelector));
    if (rows.length < 2) return;
    handle.setPointerCapture(e.pointerId);
    drag = {
      pointer: e.pointerId, handle, row, list, index: rows.indexOf(row),
      others: rows.filter((item) => item !== row),
      startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moving: false,
    };
  });
  root.addEventListener('pointermove', (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.pointer) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.moving) {
      if (Math.abs(d.y - d.startY) < 5 && Math.abs(d.x - d.startX) < 5) return;
      d.moving = true;
      d.row.classList.add('sw-watch-moving');
      frame = requestAnimationFrame(autoScroll);
    }
    preview(d);
  });
  scroll.addEventListener('scroll', () => {
    if (drag?.moving) preview(drag);
  }, { passive: true });
  root.addEventListener('pointerup', (e) => {
    const d = drag;
    if (!d || e.pointerId !== d.pointer) return;
    d.x = e.clientX;
    d.y = e.clientY;
    const to = d.moving ? preview(d) : -1;
    stop();
    if (to >= 0 && to !== d.index) move(d.row.dataset.watchCode!, to, false);
  });
  const interrupt = (event: PointerEvent) => {
    if (drag?.pointer === event.pointerId) stop();
  };
  root.addEventListener('pointercancel', interrupt);
  root.addEventListener('lostpointercapture', interrupt);
  window.addEventListener('blur', stop);
  root.addEventListener('click', (e) => {
    if (e.detail > 0 && performance.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drag) {
      e.preventDefault();
      e.stopImmediatePropagation();
      stop();
    }
  }, true);
  root.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || drag) return;
    const handle = (e.target as Element).closest<HTMLButtonElement>(handleSelector);
    const row = handle?.closest<HTMLElement>(rowSelector);
    if (!row || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const rows = Array.from(row.parentElement!.querySelectorAll(rowSelector));
    const from = rows.indexOf(row);
    const to = from + (e.key === 'ArrowUp' ? -1 : 1);
    e.preventDefault();
    if (to >= 0 && to < rows.length) move(row.dataset.watchCode!, to, true);
  });
  return stop;
}
