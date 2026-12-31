# Singapore TOTO Number Generator — Design

Date: 2026-12-31

## Intent

A personal, installable web app that suggests Singapore TOTO numbers, using
the history of past winning numbers published by Singapore Pools as the
reference for different pick styles, and that lets the user browse the
statistics and past results behind those picks.

TOTO draws are random. Past results shape the *style* of a pick, never its
odds. The app says so plainly and never claims otherwise.

## Goals

- Generate valid TOTO entries (6 distinct numbers from 1–49) in several
  styles informed by past results, plus System 7–12 entries.
- Show statistics over the draw history and a browsable list of past draws.
- Keep the history current automatically after each draw (Mon/Thu).
- Installable on a phone (PWA), usable offline with the last loaded data.
- Hosted on GitHub Pages. No server, no database, no accounts, no running cost.

## Non-goals

- Native app-store apps.
- Buying tickets, checking a ticket against prizes, prize-amount history.
- 4D or other Singapore Pools games.
- User accounts or syncing saved picks across devices.

## Anti-goals

- Any wording that implies a pick is more likely to win ("lucky", "predicted",
  "best odds"). Styles are named for what they do.
- Hammering the Singapore Pools site: the scraper is slow and polite, and the
  browser never contacts Singapore Pools.
- Silent data rot: a broken scrape must fail visibly, never commit bad data.

## Constraints (verified 2026-12-31)

- Latest draws: `https://www.singaporepools.com.sg/DataFileArchive/Lottery/Output/toto_result_top_draws_en.html`
  (static HTML, most recent 6 draws).
- Draw list: `.../DataFileArchive/Lottery/Output/toto_result_draw_list_en.html`
  (`<option value='4247'>Mon, 28 Dec 2026` …; covers draws 3935–4247 only).
- Any single draw: `https://www.singaporepools.com.sg/en/product/sr/Pages/toto_results.aspx?sppl=<base64("DrawNumber=N")>`
  — server-rendered; works for old draws too (checked 1500, 3000, 4247).
- Markup per draw: `th.drawDate` ("Mon, 28 Dec 2026"), `th.drawNumber`
  ("Draw No. 4247"), `td.win1`…`td.win6`, `td.additional`.
- TOTO has been 6-of-49 since October 2014 (draw 2995 on 9 Oct 2014 already
  contains 47; draw 2990 on 22 Sep 2014 is from the 45-number era). Only
  49-era draws are used. The first 49-era draw is pinned from the date of the
  format change (announced as 7 Oct 2014; the builder confirms it against
  draw dates around 2991–2995), never from "first draw containing 46–49",
  and recorded as a constant.
- Not yet verified: that GitHub-hosted runners can reach the site (it may
  block datacenter addresses). This is tested first, before anything is
  built on it. Fallback if blocked: run the scraper from a Claude scheduled
  task or by hand, committing the data file the same way.
- The GitHub repo is currently private with Pages off. Pages on a free plan
  needs a public repo — the owner's decision, needed before first deploy.
- Verified: draw 2994 (6 Oct 2014) is the last 45-number draw, so the first
  stored draw is 2995 (9 Oct 2014).
- Verified: requesting a draw number that does not exist returns the latest
  draw with HTTP 200. The scraper must check the returned draw number.
- Requests need a browser-like `User-Agent`.
- The site sends no CORS headers for third-party pages, hence the repo-held copy.

## Approaches

1. **Static app + data file kept in the repo by a scheduled job (chosen).**
   A GitHub Action scrapes after each draw and commits `draws.json`; the app
   is static files on GitHub Pages. Free, nothing to operate, works offline.
   Trade-off: data is as fresh as the last job run (hours after a draw).
2. **Backend server + database.** Live scraping on demand, room for accounts.
   Running cost and upkeep for data that changes twice a week. Rejected.
3. **Native iOS/Android app.** Store accounts, two codebases or a
   cross-platform toolkit, not testable in the build environment. Rejected;
   the PWA covers "install it on my phone".

The user picked approach 1 ("installable web app on GitHub Pages is fine").

## Architecture

```
Singapore Pools ──(GitHub Action: Mon/Thu nights SGT + manual)──> public/data/draws.json
                                                                       │ fetched at load
                                             static PWA (React + Vite + TypeScript)
                                             ├─ core/stats      pure functions over draws
                                             ├─ core/generator  pure functions, injectable RNG
                                             └─ ui              Generate · Stats · History
```

### Repository layout

```
scraper/                 Node + TypeScript
  parse.ts               HTML -> Draw (pure; tested on saved fixture pages)
  fetch.ts               polite fetch (UA, delay, retry)
  update.ts              CLI: incremental update / --backfill
  fixtures/              saved real pages for tests
public/data/draws.json   the history, ascending by draw number
src/core/                types.ts, stats.ts, generator.ts, validate.ts (+ tests)
src/ui/                  screens and components
.github/workflows/       ci.yml, update-data.yml, deploy.yml
```

### Data

