import { useState } from 'react';
import type { Draw } from '../core/types';
import { GenerateScreen } from './GenerateScreen';
import { useDraws, type DrawsState } from './useDraws';

const TABS = ['Generate', 'Stats', 'History'] as const;
type Tab = (typeof TABS)[number];

const NO_DRAWS: Draw[] = [];
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** "2026-12-28" -> "28 Dec 2026" */
function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function dataLine(state: DrawsState): string {
  if (state.status === 'loading') return 'Loading past results…';
  const latest = state.status === 'ready' ? state.file.draws.at(-1) : undefined;
  if (!latest) return "Past results couldn't be loaded. Random picks still work.";
  return `Results up to draw ${latest.draw}, ${formatDate(latest.date)}`;
}

export function App() {
  const state = useDraws();
  const [tab, setTab] = useState<Tab>('Generate');
  const draws = state.status === 'ready' ? state.file.draws : NO_DRAWS;

  return (
    <div className="app">
      <header>
        <h1>SG TOTO Picker</h1>
        <p className="data-line">{dataLine(state)}</p>
      </header>

      <main>
        {/* Kept mounted so options and results survive a change of tab. */}
        <div hidden={tab !== 'Generate'}>
          <GenerateScreen draws={draws} />
        </div>
        {tab === 'Stats' && (
          <section className="placeholder">
            <h2>Stats</h2>
            <p>Statistics are coming soon.</p>
          </section>
        )}
        {tab === 'History' && (
          <section className="placeholder">
            <h2>History</h2>
            <p>Past draws are coming soon.</p>
          </section>
        )}
      </main>

      <div className="dock">
        <footer>
          TOTO draws are random. Past results don't change your odds. For fun only — play
          responsibly. Not affiliated with Singapore Pools.
        </footer>
        <nav aria-label="Sections">
          {TABS.map((name) => (
            <button
              key={name}
              type="button"
              aria-current={tab === name ? 'page' : undefined}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
