// Where the multiplayer server (server/) is: its address once it's deployed to Cloudflare, e.g.
// 'wss://battle-server.<account>.workers.dev'. Empty: online play is off (Play online says so). For testing,
// ?server=ws://localhost:8787 in the game's address overrides it.
export const MP_SERVER = import.meta.env?.VITE_MP_SERVER || '';
