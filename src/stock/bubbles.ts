import { startMonitor } from './monitor';
export function initStockBubbles(el: HTMLElement, layout: () => void, volume: () => number) {
  let timeout = 0;
  let audio: AudioContext | undefined;
  startMonitor((lines, s, test) => {
    window.clearTimeout(timeout);
    el.replaceChildren();
    if (!test && !s.bubbles) {
      el.classList.add('hidden');
      layout();
      return;
    }
    const messages = lines.slice(0, 3);
    if (lines.length > 3) messages.push('还有 ' + (lines.length - 3) + ' 条，见股票 → 提醒');
    for (const line of messages) {
      const item = document.createElement('div');
      item.className = 'stock-bubble';
      const split = line.indexOf(' · ');
      if (split > 0 && !test) {
        const name = document.createElement('span');
        name.textContent = '信号助手 · ' + line.slice(0, split);
        const body = document.createElement('span');
        body.textContent = line.slice(split + 3);
        body.className = 'stock-bubble-detail';
        item.append(name, body);
      } else {
        item.textContent = line.startsWith('还有 ') ? line : '信号助手 · ' + line;
      }
      item.dataset.tone = line.includes('收盘确认') ? 'done' : line.includes('未确认') ? 'live' : 'info';
      el.append(item);
    }
    el.classList.remove('hidden');
    layout();
    timeout = window.setTimeout(() => {
      el.classList.add('hidden');
      el.replaceChildren();
      layout();
    }, s.seconds * 1000);
    if (s.sound && volume() > 0) {
      try {
        audio ??= new AudioContext();
        const ctx = audio;
        if (ctx.state === 'suspended') void ctx.resume();
        for (const [offset, hz] of [
          [0, 659],
          [0.11, 880],
        ]) {
          const wave = ctx.createOscillator(),
            gain = ctx.createGain(),
            t = ctx.currentTime + offset;
          wave.frequency.value = hz;
          gain.gain.setValueAtTime(0, t);
          gain.gain.linearRampToValueAtTime(volume() * 0.1, t + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
          wave.connect(gain).connect(ctx.destination);
          wave.start(t);
          wave.stop(t + 0.3);
        }
      } catch {
        /* audio devices may be unavailable */
      }
    }
  });
}
