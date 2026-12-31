import { useState } from 'react';
import type { Draw } from '../core/types';
import { formatDate } from './format';
import { GenerateScreen } from './GenerateScreen';
import { HistoryScreen } from './HistoryScreen';
import { StatsScreen } from './StatsScreen';
import { useDraws, type DrawsState } from './useDraws';

const TABS = ['Generate', 'Stats', 'History'] as const;
type Tab = (typeof TABS)[number];

const NO_DRAWS: Draw[] = [];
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

  function show(next: Tab) {
    if (next === tab) return;
    setTab(next);
    // The screens differ a lot in length; start each one from its top.
    document.documentElement.scrollTo?.(0, 0);
  }

  return (
    <div className="app">
      <header>
        <h1>SG TOTO Picker</h1>
        <p className="data-line" role="status">{dataLine(state)}</p>
      </header>

      <main>
        {/* All kept mounted, so that choices, searches and results survive a change of tab. */}
        <div hidden={tab !== 'Generate'}>
          <GenerateScreen draws={draws} />
        </div>
        <div hidden={tab !== 'Stats'}>
          <StatsScreen draws={draws} />
        </div>
        <div hidden={tab !== 'History'}>
          <HistoryScreen draws={draws} />
        </div>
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
              onClick={() => show(name)}
            >
              {name}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
