import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Draw } from '../core/types';
import { GenerateScreen } from './GenerateScreen';
import { STYLE_EXPLANATION, STYLE_LABEL } from './labels';

const draws: Draw[] = [
  { draw: 4245, date: '2026-12-21', numbers: [1, 2, 3, 4, 5, 6], additional: 7 },
  { draw: 4246, date: '2026-12-24', numbers: [8, 14, 21, 30, 39, 45], additional: 2 },
  { draw: 4247, date: '2026-12-28', numbers: [3, 17, 20, 24, 26, 29], additional: 32 },
];

type User = ReturnType<typeof userEvent.setup>;

function rows() {
  return within(screen.getByRole('list', { name: 'Your numbers' })).getAllByRole('listitem');
}

function ballsIn(row: HTMLElement) {
  return [...row.querySelectorAll('.ball')].map((ball) => Number(ball.textContent));
}

async function pressGenerate(user: User) {
  await user.click(screen.getByRole('button', { name: 'Generate' }));
}

function gridButton(n: number) {
  return screen.getByRole('button', { name: new RegExp(`^Number ${n},`) });
}

describe('GenerateScreen', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows 6 balls after Generate', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);

    await pressGenerate(user);

    expect(rows()).toHaveLength(1);
    expect(ballsIn(rows()[0])).toHaveLength(6);
  });

  it('shows 7 balls for System 7', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);

    await user.selectOptions(screen.getByLabelText('Entry type'), 'System 7');
    await pressGenerate(user);

    expect(ballsIn(rows()[0])).toHaveLength(7);
  });

  it('shows one row per set', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);

    await user.click(screen.getByRole('button', { name: 'More sets' }));
    await user.click(screen.getByRole('button', { name: 'More sets' }));
    await pressGenerate(user);

    expect(rows()).toHaveLength(3);
  });

  it('keeps the number of sets between 1 and 10', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    const more = screen.getByRole('button', { name: 'More sets' });

    expect(screen.getByRole('button', { name: 'Fewer sets' })).toBeDisabled();
    for (let i = 0; i < 12; i++) await user.click(more);

    expect(more).toBeDisabled();
    await pressGenerate(user);
    expect(rows()).toHaveLength(10);
  });

  it('puts a locked-in number in every row', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);

    await user.click(gridButton(7));
    await user.click(screen.getByRole('button', { name: 'More sets' }));
    await user.click(screen.getByRole('button', { name: 'More sets' }));
    await pressGenerate(user);

    expect(rows()).toHaveLength(3);
    for (const row of rows()) expect(ballsIn(row)).toContain(7);
  });

  it('cycles a grid number through locked in, excluded and not selected', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);

    expect(gridButton(7)).toHaveAccessibleName('Number 7, not selected');
    expect(gridButton(7)).toHaveAttribute('aria-pressed', 'false');
    await user.click(gridButton(7));
    expect(gridButton(7)).toHaveAccessibleName('Number 7, locked in');
    expect(gridButton(7)).toHaveAttribute('aria-pressed', 'true');
    await user.click(gridButton(7));
    expect(gridButton(7)).toHaveAccessibleName('Number 7, excluded');
    await user.click(gridButton(7));
    expect(gridButton(7)).toHaveAccessibleName('Number 7, not selected');
  });

  it('shows an alert when more numbers are locked in than the entry holds', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);

    for (const n of [1, 2, 3, 4, 5, 6, 7]) await user.click(gridButton(n));
    await pressGenerate(user);

    expect(screen.getByRole('alert')).toHaveTextContent(
      "You've locked in more numbers than the entry holds.",
    );
    expect(screen.queryByRole('list', { name: 'Your numbers' })).not.toBeInTheDocument();
  });

  it('labels the four styles exactly and explains the chosen one', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    const labels = ['Random', 'Frequent', 'Not seen recently', 'Balanced'];

    expect(Object.values(STYLE_LABEL)).toEqual(labels);
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(screen.getByRole('radio', { name: 'Random' })).toBeChecked();
    expect(screen.getByText(STYLE_EXPLANATION.random)).toBeInTheDocument();

    for (const [style, label] of Object.entries(STYLE_LABEL)) {
      await user.click(screen.getByRole('radio', { name: label }));
      expect(
        screen.getByText(STYLE_EXPLANATION[style as keyof typeof STYLE_EXPLANATION]),
      ).toBeInTheDocument();
    }
  });

  it('uses the exact explanation copy', () => {
    expect(STYLE_EXPLANATION).toEqual({
      random: "Numbers picked evenly at random. Past results aren't used.",
      frequent: 'Numbers drawn more often in past results are picked more often.',
      notSeenRecently: "Numbers that haven't come up for a while are picked more often.",
      balanced: 'A random pick with a typical mix of odd/even, low/high and total.',
    });
  });

  it('offers the results window only for styles that use past results', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);

    expect(screen.queryByLabelText('Past results to use')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Frequent' }));

    const select = screen.getByLabelText('Past results to use');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'All results',
      'Last 100',
      'Last 50',
    ]);
  });

  it('offers Ordinary and System 7 to 12', () => {
    render(<GenerateScreen draws={draws} />);

    const options = within(screen.getByLabelText('Entry type')).getAllByRole('option');

    expect(options.map((o) => o.textContent)).toEqual([
      'Ordinary',
      'System 7',
      'System 8',
      'System 9',
      'System 10',
      'System 11',
      'System 12',
    ]);
  });

  it('turns off history features when there are no past results', () => {
    render(<GenerateScreen draws={[]} />);

    expect(screen.getByRole('radio', { name: 'Random' })).toBeEnabled();
    for (const name of ['Frequent', 'Not seen recently', 'Balanced']) {
      expect(screen.getByRole('radio', { name })).toBeDisabled();
    }
    const toggle = screen.getByRole('checkbox', {
      name: 'Skip combinations that have already won',
    });
    expect(toggle).toBeDisabled();
    expect(toggle).not.toBeChecked();
  });

  it('skips past winning combinations by default', () => {
    render(<GenerateScreen draws={draws} />);

    expect(
      screen.getByRole('checkbox', { name: 'Skip combinations that have already won' }),
    ).toBeChecked();
  });

  it('copies the numbers of a row separated by spaces', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    render(<GenerateScreen draws={draws} />);

    await pressGenerate(user);
    const numbers = ballsIn(rows()[0]);
    await user.click(screen.getByRole('button', { name: 'Copy set 1' }));

    expect(writeText).toHaveBeenCalledWith(numbers.join(' '));
    expect(screen.getByRole('status')).toHaveTextContent('Set 1 copied');
  });

  it('says so when copying fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    render(<GenerateScreen draws={draws} />);

    await pressGenerate(user);
    await user.click(screen.getByRole('button', { name: 'Copy set 1' }));

    expect(screen.getByRole('status')).toHaveTextContent("Couldn't copy set 1");
  });

  it('saves a pick, keeps it across a reload and removes it', async () => {
    const user = userEvent.setup();
    const first = render(<GenerateScreen draws={draws} />);

    await pressGenerate(user);
    const numbers = ballsIn(rows()[0]);
    await user.click(screen.getByRole('button', { name: 'Save set 1' }));
    expect(screen.getByRole('button', { name: 'Save set 1' })).toBeDisabled();

    first.unmount();
    render(<GenerateScreen draws={draws} />);
    const saved = within(screen.getByRole('list', { name: 'Saved picks' })).getAllByRole(
      'listitem',
    );
    expect(saved).toHaveLength(1);
    expect(ballsIn(saved[0])).toEqual(numbers);

    await user.click(screen.getByRole('button', { name: `Remove ${numbers.join(' ')}` }));
    expect(screen.queryByRole('list', { name: 'Saved picks' })).not.toBeInTheDocument();
  });

  it('loads normally when the saved picks are corrupt', () => {
    localStorage.setItem('sgtoto.saved.v1', '{not json');

    render(<GenerateScreen draws={draws} />);

    expect(screen.getByRole('button', { name: 'Generate' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Saved picks' })).not.toBeInTheDocument();
  });
});
