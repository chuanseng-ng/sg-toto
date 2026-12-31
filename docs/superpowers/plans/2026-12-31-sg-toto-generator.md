# SG TOTO Number Generator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable static web app that generates Singapore TOTO entries in styles informed by past Singapore Pools results, with stats and history screens, and a scheduled job that keeps the results file current.

**Architecture:** A Node/TypeScript scraper writes `public/data/draws.json`; a GitHub Action runs it nightly and redeploys. The app is a React + Vite PWA on GitHub Pages whose logic lives in pure, tested modules (`src/core`) shared with the scraper.

**Tech Stack:** TypeScript (strict), React 18+, Vite, Vitest (+ @testing-library/react, jsdom), ESLint, `cheerio` (scraper HTML parsing), `tsx` (run scraper), `vite-plugin-pwa`. No chart library (inline SVG/CSS bars). No router (tab state).

**Spec:** `docs/superpowers/specs/2026-12-31-sg-toto-generator-design.md`

## Global Constraints

- Numbers are 1–49; an Ordinary entry is 6 distinct numbers; System entries are 7–12.
- Only draws from draw **2995** (9 Oct 2014, first 49-number draw) onward are stored. `FORMAT_CHANGE_DATE = '2014-10-07'`.
- Dates are ISO `YYYY-MM-DD` everywhere in code and data.
- Copy rules: never "lucky", "predicted", "best odds", "due", "overdue", "hot", "cold". Style labels are exactly: **Random**, **Frequent**, **Not seen recently**, **Balanced**.
- The browser never contacts singaporepools.com.sg. Only the scraper does, with a browser-like `User-Agent`, at most ~1 request/second.
- The scraper never writes a file that fails validation; it exits non-zero instead.
- Vite `base` is `/sg-toto/`. All asset and data URLs go through `import.meta.env.BASE_URL`.
- Node 22. npm. Every task ends with `npm run lint && npm run typecheck && npm test` green.
- Local scraper runs in the build sandbox need `NODE_USE_ENV_PROXY=1` (and see `/root/.ccr/README.md` if TLS fails). CI needs neither.
- Commit to the current branch only (`claude/funny-hamilton-kngjku`). Do not push to `main` or open a PR.

## Review Focus

1. **`draws.json` fails to load (offline first visit, 404):** app still opens, Random generation works, a visible message says history is unavailable. → Task 7 test.
2. **Site returns a different draw than requested** (verified: a nonexistent draw number returns the latest draw): scraper must reject/skip it, never store it under the wrong number or duplicate it. → Task 4 test.
3. **Conflicting generator options** (a number both included and excluded; more included numbers than the entry size; exclusions leaving fewer than the entry size): a clear message, no crash. → Task 6 tests.
4. **Balanced rules that cannot be met with the user's locked/excluded numbers:** generation stops with a message after a bounded number of tries; never hangs the tab. → Task 6 test.
5. **Corrupt or old-format saved picks in local storage:** ignored and reset, app loads normally. → Task 7 test.

---

## File Structure

```
package.json, tsconfig.json, vite.config.ts, eslint.config.js, index.html
src/core/types.ts        Draw types + constants
src/core/validate.ts     draw / history / update validation (used by scraper and app)
src/core/stats.ts        statistics over draws
src/core/generator.ts    pick generation
src/ui/main.tsx, App.tsx, useDraws.ts, storage.ts, labels.ts
src/ui/GenerateScreen.tsx, StatsScreen.tsx, HistoryScreen.tsx, Ball.tsx, app.css
scraper/parse.ts, fetch.ts, update.ts, fixtures/*.html
public/data/draws.json, public/icons/*
.github/workflows/ci.yml, probe.yml, update-data.yml, deploy.yml
README.md
```
Tests sit beside sources as `*.test.ts(x)`.

---

### Task 1: Project scaffold, CI, and runner-access probe

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `index.html`, `src/ui/main.tsx`, `src/ui/App.tsx` (placeholder heading "SG TOTO Picker"), `src/ui/App.test.tsx`, `.gitignore`, `.github/workflows/ci.yml`, `.github/workflows/probe.yml`.

