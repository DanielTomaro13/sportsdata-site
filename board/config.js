// sportsdata-ai.com/board is LIVE: the page connects to the RacingBoard backend
// on the homelab (Cloudflare Tunnel; see homelab/scripts/99-cloudflare-tunnel.sh
// and 101-racingboard.sh). If the backend is unreachable the page degrades to
// the captured replay below automatically — keep replay.json as that fallback.
// Force replay for a session with …/board/?replay=1 semantics via forceReplay.
window.MF_CONFIG = { forceReplay: false, replayUrl: "data/replay.json", apiBase: "wss://live.sportsdata-ai.com" };
