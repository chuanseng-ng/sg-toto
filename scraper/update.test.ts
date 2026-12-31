import { describe, expect, it, vi } from 'vitest';
import { FIRST_49_DRAW, type Draw } from '../src/core/types';
import { validateHistory } from '../src/core/validate';
import {
  DRAW_LIST_URL,
  makeFetcher,
  singleDrawUrl,
  TOP_DRAWS_URL,
  type Fetcher,
} from './fetch';
import { checkFreshness, fetchDraw, runUpdate } from './update';

const N = 3100;

function makeDraw(n: number): Draw {
  // Twice a week is not needed here; one day per draw keeps dates increasing.
  const date = new Date(Date.UTC(2014, 9, 9) + (n - FIRST_49_DRAW) * 86_400_000);
  const first = (n % 40) + 1;
  return {
    draw: n,
    date: date.toISOString().slice(0, 10),
    numbers: [0, 1, 2, 3, 4, 5].map((i) => first + i),
    additional: first + 6,
  };
}

function range(from: number, to: number): Draw[] {
  return Array.from({ length: to - from + 1 }, (_, i) => makeDraw(from + i));
}

function renderPage(draws: Draw[]): string {
  return draws
    .map((d) => {
      const date = new Date(`${d.date}T00:00:00Z`).toUTCString().slice(0, 16);
      const wins = d.numbers.map((n, i) => `<td class='win${i + 1}'>${n}</td>`).join('');
      return `<div class='tables-wrap'>
        <table><tr><th class='drawDate'>${date}</th><th class='drawNumber'>Draw No. ${d.draw}</th></tr></table>
        <table><tr>${wins}</tr></table>
        <table><tr><td class='additional'>${d.additional}</td></tr></table>
      </div>`;
    })
    .join('');
}

type ListEntry = { draw: number; cancelled: boolean };

function fakeSite(draws: Draw[], list: ListEntry[] = []) {
  const site = new Map(draws.map((d) => [d.draw, d]));
  const newestFirst = [...draws].sort((a, b) => b.draw - a.draw);
  const singles: number[] = [];
  const counts = { list: 0 };
  const fetcher: Fetcher = async (url) => {
    if (url === TOP_DRAWS_URL) return renderPage(newestFirst.slice(0, 6));
    if (url === DRAW_LIST_URL) {
      counts.list += 1;
      // The real page always has options, even when none concern the test.
      const entries = list.length > 0 ? list : [{ draw: 1, cancelled: false }];
      return entries
        .map(
          (e) =>
            `<option value='${e.draw}' isCancelled='${e.cancelled ? 'True' : ''}'>x</option>`,
        )
        .join('');
    }
    const sppl = new URL(url).searchParams.get('sppl') ?? '';
    const n = Number(Buffer.from(sppl, 'base64').toString().replace('DrawNumber=', ''));
    singles.push(n);
    // The real site serves the latest draw for a number it does not have.
    return renderPage([site.get(n) ?? newestFirst[0]]);
  };
  return { fetcher, singles, counts };
}

const without = (draws: Draw[], n: number) => draws.filter((d) => d.draw !== n);

describe('singleDrawUrl', () => {
  it('encodes the draw number as the site expects', () => {
    expect(singleDrawUrl(4247).endsWith('sppl=RHJhd051bWJlcj00MjQ3')).toBe(true);
  });
});

describe('fetchDraw', () => {
  it('returns the requested draw', async () => {
    const { fetcher } = fakeSite(range(N - 9, N));
    expect(await fetchDraw(N - 8, fetcher)).toEqual(makeDraw(N - 8));
  });

  it('returns null when the page shows a different draw', async () => {
    const { fetcher } = fakeSite(range(N - 9, N));
    expect(await fetchDraw(N + 5, fetcher)).toBeNull();
  });
});