**Interfaces — Produces:** npm scripts `dev`, `build` (`tsc -b && vite build`), `test` (`vitest run`), `lint`, `typecheck`, `scrape` (`tsx scraper/update.ts`). Vitest configured with `environment: 'jsdom'` for `src/ui/**` and node elsewhere; `include` covers `src/**` and `scraper/**`.

- [ ] **Step 1:** Scaffold Vite React-TS by hand or with `npm create vite@latest` into a temp dir and copy; install deps from Tech Stack. `base: '/sg-toto/'`.
- [ ] **Step 2:** Write `src/ui/App.test.tsx`: renders `<App />`, expects heading with text `SG TOTO Picker`. Run `npm test` → PASS.
- [ ] **Step 3:** `ci.yml`: on `push` and `pull_request`; Node 22; `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- [ ] **Step 4:** `probe.yml`: on `workflow_dispatch` and on `push` with `paths: ['.github/workflows/probe.yml']`. One job, `ubuntu-latest`: `curl -fsS -A "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"` the top-draws URL and the single-draw URL for draw 4247 (`sppl=RHJhd051bWJlcj00MjQ3`), each piped to `grep -c "class='win1'"`; fail if either count is 0. Print HTTP status on failure.
- [ ] **Step 5:** Run lint, typecheck, test, build → all green. Commit `scaffold app, CI and runner-access probe`.
- [ ] **Step 6 (orchestrator):** push the branch and confirm the probe run is green before Task 4's backfill is relied on for CI. If runners are blocked, use the spec's fallback for the nightly update.

### Task 2: Core types and validation

**Files:** Create `src/core/types.ts`, `src/core/validate.ts`, `src/core/validate.test.ts`.

**Interfaces — Produces:**
```ts
// types.ts
export type Draw = { draw: number; date: string; numbers: number[]; additional: number };
export type DrawFile = { updatedAt: string; firstDraw: number; draws: Draw[] };
export const MIN_NUMBER = 1, MAX_NUMBER = 49, PICK_SIZE = 6;
export const FIRST_49_DRAW = 2995, FORMAT_CHANGE_DATE = '2014-10-07';
// validate.ts — each returns a list of human-readable problems; empty = valid
export function validateDraw(d: unknown): string[];
export function validateHistory(draws: Draw[]): string[];
export function validateUpdate(prev: Draw[], next: Draw[]): string[];
export function parseDrawFile(json: unknown): DrawFile; // throws Error listing problems
```

- [ ] **Step 1: Failing tests** (`validate.test.ts`), using `ok = {draw:4247,date:'2026-12-28',numbers:[3,17,20,24,26,29],additional:32}`:
  - `validateDraw(ok)` → `[]`
  - each of these yields ≥1 problem: 5 numbers; 7 numbers; duplicate number; `0`; `50`; non-integer `3.5`; unsorted `[17,3,...]`; additional equal to a winning number; additional `50`; date `'28 Dec 2026'`; date `'2026-02-30'`; draw `0`; `null`; `{}`.
  - `validateHistory([ok, {...ok, draw:4247}])` → problem (not strictly increasing); `[d4247, d4246]` → problem; later draw with earlier date → problem; draw below `FIRST_49_DRAW` → problem; same date on consecutive draws → allowed.
  - `validateUpdate(prev, next)`: next missing a prev draw → problem; next changes a number in a prev draw → problem; next = prev + one newer draw → `[]`.
  - `parseDrawFile({updatedAt:'x',firstDraw:2995,draws:[ok]})` returns it; `parseDrawFile({draws:'no'})` throws.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit `add draw types and validation`.

### Task 3: Results page parser

**Files:** Create `scraper/parse.ts`, `scraper/parse.test.ts`, `scraper/fixtures/top_draws.html`, `single_4247.html`, `single_2995.html`, `draw_list.html`.

Fixtures are real pages: copy from `/tmp/claude-0/s/458114108376/scratchpad/dl/` if present (`toto_result_top_draws_en.html`, `d4247.html`, `toto_result_draw_list_en.html`), otherwise fetch them once with curl and the UA from Task 1. Fetch draw 2995 for `single_2995.html`.

**Interfaces — Consumes:** `Draw`, `validateDraw`. **Produces:**
```ts
export class ParseError extends Error {}
export function parseDate(text: string): string;            // "Mon, 28 Dec 2026" -> "2026-12-28"
export function parseDraws(html: string): Draw[];           // every draw on the page, in page order; throws ParseError if none or any is invalid
export function parseDrawList(html: string): { draw: number; cancelled: boolean }[];
```
Markup: each draw has `th.drawDate`, `th.drawNumber` ("Draw No. 4247"), `td.win1`…`td.win6`, `td.additional`. Draw list: `<option value='4247' isCancelled=''>`; cancelled when `isCancelled` is non-empty and not `'False'` (case-insensitive). cheerio lowercases attribute names: read it as `attr('iscancelled')`.

- [ ] **Step 1: Failing tests:**
  - `parseDate('Mon, 28 Dec 2026') === '2026-12-28'`; `parseDate('Thu, 09 Oct 2014') === '2014-10-09'`; all 12 month abbreviations map correctly; `parseDate('garbage')` throws `ParseError`.
  - `parseDraws(top_draws)` → length 6, first equals `{draw:4247,date:'2026-12-28',numbers:[3,17,20,24,26,29],additional:32}`, draw numbers descending 4247…4242.
  - `parseDraws(single_4247)` → exactly one draw, 4247. `parseDraws(single_2995)` → one draw, 2995, date `'2014-10-09'`.
  - `parseDraws('<html></html>')` throws `ParseError`; a page where `win3` is `'xx'` throws `ParseError`.
  - `parseDrawList(draw_list)` → first `{draw:4247,cancelled:false}`, last draw `3935`, length > 300.
  - inline `<option value='5000' isCancelled='True'>` → `cancelled: true`; `isCancelled='False'` → `false`; `isCancelled=''` → `false`.
- [ ] **Step 2–4:** fail, implement with cheerio (sort `numbers` ascending), pass. **Step 5:** Commit `add results page parser with fixtures`.

### Task 4: Scraper fetch, update CLI, and backfill of the data file

**Files:** Create `scraper/fetch.ts`, `scraper/update.ts`, `scraper/update.test.ts`, `public/data/draws.json`.

**Interfaces — Consumes:** Tasks 2–3. **Produces:**
```ts
// fetch.ts
export const TOP_DRAWS_URL: string; export const DRAW_LIST_URL: string;
export function singleDrawUrl(draw: number): string;        // ...toto_results.aspx?sppl=<base64("DrawNumber=N")>
export type Fetcher = (url: string) => Promise<string>;
export function makeFetcher(opts?: { delayMs?: number; retries?: number; fetchImpl?: typeof fetch }): Fetcher; // UA header, spacing between calls (default 1000ms), 3 retries with backoff, throws on non-2xx
// update.ts
export function checkFreshness(draws: Draw[], today: string, maxAgeDays?: number): string | null; // default 6; message when stale or empty
export async function fetchDraw(n: number, fetcher: Fetcher): Promise<Draw | null>; // null when the page returns a different draw number
export async function runUpdate(existing: Draw[], fetcher: Fetcher, opts: { backfill: boolean; onProgress?: (draws: Draw[]) => void }): Promise<Draw[]>;
```
`runUpdate` behaviour: fetch top-draws page; `latest` = highest draw there. Start from `FIRST_49_DRAW` when `existing` is empty (requires `backfill: true`, else throw), otherwise from last stored + 1. Take draws from the top-draws page where it covers them; fetch the rest one by one with `fetchDraw`, in ascending order. Any top-page draw whose number is already stored must equal the stored copy, else throw. On a `null` from `fetchDraw`: refetch once; if still `null`, load the draw list (`DRAW_LIST_URL` + `parseDrawList`, at most once per run): if the list contains that number and it is not cancelled → throw; otherwise (cancelled, absent from the list, or older than the list's first entry) accept the gap and print it. Numbers the list marks cancelled are skipped without fetching. Call `onProgress` every 50 fetched draws with only `existing` plus the draws processed so far in ascending order — never top-page draws beyond the current number — so a resumed backfill continues where it stopped. Result must pass `validateHistory` and `validateUpdate(existing, result)` or throw.

CLI (`npm run scrape -- [--backfill]`): read `public/data/draws.json` if present; `runUpdate`; in backfill, `onProgress` writes the partial file so a rerun resumes; write `{updatedAt: new Date().toISOString(), firstDraw: FIRST_49_DRAW, draws}` only when draws changed (temp file + rename); then `checkFreshness(draws, todaySGT)` — a message → print and exit 1. Any thrown error → print and exit 1, nothing written (apart from backfill progress). Run the CLI only when the file is the entry point (compare `import.meta.url` with `pathToFileURL(process.argv[1]).href`), so tests can import it.

- [ ] **Step 1: Failing tests** with a fake `Fetcher` built from a `Map<number, Draw>` that renders minimal HTML in the real markup (helper `renderPage(draws: Draw[])` in the test file); unknown draw numbers return the page for the latest draw, as the real site does:
  - `singleDrawUrl(4247)` ends with `sppl=RHJhd051bWJlcj00MjQ3`.
  - existing up to N−2, site has N: result appends N−1 and N; single-draw fetches are not made when the top-draws page covers the gap.
  - existing up to N−10: missing ones are fetched individually; result has all.
  - **wrong-draw page:** site lacks draw N−4 (returns latest instead) → `fetchDraw` gives `null`, result has a gap at N−4, no duplicate of N, `validateHistory(result)` is `[]`.
  - **listed but wrong page:** the draw list has N−4 as not cancelled but its page returns the latest draw → `runUpdate` throws. (The fake Fetcher also serves `DRAW_LIST_URL`; in the gap test above N−4 is absent from the list or cancelled.)
  - **resume:** the fetcher throws midway through a backfill; calling `runUpdate` again with the last `onProgress` value gives the complete history with no gap.
  - existing already at N → result deep-equals existing.
  - empty existing with `backfill:false` → throws.
  - top-draws page with zero draws → throws.
  - a fetched draw that differs from the stored copy of the same number → throws (never alters history).
  - `checkFreshness`: newest `2026-12-28`, today `2026-12-31` → `null`; today `2027-01-04` → message; `[]` → message.
- [ ] **Step 2–4:** fail, implement, pass.
- [ ] **Step 5: Backfill for real:** `NODE_USE_ENV_PROXY=1 npm run scrape -- --backfill` (≈1,250 requests, ≈25 min; run in background, resume on failure by rerunning). Then check: `draws[0].draw === 2995`, last draw ≥ 4247, count between 1,200 and 1,260, no number outside 1–49. Report any gaps (draw numbers skipped) in the commit message body.
- [ ] **Step 6:** Commit `add scraper and backfilled draw history` (includes `public/data/draws.json`).

### Task 5: Statistics

**Files:** Create `src/core/stats.ts`, `src/core/stats.test.ts`.

**Interfaces — Consumes:** `Draw`. **Produces:**
```ts
export type Window = 'all' | 100 | 50;
export function windowDraws(draws: Draw[], w: Window): Draw[];              // the most recent w draws
export function frequency(draws: Draw[]): number[];                         // length 50; [n] = times n was a winning number; [0] = 0
export function additionalFrequency(draws: Draw[]): number[];               // same shape, additional number only
export function drawsSinceSeen(draws: Draw[]): number[];                    // length 50; 0 = in the newest draw; never seen = draws.length. Winning numbers only.
export function topPairs(draws: Draw[], limit?: number): { a: number; b: number; count: number }[]; // a<b; count desc, then a, then b; default 10
export function oddEvenDistribution(draws: Draw[]): Record<string, number>; // key "odd/even", e.g. "4/2"
export function lowHighDistribution(draws: Draw[]): Record<string, number>; // key "low/high"; low = 1–24
export function sumStats(draws: Draw[]): { min: number; max: number; mean: number; p10: number; p90: number; histogram: { from: number; to: number; count: number }[] } | null; // null for no draws; histogram bins of width 20 starting at 20
```
Percentile: nearest-rank on the sorted sums (`sorted[Math.ceil(p/100*n)-1]`).

- [ ] **Step 1: Failing tests** on a hand-built 4-draw set (oldest→newest) `A=[1,2,3,4,5,6]+7`, `B=[1,2,3,10,20,30]+4`, `C=[25,26,27,28,29,49]+1`, `D=[1,3,5,7,9,11]+2`:
  - `frequency`: `[1]=3,[2]=2,[3]=3,[49]=1,[48]=0,[7]=1`; total of all entries = 24.
  - `additionalFrequency`: `[7]=1,[4]=1,[1]=1,[2]=1`.
  - `drawsSinceSeen`: `[1]=0,[49]=1,[2]=2,[6]=3,[48]=4`.
  - `topPairs(set,1)` → `[{a:1,b:3,count:3}]`.
  - `oddEvenDistribution` → `{'3/3':1,'2/4':1,'4/2':1,'6/0':1}`; `lowHighDistribution` → `{'6/0':2,'5/1':1,'0/6':1}`.
  - `sumStats`: sums 21,66,184,36 → min 21, max 184, mean 76.75, p10 21, p90 184; `sumStats([])` → `null`.
  - `windowDraws(set,50)` → all four; a 120-draw generated set with `100` → last 100.
- [ ] **Step 2–5:** fail, implement, pass, commit `add draw statistics`.

### Task 6: Generator

**Files:** Create `src/core/generator.ts`, `src/core/generator.test.ts`.

**Interfaces — Consumes:** Tasks 2, 5. **Produces:**
```ts
export type Style = 'random' | 'frequent' | 'notSeenRecently' | 'balanced';
export type EntrySize = 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type Options = { size: EntrySize; sets: number; avoidPastWinners: boolean; include: number[]; exclude: number[]; window: Window };
export const DEFAULT_OPTIONS: Options; // size 6, sets 1, avoidPastWinners true, include [], exclude [], window 'all'
export type Rng = () => number;        // uniform in [0,1)
export const cryptoRng: Rng;           // crypto.getRandomValues based
export class GenerationError extends Error {}
export function validateOptions(o: Options): string | null;
export function generate(style: Style, options: Options, draws: Draw[], rng: Rng): number[][]; // options.sets entries, each ascending, all different from each other
```
Rules:
- `validateOptions` messages (exact): sets outside 1–10 → `Choose between 1 and 10 sets.`; a number in both lists → `A number can't be both locked in and excluded.`; `include.length > size` → `You've locked in more numbers than the entry holds.`; `49 - exclude.length < size` → `Too many numbers excluded to fill the entry.`; any number outside 1–49 or duplicated → `Numbers must be between 1 and 49.`
- `generate` throws `GenerationError(validateOptions message)` when invalid.
- Included numbers are always in the entry; the rest are sampled from 1–49 minus include/exclude, without replacement: **random/balanced** uniform; **frequent** weight `frequency[n] + 1`; **notSeenRecently** weight `drawsSinceSeen[n] + 1`; stats use `windowDraws(draws, options.window)`.
- **balanced** accepts an entry of size n when `|odd − even| ≤ 2`, `|low − high| ≤ 2` and, when `sumStats` exists, `p10·n/6 ≤ sum ≤ p90·n/6` (sumStats over the window).
- **avoidPastWinners:** reject an entry that contains all six winning numbers of any draw in the full `draws` (not the window).
- Rejection loop (balanced rule, past winner, duplicate of an earlier set in this call): at most 5,000 attempts per call in total, then `GenerationError('Couldn\'t find numbers matching those options. Try loosening them.')`.
- Empty `draws`: all styles work (weights are all 1; no sum rule; nothing to avoid).

- [ ] **Step 1: Failing tests** with a seeded RNG helper (mulberry32) in the test file and `draws` from the real `public/data/draws.json`:
  - for every style × size 6 and 12 × 200 seeds: entry has `size` numbers, distinct, ascending, all 1–49.
  - `sets: 10` → 10 entries, all different.
  - `include:[7,13]` always present; `exclude:[1,2,3]` never present.
  - each `validateOptions` case above returns its exact message; `generate` with it throws `GenerationError`.
  - balanced, size 6, 500 seeds: odd count ∈ {2,3,4}, low count ∈ {2,3,4}, sum within `[p10,p90]`. Balanced size 9: `|odd−even| ≤ 2`.
  - **unsatisfiable balanced:** `include:[1,3,5,7,9,11]`, size 6, style balanced → throws `GenerationError` (and returns within the attempt cap; assert the RNG was called fewer than 100,000 times).
  - avoidPastWinners: with `draws=[{numbers:[1,2,3,4,5,6],...}]`, `include:[1,2,3,4,5,6]`, size 6 → throws; with `avoidPastWinners:false` → returns `[[1,2,3,4,5,6]]`; size 7 with that include and avoid on → throws.
  - frequent: over 3,000 seeded size-6 entries with a synthetic history where number 10 appears in every draw and 40 never, 10 is picked more often than 40. Same shape for notSeenRecently with a number absent from all draws beating one in the newest draw.
  - empty `draws`: every style returns a valid entry.
  - `cryptoRng()` returns values in `[0,1)` (100 samples).
- [ ] **Step 2–5:** fail, implement, pass, commit `add pick generator`.

### Task 7: App shell, data loading, Generate screen

**Files:** Create `src/ui/useDraws.ts`, `storage.ts`, `labels.ts`, `Ball.tsx`, `GenerateScreen.tsx`, `app.css`, tests `GenerateScreen.test.tsx`, `storage.test.ts`, `App.test.tsx` (extend); modify `App.tsx`, `main.tsx`.

**Interfaces — Consumes:** Tasks 2, 5, 6. **Produces:**
```ts
// useDraws.ts
export type DrawsState = { status: 'loading' } | { status: 'ready'; file: DrawFile } | { status: 'error'; message: string };
export function useDraws(): DrawsState;   // fetches `${import.meta.env.BASE_URL}data/draws.json`, runs parseDrawFile; after a successful parse also stores a clone of the response via caches.open('draws-data').put(url, clone), guarded by `'caches' in window`, errors ignored (so results work offline after one visit)
// storage.ts  (localStorage key 'sgtoto.saved.v1')
export type SavedPick = { id: string; numbers: number[]; style: Style; savedAt: string };
export function loadSaved(): SavedPick[];  // [] on missing, unparsable, or wrong-shaped data (and clears it)
export function savePick(p: Omit<SavedPick, 'id' | 'savedAt'>): SavedPick[];
export function removePick(id: string): SavedPick[];
// labels.ts
export const STYLE_LABEL: Record<Style, string>;        // Random, Frequent, Not seen recently, Balanced
export const STYLE_EXPLANATION: Record<Style, string>;
// components
export function Ball(props: { n: number; variant?: 'win' | 'additional' | 'plain' }): React.JSX.Element;
export function GenerateScreen(props: { draws: Draw[] }): React.JSX.Element;
// React 19 types have no global JSX namespace: use React.JSX.Element or `import type { JSX } from 'react'`.
```
Exact copy:
- `STYLE_EXPLANATION`: random `Numbers picked evenly at random. Past results aren't used.`; frequent `Numbers drawn more often in past results are picked more often.`; notSeenRecently `Numbers that haven't come up for a while are picked more often.`; balanced `A random pick with a typical mix of odd/even, low/high and total.`
- Footer note, always visible: `TOTO draws are random. Past results don't change your odds. For fun only — play responsibly. Not affiliated with Singapore Pools.`
- Data line: `Results up to draw {n}, {d MMM yyyy}`; on error: `Past results couldn't be loaded. Random picks still work.`

