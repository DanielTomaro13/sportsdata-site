#!/usr/bin/env python3
"""Render engines.html from engines.json, in the site's own look.

The split is deliberate. ``sportsdata-engines`` produces the DATA — it measures
its own coverage by pricing real boards through the same entry point the API
serves, and writes ``engines.json``. This script owns nothing but presentation,
so the engine package never learns about the site's markup, colours or layout,
and the site never imports the engine.

Regenerate whenever the engine ships markets:

    cd ../sportsdata-engines && .venv/bin/python -c \
      "from sportsdata_engines.showcase import showcase_data, pathlib; ..."
    python3 scripts/build_engines_page.py

The page is static: no fetch, nothing to fail at load. The header, footer and
head links come from scripts/build_shell.py, which this calls at the end.
"""

from __future__ import annotations

import html
import json
import pathlib

import build_shell

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "engines.json"
OUT = ROOT / "engines.html"

PRETTY = {
    "h2h": "head to head", "h2h_3way": "3-way", "line": "line",
    "total": "total points", "team_total_home": "home team total",
    "team_total_away": "away team total", "margin_bands": "winning margin",
    "btts": "both teams to score", "exact": "exact team score", "race": "race to N",
    "correct_score": "correct score", "double_chance": "double chance",
    "scoreless": "scoreless period", "particular_score": "first score type",
    "winner": "head to head", "handicap": "line",
    "team_total": "team totals", "both_team": "both teams to score",
    "first_half": "first half", "second_half": "second half", "period": "by quarter or half",
    "pra": "points + rebounds + assists", "saves_gk": "goalkeeper saves",
    "player_first_scorer": "first scorer", "player_goal_threshold": "player goals",
    "player_anytime_scorer:both_halves": "scores in both halves",
}
NAMES = {"afl": "AFL", "nfl": "NFL", "mma": "MMA"}
NOTES = {
    "h2h": "who wins", "exact": "one exact score for one team",
    "player_first_scorer": "needs the order of events, not only the score",
    "player_goal_threshold": "from that player's own average",
    "player_anytime_scorer:both_halves": "counted across the simulated games",
}


def label(item: str) -> str:
    return PRETTY.get(item, item.replace("_", " "))


def words(items: list[dict], key: str = "item") -> str:
    """The priced ones as a plain list."""
    return html.escape(", ".join(dict.fromkeys(label(i[key]) for i in items if i["status"] == "implemented")))


def sport_entry(node: dict) -> str:
    name = NAMES.get(node["sport"], node["sport"].replace("_", " ").capitalize())
    bits = [f'{node["implemented"]} markets']
    if node["blocked"]:
        bits.append(f'{node["blocked"]} waiting on data')
    if node["missing"]:
        bits.append(f'{node["missing"]} not built')
    rows = [("Match", words(node["team_families"]))]
    stats = node.get("stats") or []
    for entity, heading in (("player", "Player"), ("team", "Team"), ("match", "Totals")):
        rows.append((heading, words([s for s in stats if s["entity"] == entity], "stat")))
    rows.append(("Over", words([p for p in node["stat_periods"] if p["item"] != "match"])))
    todo = [label(x.get("stat") or x["item"]) for k in ("team_families", "stats", "player_bet_types", "stat_periods")
            for x in node.get(k) or [] if x["status"] != "implemented"]
    rows.append(("Not yet", html.escape(", ".join(dict.fromkeys(todo)))))
    lines = "".join(f"<div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in rows if v)
    return (f'<details><summary>{html.escape(name)}<span class="count">{", ".join(bits)}</span></summary>'
            f'<div class="wide"><dl class="pairs">{lines}</dl></div></details>')


def example_table(rows: list[dict]) -> str:
    who = {"home": "Home", "away": "Away"}
    body = []
    for row in rows:
        line = "" if row["line"] is None else f' {row["line"]:g}'
        odds = "" if row["odds"] is None else f'{row["odds"]:.2f}'
        err = "" if row["std_error"] is None else f'± {row["std_error"] * 100:.2f}'
        pick = who.get(row["selection"], row["selection"].replace("Home ", "Home player "))
        if row["market"] == "player_goal_threshold":
            line = f', {row["line"]:g} or more'
        body.append(
            f'<tr><td><b>{html.escape(label(row["market"]).capitalize())}</b><br>'
            f'<span class="note">{html.escape(NOTES.get(row["market"], row["note"]))}</span></td>'
            f'<td>{html.escape(pick)}{line}</td><td class="n">{row["probability"] * 100:.1f}%</td>'
            f'<td class="n">{err}</td><td class="n">{odds}</td></tr>')
    return ('<div class="panel scroll"><table><thead><tr><th>Market</th><th>Selection</th><th class="n">Chance</th>'
            '<th class="n">Error</th><th class="n">Fair price</th></tr></thead>'
            f"<tbody>{''.join(body)}</tbody></table></div>")


def render(data: dict) -> str:
    n, sports = data["totals"].get("implemented", 0), len(data["sports"])
    listing = "\n".join(sport_entry(s) for s in data["sports"])
    title = f"Pricing Engines: {n} Markets Across {sports} Sports"
    desc = (f"What the sportsdata pricing engines can price: {n} betting markets across {sports} sports, "
            "from simulated games, with the error shown.")
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title} | sportsdata</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="https://sportsdata-ai.com/engines.html">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<meta property="og:type" content="website">
<meta property="og:site_name" content="sportsdata">
<meta property="og:url" content="https://sportsdata-ai.com/engines.html">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="https://sportsdata-ai.com/assets/og-cover.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="https://sportsdata-ai.com/assets/og-cover.jpg">
<!-- shell:head -->
<!-- /shell:head -->
<script type="application/ld+json">
{{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    {{ "@type": "ListItem", "position": 1, "name": "Home", "item": "https://sportsdata-ai.com/" }},
    {{ "@type": "ListItem", "position": 2, "name": "Pricing engines", "item": "https://sportsdata-ai.com/engines.html" }}
  ]
}}
</script>
</head>
<body>
<!-- shell:top -->
<!-- /shell:top -->
<main id="main-content">
<div class="wrap lede">
  <p class="crumbs"><a href="/">Home</a> / <span aria-current="page">Pricing engines</span></p>
  <h1>{n} markets, {sports} sports</h1>
  <p class="big">The engines play a game out many times and count what happens. That gives a fair price for a market, with no bookmaker margin in it.</p>
</div>

<section class="wrap rise tight" id="example">
  <h2 class="mid">One AFL game, priced</h2>
  <p>The error is how far a simulated chance can be off by luck alone. A gap smaller than that means nothing.</p>
  {example_table(data["example"])}
</section>

<section class="wrap rise" id="coverage">
  <div class="side">
    <div><h2>By sport</h2><p>Open one to see its markets.</p></div>
    <div class="rows">
{listing}
    </div>
  </div>
  <p class="note gap">Generated from the engines' own coverage report, market vocabulary {html.escape(str(data['vocabulary_version']))}. Information only, not betting advice. 18+.</p>
</section>
</main>
<!-- shell:foot -->
<!-- /shell:foot -->
</body>
</html>
"""


def main() -> None:
    data = json.loads(DATA.read_text(encoding="utf-8"))
    page = build_shell.stamp("engines.html", render(data), build_shell.counts())
    OUT.write_text(page, encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
