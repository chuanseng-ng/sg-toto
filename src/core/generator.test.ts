import { describe, expect, it } from 'vitest';
import file from '../../public/data/draws.json';
import {
  cryptoRng,
  DEFAULT_OPTIONS,
  generate,
  GenerationError,
  validateOptions,
  type EntrySize,
  type Options,
  type Rng,
  type Style,
} from './generator';
import { sumStats } from './stats';
import type { Draw } from './types';

const draws: Draw[] = file.draws;
const STYLES: Style[] = ['random', 'frequent', 'notSeenRecently', 'balanced'];
const NO_MATCH = "Couldn't find numbers matching those options. Try loosening them.";

function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function options(overrides: Partial<Options> = {}): Options {
  return { ...DEFAULT_OPTIONS, ...overrides };
}

function expectValidEntry(entry: number[], size: number) {
  expect(entry).toHaveLength(size);
  expect(new Set(entry).size).toBe(size);
  expect(entry).toEqual([...entry].sort((a, b) => a - b));
  expect(entry.every((n) => Number.isInteger(n) && n >= 1 && n <= 49)).toBe(true);
}

const oddCount = (entry: number[]) => entry.filter((n) => n % 2 === 1).length;
const lowCount = (entry: number[]) => entry.filter((n) => n <= 24).length;
const sum = (entry: number[]) => entry.reduce((total, n) => total + n, 0);

function makeDraws(numbersOf: (i: number) => number[], count = 200): Draw[] {
  return Array.from({ length: count }, (_, i) => ({
    draw: 2995 + i,
    date: '2020-01-01',
    numbers: numbersOf(i).sort((a, b) => a - b),
    additional: 49,
  }));
}

/** How many of 3,000 seeded size-6 entries contain each of the two numbers. */
function tally(
  style: Style,
  history: Draw[],
  a: number,
  b: number,
  overrides: Partial<Options> = {},
): [number, number] {
  let countA = 0;
  let countB = 0;
  for (let seed = 0; seed < 3000; seed++) {
    const [entry] = generate(style, options(overrides), history, mulberry32(seed));
    if (entry.includes(a)) countA += 1;
    if (entry.includes(b)) countB += 1;
  }
  return [countA, countB];
}

function countingRng(seed = 1) {
  const seeded = mulberry32(seed);
  const counter = {
    calls: 0,
    rng: () => {
      counter.calls += 1;
      return seeded();
    },
  };
  return counter;
}

const allBut = (keep: number[]) =>
  Array.from({ length: 49 }, (_, i) => i + 1).filter((n) => !keep.includes(n));

/** Five of the 47 numbers that are neither 10 nor 40, rotating with the draw index. */
const fillers = (i: number) =>
  Array.from({ length: 5 }, (_, j) => allBut([10, 40])[(i * 5 + j) % 47]);

describe('DEFAULT_OPTIONS', () => {
  it('matches the documented defaults', () => {
    expect(DEFAULT_OPTIONS).toEqual({
      size: 6,
      sets: 1,
      avoidPastWinners: true,
      include: [],
      exclude: [],
      window: 'all',
    });
  });
});

describe('generate', () => {
  describe.each(STYLES)('style %s', (style) => {
    it.each<EntrySize>([6, 12])('returns a valid entry of size %i for 200 seeds', (size) => {
      for (let seed = 0; seed < 200; seed++) {
        const entries = generate(style, options({ size }), draws, mulberry32(seed));
        expect(entries).toHaveLength(1);
        expectValidEntry(entries[0], size);
      }
    });

    it('works with no history', () => {
      const [entry] = generate(style, options(), [], mulberry32(1));
      expectValidEntry(entry, 6);
    });
  });

  it('returns the requested number of different sets', () => {
    const entries = generate('random', options({ sets: 10 }), draws, mulberry32(1));
    expect(entries).toHaveLength(10);
    expect(new Set(entries.map((e) => e.join(','))).size).toBe(10);
  });

  it('rejects an entry that repeats an earlier set', () => {
    // 1 to 5 locked and only 6 or 7 left, so there are exactly two possible entries.
    const exclude = Array.from({ length: 42 }, (_, i) => i + 8);
    const opts = options({ include: [1, 2, 3, 4, 5], exclude, sets: 2 });
    const entries = generate('random', opts, [], mulberry32(1));
    expect(entries.map((e) => e[5]).sort()).toEqual([6, 7]);
    expect(() => generate('random', { ...opts, sets: 3 }, [], mulberry32(1))).toThrow(NO_MATCH);
  });

  it.each(STYLES)('honours locked and excluded numbers (%s)', (style) => {
    const opts = options({ include: [7, 13], exclude: [1, 2, 3] });
    for (let seed = 0; seed < 100; seed++) {
      const [entry] = generate(style, opts, draws, mulberry32(seed));
      expectValidEntry(entry, 6);
      expect(entry).toEqual(expect.arrayContaining([7, 13]));
      expect(entry.filter((n) => n <= 3)).toEqual([]);
    }
  });
});

