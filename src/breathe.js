// A breath in a long piece of loading work: let the page draw a frame and answer the player first, then go on.
// (Long builds made in one go froze the character screen for a second at a time while the game loaded under it.)
// requestIdleCallback when there is one (Safari: a short timer); its timeout keeps a busy page loading anyway.
export const breathe = () => new Promise((go) => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => go(), { timeout: 60 });
  else setTimeout(go, 16);
});
