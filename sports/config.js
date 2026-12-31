// The live sports feed: a small server the page asks for prices every 15 seconds. When it
// can't be reached the page says so and shows the old capture instead. Override with
// ?api=<url>, or ?replay=<file> for a different capture.
window.SB_CONFIG = {
  forceReplay: false,
  replayUrl: "data/replay.json",
  apiBase: "https://sportslive.sportsdata-ai.com",
};
