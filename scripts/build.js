// `npm run dist`: leaves the installer and the portable zip in dist/, ready to upload.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'electron-builder';

const root = path.join(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const work = path.join(dist, 'work');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const installer = `Tarkmap-Setup-${version}.exe`;
const portable = `Tarkmap-Portable-${version}.zip`;

const remove = (target) => fs.rmSync(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });

remove(work);
try {
  await build({ projectDir: root, config: { directories: { output: work } } });
  fs.copyFileSync(path.join(work, installer), path.join(dist, installer));

  // The portable version is the same app, in a folder with a file that tells main.js it's portable.
  const folder = path.join(work, 'Tarkmap');
  // Copied, not renamed: Windows can refuse to rename a folder it has only just finished writing.
  fs.cpSync(path.join(work, 'win-unpacked'), folder, { recursive: true });
  fs.writeFileSync(
    path.join(folder, 'portable.txt'),
    'This file makes Tarkmap keep its settings and data in the "data" folder here. Leave it in place.\r\n',
  );
  remove(path.join(dist, portable));
  // Windows' own tar, which can write zips. Git Bash has a different one that can't.
  const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe');
  execFileSync(tar, ['-a', '-c', '-f', path.join(dist, portable), '-C', work, 'Tarkmap'], { stdio: 'inherit' });
} finally {
  remove(work);
}
console.log(`\nReady in dist:\n  ${installer}\n  ${portable}`);
