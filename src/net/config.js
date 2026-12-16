// Where the multiplayer server (server/) is: its address once it's deployed to Cloudflare, e.g.
// 'wss://battle-server.<account>.workers.dev'. Empty: online play is off (Play online says so). For testing,
// ?server=ws://localhost:8787 in the game's address overrides it.
export const MP_SERVER = import.meta.env?.VITE_MP_SERVER || '';
// Running in the desktop app (desktop/main.js marks its window's user agent): the game is served from inside
// the app (app://game/), so a link for a friend points at the website instead (VITE_WEB_URL at build time,
// e.g. 'https://battle.example.com'; without it the link is just the room's code in a link-shaped form).
export const IN_APP = typeof navigator !== 'undefined' && /DBattleGroundApp\//.test(navigator.userAgent);
export const WEB_URL = (import.meta.env?.VITE_WEB_URL || '').replace(/\/$/, '');