describe('validateOptions', () => {
  const cases: [string, Partial<Options>, string][] = [
    ['zero sets', { sets: 0 }, 'Choose between 1 and 10 sets.'],
    ['eleven sets', { sets: 11 }, 'Choose between 1 and 10 sets.'],
    [
      'a number both locked and excluded',
      { include: [5], exclude: [5] },
      "A number can't be both locked in and excluded.",
    ],
    [
      'more locked numbers than the entry size',
      { include: [1, 2, 3, 4, 5, 6, 7] },
      "You've locked in more numbers than the entry holds.",
    ],
    [
      'too many excluded numbers',
      { exclude: Array.from({ length: 44 }, (_, i) => i + 1) },
      'Too many numbers excluded to fill the entry.',
    ],
    ['a number below 1', { include: [0] }, 'Numbers must be between 1 and 49.'],
    ['a number above 49', { exclude: [50] }, 'Numbers must be between 1 and 49.'],
    ['a duplicated number', { include: [4, 4] }, 'Numbers must be between 1 and 49.'],
  ];

  it.each(cases)('rejects %s', (_name, overrides, message) => {
    const opts = options(overrides);
    expect(validateOptions(opts)).toBe(message);
    const run = () => generate('random', opts, draws, mulberry32(1));
    expect(run).toThrow(GenerationError);
    expect(run).toThrow(message);
  });

  it('accepts valid options', () => {
    expect(validateOptions(DEFAULT_OPTIONS)).toBeNull();
    expect(validateOptions(options({ sets: 10, include: [1], exclude: [2] }))).toBeNull();
  });
});

describe('balanced', () => {
  const stats = sumStats(draws)!;

  it('keeps size 6 entries near a typical mix', () => {
    for (let seed = 0; seed < 500; seed++) {
      const [entry] = generate('balanced', options(), draws, mulberry32(seed));
      expect([2, 3, 4]).toContain(oddCount(entry));
      expect([2, 3, 4]).toContain(lowCount(entry));
      expect(sum(entry)).toBeGreaterThanOrEqual(stats.p10);
      expect(sum(entry)).toBeLessThanOrEqual(stats.p90);
    }
  });

  it('keeps size 9 entries within two of an even split, with a scaled sum', () => {
    for (let seed = 0; seed < 100; seed++) {
      const [entry] = generate('balanced', options({ size: 9 }), draws, mulberry32(seed));
      expect(Math.abs(2 * oddCount(entry) - 9)).toBeLessThanOrEqual(2);
      expect(Math.abs(2 * lowCount(entry) - 9)).toBeLessThanOrEqual(2);
      expect(sum(entry)).toBeGreaterThanOrEqual((stats.p10 * 9) / 6);
      expect(sum(entry)).toBeLessThanOrEqual((stats.p90 * 9) / 6);
    }
  });

  it.each([
    ['all six numbers locked', [1, 3, 5, 7, 9, 11]],
    ['five odd numbers locked', [1, 3, 5, 7, 9]],
  ])('gives up after a bounded number of tries with %s', (_name, include) => {
    const seeded = mulberry32(1);
    let calls = 0;
    const rng = () => {
      calls += 1;
      return seeded();
    };
    const run = () => generate('balanced', options({ include }), draws, rng);
    expect(run).toThrow(GenerationError);
    expect(calls).toBeLessThan(100_000);
    expect(run).toThrow(NO_MATCH);
  });
});

describe('avoidPastWinners', () => {
  const history = makeDraws(() => [1, 2, 3, 4, 5, 6], 1);
  const include = [1, 2, 3, 4, 5, 6];

  it('rejects a past winning combination', () => {
    const run = () => generate('random', options({ include }), history, mulberry32(1));
    expect(run).toThrow(GenerationError);
    expect(run).toThrow(NO_MATCH);
  });

  it('allows it when switched off', () => {
    const opts = options({ include, avoidPastWinners: false });
    expect(generate('random', opts, history, mulberry32(1))).toEqual([[1, 2, 3, 4, 5, 6]]);
  });

  it('rejects a system entry that contains a winning combination', () => {
    const opts = options({ include, size: 7 });
    expect(() => generate('random', opts, history, mulberry32(1))).toThrow(NO_MATCH);
  });

  it('checks the full history, not just the window', () => {
    const older = makeDraws((i) => (i === 0 ? include : [10, 11, 12, 13, 14, 15]), 60);
    const opts = options({ include, window: 50 });
    expect(() => generate('random', opts, older, mulberry32(1))).toThrow(NO_MATCH);
  });
});

