import { useEffect, useState } from 'react';
import type { DrawFile } from '../core/types';
import { parseDrawFile } from '../core/validate';

export type DrawsState =
  | { status: 'loading' }
  | { status: 'ready'; file: DrawFile }
  | { status: 'error'; message: string };

const CACHE_NAME = 'draws-data';
/** An app that is resumed after this long looks for new results. */
const REFRESH_AFTER_MS = 60 * 60 * 1000;
/** A download slower than this gives way to the kept copy. */
const TIMEOUT_MS = 8000;

function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

/** Keeps a copy so the results are available offline after a single visit. */
async function remember(url: string, response: Response): Promise<void> {
  if (!('caches' in window)) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(url, response);
  } catch {
    // Offline copies are optional.
  }
}

async function download(url: string): Promise<DrawFile> {
  // The service worker leaves this file alone, so an answer here is the server's current one.
  const response = await fetch(url, { cache: 'no-cache', signal: timeoutSignal(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const copy = response.clone();
  const file = parseDrawFile(await response.json());
  void remember(url, copy);
  return file;
}

/** The kept copy, or null when there is none that can be used. */
async function recall(url: string): Promise<DrawFile | null> {
  if (!('caches' in window)) return null;
  try {
    const cache = await caches.open(CACHE_NAME);
    const response = await cache.match(url);
    return response ? parseDrawFile(await response.json()) : null;
  } catch {
    return null;
  }
}

type Loaded = { file: DrawFile; fromCache: boolean };

async function load(url: string): Promise<Loaded> {
  try {
    return { file: await download(url), fromCache: false };
  } catch (error) {
    const file = await recall(url);
    if (!file) throw error;
    return { file, fromCache: true };
  }
}

export function useDraws(): DrawsState {
  const [state, setState] = useState<DrawsState>({ status: 'loading' });

  useEffect(() => {
    const url = `${import.meta.env.BASE_URL}data/draws.json`;
    let active = true;
    let loading = false;
    let loadedAt = 0;

    function refresh() {
      loading = true;
      load(url)
        .then(
          ({ file, fromCache }) => {
            if (!active) return;
            if (!fromCache) loadedAt = Date.now();
            // A kept copy is never newer than what is already shown.
            setState((shown) =>
              fromCache && shown.status === 'ready' ? shown : { status: 'ready', file },
            );
          },
          (error: unknown) => {
            if (!active) return;
            const message = error instanceof Error ? error.message : String(error);
            setState((shown) =>
              shown.status === 'ready' ? shown : { status: 'error', message },
            );
          },
        )
        .finally(() => {
          loading = false;
        });
    }

    // An installed app can stay open for days without being started again.
    function onVisibilityChange() {
      if (document.visibilityState !== 'visible' || loading) return;
      if (Date.now() - loadedAt > REFRESH_AFTER_MS) refresh();
    }

    refresh();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return state;
}
