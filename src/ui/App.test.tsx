import { render, screen, within } from '@testing-library/react';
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
    expect(fetchMock).toHaveBeenCalledWith(DRAWS_URL);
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
    const open = vi.fn(async () => ({ put }));
    vi.stubGlobal('caches', { open });

    render(<App />);

    expect(await screen.findByText(UNAVAILABLE)).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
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
