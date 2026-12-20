import './deployWipe.css';
// From the character screen into the match: a quick slanted wipe in the screen's own style, a short
// "DEPLOYING" title card while the match is got ready, then the wipe carries on off to the left and the game
// shows behind it.
//   deployWipe({ sub, covered(), ready() }) → the overlay (removed by itself at the end)
//   portrait: your character's face (a picture's URL), on the card
//   sub: the line under the title (e.g. "CYBORG · THE ROOM · SOLO")
//   covered(): called once the screen is covered (start the match then: its first frames are hidden)
//   ready(): true once the game can be shown (polled; the card is held up until then, and at least WIPE.hold)
//   progress(): 0..1, how far the map has loaded (the bar follows it, and the card says LOADING MAP till it's in)
export const WIPE = { in: 320, hold: 650, out: 420, max: 15000, maxLoad: 180000 }; // ms (maxLoad: while the map is loading)
export function deployWipe({ sub = '', covered, ready = () => true, progress = null, portrait = null } = {}) {
  document.getElementById('deployWipe')?.remove();
  const el = document.createElement('div');
  el.id = 'deployWipe';
  el.innerHTML = `<div class="dw-band"></div><div class="dw-band2"></div>
    <div class="dw-card"><div class="dw-lines"></div><div class="dw-go">GO</div>
      <div class="dw-title">DEPLOYING</div><div class="dw-sub"></div><div class="dw-bar"><i></i></div></div>`;
  el.querySelector('.dw-sub').textContent = sub;
  if (portrait) { const im = document.createElement('img'); im.className = 'dw-me'; im.src = portrait; im.alt = ''; el.querySelector('.dw-card').prepend(im); }
  el.style.setProperty('--in', WIPE.in + 'ms');
  el.style.setProperty('--out', WIPE.out + 'ms');
  document.body.appendChild(el);
  document.getElementById('charSelect')?.classList.add('cs-zoom');
  const t0 = performance.now(), bar = el.querySelector('.dw-bar i'), title = el.querySelector('.dw-title');
  requestAnimationFrame(() => el.classList.add('dw-in'));
  setTimeout(() => {
    el.classList.add('dw-card-on');
    try { covered?.(); } catch (e) { console.error(e); }
    const wait = () => {
      const p = progress ? progress() : 1, t = performance.now() - t0, ok = ready() || t > (p < 1 ? WIPE.maxLoad : WIPE.max);
      // (the bar fills over the hold; past it, waiting on the game, it creeps on towards the end; while the map
      // loads it follows the loading, and the card says so)
      const k = Math.min(1, (t - WIPE.in) / WIPE.hold);
      const w = ok && k >= 1 ? 100 : p < 1 ? 4 + 88 * p : Math.min(92, k * 80 + Math.max(0, t - WIPE.in - WIPE.hold) / 120);
      bar.style.width = w + '%';
      const label = p < 1 ? `LOADING MAP  ${Math.round(p * 100)}%` : 'DEPLOYING';
      if (title.textContent !== label) title.textContent = label;
      if (!ok || k < 1) return requestAnimationFrame(wait);
      // (a frame or two more: the first frames of the match, its shaders still being got ready, stay hidden)
      setTimeout(() => {
        el.classList.add('dw-out');
        setTimeout(() => el.remove(), WIPE.out + 60);
      }, 120);
    };
    wait();
  }, WIPE.in);
  return el;
}
