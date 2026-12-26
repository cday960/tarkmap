// `npm run dist`: builds the installer, then zips the same files as a portable folder.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'electron-builder';

const root = path.join(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

await build({ projectDir: root });

const staging = fs.mkdtempSync(path.join(dist, 'portable-'));
try {
  const folder = path.join(staging, 'Tarkmap');
  fs.cpSync(path.join(dist, 'win-unpacked'), folder, { recursive: true });
  // main.js looks for this file to tell the portable version from the installed one.
  fs.writeFileSync(
    path.join(folder, 'portable.txt'),
    'This file makes Tarkmap keep its settings and data in the "data" folder here. Leave it in place.\r\n',
  );
  const zip = path.join(dist, `Tarkmap-Portable-${version}.zip`);
  fs.rmSync(zip, { force: true });
  // Windows' own tar, which can write zips. Git Bash has a different one that can't.
  const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe');
  execFileSync(tar, ['-a', '-c', '-f', zip, '-C', staging, 'Tarkmap'], { stdio: 'inherit' });
  console.log(`Built ${path.relative(root, zip)}`);
} finally {
  fs.rmSync(staging, { recursive: true, force: true });
}
