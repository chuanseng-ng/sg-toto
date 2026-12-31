import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { FIRST_49_DRAW, type Draw } from '../src/core/types';
import { parseDrawFile, validateHistory } from '../src/core/validate';
import {
  DRAW_LIST_URL,
  makeFetcher,
  singleDrawUrl,
  TOP_DRAWS_URL,
  type Fetcher,
} from './fetch';
import {
  checkFreshness,
  fetchDraw,
  isEntryPoint,
  runUpdate,
  todayInSingapore,
  writeDrawFile,
} from './update';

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
      // The real page always has options and includes the latest draw.
      const entries =
        list.length > 0
          ? list
          : [
              { draw: 1, cancelled: false },
              { draw: newestFirst[0].draw, cancelled: false },
            ];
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
    [
      'absent from the draw list',
      [
        { draw: N, cancelled: false },
        { draw: N - 20, cancelled: false },
      ],
    ],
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

const quiet = () => ({
  log: vi.spyOn(console, 'log').mockImplementation(() => {}),
  warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
});

/** The site with its draw list page failing; `failures` limits how often it does. */
function withListOutage(fetcher: Fetcher, failures = Infinity) {
  const counts = { list: 0 };
  const broken: Fetcher = async (url) => {
    if (url === DRAW_LIST_URL) {
      counts.list += 1;
      if (counts.list <= failures) throw new Error('draw list down');
    }
    return fetcher(url);
  };
  return { fetcher: broken, counts };
}

const stored = () => range(FIRST_49_DRAW, N - 10);
const update = (fetcher: Fetcher, existing = stored()) =>
  runUpdate(existing, fetcher, { backfill: false });

describe('runUpdate without a draw list', () => {
  it('succeeds when every page is fine, trying the list only once', async () => {
    const mocks = quiet();
    const site = withListOutage(fakeSite(range(FIRST_49_DRAW, N)).fetcher);
    expect(await update(site.fetcher)).toEqual(range(FIRST_49_DRAW, N));
    expect(site.counts.list).toBe(1);
    mocks.log.mockRestore();
    mocks.warn.mockRestore();
  });

  it('throws when a page shows the wrong draw', async () => {
    const mocks = quiet();
    const site = withListOutage(
      fakeSite(without(range(FIRST_49_DRAW, N), N - 8)).fetcher,
    );
    await expect(update(site.fetcher)).rejects.toThrow('draw list down');
    expect(site.counts.list).toBe(2);
    mocks.log.mockRestore();
    mocks.warn.mockRestore();
  });

  it('loads the list again before accepting a gap', async () => {
    const mocks = quiet();
    const site = withListOutage(
      fakeSite(without(range(FIRST_49_DRAW, N), N - 8)).fetcher,
      1,
    );
    expect(await update(site.fetcher)).toEqual(without(range(FIRST_49_DRAW, N), N - 8));
    mocks.log.mockRestore();
    mocks.warn.mockRestore();
  });
});

describe('runUpdate gap rule', () => {
  it('throws for a draw newer than the draw list', async () => {
    const site = fakeSite(without(range(FIRST_49_DRAW, N), N - 8), [
      { draw: N - 9, cancelled: false },
      { draw: N - 20, cancelled: false },
    ]);
    await expect(update(site.fetcher)).rejects.toThrow(`Draw ${N - 8}`);
  });

  /** The site serving `html` as the page for draw N - 8. */
  function withPage(html: string, list: ListEntry[] = []): Fetcher {
    const site = fakeSite(range(FIRST_49_DRAW, N), list);
    return async (url) => (url === singleDrawUrl(N - 8) ? html : site.fetcher(url));
  }
  const blankPage = renderPage([makeDraw(N - 8)]).replace(
    /(<td class='(?:win\d|additional)'>)\d+/g,
    '$1',
  );

  it('accepts a gap for a blank page of an unlisted draw', async () => {
    const mocks = quiet();
    expect(await update(withPage(blankPage))).toEqual(
      without(range(FIRST_49_DRAW, N), N - 8),
    );
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining(`Draw ${N - 8}`));
    mocks.log.mockRestore();
    mocks.warn.mockRestore();
  });

  it('throws for a blank page of a listed draw', async () => {
    const fetcher = withPage(blankPage, [
      { draw: N, cancelled: false },
      { draw: N - 8, cancelled: false },
    ]);
    await expect(update(fetcher)).rejects.toThrow(`Draw ${N - 8} is in the draw list`);
  });

  it('does not treat an unreadable page as a gap', async () => {
    const garbled = renderPage([makeDraw(N - 8)]).replace(
      /(<td class='win1'>)\d+/,
      '$1??',
    );
    await expect(update(withPage(garbled))).rejects.toThrow('unrecognised number');
  });
});

