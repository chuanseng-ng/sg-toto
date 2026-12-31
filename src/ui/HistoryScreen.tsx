import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { FIRST_49_DRAW, MAX_NUMBER, MIN_NUMBER, type Draw } from '../core/types';
import { Ball } from './Ball';
import { count, formatDrawDate, formatLongDate } from './format';

const PAGE = 50;
/** How long typing must pause before the number of matches is read out. */
const ANNOUNCE_AFTER_MS = 400;

/** `date` is as shown; `dates` are the lower-case spellings a search can match. */
type Entry = { draw: Draw; date: string; dates: string[] };
type Found = { entries: Entry[]; highlight: number | null };

/** Whether `q` is in `date`; a query starting with a digit must not start partway through a number. */
function inDate(date: string, q: string): boolean {
  const startsWithDigit = /^\d/.test(q);
  for (let at = date.indexOf(q); at !== -1; at = date.indexOf(q, at + 1)) {
    if (!startsWithDigit || !/\d/.test(date.charAt(at - 1))) return true;
  }
  return false;
}

/**
 * Four digits are a draw number (from the first stored draw on) or part of a date such as a year;
 * one or two digits are a drawn number, so match nothing outside 1 to 49; anything else is matched
 * against the date, with the month short or in full, or as YYYY-MM-DD.
 */
function search(entries: Entry[], query: string): Found {
  const q = query.trim().replace(/\s+/g, ' ').toLowerCase();
  if (q === '') return { entries, highlight: null };

  if (/^\d{4}$/.test(q) && Number(q) >= FIRST_49_DRAW) {
    return { entries: entries.filter((e) => e.draw.draw === Number(q)), highlight: null };
  }
  if (/^\d{1,2}$/.test(q)) {
    const n = Number(q);
    if (n < MIN_NUMBER || n > MAX_NUMBER) return { entries: [], highlight: null };
    return {
      entries: entries.filter((e) => e.draw.numbers.includes(n) || e.draw.additional === n),
      highlight: n,
    };
  }
  return { entries: entries.filter((e) => e.dates.some((d) => inDate(d, q))), highlight: null };
}

export function HistoryScreen({ draws }: { draws: Draw[] }): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const [spoken, setSpoken] = useState('');
  const listRef = useRef<HTMLOListElement>(null);

  const newestFirst = useMemo(
    () =>
      [...draws].reverse().map((draw) => {
        const date = formatDrawDate(draw.date);
        const dates = [date, formatLongDate(draw.date), draw.date].map((d) => d.toLowerCase());
        return { draw, date, dates };
      }),
    [draws],
  );
  const found = useMemo(() => search(newestFirst, query), [newestFirst, query]);
  const summary =
    found.entries.length === 0 ? 'No draws match.' : count(found.entries.length, 'draw');

  useEffect(() => {
    const timer = window.setTimeout(() => setSpoken(summary), ANNOUNCE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [summary]);

  if (draws.length === 0) {
    return (
      <div className="screen">
        <h2>History</h2>
        <p>No past results loaded.</p>
      </div>
    );
  }

  function ball(n: number, variant: 'win' | 'additional') {
    const element = <Ball key={n} n={n} variant={variant} />;
    return n === found.highlight ? (
      <mark key={n} className="match">
        {element}
      </mark>
    ) : (
      element
    );
  }

  /** Focus moves to the new rows: the button may be gone, which would drop focus to the page. */
  function showMore() {
    flushSync(() => setLimit(limit + PAGE));
    (listRef.current?.children[limit] as HTMLElement | undefined)?.focus();
  }

  return (
    <div className="screen">
      <h2>History</h2>
      <label className="field">
        <span>Search past draws</span>
        <input
          type="search"
          value={query}
          placeholder="17, 4200 or Dec 2025"
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
        />
      </label>
      <p className="meta">
        Search by drawn number, draw number or date. The dashed ball is the additional number.
      </p>
      <p className="found">{summary}</p>
      {/* Read out separately, so that it is not repeated for every key. */}
      <p className="visually-hidden" role="status" aria-atomic="true">
        {spoken}
      </p>

      <ol className="rows" role="list" aria-label="Past draws" ref={listRef}>
        {found.entries.slice(0, limit).map(({ draw, date }) => (
          <li key={draw.draw} className="row" tabIndex={-1}>
            <p className="draw-title">
              Draw {draw.draw} · {date}
            </p>
            <div className="balls">
              {draw.numbers.map((n) => ball(n, 'win'))}
              {ball(draw.additional, 'additional')}
            </div>
          </li>
        ))}
      </ol>

      {found.entries.length > limit && (
        <button type="button" className="more" onClick={showMore}>
          Show more
        </button>
      )}
    </div>
  );
}
