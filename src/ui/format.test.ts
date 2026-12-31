import { describe, expect, it } from 'vitest';
import { count, formatDate, formatDrawDate, formatLongDate } from './format';

// `npm run test:tz` runs this again in timezones far behind and far ahead of UTC.
describe('format', () => {
  it.each([
    ['2026-12-28', '28 Dec 2026'],
    ['2015-01-01', '1 Jan 2015'],
    ['2014-10-09', '9 Oct 2014'],
  ])('formatDate(%s) is %s', (iso, expected) => {
    expect(formatDate(iso)).toBe(expected);
  });

  it.each([
    ['2026-12-28', 'Mon 28 Dec 2026'],
    ['2026-12-31', 'Thu 31 Dec 2026'],
    ['2015-01-01', 'Thu 1 Jan 2015'],
    ['2026-03-08', 'Sun 8 Mar 2026'],
  ])('formatDrawDate(%s) is %s', (iso, expected) => {
    expect(formatDrawDate(iso)).toBe(expected);
  });

  it.each([
    ['2026-12-28', '28 December 2026'],
    ['2026-05-01', '1 May 2026'],
    ['2015-09-07', '7 September 2015'],
  ])('formatLongDate(%s) is %s', (iso, expected) => {
    expect(formatLongDate(iso)).toBe(expected);
  });

  it('counts with a plural except for one', () => {
    expect([0, 1, 2].map((n) => count(n, 'draw'))).toEqual(['0 draws', '1 draw', '2 draws']);
  });
});
