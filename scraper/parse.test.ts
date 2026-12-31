import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDate, parseDrawList, parseDraws, ParseError } from './parse';

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}.html`, import.meta.url), 'utf8');
}

// The first `count` number cells (winning and additional) get `value`.
function setCells(html: string, count: number, value: string): string {
  let seen = 0;
  return html.replace(
    /(class='(?:win[1-6]|additional)'>)[^<]*/g,
    (match, open: string) => (seen++ < count ? `${open}${value}` : match),
  );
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

  it('collapses runs of whitespace', () => {
    expect(parseDate('Mon,  28 Dec\n\t2026')).toBe('2026-12-28');
    expect(parseDate('Mon,\u00a028\u00a0Dec 2026')).toBe('2026-12-28');
  });

  it('throws on a date that does not exist', () => {
    expect(() => parseDate('Sat, 31 Feb 2026')).toThrow(ParseError);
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
    expect(draws).toEqual([
      {
        draw: 2995,
        date: '2014-10-09',
        numbers: [11, 12, 25, 28, 34, 47],
        additional: 15,
      },
    ]);
  });

  it('sorts the winning numbers', () => {
    const swapped = fixture('single_4247')
      .replace("class='win1'>3<", "class='win1'>17<")
      .replace("class='win2'>17<", "class='win2'>3<");
    expect(swapped).toContain("class='win1'>17<");
    expect(swapped).toContain("class='win2'>3<");
    expect(parseDraws(swapped)[0].numbers).toEqual([3, 17, 20, 24, 26, 29]);
  });

  it('accepts a non-breaking space in the draw number heading', () => {
    const html = fixture('single_4247').replace('Draw No. 4247<', 'Draw No.&nbsp;4247<');
    expect(html).toContain('&nbsp;4247');
    expect(parseDraws(html)[0].draw).toBe(4247);
  });

  it.each([
    ['win1', '3', '3'],
    ['win3', '20', ''],
  ])('throws when a draw has two %s cells', (name, value, extra) => {
    const cell = `class='${name}'>${value}</td>`;
    const second = `<td class='${name}'>${extra}</td>`;
    const html = fixture('single_4247').replace(cell, `${cell}${second}`);
    expect(html).toContain(second);
    expect(() => parseDraws(html)).toThrow(ParseError);
  });

  it.each(['0x14', '2e1', '20.0', '020'])(
    'throws when a number cell contains %s',
    (value) => {
      const html = fixture('single_4247').replace(
        "class='win3'>20<",
        `class='win3'>${value}<`,
      );
      expect(html).toContain(`>${value}<`);
      expect(() => parseDraws(html)).toThrow(ParseError);
    },
  );

  it('ignores whitespace around a number', () => {
    const html = fixture('single_4247').replace(
      "class='win3'>20<",
      "class='win3'> &nbsp;20\n <",
    );
    expect(parseDraws(html)[0].numbers).toContain(20);
  });

  it.each(['drawNumber', 'drawDate', 'win1'])(
    'throws when one draw has lost its %s cell',
    (name) => {
      const html = fixture('top_draws').replace(`class='${name}'`, "class='renamed'");
      expect(html).toContain("class='renamed'");
      expect(() => parseDraws(html)).toThrow(ParseError);
    },
  );

  it('skips a draw whose number cells are all blank', () => {
    const draws = parseDraws(setCells(fixture('top_draws'), 7, ' &nbsp; '));
    expect(draws.map((d) => d.draw)).toEqual([4246, 4245, 4244, 4243, 4242]);
  });

  it('throws when only one number cell is blank', () => {
    expect(() => parseDraws(setCells(fixture('top_draws'), 1, ''))).toThrow(ParseError);
  });

  it('throws when the only draw on the page is blank', () => {
    expect(() => parseDraws(setCells(fixture('single_4247'), 7, ''))).toThrow(ParseError);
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
