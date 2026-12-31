/* Loads catalogue.json once and searches it. Used by the home page and search.html.
   Everything here runs in the browser: no question is sent anywhere. */
(() => {
  /* The generator files these under "sport", but they quote prices. Grouped here so the
     filters on the home page tell the truth; drop an id once gen-catalogue.py tags it. */
  const PRICED = new Set(["actionnetwork", "manifold", "matchbook", "parlayapi", "puntersedge", "smarkets", "sxbet"]);
  const STOP = new Set("a an and any are at be best by compare can did do does for from get give has have how i in is it its last latest list me my next of on or out over s show the their there this to today tonight up us was were what whats when where which who whos will with you your".split(" "));
  const SAME = {
    price: ["odds", "price"], bookie: ["bookmaker", "odds"], bookmaker: ["bookmaker", "odds"], horse: ["racing"], horses: ["racing"],
    race: ["race", "racing"], greyhound: ["racing", "greyhound"], injured: ["injury", "injurie"], injury: ["injury", "injurie"],
    ladder: ["ladder", "standing"], table: ["standing", "ladder"], standing: ["standing", "ladder"], result: ["result", "score"],
    epl: ["premierleague", "premier"], soccer: ["soccer", "football"], tipping: ["tip"], team: ["team"], lap: ["lap"], fixture: ["fixture", "match", "game", "schedule"], ranked: ["ranking"], rank: ["ranking"],
  };
  const stem = (w) => w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
  const words = (t) => (t || "").toLowerCase().match(/[a-z0-9]+/g) || [];
  const shut = (s) => (s.split("(").length > s.split(")").length ? s.slice(0, s.lastIndexOf(" (")) : s);
  const first = (d, max = 96) => {
    const t = (d || "").replace(/\s+/g, " ").replace(/ [—–] /g, ", ").trim()
      .replace(/^[A-Z][A-Z' ]{7,}[A-Z](?= )/, (m) => m[0] + m.slice(1).toLowerCase())
      .replace(/\b(incl|e\.g|i\.e|vs|etc|approx)\.(?= )/gi, "$1\u2024");   // not the end of a sentence
    const s = (t.match(/^.{20,}?[.!?](?=\s|$)/) || [t])[0].replace(/\.$/, "").replace(/\u2024/g, ".");
    if (s.length <= max) return s;
    const cut = s.slice(0, max), at = Math.max(cut.lastIndexOf(", "), cut.lastIndexOf(" ("), cut.lastIndexOf(" - "), cut.lastIndexOf("; "), cut.lastIndexOf(": "));
    return at > 34 ? shut(cut.slice(0, at)) : shut(cut.slice(0, cut.lastIndexOf(" "))).replace(/,?( (and|or|of|the|a|an|with|for|to|in))+$/, "") + "…";
  };
  let ready = null;
  const load = () => ready ??= fetch("/catalogue.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((c) => {
    const df = {};
    const tools = [];
    for (const p of c.providers) {
      p.odds = p.kind === "gambling" || PRICED.has(p.id);
      const own = new Set([...words(p.name), ...words(p.id)].map(stem));
      for (const t of p.tools) {
        t.p = p;
        t.acts = /_place_bet$|changes your real|writes to your|real money|stakes real/i.test(t.name + " " + t.desc);
        t.nw = new Set(words(t.name.replace(/_/g, " ")).map(stem));
        t.dw = new Set(words(t.desc).map(stem));
        t.pw = own;
        for (const w of new Set([...t.nw, ...t.dw, ...own])) df[w] = (df[w] || 0) + 1;
        tools.push(t);
      }
    }
    return { providers: c.providers, tools, df, counts: { providers: c.providers.length, tools: tools.length } };
  });
  /* rank tools by how rare the matching words are, and where they match */
  const find = (c, q) => {
    const all = words(q).map(stem);
    const terms = all.filter((w) => !STOP.has(w));
    const groups = (terms.length ? terms : all).map((w) => SAME[w] || [w]);
    if (!groups.length) return [];
    const out = [];
    for (const t of c.tools) {
      let s = 0, hit = 0;
      for (const g of groups) {
        let b = 0;
        for (const w of g) {
          const idf = Math.log(1 + c.tools.length / (1 + (c.df[w] || 0)));
          let m = t.pw.has(w) ? 3 : t.nw.has(w) ? 2.4 : t.dw.has(w) ? 1 : 0;
          if (!m) for (const n of t.pw) if (n.length > w.length && n.endsWith(w)) { m = 2; break; }
          if (!m && w.length > 3) for (const n of t.nw) if (n.startsWith(w)) { m = 1.6; break; }
          b = Math.max(b, m * idf);
        }
        if (b) hit++;
        s += b;
      }
      if (hit) out.push({ t, s: s * (hit / groups.length) ** 2 * (t.acts ? .5 : 1) * (t.p.byo ? .92 : 1), all: hit === groups.length });
    }
    return out.sort((a, b) => b.s - a.s);
  };
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  window.Catalogue = { load, find, first, esc };
})();
