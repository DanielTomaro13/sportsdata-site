#!/usr/bin/env python3
"""Stamp the shared parts of every page: head links, header, footer, FAQ and counts.

    python3 scripts/build_shell.py          # rewrite the pages in place
    python3 scripts/build_shell.py --check  # exit 1 if any page is out of date

There is no build step on the server, so each page is a complete HTML file. This script
only fills the regions between `<!-- shell:NAME -->` and `<!-- /shell:NAME -->` comments,
so the header or a FAQ answer is written once, here, and never drifts between pages.

Run it after changing anything below, or after replacing catalogue.json.
"""

from __future__ import annotations

import html
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]

# page -> which header link is the current one
PAGES = {
    "index.html": "",
    "agents.html": "/agents.html",
    "engines.html": "",
    "about.html": "/about.html",
    "search.html": "/search.html",
    "sitemap.html": "",
    "terms.html": "",
    "privacy.html": "",
    "accessibility.html": "",
    "thanks.html": "",
    "404.html": "",
    "maintenance.html": "",
}


def mm(path: str, medium: str) -> str:
    """A tagged MarketMover link. `medium` names the spot on the page."""
    return f"https://marketmover.net/{path}?utm_source=sportsdata&amp;utm_medium={medium}&amp;utm_campaign=crosspromo"


NAV = [
    ("/#feeds", "Tools"),
    ("/agents.html", "Agents"),
    ("/about.html", "How it works"),
    ("/search.html", "Search"),
    (mm("", "nav"), "MarketMover"),
    ("https://danieltomaro.com", "Daniel Tomaro"),
]

# Slim strip above the main nav. SportsData is this site; the rest open in a new tab.
SITES = [
    ("https://f1slam.com", "F1 Slam"),
    ("https://nba82-0.com", "NBA 82-0"),
    ("https://afl23-0.com", "AFL 23-0"),
    ("https://mlb162-0.com", "MLB 162-0"),
    ("https://nrl24-0.com", "NRL 24-0"),
    ("https://nbl33-0.com", "NBL 33-0"),
    ("https://grandtennisslam.com", "Grand Tennis Slam"),
    ("https://footballinvincibles.com", "Football Invincibles"),
    ("https://cricket-sweep.com", "Cricket Sweep"),
    ("https://golf-slam.com", "Golf Slam"),
    ("/", "SportsData"),
    (mm("", "sites"), "MarketMover"),
    ("https://danieltomaro.com", "Daniel Tomaro"),
]

GAMES = [
    ("AFL 23-0", "https://afl23-0.com"),
    ("NRL 24-0", "https://nrl24-0.com"),
    ("NBA 82-0", "https://nba82-0.com"),
    ("NBL 33-0", "https://nbl33-0.com"),
    ("MLB 162-0", "https://mlb162-0.com"),
    ("Invincibles", "https://footballinvincibles.com"),
    ("F1 Slam", "https://f1slam.com"),
    ("Tennis Slam", "https://grandtennisslam.com"),
]

# The answers are visible on the home page and on about.html, and the same text goes into
# the FAQPage structured data on the home page. Google requires those to match.
FAQ = [
    ("What is an MCP server for sports data?",
     "MCP, the Model Context Protocol, is an open standard that lets an AI app call outside tools. This server gives "
     "it tools for sports data and bookmaker odds, so Claude Desktop or Cursor can look up real fixtures, stats and "
     "prices instead of answering from memory."),
    ("How much does sportsdata cost?",
     "Nothing. The server and the agents app are both free and MIT licensed, with no account to make. The agents app "
     "needs your own model key, and you pay your model provider for what you use. "
     '<a href="https://ko-fi.com/danieltomaro" target="_blank" rel="noopener">Donations on Ko-fi</a> are voluntary and unlock nothing.'),
    ("Which sports and bookmakers are covered?",
     "More than 80 providers. Sports include AFL, NRL, NBA, MLB, NFL, NHL, EPL, cricket, golf, tennis, F1, UFC, and "
     "horse, harness and greyhound racing. Prices come from bookmakers including Sportsbet, TAB, Pinnacle, Unibet, "
     "PointsBet, Ladbrokes, Neds, betr, Dabble and FanDuel, from betting exchanges, and from the Kalshi and Polymarket "
     'prediction markets. <a href="/#feeds">Browse every tool</a>.'),
    ("How do I install it in Claude Desktop or Cursor?",
     "Any MCP app can run it with one line: <code>uvx sportsdata-mcp serve</code>. There is also a download that needs "
     "no Python: unzip it, then run <code>./sportsdata-mcp setup</code>. "
     '<a href="/thanks.html">Step by step</a>.'),
    ("Do I need my own API keys?",
     "For most providers, no. Some need a key you get from that provider yourself, and the tool browser says which."),
    ("Does sportsdata give betting advice?",
     "No. It returns prices, stats, fixtures and model outputs for information only. Nothing here is betting or "
     "financial advice, and it is for adults aged 18 and over."),
    ("Is my data sent anywhere?",
     "The server runs on your own computer and talks straight to each data provider, so your conversations and keys "
     "never reach us. This website counts page views with Cloudflare Web Analytics, which sets no cookies and does not "
     "follow you to other sites."),
]

