import { useEffect, useState } from 'react';
import type { DrawFile } from '../core/types';
import { parseDrawFile } from '../core/validate';

export type DrawsState =
  | { status: 'loading' }
  | { status: 'ready'; file: DrawFile }
  | { status: 'error'; message: string };

const CACHE_NAME = 'draws-data';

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

async function load(url: string): Promise<DrawFile> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const copy = response.clone();
  const file = parseDrawFile(await response.json());
  void remember(url, copy);
  return file;
}

export function useDraws(): DrawsState {
  const [state, setState] = useState<DrawsState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    load(`${import.meta.env.BASE_URL}data/draws.json`).then(
      (file) => {
        if (active) setState({ status: 'ready', file });
      },
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        if (active) setState({ status: 'error', message });
      },
    );
    return () => {
      active = false;
    };
  }, []);

  return state;
}
