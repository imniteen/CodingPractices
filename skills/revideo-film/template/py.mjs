// Runs a Python script with whichever Python 3 this system has: python3 on
// macOS and Linux, python or the py launcher on Windows (where python3 may be
// the Microsoft Store stub). Usage: node py.mjs mix.py [args...]
import { spawnSync } from 'node:child_process';

const candidates = [['python3'], ['python'], ['py', '-3']];
for (const [cmd, ...pre] of candidates) {
  const probe = spawnSync(cmd, [...pre, '-c', 'import sys; sys.exit(sys.version_info < (3, 8))'], { stdio: 'ignore' });
  if (probe.status !== 0) continue;
  const run = spawnSync(cmd, [...pre, ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exit(run.status ?? 1);
}
console.error('No Python 3 found on PATH (tried python3, python, py -3).');
process.exit(1);
