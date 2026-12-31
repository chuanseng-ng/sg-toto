// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/ui/app.css', 'utf8');
const [light, dark] = css.split('@media (prefers-color-scheme: dark)');

function colour(theme: string, name: string): string {
  return theme.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))![1];
}

/** WCAG relative luminance. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

describe('theme colours', () => {
  // The outline is all that shows the additional ball, which sits on --surface.
  it.each([
    ['light', light],
    ['dark', dark],
  ])('outlines balls at 3:1 or better in the %s theme', (_, theme) => {
    expect(contrast(colour(theme, 'ball-line'), colour(theme, 'surface'))).toBeGreaterThanOrEqual(3);
  });
});
