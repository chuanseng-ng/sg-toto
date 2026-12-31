import { useMemo, useState } from 'react';
import { FIRST_49_DRAW, MAX_NUMBER, MIN_NUMBER, type Draw } from '../core/types';
import { Ball } from './Ball';
import { count, formatDrawDate } from './format';

const PAGE = 50;

type Entry = { draw: Draw; date: string };
type Found = { entries: Entry[]; highlight: number | null };

/**
 * Four digits are a draw number (from the first stored draw on) or part of a date such as a year;
 * one or two digits from 1 to 49 are a drawn number; anything else is matched against the date.
 */
function search(entries: Entry[], query: string): Found {
  const q = query.trim().replace(/\s+/g, ' ').toLowerCase();
  if (q === '') return { entries, highlight: null };

  if (/^\d{4}$/.test(q) && Number(q) >= FIRST_49_DRAW) {
    return { entries: entries.filter((e) => e.draw.draw === Number(q)), highlight: null };
  }
  const n = Number(q);
  if (/^\d{1,2}$/.test(q) && n >= MIN_NUMBER && n <= MAX_NUMBER) {
    return {
      entries: entries.filter((e) => e.draw.numbers.includes(n) || e.draw.additional === n),
      highlight: n,
    };
  }
  return { entries: entries.filter((e) => e.date.toLowerCase().includes(q)), highlight: null };
}

export function HistoryScreen({ draws }: { draws: Draw[] }): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const newestFirst = useMemo(
    () => [...draws].reverse().map((draw) => ({ draw, date: formatDrawDate(draw.date) })),
    [draws],
  );
  const found = useMemo(() => search(newestFirst, query), [newestFirst, query]);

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
      <p className="found" role="status">
        {found.entries.length === 0 ? 'No draws match.' : count(found.entries.length, 'draw')}
      </p>

      <ol className="rows" aria-label="Past draws">
        {found.entries.slice(0, limit).map(({ draw, date }) => (
          <li key={draw.draw} className="row">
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
        <button type="button" className="more" onClick={() => setLimit(limit + PAGE)}>
          Show more
        </button>
      )}
    </div>
  );
}
