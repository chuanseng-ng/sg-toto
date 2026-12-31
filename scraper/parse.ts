import { load } from 'cheerio';
import { PICK_SIZE, type Draw } from '../src/core/types';
import { validateDraw } from '../src/core/validate';

export class ParseError extends Error {}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "Mon, 28 Dec 2026" -> "2026-12-28" */
export function parseDate(text: string): string {
  const match = /^(?:[A-Za-z]{3}, )?(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/.exec(text.trim());
  const month = match ? MONTHS.indexOf(match[2]) + 1 : 0;
  if (!match || month === 0) {
    throw new ParseError(`Unrecognised date: "${text}"`);
  }
  return `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
}

/** Every draw on a results page, in page order. */
export function parseDraws(html: string): Draw[] {
  const $ = load(html);
  const headings = $('th.drawNumber').toArray();
  if (headings.length === 0) throw new ParseError('No draws found on the page');

  return headings.map((heading) => {
    const title = $(heading).text().trim();
    const block = $(heading).closest('.tables-wrap');
    const number = /^Draw No\. (\d+)$/.exec(title);
    if (!number || block.length === 0) {
      throw new ParseError(`Unrecognised draw block: "${title}"`);
    }
    const cell = (selector: string) => Number(block.find(selector).text().trim());
    const draw: Draw = {
      draw: Number(number[1]),
      date: parseDate(block.find('th.drawDate').text()),
      numbers: Array.from({ length: PICK_SIZE }, (_, i) => cell(`td.win${i + 1}`)).sort(
        (a, b) => a - b,
      ),
      additional: cell('td.additional'),
    };
    const problems = validateDraw(draw);
    if (problems.length > 0) throw new ParseError(problems.join('; '));
    return draw;
  });
}

export function parseDrawList(html: string): { draw: number; cancelled: boolean }[] {
  const $ = load(html);
  const options = $('option').toArray();
  if (options.length === 0) throw new ParseError('No draws found in the draw list');

  return options.map((option) => {
    const value = $(option).attr('value') ?? '';
    const draw = Number(value);
    if (!Number.isInteger(draw) || draw < 1) {
      throw new ParseError(`Unrecognised draw list entry: "${value}"`);
    }
    // cheerio lowercases attribute names.
    const flag = ($(option).attr('iscancelled') ?? '').toLowerCase();
    return { draw, cancelled: flag !== '' && flag !== 'false' };
  });
}
