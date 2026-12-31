import type { Style } from '../core/generator';
import type { Window } from '../core/stats';

export const WINDOWS: { value: Window; label: string }[] = [
  { value: 'all', label: 'All results' },
  { value: 100, label: 'Last 100' },
  { value: 50, label: 'Last 50' },
];

export const STYLE_LABEL: Record<Style, string> = {
  random: 'Random',
  frequent: 'Frequent',
  notSeenRecently: 'Not seen recently',
  balanced: 'Balanced',
};

export const STYLE_EXPLANATION: Record<Style, string> = {
  random: "Numbers picked evenly at random. Past results aren't used.",
  frequent: 'Numbers drawn more often in past results are picked more often.',
  notSeenRecently: "Numbers that haven't come up for a while are picked more often.",
  balanced: 'A random pick with a typical mix of odd/even, low/high and total.',
};
