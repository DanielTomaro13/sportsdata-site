# sportsdata-site

The website for **sportsdata-ai.com**: static HTML served from GitHub Pages, with no build
step on the server. This repo is the source of truth for every page.

> The product repo's `scripts/deploy-site.sh` copies its own older `site/index.html`,
> `demo-fallback.json`, `catalogue.json`, `terms.html`, `privacy.html` and `CNAME` over this
> repo and pushes. Copy those files from here into its `site/` folder before running it, or it
> will undo this design.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Home page. Tool map and browser, recorded demo, downloads, FAQ. |
| `engines.html` | **Generated**, do not edit by hand. Run `python3 scripts/build_engines_page.py`. |
| `board/`, `sports/` | The two boards. They read the homelab backends (`live.` and `sportslive.` subdomains, via Cloudflare Tunnel). When a backend can't be reached they show `*/data/replay.json` with the date it was taken. |
| `board/model.html` | How the racing board picks, and its record. |
| `search.html` | Site search: the page list plus `catalogue.json`. |
| `sitemap.html` | Human-readable sitemap. |
| `thanks.html` | Install steps. Linked from the download button. |
| `404.html` | Custom 404 (GitHub Pages serves this automatically). |
| `maintenance.html` | Placeholder. Not linked; swap in by hand if ever needed. |
| `terms.html`, `privacy.html`, `accessibility.html` | Legal pages. |
| `assets/site.css`, `assets/site.js` | The look and the shared behaviour of every page. Colours are variables at the top of `site.css`. |
| `assets/board.css`, `assets/board.js` | What the two boards share. |
| `assets/home.js`, `assets/catalogue.js` | The home page, and tool search (home and search pages). |
| `assets/inter-tight.woff2` | The typeface, self-hosted, with its licence beside it. |

## The shared parts of each page

The head links (and the page-transition rule), header, footer, FAQ, FAQ structured data and tool counts are written once, in
`scripts/build_shell.py`, and stamped into the `<!-- shell:… -->` regions of every page:

```
python3 scripts/build_shell.py          # after changing any of them, or catalogue.json
python3 scripts/build_shell.py --check  # exit 1 if a page is out of date
```

A new page needs `shell:head`, `shell:top` and `shell:foot` regions and an entry in that
script's `PAGES`. The footer region carries the analytics beacon.

## The boards must not mislead

- "Live" appears only after the server has sent data, and changes when that data stops.
- Old prices always show the date they were taken, read from the capture itself, and link to
  MarketMover for current ones.
- Picks and value show the record beside them. If there is no record, they are hidden.
- To test live mode without the backends, point the pages at a stub with `?api=<url>`.

MarketMover covers Australian and New Zealand racing, the NBA and cricket. Don't claim more.
Links to it go through `mm()` in `scripts/build_shell.py` or carry the same three `utm_` tags,
and the 18+ and Gambling Help line stays wherever prices or MarketMover appear.

## SEO files

`robots.txt`, `sitemap.xml`, `site.webmanifest` and `llms.txt` live at the root.
`.nojekyll` stops GitHub Pages running the files through Jekyll.

**When you add or remove a page**, update `PAGES` in `scripts/build_shell.py` and all four of these:

1. `sitemap.xml` — add the `<url>` entry and bump `<lastmod>`.
2. `sitemap.html` — add the human-facing row.
3. `search.html` — add an entry to the `PAGES` array so site search can find it.
4. `llms.txt` — add it under `## Pages`.

Every indexable page carries a `<link rel="canonical">`, Open Graph and Twitter card tags,
and JSON-LD (`BreadcrumbList` on subpages; `WebSite` / `Organization` /
`SoftwareApplication` / `FAQPage` on the home page). Utility pages (`404`, `search`,
`thanks`, `maintenance`) are `noindex, follow` rather than blocked in `robots.txt`, so
crawlers can actually see the directive.

The home-page FAQ and the `FAQPage` JSON-LD must match, because Google requires the answers to
be visible on the page. Both come from the `FAQ` list in `scripts/build_shell.py`.

## Regenerating assets

`assets/icon.svg` is the source for `icon-192.png`, `icon-512.png` and `apple-touch-icon.png`
(the last two with square corners, so phones can mask them). `assets/og-cover.jpg` is a
1200×630 screenshot of the home page's headline and tool map. Keep those dimensions: they're
declared in the meta tags. The rendered files are fine to make in any browser.

## Support links

Ko-fi (`ko-fi.com/danieltomaro`) is linked from every page footer, the `#get` section, the
thank-you page and `.github/FUNDING.yml`. Two rules the copy follows deliberately:

- The ask never reads as a condition of the download. On the home page it sits in its own note
  *above* the legal one, and says "both are free forever" first.
- `terms.html` §3 and `privacy.html` §1 state that a donation is a voluntary gift that unlocks
  nothing and gates nothing, and that Ko-fi handles payment so we never see card details.
  Keep those in sync if the funding setup changes.

## Analytics & consent

Page analytics is **Cloudflare Web Analytics** — the beacon is at the bottom of every page and
the token is a public site identifier, not a secret. It is cookie-free with no fingerprinting
and no cross-site tracking, which is why the site has no cookie banner; `privacy.html` §1 says
so explicitly. Add the beacon to any new page you create.

`window.ANALYTICS_URL` in `index.html` is a dormant, optional GoatCounter hook set to `null`.
If you ever point it at a script that *does* set cookies, the consent gate makes it opt-in:
nothing loads until the visitor accepts, and the choice is stored in `localStorage` rather than
a cookie. Update `privacy.html` if you turn it on.

## Provider and tool counts

Do not hand-type them. `catalogue.json` holds every provider and tool in the published package
(88 and 996 for 0.34.0), and `scripts/build_shell.py` writes the counts into the
`data-cat="providers"` and `data-cat="tools"` spans. They were once hardcoded, and sat at
"29 providers" long after the real figure had passed 60.

`python3 scripts/check-catalogue.py` compares the file with the released package. Its notes say
how to regenerate it. Other prose (`llms.txt`, the descriptions, the FAQ, `site.webmanifest`
and `assets/og-cover.jpg`) says "more than 80 providers" and "more than 900 tools" instead of
exact numbers.

## The recorded demo

`demo-fallback.json` holds two recordings from 11 June 2026, exactly as first recorded. The home
page says when they were made. If you record new ones, update `recorded` in that file and the
date in `index.html`.
