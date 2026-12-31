import { useId, useMemo, useState } from 'react';
import {
  additionalFrequency,
  drawsSinceSeen,
  frequency,
  lowHighDistribution,
  oddEvenDistribution,
  sumStats,
  topPairs,
  windowDraws,
  type Window,
} from '../core/stats';
import { MAX_NUMBER, type Draw } from '../core/types';
import { BarList, type Bar } from './BarList';
import { count } from './format';
import { WINDOWS } from './labels';

const TOP = 10;
const ALL_NUMBERS = Array.from({ length: MAX_NUMBER }, (_, i) => i + 1);

type Kind = 'winning' | 'additional';
type Order = 'number' | 'count';

/** A row of radio buttons styled like the style selector. */
function Choices<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className="style-option">
          <input
            type="radio"
            name={name}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** Turns a "3/3"-keyed distribution into bars, most common first. */
function splitBars(
  distribution: Record<string, number>,
  total: number,
  [first, second]: [string, string],
): Bar[] {
  return Object.entries(distribution)
    .sort(([keyA, a], [keyB, b]) => b - a || keyB.localeCompare(keyA))
    .map(([key, draws]) => {
      const [a, b] = key.split('/');
      const name = `${a} ${first}, ${b} ${second}`;
      const rounded = Math.round((draws / total) * 100);
      const percent = rounded === 0 && draws > 0 ? '<1%' : `${rounded}%`;
      return {
        key,
        name,
        value: draws,
        display: `${draws} (${percent})`,
        label: `${name}: ${count(draws, 'draw')} (${percent})`,
      };
    });
}

export function StatsScreen({ draws }: { draws: Draw[] }): React.JSX.Element {
  const [window, setWindow] = useState<Window>('all');
  const [kind, setKind] = useState<Kind>('winning');
  const [order, setOrder] = useState<Order>('number');

  // Always over every draw: a window would understate how long ago a number came up.
  const notSeen = useMemo(() => {
    const since = drawsSinceSeen(draws);
    return [...ALL_NUMBERS]
      .sort((a, b) => since[b] - since[a] || a - b)
      .slice(0, TOP)
      .map((n) => ({ n, since: since[n] }));
  }, [draws]);

  const stats = useMemo(() => {
    const used = windowDraws(draws, window);
    return {
      total: used.length,
      winning: frequency(used),
      additional: additionalFrequency(used),
      pairs: topPairs(used, TOP),
      oddEven: splitBars(oddEvenDistribution(used), used.length, ['odd', 'even']),
      lowHigh: splitBars(lowHighDistribution(used), used.length, ['low', 'high']),
      sums: sumStats(used),
    };
  }, [draws, window]);

  if (draws.length === 0 || !stats.sums) {
    return (
      <div className="screen">
        <h2>Stats</h2>
        <p>No past results loaded.</p>
      </div>
    );
  }

  const counts = stats[kind];
  const numbers =
    order === 'number'
      ? ALL_NUMBERS
      : [...ALL_NUMBERS].sort((a, b) => counts[b] - counts[a] || a - b);
  const numberBars = numbers.map((n) => ({
    key: n,
    name: String(n),
    value: counts[n],
    display: String(counts[n]),
    label: `Number ${n}: ${kind === 'winning' ? 'drawn' : 'additional number'} ${count(counts[n], 'time')}`,
  }));

  return (
    <div className="screen">
      <h2>Stats</h2>
      <label className="field">
        <span>Past results to use</span>
        <select
          value={window}
          onChange={(e) =>
            setWindow(WINDOWS.find((w) => String(w.value) === e.target.value)!.value)
          }
        >
          {WINDOWS.map((w) => (
            <option key={w.value} value={w.value}>
              {w.label}
            </option>
          ))}
        </select>
      </label>
      <p className="meta">Based on {count(stats.total, 'draw')}</p>

      <section className="card">
        <h3>How often each number was drawn</h3>
        <Choices
          legend="Count"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'winning', label: 'Winning' },
            { value: 'additional', label: 'Additional' },
          ]}
        />
        <Choices
          legend="Sort"
          value={order}
          onChange={setOrder}
          options={[
            { value: 'number', label: 'By number' },
            { value: 'count', label: 'By count' },
          ]}
        />
        <BarList title="How often each number was drawn" bars={numberBars} />
      </section>

      <section className="card">
        <h3>Not seen recently</h3>
        <p className="meta">Across all results</p>
        <p className="meta">Winning numbers only; the additional number isn't counted.</p>
        <ol className="tiles" role="list" aria-label="Not seen recently">
          {notSeen.map(({ n, since }) => (
            <li key={n}>{`${n} — ${count(since, 'draw')} ago`}</li>
          ))}
        </ol>
      </section>

      <section className="card">
        <h3>Most common pairs</h3>
        <p className="meta">Number of draws with both numbers</p>
        <ol className="tiles" role="list" aria-label="Most common pairs">
          {stats.pairs.map((pair) => (
            <li key={`${pair.a}-${pair.b}`} className="pair">
              <span>
                {pair.a} &amp; {pair.b}
              </span>
              <strong>{pair.count}</strong>
            </li>
          ))}
        </ol>
      </section>

      <section className="card">
        <h3>Odd / even split</h3>
        <div className="splits">
          <BarList title="Odd / even split" bars={stats.oddEven} />
        </div>
      </section>

      <section className="card">
        <h3>Low / high split</h3>
        <p className="meta">Low is 1–24, high is 25–49</p>
        <div className="splits">
          <BarList title="Low / high split" bars={stats.lowHigh} />
        </div>
      </section>

      <section className="card">
        <h3>Total of the six numbers</h3>
        <p className="meta">
          Middle 80% of draws: {stats.sums.p10}–{stats.sums.p90}
        </p>
        <div className="totals">
          <BarList
            title="Total of the six numbers"
            bars={stats.sums.histogram.map((bin) => ({
              key: bin.from,
              name: `${bin.from}–${bin.to}`,
              value: bin.count,
              display: String(bin.count),
              label: `Total ${bin.from} to ${bin.to}: ${count(bin.count, 'draw')}`,
            }))}
          />
        </div>
      </section>
    </div>
  );
}
