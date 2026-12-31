/* What the racing and sports boards share: words, times, the status line and the capture bar. */
window.Board = (() => {
  const ZONE = "Australia/Melbourne";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // the feeds send names in capitals; leave anything already in mixed case alone
  const name = (s) => { s = String(s ?? ""); return s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(/&-]|\b[od]')([a-z])/g, (m, a, b) => a.toUpperCase() + b.toUpperCase()) : s; };
  const say = (s) => { s = String(s ?? "").replace(/_/g, " ").toLowerCase(); return s && s[0].toUpperCase() + s.slice(1); };
  const BOOKS = { pointsbet: "PointsBet", betr: "BetR", tab: "TAB" };
  const book = (id) => BOOKS[String(id).toLowerCase()] || say(id);
  const fmt = (o) => new Intl.DateTimeFormat("en-AU", { timeZone: ZONE, ...o });
  const DAY = fmt({ day: "numeric", month: "long", year: "numeric" }), SHORT = fmt({ weekday: "short", day: "numeric", month: "short" }), DATE = fmt({ day: "numeric", month: "short" });
  const HM = fmt({ hour: "numeric", minute: "2-digit" }), HMS = fmt({ hour: "numeric", minute: "2-digit", second: "2-digit" });
  const day = (d) => DAY.format(d), hm = (d) => HM.format(d).toLowerCase(), hms = (d) => HMS.format(d).toLowerCase();
  const ago = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };

  let mode = "connecting", heard = 0, taken = null;
  /* mode: connecting | live | down | capture | nodata. "Live" is only ever set after the
     server has sent real data, and it says so when that data stops arriving. */
  function status(m, at) {
    mode = m;
    if (m === "live") heard = Date.now();
    if (m === "capture" && at) taken = at;
    document.body.dataset.mode = m;
    $("banner").hidden = m !== "capture";
    paint();
  }
  const heardNow = () => { heard = Date.now(); };
  function paint() {
    const c = $("conn"), l = $("conn-label"), k = $("clock"), old = Date.now() - heard, quiet = mode === "live" && old > 120000;
    c.classList.toggle("live", mode === "live" && !quiet);
    l.textContent = { connecting: "Connecting", live: quiet ? "Connected, no new prices" : "Live", down: "Connection lost, trying again", capture: taken ? `Old capture, ${day(taken)}` : "Old capture", nodata: "No prices to show" }[mode];
    k.textContent = mode === "live" || (mode === "down" && heard) ? `Last update ${ago(old)}` : mode === "capture" ? "Live feed off" : "";
  }
  setInterval(paint, 1000);

  /* one step per captured frame; nothing moves unless someone presses play or drags */
  function captureBar(times, start, show) {
    const r = $("step"), out = $("steptime"), play = $("play");
    let timer = null;
    r.max = times.length - 1; r.value = start;
    const go = (i) => { r.value = i; const t = times[i]; out.textContent = t ? hms(t) : `Step ${i + 1}`; r.setAttribute("aria-valuetext", out.textContent); show(i); };
    const stop = () => { clearInterval(timer); timer = null; play.textContent = "Play"; };
    r.oninput = () => { stop(); go(+r.value); };
    play.onclick = () => {
      if (timer) return stop();
      play.textContent = "Stop"; go(0);
      timer = setInterval(() => { if (+r.value >= times.length - 1) return stop(); go(+r.value + 1); }, 900);
    };
    $("stepper").hidden = times.length < 2;
    const d = times[start];
    $("taken").textContent = d ? `${day(d)}, ${hm(d)} Melbourne time` : "an unknown date";
    go(start);
    return stop;
  }
  return { $, esc, name, say, book, day, hm, hms, ago, SHORT, DATE, status, heardNow, captureBar, mode: () => mode };
})();
