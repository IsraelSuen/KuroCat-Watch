import { searchKey, rankStockHits, type StockHit } from './stock-search.ts';

const selector = '#sw-add input[name="codes"]';
const markets: Record<string, string> = { sh: '沪', sz: '深', bj: '北' };

export function bindStockSearch(
  root: HTMLElement,
  scroll: HTMLElement,
  fetchHits: (query: string) => Promise<StockHit[]>,
  localHits: () => StockHit[],
  hasStock: (code: string) => boolean,
  onPick: (hit: StockHit) => void,
) {
  let sequence = 0;
  let timer = 0;
  let composing = false;
  let active = -1;
  let hits: StockHit[] = [];
  let liveQuery = '';
  let loading = false;
  let hint = '';
  const cache = new Map<string, { rows: StockHit[]; until: number }>();

  const input = () => root.querySelector<HTMLInputElement>(selector);
  const isInput = (target: EventTarget | null): target is HTMLInputElement =>
    target instanceof HTMLInputElement && target.matches(selector);
  function render(reveal = false) {
    const field = input();
    const list = root.querySelector<HTMLElement>('#sw-suggestions');
    const message = root.querySelector<HTMLElement>('#sw-search-status');
    if (!field || !list || !message) return;
    list.replaceChildren(...hits.map((hit, i) => {
      const option = document.createElement('div');
      option.id = 'sw-suggest-' + i;
      option.dataset.suggestIndex = String(i);
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(i === active));
      const text = document.createElement('b');
      text.textContent = hit.name;
      const tag = document.createElement('small');
      tag.textContent = markets[hit.code.slice(0, 2)] + ' ' + hit.code.slice(2) +
        (hit.kind ? ' · ' + hit.kind : '') + (hasStock(hit.code) ? ' · 已自选' : '');
      option.append(text, tag);
      return option;
    }));
    list.hidden = hits.length === 0;
    field.setAttribute('aria-expanded', String(!list.hidden));
    if (active >= 0 && hits[active]) {
      field.setAttribute('aria-activedescendant', 'sw-suggest-' + active);
      const el = list.children[active] as HTMLElement;
      if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
      else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
    } else field.removeAttribute('aria-activedescendant');
    message.textContent = hint;
    message.hidden = !hint;
    if (reveal && (hint || hits.length) && document.activeElement === field) {
      // The add form can be below a long watchlist. Reveal initial results without scrolling away from the input.
      const available = scroll.getBoundingClientRect().bottom;
      const headroom = field.getBoundingClientRect().top - (root.querySelector('.sw-top')?.getBoundingClientRect().bottom ?? 0);
      const bottom = hits.length ? list.getBoundingClientRect().bottom : message.getBoundingClientRect().bottom;
      scroll.scrollTop += Math.max(0, Math.min(Math.max(0, headroom - 5), bottom - available + 4));
    }
  }
  function clear() {
    ++sequence;
    window.clearTimeout(timer);
    hits = [];
    active = -1;
    liveQuery = hint = '';
    loading = false;
    render();
  }
  function schedule(raw: string, immediate = false) {
    const term = searchKey(raw);
    clear();
    if (!term) return;
    const token = sequence;
    liveQuery = term;
    const previous = cache.get(term);
    if (previous && previous.until > Date.now()) {
      hits = rankStockHits(term, previous.rows, localHits());
      hint = hits.length ? '' : '没有找到证券，试试更短的中文关键词。';
      render(true);
      return;
    }
    const stillCurrent = () => token === sequence && searchKey(input()?.value ?? '') === term && !composing;
    const run = async () => {
      loading = true;
      if (!hits.length) hint = '正在搜索…';
      render(true);
      try {
        const remote = await fetchHits(term);
        if (!stillCurrent()) return;
        cache.delete(term);
        cache.set(term, { rows: remote, until: Date.now() + (remote.length ? 120_000 : 15_000) });
        if (cache.size > 32) cache.delete(cache.keys().next().value!);
        hits = rankStockHits(term, remote, localHits());
        hint = hits.length ? '' : '没有找到证券，试试更短的中文关键词。';
      } catch {
        if (!stillCurrent()) return;
        hits = rankStockHits(term, [], localHits());
        hint = hits.length ? '在线搜索暂不可用，正在显示本机匹配。' : '在线搜索暂不可用，可输入代码添加。';
      } finally {
        if (stillCurrent()) {
          loading = false;
          render(true);
        }
      }
    };
    if (immediate) void run();
    else timer = window.setTimeout(() => void run(), 280);
  }
  function pick(i: number) {
    const hit = hits[i];
    if (!hit || composing || liveQuery !== searchKey(input()?.value ?? '')) return;
    clear();
    onPick(hit);
  }

  root.addEventListener('compositionstart', (event) => {
    if (!isInput(event.target)) return;
    composing = true;
    clear();
  });
  root.addEventListener('compositionend', (event) => {
    if (!isInput(event.target)) return;
    composing = false;
    schedule(event.target.value);
  });
  root.addEventListener('input', (event) => {
    if (!isInput(event.target) || composing || (event as InputEvent).isComposing) return;
    schedule(event.target.value);
  });
  root.addEventListener('focusin', (event) => {
    if (isInput(event.target) && event.target.value && !composing) schedule(event.target.value);
  });
  root.addEventListener('focusout', (event) => {
    if (!isInput(event.target)) return;
    if ((event.relatedTarget as HTMLElement | null)?.closest('#sw-add')) return;
    composing = false;
    clear();
  });
  root.addEventListener('pointerdown', (event) => {
    if (event.button === 0 && (event.target as Element).closest('[data-suggest-index]'))
      event.preventDefault(); // Keep the input focused until click selects the option.
  });
  root.addEventListener('click', (event) => {
    const option = (event.target as Element).closest<HTMLElement>('[data-suggest-index]');
    if (option) pick(Number(option.dataset.suggestIndex));
  });
  root.addEventListener('keydown', (event) => {
    if (!isInput(event.target) || composing || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape' && (hits.length || hint || liveQuery)) {
      event.preventDefault();
      event.stopPropagation();
      clear();
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && hits.length) {
      event.preventDefault();
      active = active < 0
        ? event.key === 'ArrowDown' ? 0 : hits.length - 1
        : (active + (event.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
      // Toggle selection in place to keep the active option stable for screen readers.
      const list = root.querySelector<HTMLElement>('#sw-suggestions')!;
      for (const [i, option] of Array.from(list.children).entries())
        option.setAttribute('aria-selected', String(active === i));
      const next = list.children[active] as HTMLElement;
      event.target.setAttribute('aria-activedescendant', next.id);
      if (next.offsetTop < list.scrollTop) list.scrollTop = next.offsetTop;
      else if (next.offsetTop + next.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = next.offsetTop + next.offsetHeight - list.clientHeight;
    } else if (event.key === 'Enter' && active >= 0 && hits[active]) {
      event.preventDefault();
      pick(active);
    }
  });
  return {
    reset() {
      composing = false;
      clear();
    },
    composing: () => composing,
    submit(raw: string) {
      const term = searchKey(raw);
      if (!term) return false;
      if (liveQuery !== term || (!loading && !hits.length)) schedule(raw, true);
      else if (active >= 0) pick(active);
      else {
        hint = '请点击一个结果，或按 ↓ 选择后回车。';
        render(true);
      }
      return true;
    },
  };
}
