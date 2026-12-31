// Racing board client. Two sources: the live WebSocket, or the old capture in data/replay.json
// when that can't be reached. The page always says which one it is showing.
(() => {
  const { $, esc, name, say, book, day, hm, SHORT, status, heardNow, captureBar } = window.Board;
  const cfg = window.MF_CONFIG || {};
  const qs = new URLSearchParams(location.search);
  const state = { board: [], movers: [], value: [], firm: [], scores: null, follows: null, training: null, selected: null, expanded: null, details: {}, codeFilter: "ALL", confirmedOnly: false, followFilter: "ALL", mode: "connecting" };
  const flash = {}; // `${key}:${num}` -> last share, for cell flashing

  const old = () => state.mode === "capture";
  const pct = (x) => (x == null ? "–" : (x * 100).toFixed(1) + "%");
  const px = (x) => (x ? x.toFixed(2) : "–");
  const money = (x) => (x == null ? null : "$" + Math.round(x).toLocaleString("en-AU"));
  const moneyShort = (x) => !x ? null : x >= 1000 ? "$" + (x / 1000).toFixed(x >= 10000 ? 0 : 1) + "k" : "$" + Math.round(x);
  const runner = (s) => (/[a-z]/i.test(s || "") ? name(s) : "No name given");
  const signed = (x, d = 1) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(d);
  const tone = (x) => (x > 0 ? "up" : x < 0 ? "down" : "");
  const CODE = { R: "Gallops", G: "Greyhounds", H: "Harness" };
  const agree = (n) => `${n || 2} markets agree`;
  const placed = ["1st", "2nd", "3rd", "4th"];
  function confirmMarkets(r) {
    const m = [];
    if (r.direction === "firming") m.push("Tote");
    if (r.bf_wom != null && r.bf_wom >= 0.55) m.push("Betfair");
    (r.corp_short || []).forEach((b) => m.push(book(b)));
    if (r.betr_short) m.push("BetR");
    return m;
  }
  // live: time to the jump. capture: the time of day it was due, so it never reads as upcoming
  function ttg(iso) {
    const at = new Date(iso);
    if (isNaN(at)) return "";
    if (old()) return hm(at);
    const m = Math.round((at - Date.now()) / 60000);
    if (m <= 0) return "Due";
    if (m < 60) return m + " min";
    return Math.floor(m / 60) + " h " + (m % 60) + " min";
  }
  const soon = (iso) => !old() && new Date(iso) - Date.now() < 5 * 60000;

  // ---------- data source ----------
  function apply(msg) {
    if (msg.type === "board") {
      state.board = msg.board || [];
      state.movers = msg.movers || [];
      state.value = msg.value || [];
      state.firm = msg.firm || [];
      state.nextUp = msg.next_up || null;
      state.scores = msg.scores || null;
      state.follows = msg.follows || null;
      if (msg.training) state.training = msg.training;
      renderScores(); renderFollows(); renderFirm();
      // Drop cached detail for races that have left the board (bounds memory over a day).
      const liveKeys = new Set(state.board.map((r) => r.race_key));
      for (const k of Object.keys(state.details)) {
        if (!liveKeys.has(k) && k !== state.selected) delete state.details[k];
      }
      renderTop(); renderBoard(); renderSignals();
      checkAlerts();
      if (!state.selected && state.board.length) {
        const withPick = state.movers[0] ? state.movers[0].race_key : state.board[0].race_key;
        select(withPick);
      }
    } else if (msg.type === "race") {
      state.details[msg.race_key] = msg.detail;
      if (!msg.detail) state.detailReason = msg.reason || null;
      if (msg.race_key === state.selected) renderDetail();
    }
  }
  const httpBase = () => (qs.get("api") || cfg.apiBase || location.origin).replace(/^ws/, "http");
  let liveProbe = null, stopCapture = null, trying = false, loading = false, misses = 0;
  function liveConnect() {
    if (trying) return;
    trying = true;
    const base = (cfg.apiBase || (location.protocol === "https:" ? "wss" : "ws") + "://" + location.host).replace(/^http/, "ws");
    let ws, over = false, got = false;
    const end = () => {
      if (over) return;
      over = true; trying = false; clearTimeout(limit);
      try { ws.close(); } catch {}
      if (got && state.mode === "live") setMode("down");
      // Ride out a server restart: four tries before the old capture replaces recent prices.
      if (got || (state.mode === "down" && ++misses < 4)) setTimeout(liveConnect, 2500);
      else startCapture();
    };
    let limit = setTimeout(end, 3500);
    try { ws = new WebSocket(base + "/ws"); } catch { return end(); }
    ws.onopen = () => { clearTimeout(limit); limit = setTimeout(end, 10000); };
    ws.onmessage = (e) => {
      if (over) return;
      const msg = JSON.parse(e.data);
      if (!got) { got = true; misses = 0; clearTimeout(limit); goLive(ws); }   // only real data makes this page "Live"
      heardNow(); apply(msg);
    };
    ws.onclose = end;
  }
  function goLive(ws) {
    if (stopCapture) { stopCapture(); stopCapture = null; }
    clearInterval(liveProbe); liveProbe = null;
    if (old()) { state.details = {}; state.selected = null; state.expanded = null; state.training = null; }
    setMode("live");
    window.__sub = (k) => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: "subscribe", race_key: k })); };
    if (state.selected) window.__sub(state.selected);   // a new connection knows nothing about the old one
    fetch(httpBase() + "/api/training").then((r) => r.ok ? r.json() : null).then((j) => { if (j?.training) { state.training = j.training; renderFirm(); } }).catch(() => {});
  }
  async function startCapture() {
    if (old() || loading) return;
    loading = true;
    // The capture is a fallback, not a destination: keep asking the server, and connect
    // the moment it answers.
    if (cfg.apiBase && !liveProbe) liveProbe = setInterval(async () => {
      try { const r = await fetch(httpBase() + "/api/health", { cache: "no-store" }); if (r.ok) liveConnect(); } catch {}
    }, 15000);
    let frames = [];
    try { frames = await (await fetch(qs.get("replay") || cfg.replayUrl || "data/replay.json")).json(); } catch {}
    loading = false;
    frames = frames.filter((f) => f.board && f.board.length);
    if (state.mode === "live") return;          // the server answered while the file was loading
    if (!frames.length) return setMode("nodata");
    const times = frames.map((f) => { const t = Math.max(0, ...Object.values(f.races || {}).map((r) => r.ts || 0)); return t ? new Date(t * 1000) : null; });
    let i = frames.length - 1;
    state.details = {}; state.selected = null;
    state.takenAt = times[i];
    setMode("capture", times[i]);
    window.__sub = (k) => { const f = frames[i]; if (f.races && f.races[k]) apply({ type: "race", race_key: k, detail: f.races[k] }); };
    stopCapture = captureBar(times, i, (n) => {
      i = n; const f = frames[i]; state.takenAt = times[i];
      apply({ type: "board", board: f.board, movers: f.movers, value: f.value || [], firm: f.firm || [], scores: f.scores, follows: f.follows, training: f.training });
      if (state.selected && f.races && f.races[state.selected]) apply({ type: "race", race_key: state.selected, detail: f.races[state.selected] });
    });
  }
  function setMode(m, at) {
    state.mode = m;
    status(m, at);
    if (m === "nodata") $("detail").innerHTML = `<h2>No prices to show</h2><p class="none">The live feed is off and the old capture didn't load. Refresh to try again.</p>`;
  }

  // ---------- top stats ----------
  function renderTop() {
    const b = state.board;
    $("s-races").textContent = b.length || "–";
    $("s-firmers").textContent = state.movers.length || "0";
    const matched = b.reduce((s, r) => s + (r.bf_total_matched || 0), 0);
    $("s-matched").textContent = matched ? money(matched) : "–";
    const next = [...b].filter((r) => r.status === "OPEN").sort((a, z) => new Date(a.start_time) - new Date(z.start_time))[0] || b[0];
    $("s-next").textContent = next ? ttg(next.start_time)
      : (state.nextUp && state.nextUp.start_time ? ttg(state.nextUp.start_time) : "–");
  }

  // ---------- the record, which every pick is shown with ----------
  const has = (d) => d && d.n;
  const recordLine = (d, what) => !has(d) ? "" :
    `${what}: <b>${d.n.toLocaleString("en-AU")}</b> settled, <b>${d.win_pct}%</b> won${d.roi != null ? `, <b class="${tone(d.roi)}">${signed(d.roi)}%</b> return on ${(d.bets || 0).toLocaleString("en-AU")} bets` : ""}${old() ? ` (to ${day(state.takenAt)})` : ""}.`;
  function renderScores() {
    const el = $("scores"), s = state.scores;
    if (!s || !s.races) { el.innerHTML = `<p class="none">Nothing has settled yet. Picks appear here once there is a record to show with them.</p>`; $("score-races").textContent = ""; return; }
    $("score-races").textContent = s.races.toLocaleString("en-AU") + " races";
    const row = (label, d) => !has(d) ? `<tr><td>${label}</td><td class="n">–</td><td class="n">–</td><td class="n">–</td><td class="n">–</td></tr>`
      : `<tr><td>${label}</td><td class="n">${d.n.toLocaleString("en-AU")}</td><td class="n">${d.win_pct != null ? d.win_pct + "%" : "–"}</td><td class="n ${tone(d.roi)}">${d.roi != null ? signed(d.roi) + "%" : "–"}</td><td class="n ${tone(d.profit)}">${d.profit != null ? (d.profit >= 0 ? "+$" : "−$") + Math.abs(d.profit).toFixed(0) : "–"}</td></tr>`;
    el.innerHTML = `<div class="scroll"><table><thead><tr><th></th><th class="n">Settled</th><th class="n">Won</th><th class="n">Return</th><th class="n">Profit</th></tr></thead><tbody>
      ${row("The pick", s.pick)}${row("2+ markets agree", s.confirmed)}${row("Value", s.value)}${row("Favourite", s.favourite)}
      </tbody></table></div>
      <p class="record">Paper bets from a $${s.bankroll} bank each, staked by the size of the gap to our fair price. <a href="model.html">What these mean</a></p>`;
  }

  // ---------- paper ledger (committed before the race, never edited) ----------
  function renderFollows() {
    const el = $("follows"), f = state.follows, cnt = $("follow-count");
    if (!f || !f.n) { el.innerHTML = `<p class="none">Nothing committed yet.</p>`; cnt.textContent = ""; return; }
    cnt.textContent = f.n + (f.pending ? `, ${f.pending} open` : "");
    const st = { won: "Won", lost: "Lost", void: "Void" };
    // LIVE = committed, race not yet resolved; DONE = settled (won/lost/void).
    const ff = state.followFilter;
    const entries = (f.entries || []).filter((e) => ff === "LIVE" ? e.status === "pending" : ff === "DONE" ? e.status !== "pending" : true);
    const rows = entries.map((e) => `<tr><td><b>${esc(name(e.selection))}</b><br><span class="bk">${esc(name(e.venue))}${e.race_no ? " R" + e.race_no : ""}, ${SHORT.format(new Date(e.jump_time))}${e.confirm ? `, ${agree(e.confirm)}` : ""}</span></td>
      <td class="n">${e.entry_price}<br><span class="bk">${signed(e.edge_pct)}% gap</span></td><td class="n">$${(e.stake || 0).toFixed(2)}</td>
      <td class="n">${st[e.status] || "Open"}<br>${e.pnl == null ? "" : `<span class="${tone(e.pnl)}">${e.pnl >= 0 ? "+$" : "−$"}${Math.abs(e.pnl).toFixed(2)}</span>`}</td></tr>`).join("");
    el.innerHTML = `<p>$${f.bankroll || 100} bank, now <b>$${f.current_bankroll}</b>.
      ${f.won || 0} won, ${f.lost || 0} lost${f.roi != null ? `, <b class="${tone(f.roi)}">${signed(f.roi)}%</b> return` : ""}${f.clv_pct != null ? `, <b class="${tone(f.clv_pct)}">${signed(f.clv_pct)}%</b> against the closing price` : ""}.</p>
      <div class="filters" role="group" aria-label="Show">${[["ALL", "All"], ["LIVE", "Open"], ["DONE", "Settled"]].map(([k, l]) => `<button class="tab" data-ff="${k}" aria-pressed="${ff === k}">${l}</button>`).join("")}</div>
      ${rows ? `<div class="scroll tall"><table><thead><tr><th>Runner</th><th class="n">Price</th><th class="n">Stake</th><th class="n">Result</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="none">${ff === "LIVE" ? "Nothing open. All settled." : "Nothing settled yet."}</p>`}`;
  }
  $("follows").addEventListener("click", (e) => { const b = e.target.closest("[data-ff]"); if (!b) return; state.followFilter = b.dataset.ff; renderFollows(); $("follows").querySelector(`[data-ff=${b.dataset.ff}]`).focus(); });

  // ---------- predicted to shorten (a simple score, shown only with how it has done) ----------
  function renderFirm() {
    const el = $("firm"), list = state.firm || [], cnt = $("firm-count"), t = state.training, tiers = t && t.tiers;
    if (!tiers || !tiers.STRONG || t.base_firm_rate == null) { cnt.textContent = ""; el.innerHTML = `<p class="none">These show once there is a record to put beside them.</p>`; return; }
    cnt.textContent = list.length || "";
    const p1 = (x) => (x * 100).toFixed(1) + "%";
    el.innerHTML = (list.length ? `<div class="list" style="max-height:430px">${list.map((p) => {
      const fac = p.factors || {};
      return `<button data-key="${esc(p.race_key)}" title="Market ${fac.market}, form ${fac.form}, tips ${fac.consensus}, momentum ${fac.momentum}"><b>${esc(name(p.runner))}</b><span class="r">${Math.round((p.score || 0) * 100)} / 100</span><small>${esc(name(p.venue))} R${p.race_no}, ${ttg(p.start_time)}${p.corp_best ? `, ${px(p.corp_best)}` : ""}</small><span class="r"><small>${esc(say(p.tier))}</small></span></button>`;
    }).join("")}</div>` : `<p class="none">Nothing scores highly right now.</p>`)
      + `<p class="record">Record: runners scored strong shortened <b>${p1(tiers.STRONG.firm_rate)}</b> of the time. Any runner: <b>${p1(t.base_firm_rate)}</b>.</p>`;
  }

  // ---------- races ----------
  function renderBoard() {
    const el = $("board");
    const rows = state.board.filter((r) => state.codeFilter === "ALL" || r.code === state.codeFilter);
    $("board-count").textContent = rows.length || "";
    if (!rows.length) {
      const n = state.nextUp;
      el.innerHTML = `<p class="none">${n && n.start_time ? `Quiet now. Next: ${esc(name(n.venue))} R${n.race_no} at ${hm(new Date(n.start_time))}. Races show here about two hours before.` : state.board.length ? "None of these on the board." : "Waiting for races."}</p>`;
      return;
    }
    const y = el.scrollTop, show = has(state.scores?.pick);
    el.innerHTML = rows.map((r) => {
      const p = r.pick;
      const line = r.result_winner ? `Won by #${r.result_winner}`
        : p && show ? `#${p.number} ${esc(name(p.name))}${p.direction === "firming" ? `, pool ${signed((p.share_delta || 0) * 100, 0)} pts` : ""}${p.confirmed ? `, ${agree(p.confirm)}` : ""}` : "";
      return `<button data-key="${esc(r.race_key)}" aria-pressed="${r.race_key === state.selected}">
        <b>${esc(name(r.venue))} R${r.race_no}</b><span class="r ttg">${ttg(r.start_time)}</span>
        <small>${CODE[r.code] || esc(r.code)}${line ? ". " + line : ""}</small><span class="r"><small>${r.status !== "OPEN" ? esc(say(r.status)) : r.confirmed_count ? `${r.confirmed_count} confirmed` : ""}</small></span></button>`;
    }).join("");
    el.scrollTop = y;
    $("board-record").innerHTML = show ? recordLine(state.scores.pick, "Our pick in each race") : "";
    $("board-record").hidden = !show;
  }

  // ---------- signals: shortening (money in) + value, merged by runner ----------
  function renderSignals() {
    const el = $("signals"), map = new Map(), s = state.scores;
    const keyOf = (m) => m.race_key + ":" + m.number;
    state.movers.forEach((m) => map.set(keyOf(m), {
      race_key: m.race_key, code: m.code, venue: m.venue, race_no: m.race_no, runner: m.runner,
      firm: m.share_delta, live: m.live, recent: m.share_delta_recent, confirmed: m.confirmed, confirm: m.confirm, value: null, best: m.corp_best || null, book: m.corp_best_book || null,
    }));
    if (has(s?.value)) state.value.forEach((m) => {
      const e = map.get(keyOf(m)) || {
        race_key: m.race_key, code: m.code, venue: m.venue, race_no: m.race_no, runner: m.runner, firm: null,
      };
      e.value = m.value_pct; e.best = m.corp_best; e.book = m.corp_best_book;
      map.set(keyOf(m), e);
    });
    let rows = [...map.values()];
    if (state.confirmedOnly) rows = rows.filter((e) => e.confirmed);
    $("signals-count").textContent = rows.length || "";
    $("signals-record").innerHTML = recordLine(s?.value, "Value runners");
    $("signals-record").hidden = !has(s?.value);
    if (!rows.length) { el.innerHTML = `<p class="none">${state.confirmedOnly ? "No runner has two or more markets agreeing." : "Nothing is moving yet."}</p>`; return; }
    // confirmed steam first, then live, then both-signals, then firmers, then value
    const tier = (e) => (e.confirmed ? 4 : e.live ? 3 : e.firm && e.value ? 2 : e.firm ? 1 : 0);
    rows.sort((a, b) => tier(b) - tier(a) || ((b.recent || 0) - (a.recent || 0)) || ((b.firm || 0) - (a.firm || 0)) || ((b.value || 0) - (a.value || 0)));
    const y = el.scrollTop;
    el.innerHTML = rows.map((e) => `<button data-key="${esc(e.race_key)}"><b>${esc(name(e.runner))}</b>
      <span class="r">${e.firm ? `<span class="up">▲ ${signed(e.firm * 100)} pts</span>` : ""}${e.firm && e.value != null ? "<br>" : ""}${e.value != null ? `${signed(e.value, 0)}% value` : ""}</span>
      <small>${esc(name(e.venue))} R${e.race_no}${e.live ? ", moving now" : ""}${e.confirmed ? `, ${agree(e.confirm)}` : ""}</small>
      <span class="r"><small>${e.best ? `${px(e.best)}${e.book ? " " + esc(book(e.book)) : ""}` : ""}</small></span></button>`).join("");
    el.scrollTop = y;
  }

  // ---------- detail ----------
  function select(k, byHand) {
    if (k !== state.selected) {
      state.expanded = null;                 // collapse when switching races
      for (const fk of Object.keys(flash)) delete flash[fk];  // flash is per-race; drop stale
    }
    state.selected = k;
    if (window.__sub) window.__sub(k);
    if (state.details[k]) renderDetail();
    else {
      $("detail").innerHTML = `<h2>Loading the race</h2>`;
      if ((state.mode === "live" || state.mode === "down") && !cfg.apiBase)
        fetch(`/api/race/${encodeURIComponent(k)}`).then((r) => r.ok ? r.json() : null).then((d) => { if (d) { state.details[k] = d; renderDetail(); } });
    }
    renderBoard();
    if (byHand && matchMedia("(max-width: 860px)").matches) $("detail").scrollIntoView({ block: "start" });
  }

  const fact = (k, v) => (v == null || v === "" ? "" : `<div><dt>${k}</dt><dd>${v}</dd></div>`);
  const upWords = (iso) => old() ? `Due ${hm(new Date(iso))}, ${SHORT.format(new Date(iso))}` : ttg(iso) === "Due" ? "Due now" : `Jumps in ${ttg(iso)}`;
  function renderDetail() {
    const d = state.details[state.selected], el = $("detail");
    if (!d) { el.innerHTML = `<h2>No prices for this race yet</h2><p class="none">${esc(say(state.detailReason || "Nothing has come through for it."))}</p>`; return; }
    const ref = d.ref, p = d.pick;
    const runners = d.runners.filter((r) => !r.scratched);
    const maxShare = Math.max(0.001, ...runners.map((r) => r.tote_pool_share || 0));
    const pickOk = p && has(state.scores?.pick), pickNum = pickOk ? p.number : -1;
    const tipped = new Set((d.tips && d.tips.numbers) || []);
    const nameOf = {}; d.runners.forEach((x) => (nameOf[x.number] = x.name));
    const placing = {}; (d.results || []).forEach((n, i) => (placing[n] = i + 1));
    const box = el.querySelector(".grid"), sx = box ? box.scrollLeft : 0;
    const focus = document.activeElement?.closest?.("#detail [data-num]")?.dataset.num;

    el.innerHTML = `
      <div class="dhead"><h2>${esc(name(ref.venue))} R${ref.race_no}</h2><span>${CODE[ref.code] || ""}${d.status && d.status !== "OPEN" ? ", " + esc(say(d.status).toLowerCase()) : ""}</span>
        <span class="when">${old() ? `Old prices, from ${state.takenAt ? `${day(state.takenAt)}, ${hm(state.takenAt)}` : "an unknown date"}` : d.ts ? `Prices from ${window.Board.hms(new Date(d.ts * 1000))}` : ""}</span></div>
      <dl class="facts">
        ${fact(d.results ? "Result" : "Start", d.results ? "In" : upWords(ref.start_time))}
        ${fact("Tote win pool", money(d.tote_win_pool) || "Not open")}
        ${fact("Betfair matched", money(d.bf_total_matched) || (ref.betfair_market_id ? "Waiting" : "No market"))}
        ${fact("Runners", runners.length)}
        ${d.tips ? fact(`Tips${d.tips.tipster ? `, ${esc(d.tips.tipster)}` : ""}`, (d.tips.numbers || []).join(", ")) : ""}
      </dl>
      ${d.results ? `<dl class="facts">${d.results.slice(0, 4).map((n, i) => fact(placed[i], `${i ? "" : '<span class="tag sun">Won</span> '}#${n} ${esc(name(nameOf[n]))}`)).join("")}</dl>` : ""}
      ${pickOk && !d.results ? pickCard(p) : ""}
      <div class="grid scroll" tabindex="0" role="region" aria-label="Runners and prices"><table>
        <thead><tr><th>Runner</th><th class="n">Pool</th><th class="n">Change</th><th class="n">Fair</th><th class="n">Best price</th><th class="n">Value</th><th class="n">Betfair</th><th>Backing</th><th class="n">New money</th><th>Trend</th></tr></thead>
        <tbody>${runners.map((r) => grow(r, maxShare, pickNum, tipped, ref.code, placing)).join("")}</tbody></table></div>
      <details class="help"><summary>What the columns mean</summary><dl>
        <dt>Pool</dt><dd>The share of the tote win pool on this runner.</dd>
        <dt>Change</dt><dd>How far that share has risen since the pool opened, in points.</dd>
        <dt>Fair</dt><dd>Betfair's price with the margin taken out, or the tote's where Betfair has none.</dd>
        <dt>Value</dt><dd>How far the best bookmaker price is above the fair one. The record for backing these is in the table below.</dd>
        <dt>Backing</dt><dd>The share of waiting Betfair money that wants to back the runner.</dd>
        <dt>New money</dt><dd>An estimate of what Betfair has matched on it since opening.</dd>
        <dt>Agree</dt><dd>How many of the tote, Betfair, Sportsbet, PointsBet and BetR have it shortening.</dd></dl></details>`;
    const nb = el.querySelector(".grid"); nb.scrollLeft = sx;
    if (focus) nb.querySelector(`[data-num="${focus}"]`)?.focus({ preventScroll: true });
    el.querySelectorAll("canvas.spark").forEach(drawSpark);
  }
  $("detail").addEventListener("click", (e) => {
    const b = e.target.closest("[data-num]"); if (!b) return;
    const n = +b.dataset.num;
    state.expanded = state.expanded === n ? null : n;
    renderDetail();
  });

  function pickCard(p) {
    const why = p.reason === "money in"
      ? `Money is coming in, pool ${signed((p.share_delta || 0) * 100, 0)} points${p.price_move_pct != null ? `, price ${signed(p.price_move_pct, 0)}%` : ""}`
      : "The market favourite. No runner stands out on money";
    return `<div class="pick">
        <div><h3>Our pick${old() ? " that day" : ""}: ${p.number}. ${esc(name(p.name))}</h3><p class="mut">${why}${p.confirmed ? `, ${agree(p.confirm)}` : ""}${p.live ? ", moving now" : ""}.</p></div>
        <dl class="facts">${fact("Pool", pct(p.share))}${fact("Fair", px(p.fair_price))}${fact("Best", px(p.corp_best))}</dl>
        <p class="record">${recordLine(state.scores.pick, "How these picks have done")}</p></div>`;
  }

  function grow(r, maxShare, pickNum, tipped, code, placing) {
    const key = state.selected + ":" + r.number, pos = placing[r.number], share = r.tote_pool_share || 0;
    const prev = flash[key];
    flash[key] = share;
    const fl = prev != null && Math.abs(share - prev) > 0.001 ? (share > prev ? "fup" : "fdn") : "";
    const dv = r.share_delta != null ? r.share_delta * 100 : null, val = r.value_pct;
    const live = r.direction === "firming" && (r.share_delta_recent || 0) > 0.006;
    const open = state.expanded === r.number;
    const marks = [
      pos ? `<span class="tag ${pos === 1 ? "sun" : "dim"}">${placed[pos - 1] || pos + "th"}</span>` : r.number === pickNum ? `<span class="tag">Our pick</span>` : "",
      r.confirmed ? `<span class="up">${agree(r.confirm)}</span>` : live ? `<span class="up">moving now</span>` : r.direction === "firming" ? `<span class="up">shortening</span>` : "",
      tipped.has(r.number) ? "tipped" : "", r.best_bet ? "Sportsbet best bet" : "",
    ].filter(Boolean).join(" ");
    return `<tr class="${fl}"><td><button data-num="${r.number}" aria-expanded="${open}"><span class="no">${r.number}</span><span><span class="nm">${esc(runner(r.name))}</span>${marks ? `<small>${marks}</small>` : ""}</span></button></td>
        <td class="n">${pct(share)}<span class="bar ${r.direction === "drifting" ? "down" : r.direction === "firming" ? "up" : ""}" style="width:${(share / maxShare) * 100}%"></span></td>
        <td class="n ${dv > 0.5 ? "up" : dv < -0.5 ? "down" : ""}">${dv != null && Math.abs(dv) > 0.5 ? signed(dv, 0) : "–"}</td>
        <td class="n">${px(r.fair_price)}</td>
        <td class="n"><b>${px(r.corp_best)}</b>${r.corp_best_book ? ` <span class="bk">${esc(book(r.corp_best_book))}</span>` : ""}</td>
        <td class="n ${val > 0 ? "up" : ""}">${val != null ? signed(val, 0) + "%" : "–"}</td>
        <td class="n">${r.bf_back ? r.bf_back.toFixed(2) : "–"}</td>
        <td class="n">${r.bf_wom != null ? `<span class="wom"><i style="width:${(r.bf_wom * 100).toFixed(0)}%"></i></span>${(r.bf_wom * 100).toFixed(0)}%` : "–"}</td>
        <td class="n">${moneyShort(r.bf_money_est) || "–"}</td>
        <td><canvas class="spark" width="110" height="28" aria-hidden="true" data-points='${esc(JSON.stringify(r.share_spark || []))}' data-dir="${r.direction}"></canvas></td></tr>${open ? expandBlock(r, code) : ""}`;
  }

  function expandBlock(r, code) {
    const grey = code === "G", harness = code === "H";
    const books = Object.entries(r.corp || {}).sort((a, z) => z[1] - a[1]).map(([b, v]) => `${esc(book(b))} ${v.toFixed(2)}`).join(", ");
    // runner info, by code
    const info = grey
      ? fact("Box", r.barrier) + fact("Trainer", esc(r.trainer || "")) + fact("Best time", esc(r.best_time || ""))
      : fact(harness ? "Driver" : "Jockey", esc(name(r.jockey))) + fact("Trainer", esc(r.trainer || "")) + fact("Barrier", r.barrier) + fact("Weight", r.weight ? r.weight + " kg" : "");
    return `<tr class="more"><td colspan="10">${r.comment ? `<p>${esc(r.comment)}</p>` : ""}<dl>${info}
      ${fact("Career", esc(r.career || ""))}${fact("Run style", esc(say(r.speed_band)))}${fact("Last five", esc(r.last5 || ""))}${fact("Form rating", r.form_rating || "")}${fact("Sportsbet best bet", esc(r.best_bet || ""))}
      ${fact("Tote", px(r.tote_win))}${fact("TAB fixed", px(r.fixed_win))}${fact("Betfair back and lay", `${r.bf_back ?? "–"} / ${r.bf_lay ?? "–"}`)}${fact("Bookmakers", books)}
      ${fact("New Betfair money", moneyShort(r.bf_money_est))}${fact("Shortening on", confirmMarkets(r).join(", "))}</dl></td></tr>`;
  }

  function drawSpark(c) {
    const pts = JSON.parse(c.dataset.points || "[]").filter((v) => v != null);
    const dpr = Math.min(devicePixelRatio || 1, 2), W = 110, H = 28, pad = 3, x = c.getContext("2d");
    c.width = W * dpr; c.height = H * dpr; c.style.width = W + "px"; c.style.height = H + "px"; x.scale(dpr, dpr);
    if (pts.length < 2) return;
    const mn = Math.min(...pts), mx = Math.max(...pts), rg = (mx - mn) || 1;
    const col = c.dataset.dir === "firming" ? "#6fdc9f" : c.dataset.dir === "drifting" ? "#ff9d8f" : "#94c0c3";
    const X = (i) => pad + (i / (pts.length - 1)) * (W - 2 * pad);
    const Y = (v) => mx === mn ? H / 2 : H - pad - ((v - mn) / rg) * (H - 2 * pad);
    x.beginPath(); pts.forEach((v, i) => i ? x.lineTo(X(i), Y(v)) : x.moveTo(X(i), Y(v)));
    x.strokeStyle = col; x.lineWidth = 1.8; x.stroke();
    x.beginPath(); x.arc(X(pts.length - 1), Y(pts[pts.length - 1]), 2.4, 0, 7); x.fillStyle = col; x.fill();
  }

  // ---------- alerts ----------
  let alertsOn = false, audioCtx = null;
  const alerted = new Set();
  function beep() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.connect(g); g.connect(audioCtx.destination); o.type = "sine";
      o.frequency.setValueAtTime(1046, audioCtx.currentTime);
      o.frequency.setValueAtTime(1568, audioCtx.currentTime + 0.09);
      g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.18, audioCtx.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.28);
      o.start(); o.stop(audioCtx.currentTime + 0.3);
    } catch {}
  }
  $("alerts").onclick = () => {
    alertsOn = !alertsOn;
    $("alerts").setAttribute("aria-pressed", alertsOn);
    if (alertsOn) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch {}
      if (window.Notification && Notification.permission === "default") Notification.requestPermission();
      beep();  // confirm it's on (and unlock audio via the user gesture)
      // don't fire for signals already on screen when enabling
      state.movers.forEach((m) => { if ((m.confirm || 0) >= 3) alerted.add(m.race_key + ":" + m.number); });
    }
  };
  function checkAlerts() {
    if (!alertsOn || state.mode !== "live") return;
    for (const m of state.movers) {
      if ((m.confirm || 0) < 3) continue;            // only strong multi-market steam
      const k = m.race_key + ":" + m.number;
      if (alerted.has(k)) continue;
      alerted.add(k);
      beep();
      if (window.Notification && Notification.permission === "granted") {
        new Notification(`${name(m.runner)} is shortening`, {
          body: `${name(m.venue)} R${m.race_no}, pool ${signed(m.share_delta * 100)} points, ${agree(m.confirm)}`,
          silent: true,
        });
      }
      break;  // at most one alert per update
    }
  }

  // ---------- chrome ----------
  for (const id of ["board", "signals", "firm"]) $(id).addEventListener("click", (e) => {
    const b = e.target.closest("[data-key]"); if (!b) return;
    const k = b.dataset.key; select(k, true);
    if (id === "board") $("board").querySelector(`[data-key="${CSS.escape(k)}"]`)?.focus({ preventScroll: true });
  });
  $("conf-filter").onclick = () => {
    state.confirmedOnly = !state.confirmedOnly;
    $("conf-filter").setAttribute("aria-pressed", state.confirmedOnly);
    renderSignals();
  };
  $("code-filters").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    state.codeFilter = b.dataset.code;
    document.querySelectorAll("#code-filters button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    renderBoard();
  });
  // Panels fold to their heading; remembered.
  const panels = [...document.querySelectorAll("details[data-panel]")];
  try { const shut = JSON.parse(localStorage.getItem("mf-collapsed") || "[]"); panels.forEach((p) => { if (shut.includes(p.dataset.panel)) p.open = false; }); } catch {}
  panels.forEach((p) => p.addEventListener("toggle", () => { try { localStorage.setItem("mf-collapsed", JSON.stringify(panels.filter((x) => !x.open).map((x) => x.dataset.panel))); } catch {} }));
  setInterval(() => {
    if (old()) return;
    // Update time-to-go text in place, without rebuilding the list every second.
    document.querySelectorAll("#board [data-key]").forEach((b) => {
      const r = state.board.find((x) => x.race_key === b.dataset.key), t = b.querySelector(".ttg");
      if (r && t && !r.result_winner) { t.textContent = ttg(r.start_time); t.style.fontWeight = soon(r.start_time) ? 600 : 400; }
    });
    renderTop();
  }, 1000);

  const api = qs.get("api") || cfg.apiBase;
  if (api) { cfg.apiBase = api; liveConnect(); }
  else if (cfg.forceReplay) startCapture();
  else liveConnect();
})();
