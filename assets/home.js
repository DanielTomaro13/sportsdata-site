/* Home page: the tool map, the tool browser and the recorded run. */
(() => {
  const $ = (id) => document.getElementById(id);
  const { load, find, first, esc } = window.Catalogue;
  const STILL = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const WIDE = matchMedia("(min-width: 861px)");
  let cat = null;

  /* ---------- the map: one dot a tool, one cluster a provider ---------- */
  const viz = $("viz"), cv = $("map"), cx = cv.getContext("2d"), labels = $("labels");
  const GOLD = Math.PI * (3 - Math.sqrt(5));
  let W = 0, H = 0, nodes = [], lit = new Map(), hot = null, t0 = 0, seen = true, raf = 0;
  const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

  function pack() {
    // walk out along a spiral and drop each cluster in the first gap it fits, leaving room for the question
    const placed = [], gap = .8, hole = 6;
    nodes = cat.providers.map((p) => ({ p, r: .66 * Math.sqrt(p.count) + .5 })).sort((a, b) => (hash(a.p.id) % 97) - (hash(b.p.id) % 97));
    for (const n of nodes) {
      for (let k = 0; ; k++) {
        const a = k * .19, d = hole + n.r + k * .03;
        n.u = Math.cos(a) * d; n.v = Math.sin(a) * d;
        if (placed.every((m) => Math.hypot(m.u - n.u, m.v - n.v) > m.r + n.r + gap)) break;
      }
      placed.push(n);
    }
  }
  function size() {
    const b = viz.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    W = b.width; H = b.height;
    cv.width = W * dpr; cv.height = H * dpr;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!nodes.length) return;
    const ex = Math.max(...nodes.map((n) => Math.abs(n.u) + n.r)), ey = Math.max(...nodes.map((n) => Math.abs(n.v) + n.r));
    const k = Math.min((W / 2 - 6) / ex, (H / 2 - 16) / ey), sx = Math.min(1.16, (W / 2 - 6) / (ex * k));
    for (const n of nodes) { n.x = W / 2 + n.u * k * sx; n.y = H / 2 + n.v * k; n.R = n.r * k; }
    label(); draw(performance.now());
  }
  function label() {
    const top = [...lit.keys()].slice(0, W < 520 ? 3 : 5);
    const mid = labels.querySelector(".mid");
    labels.replaceChildren(mid);
    const boxes = [[W / 2 - 80, H / 2 - 44, W / 2 + 80, H / 2 + 44]];
    for (const n of hot && !top.includes(hot) ? [...top, hot] : top) {
      const s = document.createElement("span");
      s.textContent = n === hot ? `${n.p.name}, ${n.p.count} tools` : n.p.name;
      if (n === hot) s.className = "hover";
      labels.append(s);
      const w = s.offsetWidth / 2, h = s.offsetHeight / 2;
      const x = Math.min(Math.max(n.x, w), W - w);
      const spots = [n.y - n.R - h - 5, n.y + n.R + h + 5, n.y - n.R - h - 34, n.y + n.R + h + 34];
      const hit = (y) => y < h || y > H - h || boxes.some((b) => x + w > b[0] && x - w < b[2] && y + h > b[1] && y - h < b[3]);
      const y = spots.find((v) => !hit(v)) ?? Math.max(h, spots[0]);
      boxes.push([x - w, y - h, x + w, y + h]);
      s.style.left = x + "px"; s.style.top = y + "px";
    }
  }
  function draw(now) {
    const t = now / 1000, age = Math.min((now - t0) / 900, 1);
    cx.clearRect(0, 0, W, H);
    const small = W < 520;
    for (const n of nodes) {
      const hits = lit.get(n), c = n.p.count, step = n.R / Math.sqrt(c + .6);
      const ox = STILL ? 0 : Math.sin(t * .5 + n.u) * 1.6, oy = STILL ? 0 : Math.cos(t * .43 + n.v) * 1.6;
      const spin = STILL ? 0 : t * .05 * (n.u > 0 ? 1 : -1);
      const base = Math.min(Math.max(step * .39, small ? 1.1 : 1.7), 3.4);
      for (let i = 0; i < c; i++) {
        const on = hits?.has(i), d = step * Math.sqrt(i + .5), a = i * GOLD + spin;
        cx.fillStyle = on ? "#ffcf4d" : n === hot ? "#fff" : hits ? "#fff" : "#94c0c3";
        cx.beginPath();
        cx.arc(n.x + ox + Math.cos(a) * d, n.y + oy + Math.sin(a) * d, on ? base * (1 + .55 * age) : base, 0, 7);
        cx.fill();
      }
      if (!hits) continue;
      // matching tools send their dots to the question in the middle
      const mx = W / 2, my = H / 2, dx = mx - n.x, dy = my - n.y, L = Math.hypot(dx, dy);
      const hole = Math.min(W, H) * .125, from = n.R / L, to = Math.max(1 - hole / L, from), bend = (n.u * n.v > 0 ? 1 : -1) * .16;
      const many = Math.round(Math.max(24, (L - hole - n.R) / (small ? 2.6 : 2.2)));
      cx.fillStyle = "#ffcf4d";
      for (let i = 0; i < many; i++) {
        const k = STILL ? i / many : (i / many + t * .11) % 1;
        if (k > age) continue;
        // two loose lanes, each dot a little off the line
        const j = ((i * 7919) % 101) / 101 - .5, f = from + (to - from) * k, arch = Math.sin(f * Math.PI);
        const s = arch * bend * (i & 1 ? 1 : -.45) + j * .022;
        cx.globalAlpha = Math.min(1, k * 8, (1 - k) * 8 + .1);
        cx.beginPath();
        cx.arc(n.x + dx * f - dy * s, n.y + dy * f + dx * s, (small ? .9 : 1.2) + (i % 3) * .28, 0, 7);
        cx.fill();
      }
      cx.globalAlpha = 1;
    }
  }
  const loop = (now) => { raf = 0; draw(now); if (seen && !STILL && !document.hidden) raf = requestAnimationFrame(loop); };
  const wake = () => { if (!raf && nodes.length) raf = requestAnimationFrame(loop); };
  const at = (e) => {
    const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    let best = null, bd = 1e9;
    for (const n of nodes) { const d = Math.hypot(n.x - x, n.y - y) - n.R; if (d < 9 && d < bd) { best = n; bd = d; } }
    return best;
  };
  cv.addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; const n = at(e); if (n === hot) return; hot = n; cv.style.cursor = n ? "pointer" : ""; label(); wake(); });
  cv.addEventListener("pointerleave", () => { if (!hot) return; hot = null; label(); wake(); });
  cv.addEventListener("click", (e) => { const n = at(e); if (n) showProvider(n.p.id); });

  /* ---------- a question, answered by the catalogue ---------- */
  const trace = $("trace"), asks = [...document.querySelectorAll("#asks .tab")];
  function ask(q) {
    asks.forEach((b) => b.setAttribute("aria-pressed", b.textContent === q));
    const full = find(cat, q).filter((r) => r.all && !r.t.acts);
    const byP = new Map();
    for (const r of full.slice(0, 40)) { if (!byP.has(r.t.p)) byP.set(r.t.p, []); byP.get(r.t.p).push(r.t); }
    const node = new Map(nodes.map((n) => [n.p, n]));
    lit = new Map([...byP].slice(0, 8).map(([p, ts]) => [node.get(p), new Set(ts.map((t) => p.tools.indexOf(t)))]));
    labels.querySelector(".mid").textContent = q.length > 46 ? q.slice(0, 44) + "…" : q;
    t0 = performance.now();
    label(); wake(); if (STILL) draw(t0 + 1e4);
    const picks = [...byP].slice(0, 4);
    trace.innerHTML = picks.length
      ? picks.map(([p, ts], i) => `<li style="--i:${i}"><a href="#feeds" data-tool="${esc(ts[0].name)}"><b>${esc(p.name)}</b> ${esc(first(ts[0].desc, 72))}</a></li>`).join("")
      : `<li class="none"><span>No tool matches all of that. Try fewer words, or <a href="#feeds">browse the list</a>.</span></li>`;
  }
  trace.addEventListener("click", (e) => { const a = e.target.closest("[data-tool]"); if (a) { e.preventDefault(); showTool(a.dataset.tool); } });
  $("asks").addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b && cat) { $("q").value = ""; ask(b.textContent); } });
  $("askf").addEventListener("submit", (e) => { if (!cat) return; e.preventDefault(); const q = $("q").value.trim(); if (q) ask(q); });

  /* ---------- the tool browser ---------- */
  const provs = $("provs"), fq = $("fq"), kinds = [...document.querySelectorAll("#kinds .tab")];
  let kind = "all", open = null, openTool = null, every = false;
  const keep = { all: () => true, stats: (p) => !p.odds, odds: (p) => p.odds, free: (p) => !p.byo };
  const match = (p, ws) => ws.length ? p.tools.filter((t) => { const hay = (t.name + " " + t.desc + " " + p.name).toLowerCase(); return ws.every((w) => hay.includes(w)); }) : p.tools;
  function tool(t) {
    const args = t.args?.length
      ? `<dl>${t.args.map((a) => `<dt>${esc(a.n)} <i>${esc(a.t)}${a.r ? ", required" : ""}</i></dt>`).join("")}</dl>`
      : `<p class="note">Takes no arguments.</p>`;
    return `<details${t.name === openTool ? " open" : ""}><summary><b>${esc(t.name)}</b>${esc(first(t.desc))}</summary>`
      + (t.acts ? `<p class="note">This one changes your own account. It needs your login and does nothing without it.</p>` : "")
      + args + (t.example ? `<p class="note">What comes back</p><pre tabindex="0">${esc(t.example)}</pre>` : "") + `</details>`;
  }
  function browse() {
    const ws = fq.value.toLowerCase().match(/\S+/g) || [];
    const list = cat.providers.map((p) => ({ p, ts: keep[kind](p) ? match(p, ws) : [] })).filter((x) => x.ts.length);
    if (WIDE.matches && !list.some((x) => x.p.id === open)) open = list[0]?.p.id;
    const cut = !WIDE.matches && !every && !ws.length && list.length > 12;
    const shown = cut ? list.filter((x, i) => i < 10 || x.p.id === open) : list;
    provs.innerHTML = shown.map(({ p, ts }) => {
      const on = p.id === open;
      const notes = [p.byo && `Needs your own ${p.name} key.`, p.odds && "Some of these only answer from certain countries.", p.verified === false && "Written from the provider's documentation and not yet checked live."].filter(Boolean).join(" ");
      return `<li><button aria-expanded="${on}" data-id="${esc(p.id)}">${esc(p.name)}<span>${ts.length}</span></button>`
        + (on ? `<div class="tools" tabindex="-1"><h3>${esc(p.name)}</h3><p class="note">${ts.length === p.count ? p.count : `${ts.length} of ${p.count}`} tool${p.count === 1 ? "" : "s"}. ${esc(notes)}</p>${ts.map(tool).join("")}</div>` : "") + `</li>`;
    }).join("") + (cut ? `<li><button class="more">Show all ${list.length}</button></li>` : "") || `<li class="note">No tool matches that.</li>`;
    $("found").textContent = `${list.length} provider${list.length === 1 ? "" : "s"}, ${list.reduce((n, x) => n + x.ts.length, 0)} tools`;
  }
  provs.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.classList.contains("more")) { every = true; browse(); provs.querySelectorAll("button")[10]?.focus({ preventScroll: true }); return; }
    const id = b.dataset.id, y = provs.scrollTop;
    open = open === id && !WIDE.matches ? null : id; openTool = null;
    browse(); provs.scrollTop = y;
    const now = provs.querySelector(`[data-id="${CSS.escape(id)}"]`);
    now.focus({ preventScroll: true });
    if (!WIDE.matches && open) now.scrollIntoView({ block: "start", behavior: "instant" });
  });
  kinds.forEach((b) => b.addEventListener("click", () => { kind = b.dataset.kind; kinds.forEach((k) => k.setAttribute("aria-pressed", k === b)); every = false; browse(); provs.scrollTop = 0; }));
  fq.addEventListener("input", () => { openTool = null; if (!WIDE.matches) open = null; browse(); provs.scrollTop = 0; });
  WIDE.addEventListener("change", () => cat && browse());
  function showProvider(id, name) {
    fq.value = ""; kind = "all"; kinds.forEach((k) => k.setAttribute("aria-pressed", k.dataset.kind === "all"));
    open = id; openTool = name || null; browse();
    const b = provs.querySelector(`[data-id="${CSS.escape(id)}"]`);
    provs.scrollTop = b.offsetTop - provs.offsetTop - 60;
    const box = provs.querySelector(".tools"), d = box.querySelector("details[open]");
    if (d && WIDE.matches) box.scrollTop = d.offsetTop - 10;
    (WIDE.matches ? $("feeds") : d || b).scrollIntoView({ block: "start" });
    (d?.firstElementChild || b).focus({ preventScroll: true });
  }
  const showTool = (name) => { const t = cat.tools.find((x) => x.name === name); if (t) showProvider(t.p.id, name); };

  load().then((c) => {
    cat = c;
    for (const el of document.querySelectorAll("[data-cat]")) if (c.counts[el.dataset.cat]) el.textContent = c.counts[el.dataset.cat];
    pack(); size(); browse();
    ask(asks[0].textContent);
    const want = new URLSearchParams(location.search).get("tool");  // links from search.html
    if (want) showTool(want);
    new ResizeObserver(size).observe(viz);
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(viz);
    document.addEventListener("visibilitychange", () => document.hidden || wake());
    document.fonts?.ready.then(label);
  }).catch(() => {
    $("vizn").textContent = "The tool list didn't load. Refresh to try again.";
    provs.innerHTML = `<li class="note">The tool list didn't load. Refresh to try again, or <a href="https://github.com/DanielTomaro13/sportsdata-mcp">read it on GitHub</a>.</li>`;
  });

  /* ---------- the recorded run ---------- */
  const run = $("run"), picks = [...document.querySelectorAll("#runs .tab")];
  const GW = window.GATEWAY_URL;
  const table = (rows) => {
    const [head, ...body] = rows.map((r) => r.split("|").slice(1, -1).map((c) => c.replace(/\*\*/g, "").trim()));
    const best = head.map((_, i) => { const v = body.map((r) => parseFloat(r[i])); return i && v.every((x) => x > 0) ? Math.max(...v) : null; });
    return `<div class="scroll"><table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${body.map((r) => `<tr>${r.map((c, i) => `<td${best[i] && parseFloat(c) === best[i] ? ' class="best"' : ""}>${c}</td>`).join("")}</tr>`).join("")}</table></div>`;
  };
  function answer(text) {
    return esc(text).split(/\n{2,}|\n(?=\|)|(?<=\|)\n(?!\|)/).filter((b) => b.trim()).reduce((out, b) => {
      if (/^\|/.test(b)) { if (!/^\|[\s|:-]+\|$/.test(b)) (out.at(-1)?.push ? out.at(-1) : (out.push([]), out.at(-1))).push(b); } else out.push(b);
      return out;
    }, []).map((b) => Array.isArray(b) ? table(b) : `<p>${b}</p>`).join("");
  }
  function show(q, r, live) {
    const calls = r.tool_calls.filter((c) => c.tool !== "final_answer");  // that one is the agent writing its reply
    run.classList.remove("go"); void run.offsetWidth;
    run.innerHTML = `<p class="q">${esc(q)}</p><div><p class="note">Tools it called</p><ol>${calls.map((c, i) => `<li style="--i:${i}"><code>${esc(c.tool)}</code><span class="note">${(c.latency_ms / 1000).toFixed(1)} s</span></li>`).join("")}</ol></div><div class="ans" style="--n:${calls.length}">${answer(r.answer)}</div>`;
    $("runwhen").textContent = live ? "Run just now." : $("runwhen").dataset.recorded;
    run.classList.add("go");
  }
  picks.forEach((b) => b.addEventListener("click", async () => {
    picks.forEach((k) => k.setAttribute("aria-pressed", k === b));
    const id = b.dataset.run;
    try {
      const fb = await fetch("/demo-fallback.json").then((r) => r.json());
      if (GW) try {
        const r = await fetch(`${GW}/demo/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt_id: id }) });
        if (r.ok) { const j = await r.json(); return show(j.prompt || fb.prompt_text[id], j, true); }
      } catch {}
      show(fb.prompt_text[id], fb.runs[id], false);
    } catch { run.innerHTML = `<p>The recording didn't load. Refresh to try again.</p>`; }
  }));

  /* ---------- optional analytics hook, off unless ANALYTICS_URL is set in index.html ---------- */
  const url = window.ANALYTICS_URL, KEY = "sd-analytics-consent";
  if (url) {
    const go = () => { const s = document.createElement("script"); s.async = true; s.dataset.goatcounter = url; s.src = "https://gc.zgo.at/count.js"; document.head.append(s); };
    let was = null; try { was = localStorage.getItem(KEY); } catch {}
    if (was === "granted") go();
    else if (was !== "denied") {
      const bar = document.createElement("div");
      bar.className = "consent"; bar.setAttribute("role", "dialog"); bar.setAttribute("aria-label", "Analytics consent");
      bar.innerHTML = `<p>We'd like to count page views with a script that sets no cookies and holds no personal data. Nothing loads unless you say yes. <a href="/privacy.html">Privacy policy</a></p><div class="row"><button class="btn sun" data-c="granted">Allow</button><button class="btn line" data-c="denied">No thanks</button></div>`;
      bar.addEventListener("click", (e) => { const c = e.target.closest("[data-c]")?.dataset.c; if (!c) return; try { localStorage.setItem(KEY, c); } catch {} bar.remove(); if (c === "granted") go(); });
      document.body.append(bar);
    }
  }
})();