describe('runUpdate dates', () => {
  const run = (today: string) =>
    runUpdate(range(FIRST_49_DRAW, N - 2), fakeSite(range(FIRST_49_DRAW, N)).fetcher, {
      backfill: false,
      today,
    });

  it('rejects a new draw dated after today', async () => {
    await expect(run(makeDraw(N - 1).date)).rejects.toThrow(`Draw ${N} is dated`);
  });

  it('accepts a new draw dated today', async () => {
    expect(await run(makeDraw(N).date)).toEqual(range(FIRST_49_DRAW, N));
  });

  it('uses the Singapore date by default', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(`${makeDraw(N - 1).date}T15:59:00Z`));
      const site = fakeSite(range(FIRST_49_DRAW, N));
      await expect(update(site.fetcher, range(FIRST_49_DRAW, N - 2))).rejects.toThrow(
        'is dated',
      );
      vi.setSystemTime(new Date(`${makeDraw(N - 1).date}T16:00:00Z`));
      expect(await update(site.fetcher, range(FIRST_49_DRAW, N - 2))).toEqual(
        range(FIRST_49_DRAW, N),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('runUpdate top draws page', () => {
  it('warns and keeps the data when the site is behind', async () => {
    const mocks = quiet();
    const existing = range(FIRST_49_DRAW, N);
    const site = fakeSite(range(FIRST_49_DRAW, N - 2));
    expect(await update(site.fetcher, existing)).toEqual(existing);
    expect(mocks.warn).toHaveBeenCalledWith(expect.stringContaining(String(N - 2)));
    mocks.log.mockRestore();
    mocks.warn.mockRestore();
  });

  it('throws on two different copies of a draw', async () => {
    const page = renderPage([makeDraw(N), { ...makeDraw(N), additional: 49 }]);
    await expect(update(async () => page, range(FIRST_49_DRAW, N - 1))).rejects.toThrow(
      `draw ${N}`,
    );
  });

  it('tolerates an identical repeat of a draw', async () => {
    const page = renderPage([makeDraw(N), makeDraw(N)]);
    expect(await update(async () => page, range(FIRST_49_DRAW, N - 1))).toEqual(
      range(FIRST_49_DRAW, N),
    );
  });
});

describe('todayInSingapore', () => {
  it('changes date at 16:00 UTC', () => {
    expect(todayInSingapore(new Date('2026-12-31T15:59:00Z'))).toBe('2026-12-31');
    expect(todayInSingapore(new Date('2026-12-31T16:00:00Z'))).toBe('2027-01-01');
  });
});

describe('writeDrawFile', () => {
  const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sg-toto-'));
  const now = new Date('2026-12-31T00:00:00Z');

  it('writes a readable draw file and leaves no temp file', () => {
    const dir = tempDir();
    const file = path.join(dir, 'draws.json');
    writeDrawFile(file, range(N - 2, N), now);
    const written = parseDrawFile(JSON.parse(fs.readFileSync(file, 'utf8')));
    expect(written).toEqual({
      updatedAt: now.toISOString(),
      firstDraw: FIRST_49_DRAW,
      draws: range(N - 2, N),
    });
    expect(fs.readdirSync(dir)).toEqual(['draws.json']);
    fs.rmSync(dir, { recursive: true });
  });

  it('throws without writing an invalid history', () => {
    const dir = tempDir();
    const draws = [makeDraw(N), makeDraw(N - 1)];
    expect(() => writeDrawFile(path.join(dir, 'draws.json'), draws, now)).toThrow(
      'does not come after',
    );
    expect(fs.readdirSync(dir)).toEqual([]);
    fs.rmSync(dir, { recursive: true });
  });
});

describe('isEntryPoint', () => {
  it('recognises the script when run through a symlink', () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sg-toto-')));
    const script = path.join(dir, 'script.ts');
    const link = path.join(dir, 'link.ts');
    fs.writeFileSync(script, '');
    fs.symlinkSync(script, link);
    const url = pathToFileURL(script).href;
    expect(isEntryPoint(link, url)).toBe(true);
    expect(isEntryPoint(script, url)).toBe(true);
    expect(isEntryPoint(path.join(dir, 'other.ts'), url)).toBe(false);
    expect(isEntryPoint(undefined, url)).toBe(false);
    fs.rmSync(dir, { recursive: true });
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

  it('accepts a newest draw dated today', () => {
    expect(checkFreshness(draws, '2026-12-28')).toBeNull();
  });

  it('reports a newest draw dated after today', () => {
    expect(checkFreshness(draws, '2026-12-27')).toContain('after 2026-12-27');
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
