// The end of an online match (time up, the last one left, or you left): a table of everyone in the room and
// their kills, ranked 1, 2, 3… (most kills first; the winner gets a crown), and a Home button underneath that
// goes back to the home page (the character screen).
// showResults({ title, note, rows: [{ name, kills, me, team?, out? }] (most kills first), onHome, teams?, again? }).
// (Also the end of an offline team match: teams gives the colours, again a Play again button.)
const HOME = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11 12 3l9 8"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/></svg>';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// portrait: your character's face (a picture's URL), by your name and at the top; reward: { stars, won, unlocks }
// (stars in all, whether you won, and the Customize choices this match opened).
// highlight(done): plays your best kill again (fx/replay.js); done once it's over.
export function showResults({ title, note = '', rows, onHome, teams = null, again = null, portrait = null, reward = null, highlight = null }) {
  document.getElementById('results')?.remove();
  const el = document.createElement('div');
  el.id = 'results';
  const top = rows.length && rows[0].kills > 0 ? rows[0].kills : null; // (a winner only if someone killed)
  // A team match: each name in its team's colour, struck through if they were killed; Play again as well as Home.
  const nameCell = (r) => {
    const face = r.me && portrait ? `<img class="rs-face" src="${esc(portrait)}" alt="">` : '';
    const n = `${face}${top !== null && r.kills === top ? '👑 ' : ''}${esc(r.name)}${r.me && r.name !== 'You' ? ' (you)' : ''}`;
    return teams && r.team ? `<span style="color:${teams[r.team].css}"${r.out ? ' class="rs-out"' : ''}>${n}</span>` : n;
  };
  const gift = reward && (reward.got > 0 || reward.unlocks.length)
    ? `<div class="rs-reward"><b>+${reward.got} ★</b>${reward.won ? ' · You won!' : ''} · ${reward.stars} ★ in all${reward.unlocks.length ? `<div class="rs-new"><span>Unlocked in Customize</span>${reward.unlocks.map((u) => `<i>${esc(u)}</i>`).join('')}</div>` : ''}</div>` : '';
  el.innerHTML = `<div class="rs-card">
    ${portrait ? `<img class="rs-me" src="${esc(portrait)}" alt="">` : ''}<h2>${esc(title)}</h2>${note ? `<p class="rs-note">${esc(note)}</p>` : ''}
    <table><thead><tr><th>#</th><th>Player</th><th>Kills</th></tr></thead><tbody>${rows.map((r, i) =>
      `<tr class="${r.me ? 'me' : ''}${top !== null && r.kills === top ? ' win' : ''}"><td>${i + 1}</td><td>${nameCell(r)}</td><td>${r.kills}</td></tr>`).join('')}</tbody></table>
    ${gift}
    ${highlight ? '<button type="button" class="rs-watch">▶ Watch highlight</button>' : ''}
    ${again ? '<button type="button" class="rs-again">Play again</button>' : ''}
    <button type="button" class="rs-home" aria-label="Home">${HOME}<span>Home</span></button></div>`;
  el.querySelector('.rs-home').addEventListener('click', () => onHome?.());
  el.querySelector('.rs-again')?.addEventListener('click', () => { el.remove(); again(); });
  el.querySelector('.rs-watch')?.addEventListener('click', () => highlight(() => {}));
  document.body.appendChild(el);
  return el;
}
