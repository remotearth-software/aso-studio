# ASO Studio

A self-hosted App Store Optimization toolkit for Google Play and the Apple App Store. It runs on your own machine and does what the paid ASO tools do for keyword tracking, research and competitor monitoring.

- **Keyword rank tracking.** Daily position of your app for every keyword, in any country, with full history. Competitors are measured from the same results page, so comparisons are exact.
- **Keyword popularity and difficulty.** Popularity (0–100) is estimated from store autocomplete. Difficulty (0–100) is computed from the strength of the current top 10. Opportunity combines the two.
- **Keyword research.** Autocomplete-driven ideas, with a deep mode that queries "seed a" through "seed z".
- **Competitor gap analysis.** Finds the phrases your competitors build their listings around that are missing from yours. Brand names are filtered out.
- **Listing change detection.** Daily snapshots of title, subtitle or short description, description, icon, screenshots, version and release notes, with a change log.
- **Visibility score.** One number per app: your share of possible search traffic across tracked keywords, weighted by popularity.
- **Ratings history.** Rating count and average over time.
- **Scraper health monitoring.** Every store request is logged, so you find out quickly when a store changes its pages.

## Quick start

You need **Node 20.11+** and **Docker**.

```bash
cp .env.example .env      # optional; defaults work out of the box
npm install
npm run dev               # starts Postgres + Redis in Docker, then the API and dashboard
```

Then open **http://localhost:5173**, add one of your apps, and add keywords. The first rank check runs right away. After that, everything refreshes daily at 6:00 (set by `DAILY_REFRESH_CRON`). If your computer was off at that time, the missed refresh runs when the app next starts.

API docs (Swagger) are at http://localhost:3000/api/docs.

### Run everything in Docker

```bash
npm start                 # docker compose up -d --build
```

Dashboard: http://localhost:8080, with API docs at http://localhost:8080/api/docs. The data lives in Docker volumes and survives restarts. Run `docker compose down` to stop. Add `-v` to that command only if you want to wipe the data.

If port 3000 is already in use, set `API_HOST_PORT` in `.env`. The dashboard keeps working because it reaches the API over the Docker network.

## How it works

```
React dashboard (Vite)  ──►  NestJS API  ──►  Postgres (history)
                                 │
                                 └─ BullMQ workers on Redis
                                      ├─ ranks      one search per keyword, ranks every app tracking it
                                      ├─ metrics    popularity + difficulty (refreshed every 7 days)
                                      └─ snapshots  listing capture + change detection
                                           │
                                           ▼
                                StoresService (one gateway for all store calls)
                                  pacing + jitter, retries, Redis cache, health log
                                      ├─ Google Play  google-play-scraper
                                      └─ App Store    iTunes Search/Lookup API, autocomplete hints
```

| Path | What's there |
|---|---|
| `apps/api/src/stores` | Store adapters and the rate-limited gateway |
| `apps/api/src/scoring` | Pure functions for popularity, difficulty, visibility, keyword extraction and listing diffs, all unit tested |
| `apps/api/src/tracking` | Rank checks, keyword metrics and snapshots |
| `apps/api/src/jobs` | Queues, workers and the daily scheduler with catch-up |
| `apps/api/src/db` | Drizzle schema; SQL migrations are in `apps/api/drizzle` and apply automatically on startup |
| `apps/web/src` | Dashboard |

### How the scores are calculated

- **Popularity** is based on how few letters you have to type before the store suggests the term, and where it appears in the suggestions. Stores order autocomplete by search frequency, so this is a good *relative* signal. Use it to compare keywords against each other, not to predict download numbers. Paid tools also estimate this figure.
- **Difficulty** scores each of the top 10 apps on rating count (log scale, 55%), rating (15%) and whether the keyword is in its title (30%). Higher positions weigh more, and a thin results page lowers the score.
- **Visibility** weights each keyword's popularity by an approximate tap-through curve for its position (#1 gets about 30% of taps, #5 about 6%).

## Accuracy and limits

- **App Store ranks** come from the official iTunes Search API. Its ordering is close to, but not always identical to, what the App Store app shows, because the app personalises results. Google Play ranks come from the public search page.
- **iOS subtitle** isn't in the iTunes API, so it's read from the public App Store web page on a best-effort basis. If Apple changes that page, the subtitle shows as unavailable and nothing else breaks.
- **Competitor downloads and revenue** aren't estimated. Paid tools derive those from panel data that isn't public.
- **Request pacing.** All store requests run one at a time per store, with 1.5–2.5 s between them. For example, 100 keywords tracked for 1 app plus 3 competitors take about 4 minutes a day. Don't lower `STORE_MIN_INTERVAL_MS` much, or Google may throttle your IP.
- The stores' terms discourage automated access. Keep it to your own use at a polite rate, which is how this tool is configured.

### When a store changes its pages

Open **System health**. If a store connection shows *Failing* or *Degraded* for more than a few hours, first update the Google Play scraper with `npm update google-play-scraper -w apps/api`. Failed checks are never recorded as "not ranked", so a broken scraper doesn't distort your history.

## Development

```bash
npm test                          # unit tests (scoring, parsing)
npm run test:e2e -w apps/api      # end-to-end: real Postgres + Redis, fake store (run `npm run infra:up` first)
npm run typecheck                 # API + web
npm run db:generate               # after editing apps/api/src/db/schema.ts, creates a new SQL migration
npm run db:studio -w apps/api     # browse the database
```

The end-to-end test uses a separate `aso_test` database. Create it once with:

```bash
docker compose exec postgres createdb -U aso aso_test
```

## Configuration

All settings are in `.env.example`, with comments. The ones you're most likely to change:

| Variable | Default | Meaning |
|---|---|---|
| `DEFAULT_COUNTRY` | `ca` | Store country for new apps and research |
| `DAILY_REFRESH_CRON` | `0 6 * * *` | When the daily refresh runs |
| `TZ` | `America/Toronto` | Timezone for the schedule and daily charts |
| `RANK_SEARCH_DEPTH` | `200` | How deep to look for your app in search results |
| `KEYWORD_METRICS_TTL_DAYS` | `7` | How often popularity and difficulty are recomputed |
| `STORE_MIN_INTERVAL_MS` | `1500` | Minimum gap between requests to the same store |
