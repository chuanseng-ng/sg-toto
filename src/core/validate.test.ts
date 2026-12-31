import { describe, expect, it } from 'vitest';
import { FIRST_49_DRAW, type Draw } from './types';
import { parseDrawFile, validateDraw, validateHistory, validateUpdate } from './validate';

const ok: Draw = {
  draw: 4247,
  date: '2026-12-28',
  numbers: [3, 17, 20, 24, 26, 29],
  additional: 32,
};
const d4246: Draw = { ...ok, draw: 4246, date: '2026-12-24' };

describe('validateDraw', () => {
  it('accepts a valid draw', () => {
    expect(validateDraw(ok)).toEqual([]);
  });

  it.each([
    ['5 numbers', { ...ok, numbers: [3, 17, 20, 24, 26] }],
    ['7 numbers', { ...ok, numbers: [3, 17, 20, 24, 26, 29, 30] }],
    ['a duplicate number', { ...ok, numbers: [3, 17, 17, 24, 26, 29] }],
    ['a number 0', { ...ok, numbers: [0, 17, 20, 24, 26, 29] }],
    ['a number 50', { ...ok, numbers: [3, 17, 20, 24, 26, 50] }],
    ['a non-integer number', { ...ok, numbers: [3.5, 17, 20, 24, 26, 29] }],
    ['unsorted numbers', { ...ok, numbers: [17, 3, 20, 24, 26, 29] }],
    ['additional equal to a winning number', { ...ok, additional: 17 }],
    ['additional 50', { ...ok, additional: 50 }],
    ['a non-ISO date', { ...ok, date: '28 Dec 2026' }],
    ['a date that does not exist', { ...ok, date: '2026-02-30' }],
    ['draw 0', { ...ok, draw: 0 }],
    ['a non-integer draw number', { ...ok, draw: 4247.5 }],
    ['null', null],
    ['an empty object', {}],
  ])('rejects %s', (_label, value) => {
    expect(validateDraw(value).length).toBeGreaterThan(0);
  });
});

describe('validateHistory', () => {
  it('accepts an ascending history', () => {
    expect(validateHistory([d4246, ok])).toEqual([]);
  });

  it.each([
    ['a repeated draw number', [ok, { ...ok, draw: 4247 }]],
    ['descending draw numbers', [ok, d4246]],
    ['a later draw with an earlier date', [d4246, { ...ok, date: '2026-12-21' }]],
    ['a draw before the 49-number format', [{ ...ok, draw: FIRST_49_DRAW - 1 }]],
    ['an invalid draw', [{ ...ok, additional: 50 }]],
  ])('rejects %s', (_label, draws) => {
    expect(validateHistory(draws).length).toBeGreaterThan(0);
  });

  it('rejects descending draw numbers on the same date', () => {
    expect(validateHistory([ok, { ...ok, draw: 4246 }]).length).toBeGreaterThan(0);
  });

  it('rejects a draw dated before the format change', () => {
    const early = { ...ok, draw: FIRST_49_DRAW, date: '2010-01-01' };
    expect(validateHistory([early]).length).toBeGreaterThan(0);
  });

  it('accepts the first 49-number draw', () => {
    const first = { ...ok, draw: FIRST_49_DRAW, date: '2014-10-09' };
    expect(validateHistory([first])).toEqual([]);
  });

  it('reports a malformed entry without throwing', () => {
    expect(validateHistory([null as unknown as Draw]).length).toBeGreaterThan(0);
  });

  it('allows the same date on consecutive draws', () => {
    expect(validateHistory([{ ...d4246, date: ok.date }, ok])).toEqual([]);
  });
});

describe('validateUpdate', () => {
  const newer: Draw = { ...ok, draw: 4248, date: '2026-12-31' };

  it('rejects an update missing a previous draw', () => {
    expect(validateUpdate([d4246, ok], [ok, newer]).length).toBeGreaterThan(0);
  });

  it('rejects an update that changes a previous draw', () => {
    const changed = { ...d4246, numbers: [3, 17, 20, 24, 26, 30] };
    expect(validateUpdate([d4246, ok], [changed, ok]).length).toBeGreaterThan(0);
  });

  it.each([
    ['date', { ...d4246, date: '2026-12-23' }],
    ['additional number', { ...d4246, additional: 33 }],
  ])('rejects an update that changes only the %s', (_label, changed) => {
    expect(validateUpdate([d4246, ok], [changed, ok]).length).toBeGreaterThan(0);
  });

  it.each([
    ['a null entry in the update', [ok], [null]],
    ['a null entry in the previous draws', [null], [ok]],
    ['an update entry without numbers', [ok], [{ draw: ok.draw }]],
  ])('reports %s without throwing', (_label, prev, next) => {
    expect(validateUpdate(prev as Draw[], next as Draw[]).length).toBeGreaterThan(0);
  });

  it('accepts previous draws plus a newer one', () => {
    expect(validateUpdate([d4246, ok], [d4246, ok, newer])).toEqual([]);
  });
});

describe('parseDrawFile', () => {
  it('returns a valid file', () => {
    const file = { updatedAt: 'x', firstDraw: 2995, draws: [ok] };
    expect(parseDrawFile(file)).toEqual(file);
  });

  it.each([0, -1, 2995.5, '2995'])('throws when firstDraw is %j', (firstDraw) => {
    expect(() => parseDrawFile({ updatedAt: 'x', firstDraw, draws: [] })).toThrow(
      /firstDraw/,
    );
  });

  it('throws when firstDraw is after the first draw', () => {
    expect(() =>
      parseDrawFile({ updatedAt: 'x', firstDraw: 4248, draws: [ok] }),
    ).toThrow(/firstDraw/);
  });

  it('accepts firstDraw equal to the first draw', () => {
    const file = { updatedAt: 'x', firstDraw: ok.draw, draws: [ok] };
    expect(parseDrawFile(file)).toEqual(file);
  });

  it('accepts a file with no draws', () => {
    const file = { updatedAt: 'x', firstDraw: 2995, draws: [] };
    expect(parseDrawFile(file)).toEqual(file);
  });

  it('throws on a malformed file', () => {
    expect(() => parseDrawFile({ draws: 'no' })).toThrow();
  });

  it('throws listing the problems of an invalid history', () => {
    expect(() =>
      parseDrawFile({ updatedAt: 'x', firstDraw: 2995, draws: [ok, d4246] }),
    ).toThrow(/4246/);
  });
});
