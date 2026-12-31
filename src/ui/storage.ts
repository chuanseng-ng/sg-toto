import type { Style } from '../core/generator';
import { MAX_NUMBER, MIN_NUMBER } from '../core/types';
import { STYLE_LABEL } from './labels';

export type SavedPick = { id: string; numbers: number[]; style: Style; savedAt: string };

const KEY = 'sgtoto.saved.v1';

function isSavedPick(value: unknown): value is SavedPick {
  if (typeof value !== 'object' || value === null) return false;
  const { id, numbers, style, savedAt } = value as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    typeof savedAt === 'string' &&
    typeof style === 'string' &&
    Object.hasOwn(STYLE_LABEL, style) &&
    Array.isArray(numbers) &&
    numbers.length >= 6 &&
    numbers.length <= 12 &&
    new Set(numbers).size === numbers.length &&
    numbers.every((n) => Number.isInteger(n) && n >= MIN_NUMBER && n <= MAX_NUMBER)
  );
}

// Storage can be unavailable or full (private browsing, blocked site data).
// Saved picks are a convenience, so every access fails quietly and the list is
// also held in memory, which keeps it complete for the rest of the visit.

let current: SavedPick[] | null = null;
let persisted = true;

// Another tab has saved: read storage again, unless this tab holds picks it never stored.
window.addEventListener('storage', (event) => {
  if (persisted && (event.key === KEY || event.key === null)) current = null;
});

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function write(picks: SavedPick[]): SavedPick[] {
  current = picks;
  try {
    localStorage.setItem(KEY, JSON.stringify(picks));
    persisted = true;
  } catch {
    persisted = false;
  }
  return picks;
}

function clear(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear if storage cannot be used.
  }
}

function stored(): SavedPick[] {
  const raw = read();
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every(isSavedPick)) return parsed;
  } catch {
    // Not JSON: fall through and reset.
  }
  clear();
  return [];
}

/** Newest first. */
export function loadSaved(): SavedPick[] {
  current ??= stored();
  return current;
}

/** Whether the last save or removal reached the browser's storage. */
export function wasPersisted(): boolean {
  return persisted;
}

/** Forgets the in-memory list, as a reload would. For tests only. */
export function resetSavedForTests(): void {
  current = null;
  persisted = true;
}

export function savePick(p: Omit<SavedPick, 'id' | 'savedAt'>): SavedPick[] {
  // Not crypto.randomUUID: it is missing on pages served over plain HTTP.
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return write([{ ...p, id, savedAt: new Date().toISOString() }, ...loadSaved()]);
}

export function removePick(id: string): SavedPick[] {
  return write(loadSaved().filter((pick) => pick.id !== id));
}
