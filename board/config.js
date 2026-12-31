// The live money-flow feed: a small server that polls the exchange, tote and bookmakers and
// sends updates over a WebSocket. When it can't be reached the page says so and shows the old
// capture instead. Override with ?api=<url>, or ?replay=<file> for a different capture.
window.MF_CONFIG = {
  forceReplay: false,
  replayUrl: "data/replay.json",
  apiBase: "wss://live.sportsdata-ai.com",
};