describe('fails fast', () => {
  const expectImmediateFailure = (overrides: Partial<Options>, history: Draw[]) => {
    const counter = countingRng();
    const run = () => generate('random', options(overrides), history, counter.rng);
    expect(run).toThrow(GenerationError);
    expect(run).toThrow(NO_MATCH);
    expect(counter.calls).toBe(0);
  };
  const winner = makeDraws(() => [1, 2, 3, 4, 5, 6], 1);

  it('when the locked numbers already contain a past winning six', () => {
    expectImmediateFailure({ include: [1, 2, 3, 4, 5, 6], size: 7 }, winner);
  });

  it('when every number is locked and more than one set is wanted', () => {
    expectImmediateFailure({ include: [1, 2, 3, 4, 5, 6], sets: 2 }, []);
  });

  it('when the pool cannot make enough different sets', () => {
    // Two candidates for the sixth number, three sets wanted.
    const include = [1, 2, 3, 4, 5];
    expectImmediateFailure({ include, exclude: allBut([...include, 6, 7]), sets: 3 }, []);
  });

  it('for the slowest known case: the latest winning six locked in System 12', () => {
    expectImmediateFailure({ include: draws.at(-1)!.numbers, size: 12 }, draws);
  });

  it('still returns every entry the pool can make', () => {
    // Four numbers for the last two places: exactly six different sets.
    const include = [1, 2, 3, 4];
    const opts = options({ include, exclude: allBut([...include, 30, 31, 32, 33]), sets: 6 });
    expect(generate('random', opts, [], mulberry32(1))).toHaveLength(6);
  });

  it('spots a winning six on either side of 24', () => {
    const history = makeDraws(() => [22, 23, 24, 25, 26, 27], 1);
    const include = [22, 23, 24, 25, 26];
    const opts = options({ include, exclude: allBut([...include, 27, 49]), size: 6 });
    for (let seed = 0; seed < 50; seed++) {
      expect(generate('random', opts, history, mulberry32(seed))).toEqual([[...include, 49]]);
    }
  });
});

describe('weighted styles', () => {
  const others = Array.from({ length: 49 }, (_, i) => i + 1).filter((n) => n !== 10 && n !== 40);

  it('frequent favours numbers drawn more often', () => {
    const history = makeDraws((i) => [
      10,
      ...Array.from({ length: 5 }, (_, j) => others[(i * 5 + j) % others.length]),
    ]);
    const [often, never] = tally('frequent', history, 10, 40);
    expect(often).toBeGreaterThan(never);
  });

  it('notSeenRecently favours numbers that have been absent longer', () => {
    // 40 never appears; 10 appears in every draw, including the newest.
    const history = makeDraws((i) => [
      10,
      ...Array.from({ length: 5 }, (_, j) => others[(i * 5 + j) % others.length]),
    ]);
    const [absent, recent] = tally('notSeenRecently', history, 40, 10);
    expect(absent).toBeGreaterThan(recent);
  });
});

describe('window', () => {
  // `older` draws always contain 40 and never 10; the newest 50 are the reverse.
  const history = (older: number) =>
    makeDraws((i) => [i < older ? 40 : 10, ...fillers(i)], older + 50);

  it('weighs only the draws inside the window', () => {
    const [ten, forty] = tally('frequent', history(50), 10, 40, { window: 50 });
    expect(ten).toBeGreaterThan(forty * 2);
  });

  it('weighs every draw when the window is all', () => {
    const [ten, forty] = tally('frequent', history(1000), 10, 40, { window: 'all' });
    expect(forty).toBeGreaterThan(ten * 2);
  });

  // The newest 50 draws total 100 or 130; the 500 before them total 154 or 180.
  const sums = makeDraws((i) => {
    if (i < 500) return i % 2 ? [10, 18, 22, 30, 34, 40] : [15, 20, 24, 33, 40, 48];
    return i % 2 ? [5, 10, 15, 20, 24, 26] : [8, 13, 20, 25, 30, 34];
  }, 550);

  it.each([
    [50 as const, 100, 130],
    ['all' as const, 154, 180],
  ])('takes the balanced total range from window %s', (window, low, high) => {
    for (let seed = 0; seed < 200; seed++) {
      const [entry] = generate('balanced', options({ window }), sums, mulberry32(seed));
      expect(sum(entry)).toBeGreaterThanOrEqual(low);
      expect(sum(entry)).toBeLessThanOrEqual(high);
    }
  });
});

