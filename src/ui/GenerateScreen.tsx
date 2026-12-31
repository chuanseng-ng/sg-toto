import { useEffect, useRef, useState } from 'react';
import {
  cryptoRng,
  DEFAULT_OPTIONS,
  generate,
  GenerationError,
  type EntrySize,
  type Options,
  type Style,
} from '../core/generator';
import type { Window } from '../core/stats';
import { MAX_NUMBER, type Draw } from '../core/types';
import { Ball } from './Ball';
import { STYLE_EXPLANATION, STYLE_LABEL } from './labels';
import { loadSaved, removePick, savePick } from './storage';

const STYLES: Style[] = ['random', 'frequent', 'notSeenRecently', 'balanced'];
const SIZES: EntrySize[] = [6, 7, 8, 9, 10, 11, 12];
const MIN_SETS = 1;
const MAX_SETS = 10;
const ALL_NUMBERS = Array.from({ length: MAX_NUMBER }, (_, i) => i + 1);
const WINDOWS: { value: Window; label: string }[] = [
  { value: 'all', label: 'All results' },
  { value: 100, label: 'Last 100' },
  { value: 50, label: 'Last 50' },
];

type Choice = 'none' | 'include' | 'exclude';
const CHOICE_TEXT: Record<Choice, string> = {
  none: 'not selected',
  include: 'locked in',
  exclude: 'excluded',
};

type Results = { style: Style; entries: number[][] };

