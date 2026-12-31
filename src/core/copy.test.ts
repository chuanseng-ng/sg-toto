import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Words that suggest some numbers have a better chance than others.
const FORBIDDEN = /\b(lucky|predict\w*|best odds|overdue|due|hot|cold)\b/i;

const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.\w+$/.test(name) && !/\.test\.tsx?$/.test(name))
  .map((name) => join('src', name));
const files = [...sources, 'index.html', 'vite.config.ts', 'README.md'];

describe('wording', () => {
  it('looks at the app sources', () => {
    expect(files).toContain(join('src', 'ui', 'App.tsx'));
    expect(files).toContain(join('src', 'ui', 'app.css'));
  });

  it.each(files)('says nothing about chances in %s', (file) => {
    const found = readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, i) => (FORBIDDEN.test(line) ? [`${i + 1}: ${line.trim()}`] : []));
    expect(found).toEqual([]);
  });
});
