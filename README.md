# ASO Studio

A self-hosted App Store Optimization toolkit for Google Play and the Apple App Store. It runs on your own machine and does what the paid ASO tools do for keyword tracking, research and competitor monitoring, with no subscription and no account.

- **Keyword rank tracking.** Daily position of your app for every keyword, in any country, with full history. Competitors are measured from the same results page, so comparisons are exact.
- **Keyword popularity and difficulty.** Popularity (0–100) is estimated from store autocomplete. Difficulty (0–100) is computed from the strength of the current top 10. Opportunity combines the two.
- **Keyword research.** Autocomplete-driven ideas, with a deep mode that queries "seed a" through "seed z".
- **Competitor gap analysis.** Finds the phrases your competitors build their listings around that are missing from yours. Brand names are filtered out.
- **Listing change detection.** Daily snapshots of title, subtitle or short description, description, icon, screenshots, version and release notes, with a change log.
- **Visibility score.** One number per app: your share of possible search traffic across tracked keywords, weighted by popularity.
- **Ratings history.** Rating count and average over time.
- **Scraper health monitoring.** Every store request is logged, so you find out quickly when a store changes its pages.

## Run it with Docker

This is the easiest way to run ASO Studio. Docker builds and starts everything: the dashboard, the API, the background workers, Postgres and Redis. You don't need Node.js.

### What you need