App: header "SG TOTO Picker"; bottom tab bar with buttons **Generate**, **Stats**, **History** (Stats/History render placeholders until Task 8); mobile-first, max content width ~480px, tap targets ≥ 44px, visible focus styles, respects `prefers-color-scheme`. Generate screen: style selector (4 radio-style buttons), entry type select (Ordinary, System 7 … System 12), sets stepper 1–10, window select (All results / Last 100 / Last 50; hidden for Random), toggle "Skip combinations that have already won", number grid 1–49 where a tap cycles none → locked in → excluded, **Generate** button, results as rows of `Ball`s each with Copy (clipboard: numbers joined by a space) and Save; saved picks list with Remove. `validateOptions`/`GenerationError` messages are shown in a `role="alert"` element. Default style is Random. When `draws` is empty, the three history styles are disabled and the "Skip combinations…" toggle is disabled and shown off.

- [ ] **Step 1: Failing tests:**
  - `storage`: round-trip save/load/remove; `localStorage` containing `'{not json'` → `loadSaved()` is `[]`; containing `'[{"foo":1}]'` → `[]`.
  - `GenerateScreen` with a small draws array: clicking Generate shows 6 balls; choosing System 7 then Generate shows 7; sets 3 → 3 rows; locking in 7 (one tap on grid 7) → every row contains 7; locking in 7 numbers on Ordinary and pressing Generate shows the alert `You've locked in more numbers than the entry holds.`
  - the explanation text changes with the style; the labels are exactly the four in Global Constraints.
  - `App` with `fetch` mocked to reject: footer note present, message `Past results couldn't be loaded. Random picks still work.` shown, Generate still produces 6 balls, Frequent button disabled.
  - `App` with `fetch` mocked to a valid file: shows `Results up to draw 4247, 28 Dec 2026`.
  - no rendered text matches `/lucky|predict|best odds|overdue|\bdue\b|\bhot\b|\bcold\b/i` on any tab.
