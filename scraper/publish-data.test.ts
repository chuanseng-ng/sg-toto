import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SCRIPT = path.resolve('scripts/publish-data.sh');
// Nothing from the machine's own git settings, such as commit signing.
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };

describe('scripts/publish-data.sh', () => {
  it('publishes new results, and succeeds without a commit when there are none', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-toto-publish-'));
    const origin = path.join(root, 'origin.git');
    const checkout = path.join(root, 'checkout');
    const run = (command: string, args: string[], cwd = checkout) =>
      execFileSync(command, args, { cwd, env, encoding: 'utf8', stdio: 'pipe' });
    const publish = () => run('bash', [SCRIPT]);
    const published = () => run('git', ['rev-list', '--count', 'data'], origin).trim();

    run('git', ['init', '--bare', origin], root);
    run('git', ['init', checkout], root);
    run('git', ['remote', 'add', 'origin', origin]);
    fs.mkdirSync(path.join(checkout, 'public/data'), { recursive: true });
    fs.writeFileSync(
      path.join(checkout, 'public/data/draws.json'),
      JSON.stringify({ draws: [{ draw: 4247 }] }),
    );

    publish();
    expect(published()).toBe('1');
    expect(publish()).toContain('Nothing to publish');
    expect(published()).toBe('1');

    fs.rmSync(root, { recursive: true });
  });
});