- **Git**, to download the code.
- **Docker** with **Docker Compose 2.24 or newer**. On macOS and Windows, install [Docker Desktop](https://www.docker.com/products/docker-desktop/), which includes Compose. On Linux, install Docker Engine and the Compose plugin. Check your version with:

  ```bash
  docker compose version
  ```

- **Free ports** 8080 (dashboard), 3000 (API), 5433 (Postgres) and 6380 (Redis). If one is taken, see [Troubleshooting](#troubleshooting).

### Step 1. Download the code

```bash
git clone https://github.com/remotearth-software/aso-studio.git
cd aso-studio
```

### Step 2. Set your timezone and country (optional)

ASO Studio works without any configuration. The defaults are the Canadian store and Toronto time, so if you're elsewhere, create a settings file:

```bash
cp .env.example .env        # macOS / Linux
copy .env.example .env      # Windows (Command Prompt or PowerShell)
```

Then open `.env` in a text editor and change these two lines:

```bash
TZ=America/Toronto        # your timezone, e.g. Europe/London, Asia/Dhaka, America/New_York
DEFAULT_COUNTRY=ca        # two-letter store country, e.g. us, gb, bd, de
```

Leave the database and Redis lines as they are. Docker Compose sets those itself.

### Step 3. Start ASO Studio

```bash
docker compose up -d --build
```

The first run downloads the base images and builds the app, so give it a few minutes. Later starts take seconds. If you have Node.js installed, `npm start` runs the same command.

### Step 4. Check that it's running

```bash
docker compose ps
```

You should see four services: `api`, `web`, `postgres` and `redis`, all `Up`. The `api`, `postgres` and `redis` services should also say `(healthy)`. The API can take up to half a minute to get there, because it sets up the database on first start.

You can also open http://localhost:8080/api/health. It should show `{"status":"ok","db":true,"redis":true,...}`.

### Step 5. Open the dashboard

Open **http://localhost:8080** in your browser.

| What | URL |
|---|---|
| **Dashboard** | **http://localhost:8080** |
| API documentation (Swagger) | http://localhost:8080/api/docs |
| Health check | http://localhost:8080/api/health |
| API, called directly | http://localhost:3000/api |

### Step 6. Track your first app

1. Go to **Apps** and click **Add app**.
2. Choose **Google Play** or **App Store** and the country. Then paste a store link, a package name (like `com.example.app`) or an App Store ID, or search by app name.
3. Open the app and type a few keywords into **Track keywords** in the **Keywords** tab, separated by commas.

The first rank check starts right away. After that, everything refreshes daily at 6:00 in your timezone (set by `DAILY_REFRESH_CRON`). If your computer was off at that time, the missed refresh runs when ASO Studio next starts.

To compare against rivals, open the **Competitors** tab of your app and click **Add competitor**. To find new keywords, use **Keyword research** in the sidebar.

### Everyday commands

Run these from the `aso-studio` folder.

| Task | Command |
|---|---|
| Stop ASO Studio | `docker compose down` |
| Start it again | `docker compose up -d` |
| Update to the latest version | `git pull` then `docker compose up -d --build` |
| Follow the API logs | `docker compose logs -f api` |
| Back up the database | `docker compose exec -T postgres pg_dump -U aso aso > backup.sql` |
| Delete **all** data and start fresh | `docker compose down -v` |

Your data is stored in Docker volumes, so it survives restarts, updates and `docker compose down`. Only `down -v` deletes it.

### Troubleshooting

**"Port is already allocated" or "address already in use".** Another program is using one of the ports.
- Port **3000** (API): add `API_HOST_PORT=3001` to `.env` and run `docker compose up -d` again. The dashboard keeps working, because it reaches the API inside Docker.
- Port **8080** (dashboard): in `docker-compose.yml`, change `"8080:80"` under `web` to another port, such as `"8081:80"`, then open http://localhost:8081.
- Port **5433** or **6380**: change the first number in the matching `ports` line of `docker-compose.yml` in the same way.

**An error about `env_file` when starting.** Your Docker Compose is older than 2.24. Check with `docker compose version`, then update Docker Desktop, or the Compose plugin on Linux.

**The dashboard opens but shows errors or no data.** Check `docker compose ps` and make sure `api` says `(healthy)`. If it doesn't, `docker compose logs api` shows why.

**Ranks stop updating or a store shows *Failing*.** See [When a store changes its pages](#when-a-store-changes-its-pages).

> **Keep it private.** ASO Studio has no login. Run it on your own computer or a private network, and don't expose its ports to the internet.

## Run it for development

To work on the code with live reload, you need **Node.js 20.11+** and **Docker**. Docker still runs Postgres and Redis; the API and dashboard run on your machine.

```bash
cp .env.example .env      # optional; the defaults work out of the box
npm install
npm run dev               # starts Postgres + Redis in Docker, then the API and dashboard
```

Then open **http://localhost:5173**. The API docs are at http://localhost:3000/api/docs.

If the full Docker setup is also running, stop its API and dashboard first with `docker compose stop api web`, so port 3000 is free.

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

Open **System health** in the dashboard. If a store connection shows *Failing* or *Degraded* for more than a few hours, the store has probably changed its pages.

- **Docker:** run `git pull` and `docker compose up -d --build` to get the latest fixes.
- **Development:** update the Google Play scraper with `npm update google-play-scraper -w apps/api`.

Failed checks are never recorded as "not ranked", so a broken scraper doesn't distort your history.

## Configuration

All settings are in `.env.example`, with comments. Copy it to `.env` and change what you need. The settings you're most likely to change:

| Variable | Default | Meaning |
|---|---|---|
| `TZ` | `America/Toronto` | Timezone for the daily schedule and charts |
| `DEFAULT_COUNTRY` | `ca` | Store country for new apps and research |
| `DEFAULT_LANGUAGE` | `en` | Store language for all store requests |
| `DAILY_REFRESH_CRON` | `0 6 * * *` | When the daily refresh runs ([cron syntax](https://crontab.guru)) |
| `API_HOST_PORT` | `3000` | Port the API is published on in Docker |
| `RANK_SEARCH_DEPTH` | `200` | How deep to look for your app in search results |
| `KEYWORD_METRICS_TTL_DAYS` | `7` | How often popularity and difficulty are recomputed |
| `STORE_MIN_INTERVAL_MS` | `1500` | Minimum gap between requests to the same store |

After changing `.env`, apply it with `docker compose up -d`.
