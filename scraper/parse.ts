import { load } from 'cheerio';
import { PICK_SIZE, type Draw } from '../src/core/types';
import { isIsoDate, validateDraw } from '../src/core/validate';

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

// \s includes the non-breaking space that &nbsp; decodes to.
function collapseSpace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

const NUMBER_CELLS = [
  ...Array.from({ length: PICK_SIZE }, (_, i) => `td.win${i + 1}`),
  'td.additional',
];

/** "Mon, 28 Dec 2026" -> "2026-12-28" */
export function parseDate(text: string): string {
  const match = /^(?:[A-Za-z]{3}, )?(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/.exec(
    collapseSpace(text),
  );
  const month = match ? MONTHS.indexOf(match[2]) + 1 : 0;
  if (!match || month === 0) {
    throw new ParseError(`Unrecognised date: "${text}"`);
  }
  const iso = `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  if (!isIsoDate(iso)) throw new ParseError(`Impossible date: "${text}"`);
  return iso;
}

/** Every draw on a results page, in page order. Cancelled (blank) draws are left out. */
export function parseDraws(html: string): Draw[] {
  const $ = load(html);
  const headings = $('th.drawNumber').toArray();
  if (headings.length === 0) throw new ParseError('No draws found on the page');
  const dates = $('th.drawDate').length;
  const firstCells = $('td.win1').length;
  if (dates !== headings.length || firstCells !== headings.length) {
    throw new ParseError(
      `Incomplete draw blocks: ${headings.length} numbers, ${dates} dates, ` +
        `${firstCells} sets of winning numbers`,
    );
  }

  const draws = headings.flatMap((heading) => {
    const title = collapseSpace($(heading).text());
    const block = $(heading).closest('.tables-wrap');
    const number = /^Draw No\. (\d+)$/.exec(title);
    if (!number || block.length === 0) {
      throw new ParseError(`Unrecognised draw block: "${title}"`);
    }
    const cells = NUMBER_CELLS.map((selector) => {
      const found = block.find(selector);
      if (found.length !== 1) {
        throw new ParseError(`${title}: expected one ${selector}, got ${found.length}`);
      }
      return found.text().trim();
    });
    // A cancelled draw keeps its cells but leaves every one of them empty.
    if (cells.every((text) => text === '')) return [];
    const values = cells.map((text) => {
      if (!/^\d{1,2}$/.test(text)) {
        throw new ParseError(`${title}: unrecognised number "${text}"`);
      }
      return Number(text);
    });
    const draw: Draw = {
      draw: Number(number[1]),
      date: parseDate(block.find('th.drawDate').text()),
      numbers: values.slice(0, PICK_SIZE).sort((a, b) => a - b),
      additional: values[PICK_SIZE],
    };
    const problems = validateDraw(draw);
    if (problems.length > 0) throw new ParseError(problems.join('; '));
    return [draw];
  });
  if (draws.length === 0) throw new ParseError('No draws found on the page');
  return draws;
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
