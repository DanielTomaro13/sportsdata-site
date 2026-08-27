#!/usr/bin/env python3
"""Does catalogue.json still describe what a user actually gets?

    python3 scripts/check-catalogue.py          # exit 1 on drift

The site's provider browser is driven entirely by catalogue.json, and that file is
generated in a DIFFERENT repository (sportsdata-agents' `scripts/gen-catalogue.py`) and
copied here by hand. Two separate acts, so they come apart, and they have:

* by 2026-08-11 the file advertised 29 providers and 522 tools against a real 60 and 738
* on 2026-08-27 it was seven tools behind, and the seven were the whole same-game-multi
  pricing capability rather than a rounding error
* the same day, correcting it from the git specs overshot the other way and listed four
  tools that no released version contained

That last one is why this compares against the PUBLISHED PACKAGE and not against a git
checkout. `uvx sportsdata-mcp serve` installs from PyPI, so PyPI is the contract with a
visitor. Listing a tool they cannot install is the same confident-wrong failure as
omitting one they can — it just fails later, after they have already trusted the page.

Expect this to go red the day a release ships and stay red until the catalogue is
regenerated. That is the intended behaviour, not a flaw: the red check IS the reminder,
because nothing else in the pipeline notices.
"""

from __future__ import annotations

import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CATALOGUE = ROOT / "catalogue.json"
# The homepage's big counters are NOT driven by catalogue.json. They come from this
# file's `stats` block, which nothing regenerates automatically, and the first version of
# this check did not look at it — so while the catalogue was being kept honest to the
# tool, the three numbers a visitor actually reads first sat at 60/753/146 from 11 August.
# Checking one and not the other is how a page ends up self-contradictory.
FALLBACK = ROOT / "demo-fallback.json"

FIX = (
    "To fix, in the sportsdata-agents checkout:\n"
    "    python3 scripts/gen-catalogue.py      # run WITHOUT a sibling sportsdata-mcp\n"
    "                                          # checkout, or it reads unreleased specs\n"
    "    cp site/catalogue.json ../sportsdata-site/catalogue.json"
)


def main() -> int:
    try:
        from sportsdata_mcp.spec_loader import load_all_specs
    except ImportError:
        print(
            "sportsdata-mcp is not installed, so there is nothing to compare against.\n"
            "    pip install sportsdata-mcp",
            file=sys.stderr,
        )
        return 2

    specs = load_all_specs()
    released_tools = {t.name for s in specs for t in s.all_tools()}
    released_providers = {s.provider.id for s in specs}

    published = json.loads(CATALOGUE.read_text())["providers"]
    published_tools = {t["name"] for p in published for t in p["tools"]}
    published_providers = {p["id"] for p in published}

    missing = released_tools - published_tools   # installable, but the site hides it
    phantom = published_tools - released_tools   # advertised, but not installable
    prov_missing = released_providers - published_providers
    prov_phantom = published_providers - released_providers

    # The counters are a snapshot, so they are checked on the numbers rather than by
    # name. `groups` is the one that drifts unnoticed: it is not derivable from the other
    # two, so nothing else on the page contradicts it when it goes stale.
    stats = json.loads(FALLBACK.read_text()).get("stats") or {}
    released_groups = {t.group for s_ in specs for t in s_.all_tools()}
    stat_drift = [
        (k, stats.get(k), actual)
        for k, actual in (("providers", len(released_providers)),
                          ("tools", len(released_tools)),
                          ("groups", len(released_groups)))
        if stats.get(k) != actual
    ]

    if not (missing or phantom or prov_missing or prov_phantom or stat_drift):
        print(f"catalogue.json matches the released package: "
              f"{len(published_providers)} providers, {len(published_tools)} tools")
        print(f"demo-fallback.json counters agree: "
              f"{stats.get('providers')} / {stats.get('tools')} / {stats.get('groups')} groups")
        return 0

    catalogue_drifted = bool(missing or phantom or prov_missing or prov_phantom)
    # Name the file that is actually wrong. Reporting "catalogue.json does NOT match"
    # for a counter-only drift sends the reader to regenerate a file that is already
    # correct, and prints two identical lines while doing it.
    subject = "catalogue.json and the homepage counters do" if catalogue_drifted and stat_drift else (
        "catalogue.json does" if catalogue_drifted else "the homepage counters do")
    print(f"{subject} NOT match the released package.", file=sys.stderr)
    if catalogue_drifted:
        print(
            f"  site:      {len(published_providers)} providers, {len(published_tools)} tools\n"
            f"  installed: {len(released_providers)} providers, {len(released_tools)} tools",
            file=sys.stderr,
        )
    # Phantoms first: advertising something a visitor cannot get is the worse half.
    for label, items in (
        ("advertised but NOT installable", sorted(phantom)),
        ("installable but missing from the site", sorted(missing)),
        ("providers advertised but not installable", sorted(prov_phantom)),
        ("providers installable but missing", sorted(prov_missing)),
    ):
        if items:
            shown = ", ".join(items[:12]) + (f" … +{len(items) - 12} more" if len(items) > 12 else "")
            print(f"  {label}: {shown}", file=sys.stderr)
    for key, claimed, actual in stat_drift:
        print(f"  demo-fallback.json stats.{key}: says {claimed}, actual {actual}", file=sys.stderr)
    if stat_drift:
        print("  (these are the homepage's big counters — edit the `stats` block, or\n"
              "   re-record with sportsdata-agents' scripts/record-demo.py)", file=sys.stderr)
    print(f"\n{FIX}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
