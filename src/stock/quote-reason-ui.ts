const selector = 'button[data-quote-reason]';

export function bindQuoteReason(root: HTMLElement, body: HTMLElement) {
  const popup = document.createElement('div');
  popup.id = 'sw-quote-reason-popup';
  popup.className = 'sw-reason-popup';
  popup.hidden = true;
  popup.setAttribute('role', 'tooltip');
  document.body.append(popup);
  let anchor: HTMLButtonElement | undefined;
  let lastPoint: { x: number; y: number } | undefined;
  let leave = 0;
  const get = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLButtonElement>(selector) : null;

  function close() {
    window.clearTimeout(leave);
    anchor?.removeAttribute('aria-describedby');
    popup.hidden = true;
    anchor = undefined;
  }
  function place() {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const visible = body.getBoundingClientRect();
    const header = root.querySelector('.sw-top')?.getBoundingClientRect();
    const pad = 8, width = document.documentElement.clientWidth, height = document.documentElement.clientHeight;
    if (!r.width || r.bottom <= (header?.bottom ?? visible.top) || r.top >= visible.bottom) return close();
    popup.style.maxWidth = Math.min(292, width - pad * 2) + 'px';
    popup.style.maxHeight = height - pad * 2 + 'px';
    const { width: w, height: h } = popup.getBoundingClientRect();
    const left = Math.max(pad, Math.min(r.right - w, width - w - pad));
    const below = r.bottom + 6, above = r.top - 6 - h;
    popup.style.left = left + 'px';
    popup.style.top = Math.max(pad, Math.min(below + h <= height - pad ? below : above >= pad ? above : below, height - h - pad)) + 'px';
  }
  function show(button: HTMLButtonElement) {
    if (anchor !== button) { close(); anchor = button; }
    const title = document.createElement('strong');
    title.textContent = (button.dataset.reasonName ?? '') + ' · ' + button.textContent;
    const lines = (button.dataset.reasonLines ?? '').split('\n').filter(Boolean);
    popup.replaceChildren(title, ...lines.map((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }));
    popup.hidden = false;
    button.setAttribute('aria-describedby', popup.id);
    place();
  }
  root.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const hit = get(e.target);
    if (hit && get(e.relatedTarget) !== hit) show(hit);
  });
  document.addEventListener('pointermove', (e) => { lastPoint = { x: e.clientX, y: e.clientY }; }, { passive: true });
  root.addEventListener('pointerout', (e) => {
    const hit = get(e.target);
    if (!hit || hit !== anchor || get(e.relatedTarget) === hit) return;
    window.clearTimeout(leave);
    leave = window.setTimeout(() => {
      if (anchor === hit && document.activeElement !== hit && !popup.matches(':hover') && !hit.matches(':hover')) close();
    }, 140);
  });
  popup.addEventListener('pointerleave', () => {
    if (anchor && !anchor.matches(':hover') && document.activeElement !== anchor) close();
  });
  root.addEventListener('focusin', (e) => { const hit = get(e.target); if (hit) show(hit); });
  root.addEventListener('focusout', (e) => {
    if (get(e.target) === anchor && !anchor?.matches(':hover') && !popup.matches(':hover')) close();
  });
  root.addEventListener('click', (e) => { const hit = get(e.target); if (hit) show(hit); });
  body.addEventListener('scroll', place, { passive: true });
  window.addEventListener('resize', place);
  window.addEventListener('blur', close);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && anchor) { e.preventDefault(); e.stopPropagation(); close(); }
  }, true);

  return {
    beforePaint() {
      if (!anchor) return;
      const bookmark = { code: anchor.dataset.quoteReason, focused: document.activeElement === anchor, overPopup: popup.matches(':hover') };
      close();
      return bookmark;
    },
    afterPaint(bookmark: { code?: string; focused: boolean; overPopup: boolean } | undefined) {
      if (!bookmark) return;
      const target = Array.from(root.querySelectorAll<HTMLButtonElement>(selector)).find((b) => b.dataset.quoteReason === bookmark.code);
      if (!target) return;
      if (bookmark.focused) target.focus({ preventScroll: true });
      else {
        const r = target.getBoundingClientRect(), pt = lastPoint;
        if (bookmark.overPopup || (pt && pt.x >= r.left && pt.x <= r.right && pt.y >= r.top && pt.y <= r.bottom)) show(target);
      }
    },
  };
}