export function GenerateScreen({ draws }: { draws: Draw[] }): React.JSX.Element {
  const [options, setOptions] = useState<Options>(DEFAULT_OPTIONS);
  const [chosenStyle, setStyle] = useState<Style>('random');
  const [results, setResults] = useState<Results | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [saved, setSaved] = useState(loadSaved);
  const resultsRef = useRef<HTMLElement>(null);

  const hasHistory = draws.length > 0;
  const style = hasHistory ? chosenStyle : 'random';
  const skipWinners = hasHistory && options.avoidPastWinners;
  const { include, exclude, size, sets } = options;

  // The number grid can push the results off screen, so bring them into view.
  useEffect(() => {
    if (results) resultsRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [results]);

  function change(patch: Partial<Options>) {
    setOptions((current) => ({ ...current, ...patch }));
    setError(null);
  }

  function choiceFor(n: number): Choice {
    if (include.includes(n)) return 'include';
    return exclude.includes(n) ? 'exclude' : 'none';
  }

  function cycle(n: number) {
    const choice = choiceFor(n);
    change({
      include: choice === 'none' ? [...include, n] : include.filter((m) => m !== n),
      exclude: choice === 'include' ? [...exclude, n] : exclude.filter((m) => m !== n),
    });
  }

  function handleGenerate() {
    setNotice('');
    try {
      const entries = generate(
        style,
        { ...options, avoidPastWinners: skipWinners },
        draws,
        cryptoRng,
      );
      setResults({ style, entries });
      setError(null);
    } catch (e) {
      if (!(e instanceof GenerationError)) throw e;
      setResults(null);
      setError(e.message);
    }
  }

  async function copy(entry: number[], set: number) {
    try {
      if (!navigator.clipboard) throw new Error('No clipboard');
      await navigator.clipboard.writeText(entry.join(' '));
      setNotice(`Set ${set} copied`);
    } catch {
      setNotice(`Couldn't copy set ${set}`);
    }
  }

  const isSaved = (entry: number[]) => saved.some((p) => p.numbers.join() === entry.join());
  const summary = [
    include.length > 0 && `${include.length} locked in`,
    exclude.length > 0 && `${exclude.length} excluded`,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="screen">
      <fieldset className="styles">
        <legend>Style</legend>
        {STYLES.map((s) => (
          <label key={s} className="style-option">
            <input
              type="radio"
              name="style"
              value={s}
              checked={style === s}
              disabled={!hasHistory && s !== 'random'}
              onChange={() => {
                setStyle(s);
                setError(null);
              }}
            />
            <span>{STYLE_LABEL[s]}</span>
          </label>
        ))}
      </fieldset>
      <p className="explanation">{STYLE_EXPLANATION[style]}</p>

      <div className="controls">
        <label className="field">
          <span>Entry type</span>
          <select
            value={size}
            onChange={(e) => change({ size: Number(e.target.value) as EntrySize })}
          >
            {SIZES.map((n) => (
              <option key={n} value={n}>
                {n === 6 ? 'Ordinary' : `System ${n}`}
              </option>
            ))}
          </select>
        </label>

        <div className="field" role="group" aria-label="Sets">
          <span aria-hidden="true">Sets</span>
          <div className="stepper">
            <button
              type="button"
              aria-label="Fewer sets"
              disabled={sets <= MIN_SETS}
              onClick={() => change({ sets: sets - 1 })}
            >
              −
            </button>
            <span className="count" aria-live="polite">
              {sets}
            </span>
            <button
              type="button"
              aria-label="More sets"
              disabled={sets >= MAX_SETS}
              onClick={() => change({ sets: sets + 1 })}
            >
              +
            </button>
          </div>
        </div>

        {style !== 'random' && (
          <label className="field field--wide">
            <span>Past results to use</span>
            <select
              value={options.window}
              onChange={(e) =>
                change({ window: WINDOWS.find((w) => String(w.value) === e.target.value)!.value })
              }
            >
              {WINDOWS.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <label className="toggle">
        <input
          type="checkbox"
          checked={skipWinners}
          disabled={!hasHistory}
          onChange={(e) => change({ avoidPastWinners: e.target.checked })}
        />
        <span>Skip combinations that have already won</span>
      </label>

      <details className="picker">
        <summary>
          <span>Lock in or exclude numbers</span>
          {summary && <span className="picker-summary">{summary}</span>}
        </summary>
        <p className="hint">
          Tap once to lock a number in <span aria-hidden="true">(✓)</span>, twice to exclude it{' '}
          <span aria-hidden="true">(✕)</span>, three times to clear.
        </p>
        <div className="grid" role="group" aria-label="Numbers 1 to 49">
          {ALL_NUMBERS.map((n) => {
            const choice = choiceFor(n);
            return (
              <button
                key={n}
                type="button"
                className={`pick pick--${choice}`}
                aria-pressed={choice !== 'none'}
                aria-label={`Number ${n}, ${CHOICE_TEXT[choice]}`}
                onClick={() => cycle(n)}
              >
                {n}
              </button>
            );
          })}
        </div>
        {summary && (
          <button
            type="button"
            className="link"
            onClick={() => change({ include: [], exclude: [] })}
          >
            Clear all
          </button>
        )}
      </details>

      <button type="button" className="generate" onClick={handleGenerate}>
        Generate
      </button>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <section className="results" ref={resultsRef} aria-label="Results">
        {results ? (
          <ol className="rows" aria-label="Your numbers">
            {results.entries.map((entry, i) => (
              <li key={entry.join()} className="row">
                <div className="balls">
                  {entry.map((n) => (
                    <Ball key={n} n={n} />
                  ))}
                </div>
                <div className="actions">
                  <button
                    type="button"
                    aria-label={`Copy set ${i + 1}`}
                    onClick={() => void copy(entry, i + 1)}
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    aria-label={`Save set ${i + 1}`}
                    disabled={isSaved(entry)}
                    onClick={() => setSaved(savePick({ numbers: entry, style: results.style }))}
                  >
                    {isSaved(entry) ? 'Saved' : 'Save'}
                  </button>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          // Reserves the space the results will take, so nothing jumps.
          !error && (
            <div className="rows" aria-hidden="true">
              {Array.from({ length: sets }, (_, i) => (
                <div key={i} className="row row--empty">
                  <div className="balls">
                    {Array.from({ length: size }, (_, j) => (
                      <span key={j} className="slot" />
                    ))}
                  </div>
                  <div className="actions" />
                </div>
              ))}
            </div>
          )
        )}
        <p className="notice" role="status">
          {notice}
        </p>
      </section>

      {saved.length > 0 && (
        <section className="saved">
          <h2>Saved picks</h2>
          <ul className="rows" aria-label="Saved picks">
            {saved.map((pick) => (
              <li key={pick.id} className="row">
                <div className="balls">
                  {pick.numbers.map((n) => (
                    <Ball key={n} n={n} />
                  ))}
                </div>
                <div className="actions">
                  <span className="meta">{STYLE_LABEL[pick.style]}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${pick.numbers.join(' ')}`}
                    onClick={() => setSaved(removePick(pick.id))}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