```ts
type Draw = {
  draw: number;        // 4247
  date: string;        // "2026-12-28" (ISO)
  numbers: number[];   // 6, ascending, 1..49, distinct
  additional: number;  // 1..49, not in numbers
};
// draws.json: { updatedAt: string; firstDraw: number; draws: Draw[] }
```

### Scraper

- **Incremental (default):** read `draws.json`, fetch the latest-draws page,
  add any draw newer than the last stored one; if the gap is larger than that
  page covers, fetch the missing draw numbers individually.
- **Backfill (`--backfill`):** fetch every draw from the first 49-era draw to
  the latest individually, ~1 request/second, resumable. Run once; the result
  is committed.
- **Freshness:** parsing zero draws from a page is always a failure. If the
  newest stored draw is more than 6 days old after a run, the run fails
  (tolerates one cancelled or moved draw, catches a frozen or changed page).
- **Validation before writing:** every draw passes the `Draw` rules above,
  draw numbers are strictly increasing, dates do not go backwards, and an
  update never removes or alters an existing draw. Draw-number gaps are
  allowed only where the site reports no such draw (builder decides how to
  confirm). Any failure exits non-zero and writes nothing.
- A cancelled draw (`isCancelled` in the draw list) is skipped.

### Workflows

- `ci.yml`: lint, type-check, unit tests, build on every push/PR.
- `update-data.yml`: runs daily (~23:30 SGT, which also catches special
  draws on other days and late draws) and on manual dispatch; runs the
  scraper with its own validation and tests, commits `draws.json` only when
  it changed, then calls the deploy workflow directly — a commit pushed by
  a workflow does not itself trigger other workflows. A failed run shows red
  in Actions (GitHub's own failure email is the alert).
- `deploy.yml`: reusable; builds and publishes to GitHub Pages on pushes to
  the default branch and when called by the update job. Vite `base` set for
  the `/sg-toto/` path.
- First task of all: a throwaway manual workflow that fetches one
  latest-draws page and one single-draw page from a runner, to prove access.

### Core logic (pure, heavily tested)

**Stats** over a selectable window (all 49-era draws / last 100 / last 50):
per-number frequency (winning numbers; additional counted separately),
draws since each number last appeared, most common pairs, odd/even and
low(1–24)/high(25–49) split distribution, distribution of the sum of the six.

**Generator** — `generate(style, options, draws, rng) -> number[]`; RNG is
injected so tests are deterministic; the app uses `crypto.getRandomValues`.

| Style | What it does |
|---|---|
| Random | uniform, no reference to history |
| Frequent | weighted sampling without replacement, weight rises with frequency in the window |
| Not seen recently | weight rises with draws since last seen (named descriptively: no number is ever "due") |
| Balanced | uniform, re-drawn until 3/3 or 4/2 odd-even, 3/3 or 4/2 low-high, and sum within the middle 80% of historical sums |

Options, all styles: entry type Ordinary (6) or System 7–12; number of sets
(1–10); "never a past winning combination" (on by default; for System
entries, means no past winning six is fully contained); numbers the user
locks in (must include) or excludes. Weights are smoothed so no number has
zero chance. For System 7–12 entries, Balanced scales its rules to the entry
size: odd/even and low/high counts differ by at most 2, and the sum lies in
the historical middle-80% range scaled by n/6 (planner's call). Impossible option combinations are rejected with a clear message.

### Interface

Mobile-first, three tabs:

```
┌──────────────────────────────┐
│  SG TOTO Picker              │
│  Style: [Random|Frequent|…]  │
│  Entry: [Ordinary ▾]  Sets: 3│
│  ( 3)(17)(20)(24)(26)(29)    │
│  ( 5)(11)(22)(31)(40)(48)    │
│        [ Generate ]          │
│  Data to draw 4247, 28 Dec   │
│ ─────────────────────────────│
│  Generate │ Stats │ History  │
└──────────────────────────────┘
```

- **Generate:** style, entry type, sets, options; results as number balls;
  copy-to-clipboard; a one-line explanation of the chosen style; saved picks
  kept in the browser's local storage.
- **Stats:** window selector; frequency chart for 1–49; "not seen recently" list; top
  pairs; odd/even and sum distributions.
- **History:** past draws newest first, searchable by draw number or date,
  and by a number ("draws containing 17").
- A persistent, short note: draws are random; this is for fun; play
  responsibly; not affiliated with Singapore Pools. Shows the date of the
  latest draw in the data.
- PWA: manifest, icons, service worker caching the app shell and the last
  `draws.json`.

## How it gets built (user's instruction)

Fable: main planner and final sign-off. Opus: orchestrator, main reviewer and
secondary planner (challenges the plan, dispatches and reviews each task).
Sonnet: executor (writes code and tests, one task at a time, test-first).

## Left to the builder

Chart rendering approach, visual styling, exact weight formulas (within the
behaviour described), test runner and lint setup, service-worker tooling,
icon artwork, exact cron minutes.
