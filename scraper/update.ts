import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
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
import { parseDrawList, parseDraws } from './parse';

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

export async function runUpdate(
  existing: Draw[],
  fetcher: Fetcher,
  opts: { backfill: boolean; onProgress?: (draws: Draw[]) => void },
): Promise<Draw[]> {
  if (existing.length === 0 && !opts.backfill) {
    throw new Error('No stored draws. Run with --backfill to fetch the full history.');
  }

  const top = new Map(
    parseDraws(await fetcher(TOP_DRAWS_URL)).map((d) => [d.draw, d]),
  );
  // An overlapping draw must match what is already stored.
  const overlap = existing.filter((d) => top.has(d.draw));
  assertValid(validateUpdate(overlap, [...top.values()]));

  const latest = Math.max(...top.keys());
  const last = existing.at(-1);
  const start = last ? last.draw + 1 : FIRST_49_DRAW;
  const result = [...existing];
  let drawList: Map<number, boolean> | undefined; // draw number -> cancelled
  let fetched = 0;

  for (let n = start; n <= latest; n += 1) {
    const covered = top.get(n);
    if (covered) {
      result.push(covered);
      continue;
    }

    drawList ??= new Map(
      parseDrawList(await fetcher(DRAW_LIST_URL)).map((e) => [e.draw, e.cancelled]),
    );
    if (drawList.get(n) === true) {
      console.log(`Draw ${n}: cancelled, skipped.`);
      continue;
    }

    const draw = (await fetchDraw(n, fetcher)) ?? (await fetchDraw(n, fetcher));
    if (draw) {
      result.push(draw);
    } else if (drawList.has(n)) {
      throw new Error(`Draw ${n} is in the draw list but its page shows another draw.`);
    } else {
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

function writeDraws(draws: Draw[]): void {
  assertValid(validateHistory(draws));
  const file: DrawFile = {
    updatedAt: new Date().toISOString(),
    firstDraw: FIRST_49_DRAW,
    draws,
  };
  mkdirSync(new URL('.', pathToFileURL(DATA_FILE)), { recursive: true });
  const temp = `${DATA_FILE}.tmp`;
  writeFileSync(temp, `${JSON.stringify(file)}\n`);
  renameSync(temp, DATA_FILE);
}

/** Today's date in Singapore as YYYY-MM-DD. */
function todayInSingapore(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Singapore',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function main(args: string[]): Promise<void> {
  const backfill = args.includes('--backfill');
  const existing = readDraws();
  const draws = await runUpdate(existing, makeFetcher(), {
    backfill,
    onProgress: backfill
      ? (partial) => {
          writeDraws(partial);
          console.log(`Saved ${partial.length} draws, up to ${partial.at(-1)?.draw}.`);
        }
      : undefined,
  });

  // Stored draws are never removed or altered, so a new length means new data.
  if (draws.length !== existing.length) writeDraws(draws);
  console.log(`${draws.length} draws stored, ${draws.length - existing.length} new.`);

  const stale = checkFreshness(draws, todayInSingapore());
  if (stale) throw new Error(stale);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
