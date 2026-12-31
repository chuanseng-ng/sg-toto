import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Draw } from '../core/types';
import { StatsScreen } from './StatsScreen';

function draw(n: number, numbers: number[], additional: number): Draw {
  return { draw: n, date: '2026-12-28', numbers, additional };
}

const draws: Draw[] = [
  draw(4244, [1, 2, 3, 4, 5, 6], 7),
  draw(4245, [1, 2, 3, 10, 20, 30], 4),
  draw(4246, [25, 26, 27, 28, 29, 49], 1),
  draw(4247, [1, 3, 5, 7, 9, 11], 2),
];

function items(name: string) {
  return within(screen.getByRole('list', { name })).getAllByRole('listitem');
}

function text(name: string) {
  return items(name).map((li) => li.textContent);
}

const FREQUENCY = 'How often each number was drawn';

function barLabels() {
  return within(screen.getByRole('list', { name: FREQUENCY }))
    .getAllByRole('img')
    .map((bar) => bar.getAttribute('aria-label'));
}

describe('StatsScreen', () => {
  it('shows how many draws the figures are based on', () => {
    render(<StatsScreen draws={draws} />);

    expect(screen.getByText('Based on 4 draws')).toBeInTheDocument();
  });

  it('shows one labelled bar per number, with the count as text', () => {
    render(<StatsScreen draws={draws} />);

    expect(items(FREQUENCY)).toHaveLength(49);
    expect(screen.getByLabelText('Number 1: drawn 3 times')).toHaveTextContent('3');
    expect(screen.getByLabelText('Number 49: drawn 1 time')).toBeInTheDocument();
    expect(screen.getByLabelText('Number 48: drawn 0 times')).toBeInTheDocument();
  });

  it('sorts the bars by number or by count', async () => {
    const user = userEvent.setup();
    render(<StatsScreen draws={draws} />);
    expect(barLabels().slice(0, 2)).toEqual([
      'Number 1: drawn 3 times',
      'Number 2: drawn 2 times',
    ]);

    await user.click(screen.getByRole('radio', { name: 'By count' }));
    expect(barLabels().slice(0, 3)).toEqual([
      'Number 1: drawn 3 times',
      'Number 3: drawn 3 times',
      'Number 2: drawn 2 times',
    ]);

    await user.click(screen.getByRole('radio', { name: 'By number' }));
    expect(barLabels()[2]).toBe('Number 3: drawn 3 times');
  });

  it('switches to counts of the additional number', async () => {
    const user = userEvent.setup();
    render(<StatsScreen draws={draws} />);

    await user.click(screen.getByRole('radio', { name: 'Additional' }));

    expect(screen.getByLabelText('Number 7: additional number 1 time')).toBeInTheDocument();
    expect(screen.getByLabelText('Number 3: additional number 0 times')).toBeInTheDocument();
    expect(screen.queryByLabelText('Number 1: drawn 3 times')).not.toBeInTheDocument();
  });

  it('lists the ten numbers not seen for longest', () => {
    render(<StatsScreen draws={draws} />);

    expect(screen.getByText('Across all results')).toBeInTheDocument();
    expect(items('Not seen recently')).toHaveLength(10);
    // Numbers never drawn come first, in number order.
    expect(text('Not seen recently')[0]).toBe('8 — 4 draws ago');
  });

  it('says that the additional number is not counted', () => {
    render(<StatsScreen draws={draws} />);

    expect(
      screen.getByText("Winning numbers only; the additional number isn't counted."),
    ).toBeInTheDocument();
  });

  it('shows <1% rather than 0% for a count that is not zero', () => {
    const rare = [
      draw(1, [1, 3, 5, 7, 9, 11], 2),
      ...Array.from({ length: 200 }, (_, i) => draw(2 + i, [2, 4, 6, 8, 10, 12], 1)),
    ];
    render(<StatsScreen draws={rare} />);

    expect(screen.getByLabelText('6 odd, 0 even: 1 draw (<1%)')).toHaveTextContent('1 (<1%)');
    expect(screen.getByLabelText('0 odd, 6 even: 200 draws (100%)')).toBeInTheDocument();
  });

  it('marks its unstyled lists as lists', () => {
    render(<StatsScreen draws={draws} />);

    const lists = screen.getAllByRole('list');
    expect(lists).toHaveLength(6);
    for (const list of lists) expect(list).toHaveAttribute('role', 'list');
  });

  it('keeps "Not seen recently" on the full history when a window is chosen', async () => {
    const user = userEvent.setup();
    // Every number comes up in the first 8 draws; then 60 draws of 1–6 only.
    const early = [44, 38, 32, 26, 20, 14, 8, 2].map((first, i) =>
      draw(
        4000 + i,
        Array.from({ length: 6 }, (_, j) => first + j),
        1,
      ),
    );
    const long = [
      ...early,
      ...Array.from({ length: 60 }, (_, i) => draw(4008 + i, [1, 2, 3, 4, 5, 6], 7)),
    ];
    render(<StatsScreen draws={long} />);

    await user.selectOptions(screen.getByLabelText('Past results to use'), 'Last 50');

    expect(screen.getByText('Based on 50 draws')).toBeInTheDocument();
    expect(screen.getByLabelText('Number 1: drawn 50 times')).toBeInTheDocument();
    expect(screen.getByLabelText('Number 49: drawn 0 times')).toBeInTheDocument();
    expect(text('Not seen recently')[0]).toBe('44 — 67 draws ago');
  });

  it('lists the most common pairs', () => {
    render(<StatsScreen draws={draws} />);

    const pairs = items('Most common pairs');
    expect(pairs).toHaveLength(10);
    expect(within(pairs[0]).getByText('1 & 3')).toBeInTheDocument();
    expect(within(pairs[0]).getByText('3')).toBeInTheDocument();
  });

  it('shows the odd/even and low/high splits with percentages, most common first', () => {
    // Two draws of 6 odd / 0 even against one of 0 odd / 6 even.
    render(
      <StatsScreen
        draws={[
          draw(1, [2, 4, 6, 8, 10, 12], 1),
          draw(2, [1, 3, 5, 7, 9, 11], 2),
          draw(3, [27, 29, 31, 33, 35, 37], 2),
        ]}
      />,
    );

    expect(
      within(screen.getByRole('list', { name: 'Odd / even split' }))
        .getAllByRole('img')
        .map((bar) => bar.getAttribute('aria-label')),
    ).toEqual(['6 odd, 0 even: 2 draws (67%)', '0 odd, 6 even: 1 draw (33%)']);
    expect(
      within(screen.getByRole('list', { name: 'Low / high split' }))
        .getAllByRole('img')
        .map((bar) => bar.getAttribute('aria-label')),
    ).toEqual(['6 low, 0 high: 2 draws (67%)', '0 low, 6 high: 1 draw (33%)']);
  });

  it('shows the spread of totals', () => {
    render(<StatsScreen draws={draws} />);

    expect(screen.getByText('Middle 80% of draws: 21–184')).toBeInTheDocument();
    expect(screen.getByLabelText('Total 20 to 39: 2 draws')).toBeInTheDocument();
    expect(screen.getByLabelText('Total 40 to 59: 0 draws')).toBeInTheDocument();
  });

  it('says when there are no results', () => {
    render(<StatsScreen draws={[]} />);

    expect(screen.getByText('No past results loaded.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
