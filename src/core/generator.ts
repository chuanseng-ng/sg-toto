import { drawsSinceSeen, frequency, sumStats, windowDraws, type Window } from './stats';
import { MAX_NUMBER, MIN_NUMBER, PICK_SIZE, type Draw } from './types';

export type Style = 'random' | 'frequent' | 'notSeenRecently' | 'balanced';
export type EntrySize = 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type Options = {
  size: EntrySize;
  sets: number;
  avoidPastWinners: boolean;
  include: number[];
  exclude: number[];
  window: Window;
};

export const DEFAULT_OPTIONS: Options = {
  size: 6,
  sets: 1,
  avoidPastWinners: true,
  include: [],
  exclude: [],
  window: 'all',
};

/** Uniform in [0, 1). */
export type Rng = () => number;

export const cryptoRng: Rng = () =>
  globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export class GenerationError extends Error {}

const MAX_SETS = 10;
const MAX_ATTEMPTS = 5000;
const LAST_LOW_NUMBER = 24;
const ALL_NUMBERS = Array.from({ length: MAX_NUMBER }, (_, i) => i + MIN_NUMBER);
const NO_MATCH = "Couldn't find numbers matching those options. Try loosening them.";

function areDistinctTotoNumbers(numbers: number[]): boolean {
  return (
    new Set(numbers).size === numbers.length &&
    numbers.every((n) => Number.isInteger(n) && n >= MIN_NUMBER && n <= MAX_NUMBER)
  );
}

export function validateOptions(o: Options): string | null {
  if (!Number.isInteger(o.sets) || o.sets < 1 || o.sets > MAX_SETS) {
    return 'Choose between 1 and 10 sets.';
  }
  if (o.include.some((n) => o.exclude.includes(n))) {
    return "A number can't be both locked in and excluded.";
  }
  if (o.include.length > o.size) return "You've locked in more numbers than the entry holds.";
  if (MAX_NUMBER - o.exclude.length < o.size) {
    return 'Too many numbers excluded to fill the entry.';
  }
  if (!areDistinctTotoNumbers(o.include) || !areDistinctTotoNumbers(o.exclude)) {
    return 'Numbers must be between 1 and 49.';
  }
  return null;
}

/** A set of numbers as two bit masks, 1 to 24 and 25 to 49: fast to test for containment. */
function toMask(numbers: number[]): [number, number] {
  let low = 0;
  let high = 0;
  for (const n of numbers) {
    if (n <= LAST_LOW_NUMBER) low |= 1 << (n - 1);
    else high |= 1 << (n - 1 - LAST_LOW_NUMBER);
  }
  return [low, high];
}

/** Whether a set of numbers contains all six winning numbers of any of these draws. */
function pastWinnerCheck(draws: Draw[]): (numbers: number[]) => boolean {
  const winners = draws.map((d) => toMask(d.numbers));
  return (numbers) => {
    const [low, high] = toMask(numbers);
    return winners.some(([l, h]) => (l & low) === l && (h & high) === h);
  };
}

/** Whether choosing k of n items can be done in at least `wanted` ways. */
function hasAtLeastCombinations(n: number, k: number, wanted: number): boolean {
  const smaller = Math.min(k, n - k);
  let count = 1;
  // Stops as soon as there are enough, so the count never grows large.
  for (let i = 1; i <= smaller && count < wanted; i++) count = (count * (n - smaller + i)) / i;
  return count >= wanted;
}

/** Sampling weight of each number, indexed by the number itself. */
function weightsFor(style: Style, draws: Draw[]): number[] {
  if (style === 'frequent') return frequency(draws).map((count) => count + 1);
  if (style === 'notSeenRecently') return drawsSinceSeen(draws).map((since) => since + 1);
  return new Array<number>(MAX_NUMBER + 1).fill(1);
}

/** Picks `count` numbers from the pool without replacement, in proportion to their weights. */
function sample(pool: number[], weights: number[], count: number, rng: Rng): number[] {
  const remaining = [...pool];
  let total = remaining.reduce((sum, n) => sum + weights[n], 0);
  const picked: number[] = [];
  while (picked.length < count) {
    let target = rng() * total;
    let index = 0;
    while (index < remaining.length - 1 && target >= weights[remaining[index]]) {
      target -= weights[remaining[index]];
      index += 1;
    }
    const [n] = remaining.splice(index, 1);
    total -= weights[n];
    picked.push(n);
  }
  return picked;
}

/** The "balanced" rule: a typical mix of odd/even, low/high and (given history) total. */
function balancedRule(draws: Draw[]): (entry: number[]) => boolean {
  const stats = sumStats(draws);
  return (entry) => {
    const size = entry.length;
    const odd = entry.filter((n) => n % 2 === 1).length;
    const low = entry.filter((n) => n <= LAST_LOW_NUMBER).length;
    if (Math.abs(2 * odd - size) > 2 || Math.abs(2 * low - size) > 2) return false;
    if (!stats) return true;

    // The percentiles describe six-number draws, so scale them to the entry size.
    const sum = entry.reduce((total, n) => total + n, 0);
    return sum * PICK_SIZE >= stats.p10 * size && sum * PICK_SIZE <= stats.p90 * size;
  };
}

/** Returns `options.sets` different entries, each in ascending order. */
export function generate(style: Style, options: Options, draws: Draw[], rng: Rng): number[][] {
  const invalid = validateOptions(options);
  if (invalid) throw new GenerationError(invalid);

  const { size, sets, include, exclude, avoidPastWinners } = options;
  const recent = windowDraws(draws, options.window);
  const weights = weightsFor(style, recent);
  const pool = ALL_NUMBERS.filter((n) => !include.includes(n) && !exclude.includes(n));
  const isBalanced = style === 'balanced' ? balancedRule(recent) : null;
  const hasWon = avoidPastWinners ? pastWinnerCheck(draws) : () => false;

  // Cases no number of attempts could satisfy.
  if (hasWon(include) || !hasAtLeastCombinations(pool.length, size - include.length, sets)) {
    throw new GenerationError(NO_MATCH);
  }

  const entries = new Map<string, number[]>();
  for (let attempt = 0; entries.size < sets; attempt++) {
    if (attempt >= MAX_ATTEMPTS) {
      throw new GenerationError(NO_MATCH);
    }
    const entry = [...include, ...sample(pool, weights, size - include.length, rng)].sort(
      (a, b) => a - b,
    );
    if (isBalanced && !isBalanced(entry)) continue;
    // The cheap test first: a repeat of an earlier set needs no look through the history.
    const key = entry.join(',');
    if (entries.has(key) || hasWon(entry)) continue;
    entries.set(key, entry);
  }
  return [...entries.values()];
}
