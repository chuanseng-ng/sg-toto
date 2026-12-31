import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DrawFile } from '../core/types';
import { App } from './App';
import { resetSavedForTests } from './storage';

const FOOTER =
  "TOTO draws are random. Past results don't change your odds. For fun only — play responsibly. Not affiliated with Singapore Pools.";
const UNAVAILABLE = "Past results couldn't be loaded. Random picks still work.";
const FORBIDDEN = /lucky|predict|best odds|overdue|\bdue\b|\bhot\b|\bcold\b/i;

// Vitest serves from "/"; the production build uses the Vite base.
const DRAWS_URL = `${import.meta.env.BASE_URL}data/draws.json`;

const file: DrawFile = {
  updatedAt: '2026-12-28T12:00:00.000Z',
  firstDraw: 2995,
  draws: [{ draw: 4247, date: '2026-12-28', numbers: [3, 17, 20, 24, 26, 29], additional: 32 }],
};

function respondWith(body: unknown, status = 200) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function expectUnavailable() {
  const user = userEvent.setup();

  expect(await screen.findByText(UNAVAILABLE)).toBeInTheDocument();
  expect(screen.getByText(FOOTER)).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Frequent' })).toBeDisabled();

  await user.click(screen.getByRole('button', { name: 'Generate', current: false }));

  const list = screen.getByRole('list', { name: 'Your numbers' });
  expect(list.querySelectorAll('.ball')).toHaveLength(6);
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    resetSavedForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the app heading and footer note', () => {
    respondWith(file);

    render(<App />);

    expect(screen.getByRole('heading', { name: 'SG TOTO Picker' })).toBeInTheDocument();
    expect(screen.getByText(FOOTER)).toBeInTheDocument();
  });

  it('still works when the results file cannot be fetched', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    render(<App />);

    await expectUnavailable();
  });

  it('treats a missing results file as unavailable', async () => {
    respondWith(file, 404);

    render(<App />);

    await expectUnavailable();
  });

  it('treats an invalid results file as unavailable', async () => {
    respondWith({ draws: 'no' });

    render(<App />);

    await expectUnavailable();
  });

  it('treats a results file with no draws as unavailable', async () => {
    respondWith({ ...file, draws: [] });

    render(<App />);

    await expectUnavailable();
  });

  it('shows the latest draw in the data', async () => {
    const fetchMock = respondWith(file);

    render(<App />);

    expect(
      await screen.findByText('Results up to draw 4247, 28 Dec 2026'),
    ).toBeInTheDocument();
    // Revalidates with the server rather than trusting the browser's own cache.
    expect(fetchMock).toHaveBeenCalledWith(
      DRAWS_URL,
      expect.objectContaining({ cache: 'no-cache', signal: expect.any(AbortSignal) }),
    );
    expect(screen.getByRole('radio', { name: 'Frequent' })).toBeEnabled();
  });

  it('stores the loaded results in the data cache', async () => {
    respondWith(file);
    const put = vi.fn<(url: string, response: Response) => Promise<void>>(async () => {});
    const open = vi.fn(async () => ({ put }));
    vi.stubGlobal('caches', { open });

    render(<App />);

    await vi.waitFor(() => expect(put).toHaveBeenCalled());
    expect(open).toHaveBeenCalledWith('draws-data');
    const [url, response] = put.mock.calls[0];
    expect(url).toBe(DRAWS_URL);
    expect(await response.json()).toEqual(file);
  });

  it('announces the data line', async () => {
    respondWith(file);

    render(<App />);

    const line = await screen.findByText('Results up to draw 4247, 28 Dec 2026');
    expect(line).toHaveAttribute('role', 'status');
  });

  it('does not cache a results file that fails validation', async () => {
    respondWith({ draws: 'no' });
    const put = vi.fn(async () => {});
    const match = vi.fn(async () => undefined);
    const open = vi.fn(async () => ({ put, match }));
    vi.stubGlobal('caches', { open });

    render(<App />);

    expect(await screen.findByText(UNAVAILABLE)).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();
  });

  it('loads the results where there is no cache storage', async () => {
    expect('caches' in window).toBe(false);
    respondWith(file);

    render(<App />);

    expect(
      await screen.findByText('Results up to draw 4247, 28 Dec 2026'),
    ).toBeInTheDocument();
  });

  function cacheHolding(body: unknown) {
    const match = vi.fn(async (url: string) =>
      body === undefined || url !== DRAWS_URL ? undefined : new Response(JSON.stringify(body)),
    );
    const put = vi.fn(async () => {});
    const open = vi.fn(async () => ({ match, put }));
    vi.stubGlobal('caches', { open });
    return { open, match, put };
  }

  const LATEST = 'Results up to draw 4247, 28 Dec 2026';

  it.each([
    ['is missing', () => respondWith(file, 404)],
    ['cannot be fetched', () => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))],
    ['is invalid', () => respondWith({ draws: 'no' })],
  ])('uses the cached copy when the results file %s', async (_, arrange) => {
    arrange();
    const cache = cacheHolding(file);

    render(<App />);

    expect(await screen.findByText(LATEST)).toBeInTheDocument();
    expect(cache.open).toHaveBeenCalledWith('draws-data');
    expect(cache.put).not.toHaveBeenCalled();
  });

  /** A server that never answers: only the abort signal ends the request. */
  function neverAnswers() {
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('gives up on a download after 8 seconds and shows the cached copy', async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    try {
      const fetchMock = neverAnswers();
      cacheHolding(file);
      render(<App />);
      expect(timeout).toHaveBeenCalledWith(8000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(LATEST)).not.toBeInTheDocument();

      await act(async () => controller.abort());

      expect(await screen.findByText(LATEST)).toBeInTheDocument();
    } finally {
      timeout.mockRestore();
    }
  });

  it('still times out where AbortSignal.timeout is unavailable', async () => {
    const original = AbortSignal.timeout;
    Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: undefined });
    vi.useFakeTimers();
    try {
      const fetchMock = neverAnswers();
      cacheHolding(file);
      render(<App />);
      const signal = fetchMock.mock.calls[0]?.[1]?.signal;

      await act(() => vi.advanceTimersByTimeAsync(7999));
      expect(signal?.aborted).toBe(false);
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(signal?.aborted).toBe(true);

      vi.useRealTimers();
      expect(await screen.findByText(LATEST)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: original });
    }
  });

  it.each([
    ['empty', undefined],
    ['invalid', { draws: 'no' }],
  ])('says the results are unavailable when the cache is %s', async (_, cached) => {
    respondWith(file, 404);
    cacheHolding(cached);

    render(<App />);

    await expectUnavailable();
  });

  describe('when the app is resumed', () => {
    const START = new Date('2026-12-29T00:00:00Z').getTime();
    const HOUR = 60 * 60 * 1000;
    const newer: DrawFile = {
      ...file,
      draws: [
        ...file.draws,
        { draw: 4248, date: '2026-12-31', numbers: [1, 2, 3, 4, 5, 6], additional: 7 },
      ],
    };
    const NEWER = 'Results up to draw 4248, 31 Dec 2026';

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(START);
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    async function resume(after: number, state: DocumentVisibilityState = 'visible') {
      vi.setSystemTime(START + after);
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }

    async function loaded() {
      const fetchMock = respondWith(file);
      render(<App />);
      await screen.findByText(LATEST);
      return fetchMock;
    }

    it('loads again after more than an hour, keeping the data meanwhile', async () => {
      await loaded();
      let answer!: (response: Response) => void;
      const slow = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)));
      vi.stubGlobal('fetch', slow);

      await resume(HOUR + 1);
      expect(slow).toHaveBeenCalledTimes(1);
      expect(screen.getByText(LATEST)).toBeInTheDocument();

      // Not twice while the first is still on its way.
      await resume(HOUR + 2);
      expect(slow).toHaveBeenCalledTimes(1);

      await act(async () => answer(new Response(JSON.stringify(newer))));
      expect(await screen.findByText(NEWER)).toBeInTheDocument();
    });

    it('does nothing within an hour, or when the app is hidden', async () => {
      await loaded();
      const again = respondWith(newer);

      await resume(HOUR);
      await resume(2 * HOUR, 'hidden');

      expect(again).not.toHaveBeenCalled();
      expect(screen.getByText(LATEST)).toBeInTheDocument();
    });

    it('keeps the current data when loading again fails', async () => {
      await loaded();
      const failing = vi.fn().mockRejectedValue(new TypeError('offline'));
      vi.stubGlobal('fetch', failing);
      // An older copy in the cache must not replace what is on screen.
      cacheHolding({ ...file, draws: [{ ...file.draws[0], draw: 4246 }] });

      await resume(2 * HOUR);

      expect(failing).toHaveBeenCalled();
      expect(screen.getByText(LATEST)).toBeInTheDocument();
    });

    it('tries again straight away after an offline start', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
      cacheHolding(file);
      render(<App />);
      await screen.findByText(LATEST);

      const again = respondWith(newer);
      await resume(1000);

      expect(again).toHaveBeenCalledTimes(1);
      expect(await screen.findByText(NEWER)).toBeInTheDocument();
    });

    it('tries again at the next resume after showing a cached copy', async () => {
      respondWith(file, 404);
      cacheHolding(file);
      render(<App />);
      await screen.findByText(LATEST);

      respondWith(newer);
      await resume(1000);

      expect(await screen.findByText(NEWER)).toBeInTheDocument();
    });
  });

  it('keeps the history search and the stats window across tabs', async () => {
    respondWith(file);
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(LATEST);
    const tabs = within(screen.getByRole('navigation'));

    await user.click(tabs.getByRole('button', { name: 'Stats' }));
    await user.selectOptions(screen.getByLabelText('Past results to use'), 'Last 50');
    await user.click(tabs.getByRole('button', { name: 'History' }));
    await user.type(screen.getByRole('searchbox'), '2025');
    await user.click(tabs.getByRole('button', { name: 'Stats' }));

    // The hidden screens are out of the accessibility tree and the tab order.
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'History' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generate', current: false })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Random' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('50');

    await user.click(tabs.getByRole('button', { name: 'History' }));
    expect(screen.getByRole('searchbox')).toHaveValue('2025');
    expect(screen.queryByRole('list', { name: 'Past draws' })?.children).toHaveLength(0);
  });

  it('switches tabs and keeps the generated numbers', async () => {
    respondWith(file);
    const user = userEvent.setup();
    render(<App />);
    const tabs = within(screen.getByRole('navigation'));

    await user.click(screen.getByRole('button', { name: 'Generate', current: false }));
    await user.click(tabs.getByRole('button', { name: 'Stats' }));

    expect(tabs.getByRole('button', { name: 'Stats' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name: 'Stats' })).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Your numbers' })).not.toBeInTheDocument();

    await user.click(tabs.getByRole('button', { name: 'Generate' }));
    expect(screen.getByRole('list', { name: 'Your numbers' })).toBeVisible();
  });

  it('never uses wording about chances on any tab', async () => {
    respondWith(file);
    const user = userEvent.setup();
    const { container } = render(<App />);
    await screen.findByText('Results up to draw 4247, 28 Dec 2026');
    const tabs = within(screen.getByRole('navigation'));
    const check = () => {
      expect(container.textContent).not.toMatch(FORBIDDEN);
      for (const el of container.querySelectorAll('[aria-label]')) {
        expect(el.getAttribute('aria-label')).not.toMatch(FORBIDDEN);
      }
    };

    for (const name of ['Frequent', 'Not seen recently', 'Balanced', 'Random']) {
      await user.click(screen.getByRole('radio', { name }));
      check();
    }
    await user.click(tabs.getByRole('button', { name: 'Stats' }));
    expect(screen.getByText('Based on 1 draw')).toBeInTheDocument();
    check();
    await user.click(screen.getByRole('radio', { name: 'Additional' }));
    await user.click(screen.getByRole('radio', { name: 'By count' }));
    check();

    await user.click(tabs.getByRole('button', { name: 'History' }));
    expect(screen.getByRole('list', { name: 'Past draws' })).toHaveTextContent('Draw 4247');
    check();
    await user.type(screen.getByRole('searchbox'), 'zzz');
    check();
  });
});
