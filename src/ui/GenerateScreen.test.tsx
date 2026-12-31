import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generate, GenerationError, type Options, type Style } from '../core/generator';
import type { Draw } from '../core/types';
import { GenerateScreen } from './GenerateScreen';
import { STYLE_EXPLANATION, STYLE_LABEL } from './labels';
import { resetSavedForTests } from './storage';

// The real generator, wrapped so the tests can see what the screen asks it for.
vi.mock('../core/generator', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../core/generator')>();
  return { ...actual, generate: vi.fn(actual.generate) };
});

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
    resetSavedForTests();
    vi.mocked(generate).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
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
    resetSavedForTests(); // as after a reload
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

  describe('asks the generator for what is on screen', () => {
    function lastCall(): { style: Style; options: Options } {
      const [style, options] = vi.mocked(generate).mock.lastCall!;
      return { style, options };
    }

    async function setup() {
      const user = userEvent.setup();
      render(<GenerateScreen draws={draws} />);
      return user;
    }

    it('starts from the defaults', async () => {
      const user = await setup();

      await pressGenerate(user);

      expect(lastCall()).toEqual({
        style: 'random',
        options: {
          size: 6,
          sets: 1,
          avoidPastWinners: true,
          include: [],
          exclude: [],
          window: 'all',
        },
      });
    });

    it('passes the style and the window', async () => {
      const user = await setup();

      await user.click(screen.getByRole('radio', { name: 'Frequent' }));
      await user.selectOptions(screen.getByLabelText('Past results to use'), 'Last 50');
      await pressGenerate(user);

      expect(lastCall().style).toBe('frequent');
      expect(lastCall().options.window).toBe(50);
    });

    it('passes the skip toggle, entry size and number of sets', async () => {
      const user = await setup();

      await user.click(
        screen.getByRole('checkbox', { name: 'Skip combinations that have already won' }),
      );
      await user.selectOptions(screen.getByLabelText('Entry type'), 'System 9');
      await user.click(screen.getByRole('button', { name: 'More sets' }));
      await user.click(screen.getByRole('button', { name: 'More sets' }));
      await pressGenerate(user);

      expect(lastCall().options).toMatchObject({ avoidPastWinners: false, size: 9, sets: 3 });
    });

    it('passes locked and excluded numbers, and Clear all empties both', async () => {
      const user = await setup();

      await user.click(gridButton(7));
      await user.click(gridButton(9));
      await user.click(gridButton(9));
      await pressGenerate(user);
      expect(lastCall().options).toMatchObject({ include: [7], exclude: [9] });

      await user.click(screen.getByRole('button', { name: 'Clear all' }));
      await pressGenerate(user);
      expect(lastCall().options).toMatchObject({ include: [], exclude: [] });
    });

    it('replaces results with the error, and drops the error when an option changes', async () => {
      const user = await setup();
      await pressGenerate(user);
      vi.mocked(generate).mockImplementationOnce(() => {
        throw new GenerationError('No numbers this time.');
      });

      await pressGenerate(user);

      expect(screen.queryByRole('list', { name: 'Your numbers' })).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('No numbers this time.');
      expect(screen.getByRole('status')).toHaveTextContent(/^$/);

      await user.click(screen.getByRole('button', { name: 'More sets' }));

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('brings the alert into view each time Generate fails', async () => {
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element, arg) {
      expect(arg).toEqual({ block: 'nearest' });
      scrolled.push(this);
    };
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    for (const n of [1, 2, 3, 4, 5, 6, 7]) await user.click(gridButton(n));

    await pressGenerate(user);
    expect(scrolled).toEqual([screen.getByRole('alert')]);

    await pressGenerate(user);
    expect(scrolled).toHaveLength(2);
  });

  it.each<[string, (user: User) => Promise<void>]>([
    ['style', (user) => user.click(screen.getByRole('radio', { name: 'Balanced' }))],
    ['entry type', (user) => user.selectOptions(screen.getByLabelText('Entry type'), 'System 7')],
    ['number of sets', (user) => user.click(screen.getByRole('button', { name: 'More sets' }))],
    [
      'window',
      (user) => user.selectOptions(screen.getByLabelText('Past results to use'), 'Last 50'),
    ],
    [
      'skip toggle',
      (user) =>
        user.click(
          screen.getByRole('checkbox', { name: 'Skip combinations that have already won' }),
        ),
    ],
    ['locked numbers', (user) => user.click(gridButton(7))],
  ])('clears the results, but not saved picks, on a change of %s', async (name, act_) => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    if (name === 'window') await user.click(screen.getByRole('radio', { name: 'Frequent' }));
    await pressGenerate(user);
    await user.click(screen.getByRole('button', { name: 'Save set 1' }));

    await act_(user);

    expect(screen.queryByRole('list', { name: 'Your numbers' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/^$/);
    expect(screen.getByRole('list', { name: 'Saved picks' })).toBeInTheDocument();
  });

  it('labels each row with its set, entry type and style', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    await user.click(screen.getByRole('button', { name: 'More sets' }));
    await pressGenerate(user);

    expect(rows()[0]).toHaveAccessibleName('Set 1 · Ordinary · Random');
    expect(rows()[1]).toHaveAccessibleName('Set 2 · Ordinary · Random');
    expect(within(rows()[0]).getByText('Set 1 · Ordinary · Random')).toBeVisible();

    await user.click(screen.getByRole('radio', { name: 'Not seen recently' }));
    await user.selectOptions(screen.getByLabelText('Entry type'), 'System 8');
    await pressGenerate(user);

    expect(rows()[0]).toHaveAccessibleName('Set 1 · System 8 · Not seen recently');
  });

  it('announces how many sets were generated, every time', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    const status = screen.getByRole('status');

    await pressGenerate(user);
    expect(status).toHaveTextContent('1 set generated');
    const first = status.firstChild;
    await pressGenerate(user);
    // A new node, so that screen readers hear the same words again.
    expect(status.firstChild).not.toBe(first);

    await user.click(screen.getByRole('button', { name: 'More sets' }));
    await pressGenerate(user);
    expect(status).toHaveTextContent('2 sets generated');
  });

  it.each([
    ['Copied', () => Promise.resolve()],
    ["Couldn't copy", () => Promise.reject(new Error('denied'))],
  ])('shows %s on the button for two seconds', async (text, writeText) => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText);
    render(<GenerateScreen draws={draws} />);
    await user.click(screen.getByRole('button', { name: 'More sets' }));
    await pressGenerate(user);
    const first = screen.getByRole('button', { name: 'Copy set 1' });
    vi.useFakeTimers();

    await act(async () => {
      fireEvent.click(first);
    });
    expect(first).toHaveTextContent(text);
    expect(screen.getByRole('button', { name: 'Copy set 2' })).toHaveTextContent(/^Copy$/);

    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(first).toHaveTextContent(text);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(first).toHaveTextContent(/^Copy$/);
  });

  it('keeps picks and says so when the browser is not storing data', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    await user.click(screen.getByRole('button', { name: 'More sets' }));
    await pressGenerate(user);

    await user.click(screen.getByRole('button', { name: 'Save set 1' }));
    await user.click(screen.getByRole('button', { name: 'Save set 2' }));

    const saved = within(screen.getByRole('list', { name: 'Saved picks' })).getAllByRole(
      'listitem',
    );
    expect(saved).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent(
      "Saved for this visit only — this browser isn't storing data.",
    );
  });

  it('repeats the not-stored warning by the saved picks heading', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    await pressGenerate(user);
    await user.click(screen.getByRole('button', { name: 'Save set 1' }));
    // Changing an option clears the announcement, but the warning stays.
    await user.click(screen.getByRole('button', { name: 'More sets' }));

    const heading = screen.getByRole('heading', { name: 'Saved picks' });
    expect(heading.previousElementSibling).toHaveTextContent(
      "Saved for this visit only — this browser isn't storing data.",
    );
  });

  it('shows the not-stored warning once, while still announcing it', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    await pressGenerate(user);
    await user.click(screen.getByRole('button', { name: 'Save set 1' }));

    const shown = screen
      .getAllByText(/isn't storing data/)
      .filter((el) => !el.closest('.visually-hidden'));
    expect(shown).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(/isn't storing data/);
  });

  it('has no warning by the saved picks when they are stored', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    await pressGenerate(user);
    await user.click(screen.getByRole('button', { name: 'Save set 1' }));

    expect(screen.queryByText(/isn't storing data/)).not.toBeInTheDocument();
  });

  it('marks its unstyled lists as lists', async () => {
    const user = userEvent.setup();
    render(<GenerateScreen draws={draws} />);
    await pressGenerate(user);
    await user.click(screen.getByRole('button', { name: 'Save set 1' }));

    for (const name of ['Your numbers', 'Saved picks']) {
      expect(screen.getByRole('list', { name })).toHaveAttribute('role', 'list');
    }
  });
});
