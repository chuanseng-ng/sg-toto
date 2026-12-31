import { describe, expect, it } from 'vitest';
import {
  additionalFrequency,
  drawsSinceSeen,
  frequency,
  lowHighDistribution,
  oddEvenDistribution,
  sumStats,
  topPairs,
  windowDraws,
} from './stats';
import type { Draw } from './types';

const makeDraw = (draw: number, numbers: number[], additional: number): Draw => ({
  draw,
  date: '2020-01-02',
  numbers,
  additional,
});

// Oldest to newest.
const set: Draw[] = [
  makeDraw(3000, [1, 2, 3, 4, 5, 6], 7),
  makeDraw(3001, [1, 2, 3, 10, 20, 30], 4),
  makeDraw(3002, [25, 26, 27, 28, 29, 49], 1),
  makeDraw(3003, [1, 3, 5, 7, 9, 11], 2),
];

describe('windowDraws', () => {
  it('returns every draw when there are fewer than the window', () => {
    expect(windowDraws(set, 50)).toEqual(set);
  });

  it('returns the most recent draws', () => {
    const many = Array.from({ length: 120 }, (_, i) => makeDraw(3000 + i, [1, 2, 3, 4, 5, 6], 7));
    expect(windowDraws(many, 100)).toEqual(many.slice(20));
  });

  it('returns every draw for all', () => {
    expect(windowDraws(set, 'all')).toEqual(set);
  });
});

describe('frequency', () => {
  it('counts winning numbers only', () => {
    const counts = frequency(set);
    expect(counts).toHaveLength(50);
    expect(counts[0]).toBe(0);
    expect(counts[1]).toBe(3);
    expect(counts[2]).toBe(2);
    expect(counts[3]).toBe(3);
    expect(counts[49]).toBe(1);
    expect(counts[48]).toBe(0);
    expect(counts[7]).toBe(1);
    expect(counts.reduce((total, n) => total + n, 0)).toBe(24);
  });
});

describe('additionalFrequency', () => {
  it('counts the additional number only', () => {
    const counts = additionalFrequency(set);
    expect(counts).toHaveLength(50);
    expect(counts[0]).toBe(0);
    expect(counts[7]).toBe(1);
    expect(counts[4]).toBe(1);
    expect(counts[1]).toBe(1);
    expect(counts[2]).toBe(1);
    expect(counts.reduce((total, n) => total + n, 0)).toBe(4);
  });
});

describe('drawsSinceSeen', () => {
  it('counts draws since each number was last a winning number', () => {
    const since = drawsSinceSeen(set);
    expect(since).toHaveLength(50);
    expect(since[1]).toBe(0);
    expect(since[49]).toBe(1);
    expect(since[2]).toBe(2);
    expect(since[6]).toBe(3);
    expect(since[48]).toBe(4);
  });
});

describe('topPairs', () => {
  it('returns the most common pair', () => {
    expect(topPairs(set, 1)).toEqual([{ a: 1, b: 3, count: 3 }]);
  });

  it('returns ten pairs by default, ordered by count, then a, then b', () => {
    const pairs = topPairs(set);
    expect(pairs).toHaveLength(10);
    expect(pairs.slice(0, 4)).toEqual([
      { a: 1, b: 3, count: 3 },
      { a: 1, b: 2, count: 2 },
      { a: 1, b: 5, count: 2 },
      { a: 2, b: 3, count: 2 },
    ]);
  });
});

describe('distributions', () => {
  it('groups draws by odd/even split', () => {
    expect(oddEvenDistribution(set)).toEqual({ '3/3': 1, '2/4': 1, '4/2': 1, '6/0': 1 });
  });

  it('groups draws by low/high split', () => {
    expect(lowHighDistribution(set)).toEqual({ '6/0': 2, '5/1': 1, '0/6': 1 });
  });
});

describe('sumStats', () => {
  it('summarises the sums of the winning numbers', () => {
    expect(sumStats(set)).toEqual({
      min: 21,
      max: 184,
      mean: 76.75,
      p10: 21,
      p90: 184,
      histogram: [
        { from: 20, to: 39, count: 2 },
        { from: 40, to: 59, count: 0 },
        { from: 60, to: 79, count: 1 },
        { from: 80, to: 99, count: 0 },
        { from: 100, to: 119, count: 0 },
        { from: 120, to: 139, count: 0 },
        { from: 140, to: 159, count: 0 },
        { from: 160, to: 179, count: 0 },
        { from: 180, to: 199, count: 1 },
      ],
    });
  });

  it('returns null for no draws', () => {
    expect(sumStats([])).toBeNull();
  });
});