- [ ] **Step 2–4:** fail, implement, pass. **Step 5:** `npm run build` succeeds. Commit `add app shell and generate screen`.

### Task 8: Stats and History screens

**Files:** Create `src/ui/StatsScreen.tsx`, `HistoryScreen.tsx`, tests for each; modify `App.tsx`, `app.css`.

**Interfaces — Consumes:** Tasks 5, 7. **Produces:** `StatsScreen(props: { draws: Draw[] })`, `HistoryScreen(props: { draws: Draw[] })`.

- Stats: window selector (All results / Last 100 / Last 50) with a line `Based on {n} draws`; **How often each number was drawn** — 49 bars (inline SVG or CSS), each with an accessible label `Number 17: drawn 162 times`, toggle to sort by number or by count, and a Winning / Additional toggle (additional uses `additionalFrequency`, label `Number 17: additional number 30 times`); **Not seen recently** — top 10 by `drawsSinceSeen` computed over the **full** history whatever window is selected (a window would understate the gap), with the note `Across all results`, shown as `17 — 23 draws ago`; **Most common pairs** — top 10; **Odd / even split** and **Low / high split** — counts with percentages, sorted by count; **Total of the six numbers** — histogram plus `Middle 80% of draws: {p10}–{p90}`. Empty draws → `No past results loaded.`
- History: newest first; each row `Draw 4247 · Mon 28 Dec 2026`, six `Ball`s and the additional in its variant; one search box: 4 digits ≥ 2995 → draw number match; any other 4 digits (a year) → date substring; 1–2 digits (1–49) → draws containing that number (winning or additional), with matches highlighted; otherwise substring match on the formatted date (`dec 2026`). Render 50 rows with a **Show more** button (+50). No match → `No draws match.`

