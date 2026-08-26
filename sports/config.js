// LIVE sports board: the page polls the self-contained backend on the homelab
// (Cloudflare Tunnel; homelab/scripts/100-sportsboard.sh). If the backend is
// unreachable the page degrades to the captured replay below automatically —
// keep replay.json as that fallback.
window.SB_CONFIG = { forceReplay: false, replayUrl: "data/replay.json", apiBase: "https://sportslive.sportsdata-ai.com" };
