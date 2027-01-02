# News Terminal

A personal morning news briefing. Every morning a GitHub Actions job pulls
~45 RSS feeds and the previous session's market data, asks Claude to pick and
summarise the stories, and publishes the edition to a small terminal-style
web app (installable on iPhone via Share → Add to Home Screen).

## Sections

- **Today** — the lead story, the eight most widely covered stories from every
  section, a markets summary and the day's calendar.
- **World** — US, UK, Europe, Middle East: one political, one financial and one
  notable story each (slots are left empty on quiet days).
- **Markets** — indices (incl. S&P 500 Shariah via the SPUS ETF), commodities,
  rates & FX with 1D/1W/1M/YTD moves; market stories; S&P 500 and FTSE 100
  top/bottom 5 movers (☪ marks SPUS holdings).
- **Energy, AI and tech** — 2–3 stories each, energy weighted to UK grid/power.

## How it runs

| Step | Where |
|---|---|
| Feeds | `config/feeds.json` (edit to add/remove sources) |
| Fetch headlines | `scripts/fetch.mjs` |
| Market data + movers | `scripts/markets.mjs` (Yahoo Finance, Wikipedia constituents, SPUS holdings) |
| Curation prompt + schema | `scripts/curate.mjs` |
| No-AI story ranking | `scripts/rank.mjs` |
| Build + write edition | `scripts/build-edition.mjs` → `docs/editions/YYYY-MM-DD.json` |
| Web app | `docs/` (static; served by GitHub Pages or Vercel) |
| Schedule | `.github/workflows/edition.yml` — tries hourly overnight because GitHub starts runs hours late; the first to start after 05:00 London builds. Plus a manual "Run workflow" button |

If the Claude call fails (bad key, out of credit, outage), the edition is built
without AI: headlines covering the same story are grouped, ranked by how many
outlets carry them, and soft news is filtered out. The app says so at the top,
the run gets a warning, and later runs that morning retry Claude. An unattended
run never replaces a curated edition with a ranked one.

## Settings

- **API key**: repo → Settings → Secrets and variables → Actions → *Secrets* →
  `ANTHROPIC_API_KEY`.
- **Model** (optional): same page → *Variables* → `CLAUDE_MODEL`
  (default `claude-opus-5-5`; `claude-sonnet-5-5` or `claude-haiku-5-5` are cheaper).

## Local use

```
npm install
npm run build:no-ai          # edition without Claude (ranked by coverage)
ANTHROPIC_API_KEY=... npm run build
npm run serve                # http://localhost:8080
```

Testing prompt changes without refetching: `node scripts/build-edition.mjs --pool pool.json`
saves the headline pool on first run and reuses it after; `--draft draft.json`
skips Claude and renders a hand-written draft.