- [ ] **Step 1: Failing tests:** stats screen with the Task 5 four-draw set shows `Based on 4 draws`, an element labelled `Number 1: drawn 3 times`, pair `1 & 3` with `3`, and `Middle 80% of draws: 21–184`; history with 120 generated draws shows 50 rows then 100 after Show more; searching `4247` leaves one row; searching `2026` shows only draws dated 2026; searching `17` leaves only rows containing 17; searching `zzz` shows `No draws match.`; empty draws on both screens show their empty messages.
- [ ] **Step 2–5:** fail, implement, pass, commit `add stats and history screens`.

### Task 9: PWA, data-update and deploy workflows, README

**Files:** Create `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (simple generated artwork: a numbered ball on a solid background), `.github/workflows/update-data.yml`, `.github/workflows/deploy.yml`, `README.md`; modify `vite.config.ts`, `index.html`.

- PWA via `vite-plugin-pwa`: `registerType: 'autoUpdate'`; manifest name `SG TOTO Picker`, short_name `TOTO Picker`, `start_url` and `scope` `/sg-toto/`, `display: 'standalone'`, theme/background colours matching `app.css`; icon paths relative (`src: 'icons/icon-192.png'` etc., `purpose: 'maskable'` on the maskable one) so they resolve under the base path; precache the app shell but **not** `json` (a precached copy would be served ahead of NetworkFirst); runtime caching for `data/draws.json` is **NetworkFirst** (3s timeout, falls back to cache, `cacheName: 'draws-data'` — the same cache `useDraws` writes to) so new results are never hidden behind an old cache. `index.html`: viewport, theme-color, apple-touch-icon.
- **Data branch (repo rule):** the repo's ruleset requires pull requests on the default branch, so a workflow cannot push data commits to `main`. Nightly results therefore live on a separate branch named `data`, holding a single file `draws.json` at its root. `public/data/draws.json` on `main` is the seed copy from the backfill. A step shared by both workflows, "overlay data": `git fetch origin data` (tolerate absence) and, if `origin/data:draws.json` exists and its last draw number is ≥ the seed's, copy it over `public/data/draws.json`.
- `deploy.yml`: runs the overlay step after checkout and before build; triggers `push` to `main`, `workflow_dispatch`, `workflow_call`. Permissions `pages: write`, `id-token: write`, `contents: read`. Checkout with `ref: ${{ github.ref_name }}` (the branch tip, not the triggering SHA, so a call from the update job builds the fresh data commit). The deploy job sets `environment: { name: github-pages, url: ${{ steps.deployment.outputs.page_url }} }`. Build, `actions/upload-pages-artifact` (`dist`), `actions/deploy-pages`. `concurrency: pages`.
- `update-data.yml`: `schedule: cron '30 15 * * *'` (23:30 SGT daily) and `workflow_dispatch`. Job `update` (`contents: write`): checkout, Node 22, `npm ci`, `npm test -- scraper src/core`, `npm run scrape`; (the overlay step runs before the scrape so it continues from the newest data); if `public/data/draws.json` changed: commit that file as `draws.json` to the `data` branch as `github-actions[bot]` with message `data: results up to draw N` (create the branch as an orphan if it doesn't exist; use a separate worktree or `git checkout --orphan` in a temp clone — never touch `main`) and push `data`; output `changed`. Checkout uses `ref: ${{ github.ref_name }}`; workflow-level `concurrency: update-data`. Job `deploy`: `needs: update`, `if: needs.update.outputs.changed == 'true'`, `uses: ./.github/workflows/deploy.yml`, and declares `permissions: { contents: read, pages: write, id-token: write }` (a called workflow cannot exceed its caller's permissions). The scrape step's non-zero exit (stale data, bad page) fails the run.
- `README.md`: what it is, the randomness note, local dev commands, how data updates work, one-time owner setup (the repo is already public; create `main` from the work branch and set it as the default branch in Settings → General — scheduled workflows and the Pages environment only work from the default branch; Settings → Pages → Source: GitHub Actions; then run *update-data* once by hand), and what to do when the update job fails (including: a cancelled draw shown with blank numbers will fail parsing — check the site, rerun).
- Delete `.github/workflows/probe.yml` (throwaway).

- [ ] **Step 1:** Implement the above. **Step 2:** `npm run build`; confirm `dist/manifest.webmanifest`, `dist/sw.js` and `dist/data/draws.json` exist, and that `dist/index.html` references assets under `/sg-toto/`.
- [ ] **Step 3:** `npx vite preview` and load `http://localhost:4173/sg-toto/` with Playwright (pre-installed; do not install browsers): Generate shows 6 balls; Stats and History render real data; then: one online load, wait for `navigator.serviceWorker.ready`, go offline, reload — the app and results still show. Save screenshots (mobile viewport 390×844) of the three tabs to the scratchpad directory.
- [ ] **Step 4:** Validate workflow YAML parses. Run the full check suite. Commit `add PWA support, data-update and deploy workflows, README`.
