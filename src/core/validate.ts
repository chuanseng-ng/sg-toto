import {
  FIRST_49_DRAW,
  FORMAT_CHANGE_DATE,
  MAX_NUMBER,
  MIN_NUMBER,
  PICK_SIZE,
  type Draw,
  type DrawFile,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBall(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    (value as number) >= MIN_NUMBER &&
    (value as number) <= MAX_NUMBER
  );
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  // Round-trip so that dates such as 2026-02-30 are rejected.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

export function validateDraw(d: unknown): string[] {
  if (!isRecord(d)) return ['draw is not an object'];
  const { draw, date, numbers, additional } = d;
  const label = `draw ${String(draw)}`;
  const problems: string[] = [];

  if (!Number.isInteger(draw) || (draw as number) < 1) {
    problems.push(`${label}: draw number must be a positive integer`);
  }
  if (!isIsoDate(date)) {
    problems.push(`${label}: date must be a real YYYY-MM-DD date`);
  }
  if (!Array.isArray(numbers) || numbers.length !== PICK_SIZE || !numbers.every(isBall)) {
    problems.push(
      `${label}: needs ${PICK_SIZE} whole numbers from ${MIN_NUMBER} to ${MAX_NUMBER}`,
    );
  } else if (numbers.some((n, i) => i > 0 && n <= numbers[i - 1])) {
    problems.push(`${label}: numbers must be distinct and ascending`);
  }
  if (!isBall(additional)) {
    problems.push(
      `${label}: additional number must be from ${MIN_NUMBER} to ${MAX_NUMBER}`,
    );
  } else if (Array.isArray(numbers) && numbers.includes(additional)) {
    problems.push(`${label}: additional number repeats a winning number`);
  }
  return problems;
}

export function validateHistory(draws: Draw[]): string[] {
  const problems: string[] = [];
  let prev: Draw | undefined;
  for (const current of draws) {
    const own = validateDraw(current);
    if (own.length > 0) {
      problems.push(...own);
      continue;
    }
    if (current.draw < FIRST_49_DRAW) {
      problems.push(`draw ${current.draw}: earlier than draw ${FIRST_49_DRAW}`);
    }
    if (current.date < FORMAT_CHANGE_DATE) {
      problems.push(`draw ${current.draw}: dated before ${FORMAT_CHANGE_DATE}`);
    }
    if (prev && current.draw <= prev.draw) {
      problems.push(`draw ${current.draw}: does not come after draw ${prev.draw}`);
    }
    if (prev && current.date < prev.date) {
      problems.push(`draw ${current.draw}: dated before draw ${prev.draw}`);
    }
    prev = current;
  }
  return problems;
}

function sameDraw(a: Draw, b: Draw): boolean {
  return (
    a.date === b.date &&
    a.additional === b.additional &&
    a.numbers.join() === b.numbers.join()
  );
}

export function validateUpdate(prev: Draw[], next: Draw[]): string[] {
  // Malformed entries are reported and left out, so the comparison cannot throw.
  const problems: string[] = [];
  const wellFormed = (draws: Draw[]) =>
    draws.filter((d) => {
      const own = validateDraw(d);
      problems.push(...own);
      return own.length === 0;
    });
  const byNumber = new Map(wellFormed(next).map((d) => [d.draw, d]));
  for (const old of wellFormed(prev)) {
    const updated = byNumber.get(old.draw);
    if (!updated) problems.push(`draw ${old.draw}: removed by the update`);
    else if (!sameDraw(old, updated)) {
      problems.push(`draw ${old.draw}: altered by the update`);
    }
  }
  return problems;
}

export function parseDrawFile(json: unknown): DrawFile {
  const problems: string[] = [];
  if (!isRecord(json)) {
    problems.push('file is not an object');
  } else {
    if (typeof json.updatedAt !== 'string') problems.push('updatedAt must be a string');
    const { firstDraw, draws } = json;
    if (!Number.isInteger(firstDraw) || (firstDraw as number) < 1) {
      problems.push('firstDraw must be a positive integer');
    }
    if (!Array.isArray(draws)) problems.push('draws must be a list');
    else {
      problems.push(...validateHistory(draws as Draw[]));
      const first: unknown = draws[0];
      if (isRecord(first) && (firstDraw as number) > (first.draw as number)) {
        problems.push('firstDraw is after the first draw in the list');
      }
    }
  }
  if (problems.length > 0) {
    throw new Error(`Invalid draw file: ${problems.join('; ')}`);
  }
  return json as DrawFile;
}
