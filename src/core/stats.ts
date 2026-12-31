import { MAX_NUMBER, MIN_NUMBER, type Draw } from './types';

// Every function here expects draws ordered oldest to newest.

export type Window = 'all' | 100 | 50;

const LAST_LOW_NUMBER = 24;
const HISTOGRAM_START = 20;
const HISTOGRAM_WIDTH = 20;

export function windowDraws(draws: Draw[], w: Window): Draw[] {
  return w === 'all' ? draws : draws.slice(-w);
}

function countNumbers(numbers: number[]): number[] {
  const counts = new Array<number>(MAX_NUMBER + 1).fill(0);
  for (const n of numbers) counts[n] += 1;
  return counts;
}

export function frequency(draws: Draw[]): number[] {
  return countNumbers(draws.flatMap((d) => d.numbers));
}

export function additionalFrequency(draws: Draw[]): number[] {
  return countNumbers(draws.map((d) => d.additional));
}

export function drawsSinceSeen(draws: Draw[]): number[] {
  const since = new Array<number>(MAX_NUMBER + 1).fill(draws.length);
  since[0] = 0;
  draws.forEach((d, i) => {
    for (const n of d.numbers) since[n] = draws.length - 1 - i;
  });
  return since;
}

export function topPairs(draws: Draw[], limit = 10): { a: number; b: number; count: number }[] {
  const pairs = new Map<string, { a: number; b: number; count: number }>();
  for (const { numbers } of draws) {
    for (let i = 0; i < numbers.length; i++) {
      for (let j = i + 1; j < numbers.length; j++) {
        const a = Math.min(numbers[i], numbers[j]);
        const b = Math.max(numbers[i], numbers[j]);
        const key = `${a}-${b}`;
        const count = (pairs.get(key)?.count ?? 0) + 1;
        pairs.set(key, { a, b, count });
      }
    }
  }
  return [...pairs.values()]
    .sort((x, y) => y.count - x.count || x.a - y.a || x.b - y.b)
    .slice(0, limit);
}

/** Counts draws keyed "matching/rest" by how many winning numbers satisfy the predicate. */
function splitDistribution(draws: Draw[], matches: (n: number) => boolean): Record<string, number> {
  const distribution: Record<string, number> = {};
  for (const { numbers } of draws) {
    const count = numbers.filter(matches).length;
    const key = `${count}/${numbers.length - count}`;
    distribution[key] = (distribution[key] ?? 0) + 1;
  }
  return distribution;
}

export function oddEvenDistribution(draws: Draw[]): Record<string, number> {
  return splitDistribution(draws, (n) => n % 2 === 1);
}

export function lowHighDistribution(draws: Draw[]): Record<string, number> {
  return splitDistribution(draws, (n) => n >= MIN_NUMBER && n <= LAST_LOW_NUMBER);
}

export function sumStats(draws: Draw[]): {
  min: number;
  max: number;
  mean: number;
  p10: number;
  p90: number;
  histogram: { from: number; to: number; count: number }[];
} | null {
  if (draws.length === 0) return null;

  const sums = draws
    .map((d) => d.numbers.reduce((total, n) => total + n, 0))
    .sort((a, b) => a - b);
  const max = sums[sums.length - 1];
  const percentile = (p: number) => sums[Math.ceil((p * sums.length) / 100) - 1];

  const binCount = Math.floor((max - HISTOGRAM_START) / HISTOGRAM_WIDTH) + 1;
  const histogram = Array.from({ length: binCount }, (_, i) => {
    const from = HISTOGRAM_START + i * HISTOGRAM_WIDTH;
    const to = from + HISTOGRAM_WIDTH - 1;
    return { from, to, count: sums.filter((s) => s >= from && s <= to).length };
  });

  return {
    min: sums[0],
    max,
    mean: sums.reduce((total, s) => total + s, 0) / sums.length,
    p10: percentile(10),
    p90: percentile(90),
    histogram,
  };
}