describe('attempt cap', () => {
  it('stops after exactly 5,000 attempts', () => {
    // Five odd numbers can never balance, and each attempt draws one number.
    const counter = countingRng();
    const opts = options({ include: [1, 3, 5, 7, 9] });
    expect(() => generate('balanced', opts, [], counter.rng)).toThrow(NO_MATCH);
    expect(counter.calls).toBe(5000);
  });

  it('shares the 5,000 attempts between all the sets', () => {
    // Three candidates for the sixth number, of which 29 never balances: only two sets exist.
    const counter = countingRng();
    const include = [1, 2, 3, 25, 27];
    const opts = options({ include, exclude: allBut([...include, 4, 26, 29]), sets: 3 });
    expect(() => generate('balanced', opts, [], counter.rng)).toThrow(NO_MATCH);
    expect(counter.calls).toBe(5000);
  });
});

describe('uniform styles', () => {
  it('random ignores a heavily skewed history', () => {
    const history = makeDraws(() => [1, 2, 3, 4, 5, 6]);
    const counts = new Array<number>(50).fill(0);
    for (let seed = 0; seed < 3000; seed++) {
      const [entry] = generate('random', options(), history, mulberry32(seed));
      for (const n of entry) counts[n] += 1;
    }
    // A uniform share is 3000 * 6 / 49, about 367.
    for (const count of counts.slice(1)) {
      expect(count).toBeGreaterThan(280);
      expect(count).toBeLessThan(460);
    }
  });

  it('balanced does not favour numbers drawn more often', () => {
    const history = makeDraws((i) => [10, ...fillers(i)]);
    const [ten, forty] = tally('balanced', history, 10, 40);
    expect(ten / forty).toBeGreaterThan(0.7);
    expect(ten / forty).toBeLessThan(1.4);
  });
});

describe('smoothing', () => {
  // 40 has never been drawn and 10 is in every draw, including the newest.
  const history = makeDraws((i) => [10, ...fillers(i)]);

  it('lets frequent pick a number that was never drawn', () => {
    const [never] = tally('frequent', history, 40, 10);
    expect(never).toBeGreaterThan(0);
  });

  it('lets notSeenRecently pick a number from the newest draw', () => {
    const [newest] = tally('notSeenRecently', history, 10, 40);
    expect(newest).toBeGreaterThan(0);
  });
});

describe('balanced splits', () => {
  // All six locked, so the entry is exactly what the rule is asked to judge.
  const run = (include: number[]) => () =>
    generate('balanced', options({ include }), [], mulberry32(1));

  it.each([
    ['4 odd and 2 even', [1, 3, 5, 7, 26, 28]],
    ['2 odd and 4 even', [1, 2, 3, 4, 26, 28]],
    ['4 low and 2 high', [1, 2, 3, 4, 25, 27]],
    ['2 low and 4 high', [1, 2, 25, 26, 27, 28]],
  ])('accepts %s', (_name, entry) => {
    expect(run(entry)()).toEqual([entry]);
  });

  it.each([
    ['5 odd and 1 even', [1, 2, 3, 5, 25, 27]],
    ['1 odd and 5 even', [1, 2, 4, 6, 26, 28]],
    ['5 low and 1 high', [1, 2, 3, 4, 5, 26]],
    ['1 low and 5 high', [1, 26, 27, 28, 29, 30]],
  ])('rejects %s', (_name, entry) => {
    expect(run(entry)).toThrow(NO_MATCH);
  });
});

describe('sampling without replacement', () => {
  it('never repeats a number when one weight dominates', () => {
    // 7 weighs 10,000 and every other number 1.
    const history = makeDraws(() => [7], 9999);
    const opts = options({ avoidPastWinners: false });
    for (let seed = 0; seed < 2000; seed++) {
      const [entry] = generate('frequent', opts, history, mulberry32(seed));
      expectValidEntry(entry, 6);
    }
  });
});

describe('cryptoRng', () => {
  it('returns values in [0, 1)', () => {
    for (let i = 0; i < 100; i++) {
      const value = cryptoRng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
