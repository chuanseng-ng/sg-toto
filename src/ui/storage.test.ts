import { beforeEach, describe, expect, it } from 'vitest';
import { loadSaved, removePick, savePick } from './storage';

const KEY = 'sgtoto.saved.v1';

describe('storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('is empty when nothing was saved', () => {
    expect(loadSaved()).toEqual([]);
  });

  it('round-trips save, load and remove', () => {
    savePick({ numbers: [1, 2, 3, 4, 5, 6], style: 'random' });
    const saved = savePick({ numbers: [7, 8, 9, 10, 11, 12, 13], style: 'balanced' });

    expect(saved).toHaveLength(2);
    expect(loadSaved()).toEqual(saved);
    expect(saved.map((p) => p.style).sort()).toEqual(['balanced', 'random']);
    expect(saved[0].id).not.toBe(saved[1].id);
    expect(Number.isNaN(Date.parse(saved[0].savedAt))).toBe(false);

    const left = removePick(saved[0].id);

    expect(left).toEqual([saved[1]]);
    expect(loadSaved()).toEqual([saved[1]]);
  });

  it.each([
    ['unparsable', '{not json'],
    ['wrong-shaped items', '[{"foo":1}]'],
    ['not a list', '{"numbers":[1]}'],
    ['a null item', '[null]'],
    ['an unknown style', '[{"id":"a","numbers":[1,2,3,4,5,6],"style":"x","savedAt":"y"}]'],
    ['bad numbers', '[{"id":"a","numbers":[0,2,3,4,5,99],"style":"random","savedAt":"y"}]'],
  ])('ignores and clears data that is %s', (_, raw) => {
    localStorage.setItem(KEY, raw);

    expect(loadSaved()).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
