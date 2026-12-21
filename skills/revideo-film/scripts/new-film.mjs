// Make a new film project from the skill's template and install its packages.
// Works on macOS, Linux and Windows:  node new-film.mjs <folder>
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const dest = process.argv[2];
if (!dest) { console.error('usage: node new-film.mjs <folder>'); process.exit(1); }
const target = resolve(dest);
if (existsSync(target)) { console.error(`${target} already exists`); process.exit(1); }

const template = join(dirname(fileURLToPath(import.meta.url)), '..', 'template');
cpSync(template, target, { recursive: true });
mkdirSync(join(target, 'out'), { recursive: true });

const npm = spawnSync('npm install --no-audit --no-fund', { cwd: target, stdio: 'inherit', shell: true });
if (npm.status !== 0) process.exit(npm.status ?? 1);
console.log(`ready: ${target}`);
