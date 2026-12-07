// The end of an online match (time up, the last one left, or you left): a table of everyone in the room and
// their kills, ranked 1, 2, 3… (most kills first; the winner gets a crown), and a Home button underneath that
// goes back to the home page (the character screen).
// showResults({ title, note, rows: [{ name, kills, me }] (most kills first), onHome }).
const HOME = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11 12 3l9 8"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/></svg>';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function showResults({ title, note = '', rows, onHome }) {
  document.getElementById('results')?.remove();
  const el = document.createElement('div');
  el.id = 'results';
  const top = rows.length && rows[0].kills > 0 ? rows[0].kills : null; // (a winner only if someone killed)
  el.innerHTML = `<div class="rs-card">
    <h2>${esc(title)}</h2>${note ? `<p class="rs-note">${esc(note)}</p>` : ''}
    <table><thead><tr><th>#</th><th>Player</th><th>Kills</th></tr></thead><tbody>${rows.map((r, i) =>
      `<tr class="${r.me ? 'me' : ''}${top !== null && r.kills === top ? ' win' : ''}"><td>${i + 1}</td><td>${top !== null && r.kills === top ? '👑 ' : ''}${esc(r.name)}${r.me ? ' (you)' : ''}</td><td>${r.kills}</td></tr>`).join('')}</tbody></table>
    <button type="button" class="rs-home" aria-label="Home">${HOME}<span>Home</span></button></div>`;
  el.querySelector('.rs-home').addEventListener('click', () => onHome?.());
  document.body.appendChild(el);
  return el;
}
