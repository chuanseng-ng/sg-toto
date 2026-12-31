import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDate, parseDrawList, parseDraws, ParseError } from './parse';

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}.html`, import.meta.url), 'utf8');
}

describe('parseDate', () => {
  it('converts site dates to ISO dates', () => {
    expect(parseDate('Mon, 28 Dec 2026')).toBe('2026-12-28');
    expect(parseDate('Thu, 09 Oct 2014')).toBe('2014-10-09');
  });

  it.each([
    ['Jan', '01'],
    ['Feb', '02'],
    ['Mar', '03'],
    ['Apr', '04'],
    ['May', '05'],
    ['Jun', '06'],
    ['Jul', '07'],
    ['Aug', '08'],
    ['Sep', '09'],
    ['Oct', '10'],
    ['Nov', '11'],
    ['Dec', '12'],
  ])('maps %s to month %s', (name, month) => {
    expect(parseDate(`Mon, 15 ${name} 2026`)).toBe(`2026-${month}-15`);
  });

  it('throws on text that is not a date', () => {
    expect(() => parseDate('garbage')).toThrow(ParseError);
  });
});

describe('parseDraws', () => {
  it('reads every draw on the top draws page', () => {
    const draws = parseDraws(fixture('top_draws'));
    expect(draws).toHaveLength(6);
    expect(draws[0]).toEqual({
      draw: 4247,
      date: '2026-12-28',
      numbers: [3, 17, 20, 24, 26, 29],
      additional: 32,
    });
    expect(draws.map((d) => d.draw)).toEqual([4247, 4246, 4245, 4244, 4243, 4242]);
  });

  it('reads a single draw page', () => {
    const draws = parseDraws(fixture('single_4247'));
    expect(draws.map((d) => d.draw)).toEqual([4247]);
  });

  it('reads the first 49-number draw', () => {
    const draws = parseDraws(fixture('single_2995'));
    expect(draws).toHaveLength(1);
    expect(draws[0]).toMatchObject({ draw: 2995, date: '2014-10-09' });
  });

  it('throws when the page has no draws', () => {
    expect(() => parseDraws('<html></html>')).toThrow(ParseError);
  });

  it('throws when a winning number is not a number', () => {
    const broken = fixture('single_4247').replace(
      "class='win3'>20<",
      "class='win3'>xx<",
    );
    expect(() => parseDraws(broken)).toThrow(ParseError);
  });
});

describe('parseDrawList', () => {
  it('reads the draw list page', () => {
    const list = parseDrawList(fixture('draw_list'));
    expect(list[0]).toEqual({ draw: 4247, cancelled: false });
    expect(list.at(-1)?.draw).toBe(3935);
    expect(list.length).toBeGreaterThan(300);
  });

  it.each([
    ['True', true],
    ['False', false],
    ['', false],
  ])("treats isCancelled='%s' as cancelled: %s", (value, cancelled) => {
    const html = `<option value='5000' isCancelled='${value}'>x</option>`;
    expect(parseDrawList(html)).toEqual([{ draw: 5000, cancelled }]);
  });

  it('throws when there are no options', () => {
    expect(() => parseDrawList('<html></html>')).toThrow(ParseError);
  });
});
