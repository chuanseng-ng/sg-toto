import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FIRST_49_DRAW, type Draw, type DrawFile } from '../src/core/types';
import { parseDrawFile, validateHistory, validateUpdate } from '../src/core/validate';
import {
  DRAW_LIST_URL,
  makeFetcher,
  singleDrawUrl,
  TOP_DRAWS_URL,
  type Fetcher,
} from './fetch';
import { ParseError, parseDrawList, parseDraws } from './parse';

const PROGRESS_EVERY = 50;
const MS_PER_DAY = 86_400_000;

export function checkFreshness(
  draws: Draw[],
  today: string,
  maxAgeDays = 6,
): string | null {
  const newest = draws.at(-1);
  if (!newest) return 'No draws stored.';
  const age = (Date.parse(today) - Date.parse(newest.date)) / MS_PER_DAY;
  if (age < 0) {
    return `Bad data: the newest draw (${newest.draw}) is dated ${newest.date}, after ${today}.`;
  }
  if (age <= maxAgeDays) return null;
  return `Stale data: the newest draw (${newest.draw}) is dated ${newest.date}, ${age} days before ${today}.`;
}

/** null when the site answers with a different draw, as it does for unknown numbers. */
export async function fetchDraw(n: number, fetcher: Fetcher): Promise<Draw | null> {
  const draws = parseDraws(await fetcher(singleDrawUrl(n)));
  return draws.find((d) => d.draw === n) ?? null;
}

function assertValid(problems: string[]): void {
  if (problems.length > 0) throw new Error(problems.join('; '));
}

type DrawList = Map<number, boolean>; // draw number -> cancelled

async function loadDrawList(fetcher: Fetcher): Promise<DrawList> {
  const entries = parseDrawList(await fetcher(DRAW_LIST_URL));
  return new Map(entries.map((e) => [e.draw, e.cancelled]));
}

/** fetchDraw, but also null when the page holds nothing but a blank (cancelled) draw. */
async function fetchDrawUnlessBlank(n: number, fetcher: Fetcher): Promise<Draw | null> {
  try {
    return await fetchDraw(n, fetcher);
  } catch (error) {
    if (error instanceof ParseError && error.message === 'No draws found on the page') {
      return null;
    }
    throw error;
  }
}

/** Throws unless the draw list vouches that there is no draw n. */
function assertGap(n: number, list: DrawList): void {
  // Older than the first entry is fine; newer than the last one the list cannot know.
  if (n > Math.max(...list.keys())) {
    throw new Error(`Draw ${n}: no page, and the draw list does not reach it yet.`);
  }
  if (list.get(n) === false) {
    throw new Error(`Draw ${n} is in the draw list but its page does not show it.`);
  }
}

/** The top draws by number; two copies of a draw must agree. */
function byDrawNumber(draws: Draw[]): Map<number, Draw> {
  const result = new Map<number, Draw>();
  for (const draw of draws) {
    const seen = result.get(draw.draw);
    if (seen && JSON.stringify(seen) !== JSON.stringify(draw)) {
      throw new Error(`Two different results for draw ${draw.draw} on the same page.`);
    }
    result.set(draw.draw, draw);
  }
  return result;
}

export async function runUpdate(
  existing: Draw[],
  fetcher: Fetcher,
  opts: { backfill: boolean; onProgress?: (draws: Draw[]) => void; today?: string },
): Promise<Draw[]> {
  if (existing.length === 0 && !opts.backfill) {
    throw new Error('No stored draws. Run with --backfill to fetch the full history.');
  }
  const today = opts.today ?? todayInSingapore(new Date());

  const top = byDrawNumber(parseDraws(await fetcher(TOP_DRAWS_URL)));
  // An overlapping draw must match what is already stored.
  const overlap = existing.filter((d) => top.has(d.draw));
  assertValid(validateUpdate(overlap, [...top.values()]));

  const latest = Math.max(...top.keys());
  const last = existing.at(-1);
  if (last && latest < last.draw) {
    console.warn(
      `Warning: the site's latest draw ${latest} is behind stored draw ${last.draw}.`,
    );
  }
  const start = last ? last.draw + 1 : FIRST_49_DRAW;
  const result = [...existing];
  // Checked before storing, so that progress saves never contain a future date.
  const add = (draw: Draw) => {
    if (draw.date > today) {
      throw new Error(`Draw ${draw.draw} is dated ${draw.date}, after today (${today}).`);
    }
    result.push(draw);
  };
  let drawList: DrawList | undefined;
  let listTried = false;
  let fetched = 0;

  for (let n = start; n <= latest; n += 1) {
    const covered = top.get(n);
    if (covered) {
      add(covered);
      continue;
    }

    if (!listTried) {
      listTried = true;
      try {
        drawList = await loadDrawList(fetcher);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        console.warn(`Warning: could not load the draw list: ${reason}`);
      }
    }
    if (drawList?.get(n) === true) {
      console.log(`Draw ${n}: cancelled, skipped.`);
      continue;
    }

    const draw =
      (await fetchDrawUnlessBlank(n, fetcher)) ??
      (await fetchDrawUnlessBlank(n, fetcher));
    if (draw) {
      add(draw);
    } else {
      // Never accept a gap without a list.
      drawList ??= await loadDrawList(fetcher);
      assertGap(n, drawList);
      console.log(`Draw ${n}: the site has no such draw, leaving a gap.`);
    }

    fetched += 1;
    if (fetched % PROGRESS_EVERY === 0) opts.onProgress?.([...result]);
  }

  assertValid([...validateHistory(result), ...validateUpdate(existing, result)]);
  return result;
}

const DATA_FILE = fileURLToPath(new URL('../public/data/draws.json', import.meta.url));

function readDraws(): Draw[] {
  let text: string;
  try {
    text = readFileSync(DATA_FILE, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return parseDrawFile(JSON.parse(text)).draws;
}

/** Writes the data file via a temp file, so it is never left half-written. */
export function writeDrawFile(path: string, draws: Draw[], now: Date): void {
  assertValid(validateHistory(draws));
  const file: DrawFile = {
    updatedAt: now.toISOString(),
    firstDraw: FIRST_49_DRAW,
    draws,
  };
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  writeFileSync(temp, `${JSON.stringify(file)}\n`);
  renameSync(temp, path);
}

/** The date in Singapore as YYYY-MM-DD. */
export function todayInSingapore(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Singapore',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

async function main(args: string[]): Promise<void> {
  const backfill = args.includes('--backfill');
  const existing = readDraws();
  const draws = await runUpdate(existing, makeFetcher(), {
    backfill,
    onProgress: backfill
      ? (partial) => {
          writeDrawFile(DATA_FILE, partial, new Date());
          console.log(`Saved ${partial.length} draws, up to ${partial.at(-1)?.draw}.`);
        }
      : undefined,
  });

  // Stored draws are never removed or altered, so a new length means new data.
  if (draws.length !== existing.length) writeDrawFile(DATA_FILE, draws, new Date());
  console.log(`${draws.length} draws stored, ${draws.length - existing.length} new.`);

  const stale = checkFreshness(draws, todayInSingapore(new Date()));
  if (stale) throw new Error(stale);
}

/** Whether the module at moduleUrl is the script Node was started with. */
export function isEntryPoint(argv1: string | undefined, moduleUrl: string): boolean {
  if (!argv1) return false;
  try {
    return moduleUrl === pathToFileURL(realpathSync(argv1)).href;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

if (isEntryPoint(process.argv[1], import.meta.url)) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