describe('runUpdate', () => {
  it('appends new draws from the top draws page without single fetches', async () => {
    const site = fakeSite(range(FIRST_49_DRAW, N));
    const result = await runUpdate(range(FIRST_49_DRAW, N - 2), site.fetcher, {
      backfill: false,
    });
    expect(result).toEqual(range(FIRST_49_DRAW, N));
    expect(site.singles).toEqual([]);
  });

  it('fetches draws the top draws page does not cover', async () => {
    const site = fakeSite(range(FIRST_49_DRAW, N));
    const result = await runUpdate(range(FIRST_49_DRAW, N - 10), site.fetcher, {
      backfill: false,
    });
    expect(result).toEqual(range(FIRST_49_DRAW, N));
    expect(site.singles).toEqual([N - 9, N - 8, N - 7, N - 6]);
  });

  it.each([
    ['absent from the draw list', [{ draw: N, cancelled: false }]],
    [
      'older than the draw list',
      [
        { draw: N, cancelled: false },
        { draw: N - 2, cancelled: false },
      ],
    ],
  ])('accepts a gap for a wrong-draw page when the draw is %s', async (_, list) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const site = fakeSite(without(range(FIRST_49_DRAW, N), N - 8), list);
    const result = await runUpdate(range(FIRST_49_DRAW, N - 10), site.fetcher, {
      backfill: false,
    });
    expect(result).toEqual(without(range(FIRST_49_DRAW, N), N - 8));
    expect(validateHistory(result)).toEqual([]);
    expect(site.singles.filter((n) => n === N - 8)).toHaveLength(2);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(String(N - 8)));
    log.mockRestore();
  });

  it('skips a cancelled draw without fetching it', async () => {
    const site = fakeSite(without(range(FIRST_49_DRAW, N), N - 8), [
      { draw: N - 8, cancelled: true },
    ]);
    const result = await runUpdate(range(FIRST_49_DRAW, N - 10), site.fetcher, {
      backfill: false,
    });
    expect(result).toEqual(without(range(FIRST_49_DRAW, N), N - 8));
    expect(site.singles).not.toContain(N - 8);
  });

  it('loads the draw list at most once', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const draws = without(without(range(FIRST_49_DRAW, N), N - 8), N - 7);
    const site = fakeSite(draws);
    await runUpdate(range(FIRST_49_DRAW, N - 10), site.fetcher, { backfill: false });
    expect(site.counts.list).toBe(1);
    log.mockRestore();
  });

  it('throws when the draw list has a draw but its page shows another', async () => {
    const site = fakeSite(without(range(FIRST_49_DRAW, N), N - 8), [
      { draw: N - 8, cancelled: false },
    ]);
    await expect(
      runUpdate(range(FIRST_49_DRAW, N - 10), site.fetcher, { backfill: false }),
    ).rejects.toThrow(String(N - 8));
  });

  it('keeps a draw that only the refetch returns', async () => {
    const site = fakeSite(range(FIRST_49_DRAW, N), [{ draw: N - 8, cancelled: false }]);
    let failed = false;
    const flaky: Fetcher = async (url) => {
      if (!failed && url === singleDrawUrl(N - 8)) {
        failed = true;
        return site.fetcher(singleDrawUrl(N + 1));
      }
      return site.fetcher(url);
    };
    const result = await runUpdate(range(FIRST_49_DRAW, N - 10), flaky, {
      backfill: false,
    });
    expect(result).toEqual(range(FIRST_49_DRAW, N));
  });

  it('resumes a backfill from the last progress value without a gap', async () => {
    const site = fakeSite(range(FIRST_49_DRAW, N));
    let saved: Draw[] = [];
    const failing: Fetcher = async (url) => {
      if (url === singleDrawUrl(FIRST_49_DRAW + 70)) throw new Error('network down');
      return site.fetcher(url);
    };
    await expect(
      runUpdate([], failing, {
        backfill: true,
        onProgress: (draws) => {
          saved = draws;
        },
      }),
    ).rejects.toThrow('network down');
    expect(saved).toEqual(range(FIRST_49_DRAW, FIRST_49_DRAW + 49));

    const result = await runUpdate(saved, site.fetcher, { backfill: true });
    expect(result).toEqual(range(FIRST_49_DRAW, N));
  });

  it('returns the existing draws when already up to date', async () => {
    const existing = range(FIRST_49_DRAW, N);
    const { fetcher } = fakeSite(existing);
    expect(await runUpdate(existing, fetcher, { backfill: false })).toEqual(existing);
  });

  it('refuses to start from nothing unless backfilling', async () => {
    const { fetcher } = fakeSite(range(FIRST_49_DRAW, N));
    await expect(runUpdate([], fetcher, { backfill: false })).rejects.toThrow(
      '--backfill',
    );
  });

  it('throws when the top draws page has no draws', async () => {
    await expect(
      runUpdate(range(FIRST_49_DRAW, N), async () => '<html></html>', {
        backfill: false,
      }),
    ).rejects.toThrow('No draws found');
  });

  it('throws rather than altering a stored draw', async () => {
    const existing = range(FIRST_49_DRAW, N);
    const changed = { ...makeDraw(N), additional: 49 };
    const { fetcher } = fakeSite([...without(existing, N), changed]);
    await expect(runUpdate(existing, fetcher, { backfill: false })).rejects.toThrow(
      `draw ${N}: altered`,
    );
  });

  it('throws when the result is not a valid history', async () => {
    const early = { ...makeDraw(N), date: '2000-01-01' };
    const { fetcher } = fakeSite([...range(N - 6, N - 1), early]);
    await expect(
      runUpdate(range(FIRST_49_DRAW, N - 1), fetcher, { backfill: false }),
    ).rejects.toThrow('dated before');
  });
});

describe('checkFreshness', () => {
  const draws = [{ ...makeDraw(N), date: '2026-12-28' }];

  it('accepts a recent newest draw', () => {
    expect(checkFreshness(draws, '2026-12-31')).toBeNull();
    expect(checkFreshness(draws, '2027-01-03')).toBeNull();
  });

  it('reports a stale newest draw', () => {
    expect(checkFreshness(draws, '2027-01-04')).toContain('2026-12-28');
  });

  it('reports an empty history', () => {
    expect(checkFreshness([], '2026-12-31')).not.toBeNull();
  });
});

describe('makeFetcher', () => {
  it('sends a browser-like User-Agent and returns the body', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('page'));
    const fetcher = makeFetcher({ delayMs: 0, fetchImpl });
    expect(await fetcher('https://example.test/')).toBe('page');
    const headers = new Headers(fetchImpl.mock.calls[0][1]?.headers);
    expect(headers.get('user-agent')).toMatch(/^Mozilla\/5\.0/);
  });

  it('retries a failed request', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('reset'))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response('page'));
    const fetcher = makeFetcher({ delayMs: 0, fetchImpl });
    expect(await fetcher('https://example.test/')).toBe('page');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('throws on a non-2xx status after three retries', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('', { status: 404 }));
    const fetcher = makeFetcher({ delayMs: 0, fetchImpl });
    await expect(fetcher('https://example.test/')).rejects.toThrow('404');
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('spaces successive requests', async () => {
    const starts: number[] = [];
    const fetchImpl: typeof fetch = async () => {
      starts.push(Date.now());
      return new Response('page');
    };
    vi.useFakeTimers();
    try {
      const fetcher = makeFetcher({ fetchImpl });
      const done = fetcher('https://example.test/a').then(() =>
        fetcher('https://example.test/b'),
      );
      await vi.runAllTimersAsync();
      await done;
      expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(1000);
    } finally {
      vi.useRealTimers();
    }
  });
});
