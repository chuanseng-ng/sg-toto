// Copies the newest results (branch `data`, file draws.json) over the seed copy
// in public/data/, unless they are missing, invalid or older than the seed.
// Shared by the deploy and update workflows. Run with: npx tsx scripts/overlay-data.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import console from 'node:console';
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { parseDrawFile } from '../src/core/validate.ts';

const DATA_FILE = 'public/data/draws.json';
const REF = 'refs/remotes/origin/data';

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/** False only when origin has no data branch; any other failure stops the job. */
function dataBranchExists() {
  const { status, stderr } = spawnSync(
    'git',
    ['ls-remote', '--exit-code', '--heads', 'origin', 'refs/heads/data'],
    { encoding: 'utf8' },
  );
  if (status === 0) return true;
  if (status === 2) return false;
  throw new Error(`Could not ask origin for the data branch: ${stderr}`);
}

function keepSeed(reason, seedLast) {
  console.log(`Using the seed results (up to draw ${seedLast}): ${reason}.`);
}

function overlay() {
  const seedLast = parseDrawFile(JSON.parse(readFileSync(DATA_FILE, 'utf8'))).draws.at(-1).draw;
  if (!dataBranchExists()) return keepSeed('there is no data branch yet', seedLast);

  git('fetch', '--no-tags', '--depth=1', 'origin', `+refs/heads/data:${REF}`);
  let text;
  let last;
  try {
    text = git('show', `${REF}:draws.json`);
    last = parseDrawFile(JSON.parse(text)).draws.at(-1).draw;
  } catch (error) {
    console.log('::warning::The data branch has no usable draws.json.');
    return keepSeed(error.message.split('\n')[0], seedLast);
  }
  if (last < seedLast) return keepSeed(`the data branch stops at draw ${last}`, seedLast);

  writeFileSync(DATA_FILE, text);
  console.log(`Using the data branch results (up to draw ${last}).`);
}

try {
  overlay();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
