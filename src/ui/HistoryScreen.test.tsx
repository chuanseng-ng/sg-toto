import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Draw } from '../core/types';
import { HistoryScreen } from './HistoryScreen';

const DAY = 24 * 60 * 60 * 1000;

/** 120 weekly draws ending Mon 28 Dec 2026, oldest first, numbered 4128–4247. */
const draws: Draw[] = Array.from({ length: 120 }, (_, i) => {
  const numbers = Array.from({ length: 6 }, (_, j) => ((i + j * 8) % 49) + 1).sort(
    (a, b) => a - b,
  );
  return {
    draw: 4128 + i,
    date: new Date(Date.UTC(2026, 11, 28) - (119 - i) * 7 * DAY).toISOString().slice(0, 10),
    numbers,
    additional: ((i + 48) % 49) + 1,
  };
});

function rows() {
  return within(screen.getByRole('list', { name: 'Past draws' })).queryAllByRole('listitem');
}

function ballsIn(row: HTMLElement) {
  return [...row.querySelectorAll('.ball')].map((ball) => Number(ball.textContent!.match(/\d+/)![0]));
}

async function search(query: string) {
  const user = userEvent.setup();
  await user.clear(screen.getByRole('searchbox', { name: 'Search past draws' }));
  await user.type(screen.getByRole('searchbox', { name: 'Search past draws' }), query);
}

describe('HistoryScreen', () => {
  it('lists the newest draws first, 50 at a time', async () => {
    const user = userEvent.setup();
    render(<HistoryScreen draws={draws} />);

    expect(rows()).toHaveLength(50);
    expect(rows()[0]).toHaveTextContent('Draw 4247 · Mon 28 Dec 2026');
    expect(rows()[1]).toHaveTextContent('Draw 4246 · Mon 21 Dec 2026');

    await user.click(screen.getByRole('button', { name: 'Show more' }));
    expect(rows()).toHaveLength(100);

    await user.click(screen.getByRole('button', { name: 'Show more' }));
    expect(rows()).toHaveLength(120);
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('shows six balls and the additional number for each draw', () => {
    render(<HistoryScreen draws={draws} />);

    const row = rows()[0];
    expect(row.querySelectorAll('.ball--win')).toHaveLength(6);
    expect(row.querySelectorAll('.ball--additional')).toHaveLength(1);
    expect(ballsIn(row)).toEqual([...draws[119].numbers, draws[119].additional]);
  });

  it('finds one draw by its number', async () => {
    render(<HistoryScreen draws={draws} />);

    await search('4247');

    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('Draw 4247');
  });

  it('treats a year as part of the date', async () => {
    const user = userEvent.setup();
    render(<HistoryScreen draws={draws} />);

    await search('2026');
    while (screen.queryByRole('button', { name: 'Show more' })) {
      await user.click(screen.getByRole('button', { name: 'Show more' }));
    }

    expect(rows()).toHaveLength(draws.filter((d) => d.date.startsWith('2026')).length);
    for (const row of rows()) expect(row).toHaveTextContent(/ 2026/);
  });

  it('finds draws containing a number and highlights it', async () => {
    render(<HistoryScreen draws={draws} />);

    await search('17');

    const expected = draws.filter((d) => d.numbers.includes(17) || d.additional === 17);
    expect(rows()).toHaveLength(Math.min(expected.length, 50));
    for (const row of rows()) {
      expect(ballsIn(row)).toContain(17);
      const marks = row.querySelectorAll('mark');
      expect(marks).toHaveLength(1);
      expect(marks[0]).toHaveTextContent('17');
    }
    // Includes draws where 17 was only the additional number.
    expect(rows().some((row) => row.querySelector('mark .ball--additional'))).toBe(true);
  });

  it('matches part of the date as it is shown', async () => {
    render(<HistoryScreen draws={draws} />);

    await search('Dec 2026');

    expect(rows()).toHaveLength(4);
    for (const row of rows()) expect(row).toHaveTextContent('Dec 2026');
    expect(document.querySelector('mark')).toBeNull();
  });

  it('says when nothing matches', async () => {
    render(<HistoryScreen draws={draws} />);

    await search('zzz');

    expect(screen.getByText('No draws match.')).toBeInTheDocument();
    expect(rows()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('starts from 50 rows again after a new search', async () => {
    const user = userEvent.setup();
    render(<HistoryScreen draws={draws} />);
    await user.click(screen.getByRole('button', { name: 'Show more' }));

    await search('2026');
    await user.clear(screen.getByRole('searchbox'));

    expect(rows()).toHaveLength(50);
  });

  it('says when there are no results', () => {
    render(<HistoryScreen draws={[]} />);

    expect(screen.getByText('No past results loaded.')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });
});
