// Sports board client. Asks the live API for prices every 15 seconds, or shows the old capture in
// data/replay.json when the API can't be reached. The page always says which one it is showing.
(() => {
  const { $, esc, name, say, book, hm, SHORT, DATE, status, captureBar } = window.Board;
  const od = (v) => v == null ? "–" : (v < 10 ? v.toFixed(2) : v.toFixed(1));
  const money = (v) => v == null ? null : (v >= 1000 ? "$" + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + "k" : "$" + Math.round(v));
  const SIDE = { home: "Home", away: "Away", draw: "Draw" };
  const SHARP = new Set(["Kalshi", "Polymarket", "Betfair", "Pinnacle"]);
  const many = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

  // list: "games" (two-sided, with a sharp price) or "specials" (elections, futures, novelty)
  const state = { games: [], selected: null, detail: null, sportFilter: "ALL", search: "", expanded: {}, mode: "connecting", list: "games", specials: [], spOpen: null, mq: "" };
  const sgm = { legs: [], result: null, book: "fair", books: null };

  const cfg = window.SB_CONFIG || {};
  const qs = new URLSearchParams(location.search);
  const apiBase = (qs.get("api") || cfg.apiBase || "").replace(/^ws/, "http");
  const old = () => state.mode === "capture";
  let frames = [], frame = 0, takenAt = null, liveTimer = null, probeTimer = null, stopCapture = null, liveFails = 0;

  async function api(path) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(apiBase + path, { signal: ctl.signal });
      if (!r.ok) throw new Error(r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }

  // ---------- which source ----------
  function setMode(m, at) { state.mode = m; status(m, at); }
  async function loadGames() {
    let d;
    try { d = await api("/api/games?hours=17520"); if (!Array.isArray(d.games)) throw new Error("no games"); }  // two years = everything scheduled
    catch {
      liveFails++;
      // Ride out blips once we have been live; only fall to the capture after three straight
      // misses, and even then keep asking. A first visit that gets nothing goes straight there.
      if (state.mode === "live") setMode("down");
      if (state.mode === "connecting" || (state.mode === "down" && liveFails >= 3)) startCapture();
      return;
    }
    goLive(d);
  }
  function goLive(d) {                       // only called with a real answer in hand
    liveFails = 0;
    if (old()) {
      stopCapture?.(); stopCapture = null;
      clearInterval(probeTimer); probeTimer = null;
      state.selected = state.detail = null; sgm.legs = []; sgm.result = null;
    }
    if (!liveTimer) liveTimer = setInterval(loadGames, 15000);
    setMode("live");
    if (state.list === "specials" && !state.specials.length) loadSpecials();
    show(d.games);
  }
  async function startCapture() {
    if (old()) return;
    clearInterval(liveTimer); liveTimer = null;
    if (apiBase && !probeTimer) probeTimer = setInterval(async () => {
      try { const r = await fetch(apiBase + "/api/health", { cache: "no-store" }); if (r.ok) { const d = await api("/api/games?hours=17520"); if (Array.isArray(d.games)) goLive(d); } } catch {}
    }, 15000);
    try {
      const j = await (await fetch(qs.get("replay") || cfg.replayUrl || "data/replay.json")).json();
      frames = (Array.isArray(j) ? j : [j]).filter((f) => f.games && f.games.length);
    } catch { frames = []; }
    if (state.mode === "live") return;
    if (!frames.length) { setMode("nodata"); $("detail").innerHTML = `<h2>No prices to show</h2><p class="none">The live feed is off and the old capture didn't load. Refresh to try again.</p>`; return; }
    const times = frames.map((f) => { const t = Object.values(f.details || {}).flatMap((x) => (x.flow?.sharp_series || []).map((p) => p.t || p.ts)).filter(Boolean).sort().pop(); return t ? utc(t) : null; });
    frame = frames.length - 1; takenAt = times[frame];
    state.selected = state.detail = null; state.spOpen = null; state.specials = []; sgm.legs = []; sgm.books = null;
    setMode("capture", takenAt);
    stopCapture = captureBar(times, frame, (n) => {
      frame = n; takenAt = times[n];
      if (!frames[n].games.some((g) => g.fixture_id === state.selected)) state.selected = null;
      show(frames[n].games);
    });
  }
  function show(games) {
    state.games = games;
    $("s-games").textContent = games.length;
    renderSportFilters();
    renderList();  // respects Games/Specials, so a poll must not stomp the specials
    if (state.spOpen) return;
    if (state.selected && state.detail) refreshDetail();
    else if (!state.selected && games.length) select([...games].sort((a, b) => utc(a.start_time) - utc(b.start_time))[0].fixture_id);
  }

  // Server timestamps are UTC but often have no zone on them; a browser would read those as local.
  const utc = (iso) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z");
  function ttj(iso, brief) {
    if (!iso) return "";
    const at = utc(iso), m = Math.round((at - Date.now()) / 60000);
    if (old()) return `${brief ? DATE.format(at) : SHORT.format(at)}, ${hm(at)}`;
    if (m <= 0) return "Started";
    if (m < 60) return m + " min";
    if (m < 2880) return Math.floor(m / 60) + " h " + (m % 60) + " min";
    return Math.floor(m / 1440) + " days";
  }
  const teamOf = (d, s) => s === "home" ? d.home : s === "away" ? d.away : "Draw";

  // ---------- lists ----------
  async function loadSpecials() {
    if (state.mode === "live") try { state.specials = (await api("/api/specials")).specials || []; } catch {}
    renderList();
  }
  function renderSportFilters() {
    const counts = {};
    for (const g of state.games) counts[g.sport] = (counts[g.sport] || 0) + 1;
    if (state.sportFilter !== "ALL" && !counts[state.sportFilter]) state.sportFilter = "ALL";
    const sports = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
    const html = ["ALL", ...sports].map((s) => `<button type="button" class="tab" data-s="${esc(s)}" aria-pressed="${state.sportFilter === s}">${s === "ALL" ? "All" : `${esc(say(s))} ${counts[s]}`}</button>`).join("");
    const el = $("gsports"), had = el.contains(document.activeElement) && document.activeElement.dataset.s;
    if (el.innerHTML !== html) el.innerHTML = html;
    if (had) el.querySelector(`[data-s="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
  }
  function renderList() {
    const el = $("games"), y = el.scrollTop, had = el.contains(document.activeElement) && document.activeElement.dataset.id;
    state.list === "specials" ? renderSpecials(el) : renderGames(el);
    el.scrollTop = y;
    if (had) el.querySelector(`[data-id="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
  }
  function renderGames(el) {
    const q = state.search.trim().toLowerCase();
    const rows = state.games
      .filter((g) => state.sportFilter === "ALL" || g.sport === state.sportFilter)
      .filter((g) => !q || (g.name + " " + say(g.sport)).toLowerCase().includes(q));
    $("games-count").textContent = rows.length || "";
    if (!rows.length) { el.innerHTML = `<p class="none">${q || state.sportFilter !== "ALL" ? "No games match." : "No games are priced yet."}</p>`; return; }
    const bySport = new Map();
    for (const g of rows) { if (!bySport.has(g.sport)) bySport.set(g.sport, []); bySport.get(g.sport).push(g); }
    const order = [...bySport.keys()].sort((a, b) => utc(bySport.get(a)[0].start_time) - utc(bySport.get(b)[0].start_time));
    const row = (g) => {
      const fav = g.favourite === "home" ? g.home : g.favourite === "away" ? g.away : g.favourite;
      return `<button type="button" data-id="${esc(g.fixture_id)}" aria-pressed="${state.selected === g.fixture_id}">
        <b>${esc(g.name)}</b><span class="r">${ttj(g.start_time, true)}</span>
        <small class="wide">${g.favourite ? `${esc(fav || "")}${g.fav_prob ? ` ${(g.fav_prob * 100).toFixed(0)}%` : ""}. ` : ""}${g.no_sharp ? "No sharp price" : `${(g.sharp_sources || []).length} sharp`}, ${many(g.book_count, "bookmaker")}, ${many(g.market_count, "market")}${g.bf_matched ? `, ${money(g.bf_matched)} matched` : ""}</small></button>`;
    };
    el.innerHTML = order.map((sp) => `<h3>${esc(say(sp))}</h3>` + bySport.get(sp).map(row).join("")).join("");
  }
  function renderSpecials(el) {
    const q = state.search.trim().toLowerCase();
    const rows = (state.specials || []).filter((x) => !q || (x.name + " " + x.category).toLowerCase().includes(q));
    $("games-count").textContent = rows.length || "";
    if (!rows.length) { el.innerHTML = `<p class="none">${old() ? "The capture has no specials in it. They need the live feed." : q ? "No specials match." : "No specials are priced yet."}</p>`; return; }
    el.innerHTML = rows.map((x) => {
      const sels = (x.selections || []).slice(0, 3).map((s) => `${esc(s.selection)} $${s.best_odds.toFixed(2)}`).join(", ");
      const more = x.n_selections > 3 ? `, and ${x.n_selections - 3} more` : "";
      return `<button type="button" data-id="${esc(x.fixture_id)}" aria-pressed="${state.spOpen === x.fixture_id}"><b>${esc(x.name)}</b>
        <span class="r">${x.is_resolution_time ? "Resolves " : ""}${ttj(x.start_time)}</span>
        <small class="wide">${esc(say(x.category))}. ${sels}${more}. From ${(x.sources || []).map(esc).join(", ")}</small></button>`;
    }).join("");
  }
  const phone = matchMedia("(max-width: 860px)");
  $("games").addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]"); if (!b) return;
    state.list === "specials" ? selectSpecial(b.dataset.id) : select(b.dataset.id);
    if (phone.matches) $("detail").scrollIntoView({ block: "start" });
  });
  $("gsports").addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (!b) return; state.sportFilter = b.dataset.s; renderSportFilters(); renderList(); });

  // ---------- one special ----------
  async function selectSpecial(fid) {
    state.spOpen = fid; state.selected = null; state.detail = null; renderList();
    $("detail").innerHTML = "<h2>Loading</h2>";
    let d;
    try { d = await api("/api/special/" + encodeURIComponent(fid)); } catch { d = null; }
    if (state.spOpen !== fid) return;
    if (!d || d.error) { $("detail").innerHTML = `<h2>No prices for this one</h2>`; return; }
    const rows = (d.selections || []).map((s) => `<div class="mline"><b>${esc(s.selection)}</b>${Object.entries(s.prices || {}).map(([b, o]) => `<span><small>${esc(b)}</small>$${o.toFixed(2)}</span>`).join("")}${spark(s.series)}</div>`).join("");
    $("detail").innerHTML = `<div class="dhead"><h2>${esc(d.name)}</h2><span>${esc(say(d.category))}</span><span class="when">${d.is_resolution_time ? "Resolves " : ""}${ttj(d.start_time)}</span></div>
      <p class="note" style="margin:6px 0 14px">Best price over the last 14 days, from ${(d.sources || []).map(esc).join(", ")}</p>${rows || '<p class="none">Nothing is priced.</p>'}`;
  }
  function spark(series) {
    if (!series || !series.length) return '<span class="mut">No history yet</span>';
    if (series.length === 1) return `<span class="mut">First seen at $${series[0][1].toFixed(2)}</span>`;
    const vals = series.map((p) => p[1]), min = Math.min(...vals), max = Math.max(...vals), up = vals[vals.length - 1] >= vals[0];
    return `<span>${line(vals, up ? "up" : "down")} <small>$${min.toFixed(2)} to $${max.toFixed(2)}</small></span>`;
  }
  function line(vals, tone) {
    const mn = Math.min(...vals), mx = Math.max(...vals), rg = (mx - mn) || 1;
    const pts = vals.map((v, i) => `${(2 + (i / (vals.length - 1)) * 146).toFixed(1)},${(mx === mn ? 14 : 25 - ((v - mn) / rg) * 22).toFixed(1)}`).join(" ");
    return `<svg viewBox="0 0 150 28" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(--${tone})" stroke-width="1.8"/></svg>`;
  }

  // ---------- one game ----------
  async function select(id) {
    state.selected = id; state.spOpen = null; state.detail = null; sgm.legs = []; sgm.result = null; sgm.books = null; state.expanded = {};
    renderList();
    if (!old()) $("detail").innerHTML = "<h2>Loading the game</h2>";
    await refreshDetail(true);
    loadSgmBooks(id);  // deliberately not awaited: the buttons fill in when known
  }
  async function refreshDetail(fresh) {
    const id = state.selected;
    if (!id) return;
    let d;
    if (old()) d = (frames[frame].details || {})[id];
    else try { d = await api("/api/game/" + encodeURIComponent(id)); } catch { if (!fresh) return; }
    if (id !== state.selected) return;       // another game was picked while this loaded
    if (!d || d.error) { if (fresh || old()) $("detail").innerHTML = "<h2>No prices for this game</h2>"; return; }
    state.detail = d;
    renderDetail();
  }

  function flowBlock(d) {
    const flow = d.flow || {}, moves = flow.moves || {}, series = flow.sharp_series || [];
    const sides = ["home", "away"].filter((s) => s in moves || (d.fair && s in d.fair));
    // who is the money moving to? the biggest rise in chance
    let toSide = null, best = 0;
    for (const s of sides) { const dv = (moves[s] || {}).delta || 0; if (dv > best) { best = dv; toSide = s; } }
    const row = (s) => {
      const m = moves[s]; if (!m) return "";
      const t = m.delta > 0.004 ? "up" : m.delta < -0.004 ? "down" : "tint", pts = series.map((p) => p[s]).filter((v) => v != null);
      return `<li><span>${esc(teamOf(d, s))}</span>${pts.length > 1 ? line(pts, t) : "<span></span>"}<span class="${t}">${t === "up" ? "▲ " : t === "down" ? "▼ " : ""}${(m.open * 100).toFixed(0)}% to ${(m.now * 100).toFixed(0)}%</span></li>`;
    };
    const rows = sides.map(row).join("");
    return `<div class="flow"><h3>How the sharp price has moved over ${flow.window_hours || 8} hours</h3>
      ${rows ? `<ul>${rows}</ul>` : `<p class="none">No history yet.</p>`}
      <p class="record">${toSide ? `Moving to <b>${esc(teamOf(d, toSide))}</b>. ` : rows ? "Steady. " : ""}${flow.matched_now != null ? `Betfair matched <b>${money(flow.matched_now)}</b>${flow.matched_delta_60m ? `, <b class="up">+${money(flow.matched_delta_60m)}</b> in the last hour` : ""}.` : ""}</p></div>`;
  }

  // every source's price for one market
  function bookGrid(m, d, sels) {
    const srcs = Object.keys(m.quotes || {}).sort((a, b) => (SHARP.has(b) - SHARP.has(a)));
    return `<tr class="more"><td colspan="6"><table><thead><tr><th>Source</th>${sels.map((s) => `<th class="n">${esc(selLabel(m, s, d))}</th>`).join("")}</tr></thead>
      <tbody>${srcs.map((src) => `<tr><td>${esc(src)}${SHARP.has(src) ? ' <span class="bk">sharp</span>' : ""}</td>${sels.map((sel) => {
        const best = !SHARP.has(src) && m.value[sel] && m.value[sel].best_book === src;
        return `<td class="n">${best ? `<b>${od((m.quotes[src] || {})[sel])}</b> <span class="bk">best</span>` : od((m.quotes[src] || {})[sel])}</td>`;
      }).join("")}</tr>`).join("")}</tbody></table></td></tr>`;
  }
  const selLabel = (m, sel, d) => m.family === "h2h" ? (teamOf(d, sel) || SIDE[sel] || sel) : say(sel);

  function renderDetail() {
    const d = state.detail; if (!d) return;
    const fair = d.fair || {}, el = $("detail");
    const sides = ["home", "away", "draw"].filter((s) => s in fair);
    const sharps = d.sharp_sources || [], markets = d.markets || [], q = state.mq.toLowerCase();
    const shown = markets.filter((m) => !q || m.label.toLowerCase().includes(q));
    const a = el.contains(document.activeElement) ? document.activeElement : null, caret = a?.selectionStart;
    const back = a && (a.id ? "#" + a.id : a.dataset.k ? `[data-k="${CSS.escape(a.dataset.k)}"]` : null);
    const box = el.querySelector(".mkts"), sx = box ? box.scrollLeft : 0;

    const rowsHtml = shown.map((m) => {
      const open = state.expanded[m.key];
      // sharp rows list the sides in the fair price; the rest list every side the bookmakers quote
      const sels = Object.keys(m.fair).length ? Object.keys(m.fair) : [...new Set(Object.values(m.quotes || {}).flatMap((x) => Object.keys(x)))];
      return sels.map((sel, i) => {
        const v = m.value[sel] || {}, hasFair = m.fair[sel] != null, k = m.key + ":" + sel;
        let bo = v.best_odds, bb = v.best_book;
        if (!hasFair) { bo = 0; for (const [bk, x] of Object.entries(m.quotes || {})) if (x[sel] > bo) { bo = x[sel]; bb = bk; } }
        const inSgm = sgm.legs.some((l) => l.key === k);
        return `<tr class="${i ? "cont" : ""}${i < sels.length - 1 ? " cont" : ""}">
          <td>${i === 0 ? `<button type="button" data-exp="${esc(m.key)}" data-k="x${esc(m.key)}" aria-expanded="${!!open}"><span class="no">${open ? "−" : "+"}</span><span class="nm">${esc(name(m.label))}${m.book_only ? " <small>Bookmakers only</small>" : ""}</span></button>` : ""}</td>
          <td>${esc(selLabel(m, sel, d))}</td>
          <td class="n">${hasFair ? `${od(v.fair_odds || (m.fair[sel] ? 1 / m.fair[sel] : null))} <span class="bk">${(m.fair[sel] * 100).toFixed(0)}%</span>` : "–"}</td>
          <td class="n">${bo ? `<b>${od(bo)}</b>${bb ? ` <span class="bk">${esc(bb)}</span>` : ""}` : "–"}</td>
          <td class="n ${v.value_pct > 0 ? "up" : ""}">${v.value_pct != null ? (v.value_pct > 0 ? "+" : v.value_pct < 0 ? "−" : "") + Math.abs(v.value_pct) + "%" : "–"}</td>
          <td class="n">${hasFair ? `<button type="button" class="addleg" data-mkey="${esc(m.key)}" data-sel="${esc(sel)}" data-k="${esc(k)}" aria-pressed="${inSgm}" aria-label="${inSgm ? "Remove" : "Add"} ${esc(selLabel(m, sel, d))}, ${esc(name(m.label))}">${inSgm ? "Added" : "Add"}</button>` : ""}</td></tr>`;
      }).join("") + (open ? bookGrid(m, d, sels) : "");
    }).join("");

    const rating = d.engine_rating;
    el.innerHTML = `
      <div class="dhead"><h2>${esc(d.name)}</h2><span>${esc(say(d.sport))}</span><span class="when">${old() ? `Old prices. It was due ${ttj(d.start_time)}` : ttj(d.start_time)}</span></div>
      <div class="sharp">${sides.map((s) => `<div><span>${esc(teamOf(d, s) || SIDE[s])}</span><b>${od(d.value[s] ? d.value[s].fair_odds : (fair[s] ? 1 / fair[s] : null))}</b><span>${(fair[s] * 100).toFixed(1)}% chance</span></div>`).join("")}
        <div style="align-self:end"><span>${sharps.length ? `Sharp price from ${sharps.map(esc).join(", ")}` : "No sharp price for this game"}</span></div>
        ${rating ? `<div><span>Our engine</span><b>${rating.home != null ? (rating.home * 100).toFixed(0) + "%" : ""}${rating.away != null ? " / " + (rating.away * 100).toFixed(0) + "%" : ""}</b><span>${esc(d.home)} / ${esc(d.away)}</span></div>` : ""}</div>
      ${flowBlock(d)}
      <p style="margin-top:18px"><input type="search" class="bfind" id="mktsearch" placeholder="Find a market" aria-label="Find a market" value="${esc(state.mq)}" autocomplete="off"></p>
      <div class="mkts grid scroll" tabindex="0" role="region" aria-label="Markets and prices"><table><thead><tr><th>Market</th><th>Selection</th><th class="n">Sharp</th><th class="n">Best bookmaker</th><th class="n">Gap</th><th class="n">Multi</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="6">No markets match.</td></tr>'}</tbody></table></div>
      ${sgmPanel()}
      <details class="help"${state.help ? " open" : ""}><summary>What the columns mean</summary><dl>
        <dt>Sharp</dt><dd>The average of whichever of Kalshi, Polymarket, Betfair and Pinnacle have priced it, with their margin taken out.</dd>
        <dt>Gap</dt><dd>How far the best bookmaker price is above the sharp one. It compares two prices. It isn't a pick, and we keep no record of betting on it.</dd></dl></details>`;
    const nb = el.querySelector(".mkts"); nb.scrollLeft = sx;
    if (back) { const n = el.querySelector(back); n?.focus({ preventScroll: true }); if (caret != null && n?.setSelectionRange) n.setSelectionRange(caret, caret); }
  }

  // ---------- same-game multi ----------
  function sgmPanel() {
    const r = sgm.result, n = sgm.legs.length;
    let res = n >= 2 ? `<span class="mut">Multiplied together: $${(1 / sgm.legs.reduce((a, l) => a * l.prob, 1)).toFixed(2)}</span>` : "";
    if (r) {
      if (r.warning) res = esc(r.warning);
      else if (r.unavailable) res = `${esc(r.unavailable)}${(r.unmatched || []).map((u) => `<br><small>${esc(u)}</small>`).join("")}`;
      else if (r.book_odds) res = `<b>$${r.book_odds.toFixed(2)}</b> at ${esc(book(r.priced_by))}${r.fractional ? ` (${esc(r.fractional)})` : ""}`;
      else res = `<b>$${(r.fair_odds || 0).toFixed(2)}</b> ${r.priced_by === "engine" ? "from our engine" : "if the legs were unrelated"}, ${((r.fair_probability || 0) * 100).toFixed(2)}% chance${r.correlation_lift && r.correlation_lift !== 1 ? `, related legs ×${r.correlation_lift.toFixed(2)}` : ""}`;
    }
    const chip = (id, label, avail, why) => `<button type="button" class="tab" data-bk="${esc(id)}" data-k="b${esc(id)}" aria-pressed="${sgm.book === id}"${avail ? "" : ` disabled title="${esc(why || "Not available")}"`}>${esc(label)}</button>`;
    return `<div class="sgm"><h3>Same-game multi</h3>
      <p class="note">${old() ? "Worked out from the old prices above, so it is an example and not a quote. Bookmaker quotes need the live feed." : "Add two or more selections. A bookmaker's quote is that bookmaker's own price."}</p>
      <div class="row" role="group" aria-label="Priced by">${chip("fair", "Fair price", true)}${Object.entries(sgm.books || {}).map(([id, st]) => chip(id, book(id), !!st.available, st.reason)).join("")}</div>
      ${n ? `<div class="row" aria-label="Your selections">${sgm.legs.map((l, i) => `<button type="button" class="tab" data-rm="${i}" aria-label="Remove ${esc(l.label)}">${esc(l.label)} ${l.odds.toFixed(2)} ×</button>`).join("")}</div>` : ""}
      <div class="row"><button type="button" class="btn" id="sgmgen">Work out the price</button>${n ? `<button type="button" class="btn line" id="sgmclear">Clear</button>` : ""}<output>${res}</output></div>
      ${r && r.warnings && r.warnings.length ? `<p class="note" style="margin-top:10px">${esc(r.warnings[0])}</p>` : ""}</div>`;
  }
  function addSgm(mkey, sel) {
    const d = state.detail, m = (d.markets || []).find((x) => x.key === mkey); if (!m) return;
    const key = mkey + ":" + sel, i = sgm.legs.findIndex((l) => l.key === key);
    if (i >= 0) sgm.legs.splice(i, 1);  // toggle off
    else {
      sgm.legs = sgm.legs.filter((l) => !l.key.startsWith(mkey + ":"));  // one side of a market at a time
      const v = m.value[sel] || {};
      // market, selection and line ride along so the engine can price the legs jointly;
      // without them it can't identify the leg and we'd fall back to the independent product.
      sgm.legs.push({ key, label: m.family === "h2h" ? teamOf(d, sel) : `${name(m.label)} ${sel}`, odds: v.fair_odds || (m.fair[sel] ? 1 / m.fair[sel] : null), prob: m.fair[sel],
                      market: m.family, selection: sel, line: m.line ?? null });
    }
    sgm.result = null; renderDetail();
  }
  $("detail").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.mkey) return addSgm(b.dataset.mkey, b.dataset.sel);
    if (b.dataset.exp) { state.expanded[b.dataset.exp] = !state.expanded[b.dataset.exp]; return renderDetail(); }
    if (b.dataset.rm) { sgm.legs.splice(+b.dataset.rm, 1); sgm.result = null; renderDetail(); return $("sgmgen").focus({ preventScroll: true }); }
    if (b.dataset.bk) { sgm.book = b.dataset.bk; sgm.result = null; return renderDetail(); }
    if (b.id === "sgmgen") return generate();
    if (b.id === "sgmclear") { sgm.legs = []; sgm.result = null; renderDetail(); $("sgmgen").focus({ preventScroll: true }); }
  });
  $("detail").addEventListener("input", (e) => { if (e.target.id === "mktsearch") { state.mq = e.target.value; renderDetail(); } });
  $("detail").addEventListener("toggle", (e) => { if (e.target.matches(".help")) state.help = e.target.open; }, true);

  function independentSgm(legs) {
    // the same shape /api/sgm returns with no engine
    const p = legs.reduce((a, l) => a * l.prob, 1);
    return { fair_probability: p, fair_odds: +(1 / p).toFixed(2), correlation_lift: 1, priced_by: "independent",
             warnings: ["The legs are multiplied together as if unrelated. A real same-game multi usually pays less than this."] };
  }

  // Market quotes in the shape the engine's correlation model expects, limited to
  // the families the chosen legs actually use (and the matching line):
  //   h2h → [home, away] · total → [line, over, under] · line → [line, home, away]
  //
  // These must be RAW book prices (overround > 1), not our de-vigged fair odds:
  // a fair pair sums to exactly 1.0, which the engine rightly rejects as a stale
  // or arbed quote. So take one coherent book's two-way price, sharps first.
  const SHARP_BOOKS = ["Pinnacle", "Betfair", "Kalshi", "Polymarket"];

  function twoWay(m, a, b) {
    const q = m.quotes || {};
    const books = Object.keys(q).sort((x, y) => {
      const ix = SHARP_BOOKS.indexOf(x), iy = SHARP_BOOKS.indexOf(y);
      return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy);
    });
    for (const bk of books) {
      const x = q[bk][a], y = q[bk][b];
      if (x > 1 && y > 1 && (1 / x + 1 / y) > 1) return [x, y];  // has vig → usable
    }
    return null;
  }

  function engineQuotes(d, legs) {
    const q = {};
    const want = new Map();
    for (const l of legs) if (l.market) want.set(l.market, l.line ?? null);
    for (const m of (d.markets || [])) {
      if (!want.has(m.family)) continue;
      const wl = want.get(m.family);
      if (wl != null && m.line != null && +m.line !== +wl) continue;  // wrong line
      const [a, b] = m.family === "total" ? ["over", "under"] : ["home", "away"];
      const pair = twoWay(m, a, b);
      if (!pair) continue;
      if (m.family === "h2h") q.h2h = pair;
      else if (m.line != null) q[m.family] = [+m.line, pair[0], pair[1]];
    }
    return q;
  }

  async function generate() {
    const d = state.detail, legs = sgm.legs;
    if (legs.length < 2) { sgm.result = { warning: "Add at least two selections from the table above." }; return renderDetail(); }
    if (old()) { sgm.result = independentSgm(legs); return renderDetail(); }
    const body = { sport: d.sport, fixture_id: d.fixture_id, quotes: engineQuotes(d, legs), legs };
    if (sgm.book && sgm.book !== "fair") body.bookmaker = sgm.book;
    let r;
    try {
      const x = await fetch(apiBase + "/api/sgm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!x.ok) throw new Error(x.status);
      r = await x.json();
    } catch { r = independentSgm(legs); }
    if (d.fixture_id !== state.selected) return;
    sgm.result = r; renderDetail();
  }

  // Which books can quote this fixture, refreshed when a game opens.
  async function loadSgmBooks(fixtureId) {
    sgm.book = "fair";
    if (state.mode !== "live") return;
    let books = null;
    try { books = (await api("/api/sgm/books?fixture_id=" + encodeURIComponent(fixtureId))).books || null; } catch {}
    if (fixtureId !== state.selected) return;
    sgm.books = books; renderDetail();
  }

  $("gsearch").addEventListener("input", (e) => { state.search = e.target.value; renderList(); });
  $("mode").addEventListener("click", (e) => {
    const b = e.target.closest("[data-m]"); if (!b) return;
    state.list = b.dataset.m;
    const sp = state.list === "specials";
    for (const c of $("mode").children) c.setAttribute("aria-pressed", c === b);
    $("list-title").textContent = sp ? "Specials" : "Games";
    $("list-sub").textContent = sp ? "Elections, futures and novelty markets" : "Sharp price against the bookmakers";
    $("gsearch").placeholder = sp ? "Find a special" : "Find a team or sport";
    $("gsearch").setAttribute("aria-label", $("gsearch").placeholder);
    $("gsports").hidden = sp;
    if (sp) loadSpecials(); else renderList();
  });
  if (cfg.forceReplay && !qs.get("api")) startCapture();
  else { loadGames(); liveTimer = setInterval(loadGames, 15000); }
})();