BEACON = """<!-- Cloudflare Web Analytics. The token is a public site identifier, not a secret. It sets no
     cookies and does not track across sites, which is why there is no cookie banner. -->
<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "5740db870bb34d4b844d2a9d8cce3455"}'></script>"""


def head() -> str:
    return """<meta name="theme-color" content="#006a70">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/inter-tight.woff2" as="font" type="font/woff2" crossorigin>
<style>@media(prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>
<link rel="stylesheet" href="/assets/site.css">
<script src="/assets/site.js" defer></script>"""


def link(href: str, text: str, current: bool = False, current_value: str = "page") -> str:
    out = ' target="_blank" rel="noopener"' if href.startswith("http") else ""
    cur = f' aria-current="{current_value}"' if current else ""
    return f'<a href="{href}"{out}{cur}>{text}</a>'


def sites() -> str:
    links = "\n    ".join(link(h, t, h == "/", "true") for h, t in SITES)
    return f"""<div class="sites"><div class="wrap">
  <button type="button" popovertarget="sites">Sites</button>
  <nav id="sites" popover aria-label="Our sites">
    {links}
  </nav>
</div></div>"""


def top(current: str) -> str:
    links = "\n    ".join(link(h, t, h == current) for h, t in NAV)
    return f"""<a class="skip" href="#main-content">Skip to content</a>
<div class="chrome">
{sites()}
<header class="top"><div class="wrap">
  <a class="home" href="/">sportsdata</a>
  <button type="button" popovertarget="menu">Menu</button>
  <nav id="menu" popover aria-label="Main">
    {links}
  </nav>
</div></header>
</div>"""


def foot(page: str) -> str:
    spot = page.split("/")[0].removesuffix(".html").replace("index", "home")
    cols = [
        [("/#feeds", "Tools"), ("/agents.html", "Agents"), ("/about.html", "How it works"),
         ("/engines.html", "Pricing engines")],
        [("/#get", "Get it"), ("https://github.com/DanielTomaro13/sportsdata-mcp", "Server source"),
         ("https://github.com/DanielTomaro13/sportsdata-agents", "Agents source"),
         ("https://ko-fi.com/danieltomaro", "Support on Ko-fi"), ("mailto:danieltomaro@icloud.com", "Contact"),
         ("https://danieltomaro.com", "Daniel Tomaro")],
        [("/search.html", "Search"), ("/sitemap.html", "Sitemap"), ("/terms.html", "Terms"), ("/privacy.html", "Privacy"),
         ("/accessibility.html", "Accessibility"), (mm("", f"footer_{spot}"), "MarketMover")],
    ]
    lists = "\n  ".join("<ul>" + "".join(f"<li>{link(h, t)}</li>" for h, t in c) + "</ul>" for c in cols)
    games = " ".join(link(h, t) for t, h in GAMES)
    return f"""<footer class="wrap foot"><div>
  {lists}
  <p class="games">Free games from the same maker<br>{games}</p>
</div>
<p class="legal">18+. Gamble responsibly. <a href="https://www.gamblinghelponline.org.au" target="_blank" rel="noopener">Gambling Help Online</a> <a href="tel:1800858858">1800 858 858</a>. Information only, not betting or financial advice. Free and open source under the MIT licence. © 2026 sportsdata.</p>
</footer>
{BEACON}"""


def faq() -> str:
    return "\n".join(
        f'<details{" open" if i == 0 else ""}><summary>{q}</summary><div><p>{a}</p></div></details>'
        for i, (q, a) in enumerate(FAQ))


def faq_ld() -> str:
    text = lambda a: html.unescape(re.sub(r"<[^>]+>", "", a))  # noqa: E731
    data = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "@id": "https://sportsdata-ai.com/#faq",
        "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": text(a)}} for q, a in FAQ
        ],
    }
    return '<script type="application/ld+json">\n' + json.dumps(data, indent=2, ensure_ascii=False) + "\n</script>"


def counts() -> dict[str, int]:
    provs = json.loads((ROOT / "catalogue.json").read_text(encoding="utf-8"))["providers"]
    return {"providers": len(provs), "tools": sum(len(p["tools"]) for p in provs)}


def stamp(page: str, text: str, n: dict[str, int]) -> str:
    parts = {
        "head": head, "top": lambda: top(PAGES[page]), "foot": lambda: foot(page), "faq": faq, "faq-ld": faq_ld,
    }
    for name, make in parts.items():
        text = re.sub(
            rf"(<!-- shell:{name} -->\n?).*?(\n?<!-- /shell:{name} -->)",
            lambda m, make=make: m[1] + make() + m[2], text, flags=re.S)
    return re.sub(r'(<span data-cat="(providers|tools)">)[^<]*', lambda m: m[1] + str(n[m[2]]), text)


def main() -> int:
    check, n, stale = "--check" in sys.argv, counts(), []
    for page in PAGES:
        path = ROOT / page
        old = path.read_text(encoding="utf-8")
        for need in ("head", "top", "foot"):
            if f"<!-- shell:{need} -->" not in old:
                raise SystemExit(f"{page} has no shell:{need} region")
        new = stamp(page, old, n)
        if new != old:
            stale.append(page)
            if not check:
                path.write_text(new, encoding="utf-8")
    print(("out of date: " if check else "stamped: ") + (", ".join(stale) or "nothing"))
    return 1 if check and stale else 0


if __name__ == "__main__":
    sys.exit(main())
