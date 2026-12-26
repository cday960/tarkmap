import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { startServer } from '../src/server/server.js';

const NAME = '2026-01-01[12-00]_1.00, 2.00, 3.00_0.00000, 0.00000, 0.00000, 1.00000_12.00 (0).png';
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tarkmap-'));
const chosen = temp();
const usual = temp();
const saved = [];
let updates = 0;
let server;
let url;

before(async () => {
  server = await startServer({
    folders: [usual],
    savedFolder: path.join(chosen, 'missing'),
    key: 'secret',
    chooseFolder: async () => chosen,
    saveFolder: (folder) => saved.push(folder),
    update: async () => {
      updates++;
      return { changes: [], warnings: [] };
    },
  });
  url = `http://127.0.0.1:${server.port}`;
});
after(() => server.close());

const post = (pathname, headers) => fetch(url + pathname, { method: 'POST', headers });

/** Reads events until one matches. */
async function waitFor(event, matches) {
  const { body } = await fetch(`${url}/events`, { signal: AbortSignal.timeout(5000) });
  let text = '';
  for await (const chunk of body) {
    text += Buffer.from(chunk);
    for (const [, name, data] of text.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)) {
      if (name === event && matches(JSON.parse(data))) return JSON.parse(data);
    }
  }
}

test('only accepts actions from its own page', async () => {
  assert.equal(updates, 1); // the check on startup
  assert.equal((await post('/update', { origin: 'https://example.com', 'x-tarkmap-key': 'wrong' })).status, 403);
  assert.equal(updates, 1);
  assert.equal((await post('/update', { 'x-tarkmap-key': 'secret' })).status, 202);
  assert.equal((await post('/update', { origin: url })).status, 202);
  assert.equal(updates, 3);
});

test('watches a folder picked by the player and reports new screenshots', async () => {
  // A missing folder of the player's own isn't silently swapped for the usual one.
  const { watching, custom } = await waitFor('status', () => true);
  assert.deepEqual({ watching, custom }, { watching: false, custom: true });
  await post('/choose-folder', { origin: url });
  await waitFor('status', (s) => s.watching && s.folder === chosen);
  fs.writeFileSync(path.join(chosen, NAME), '');
  const { x, y, z, yaw } = await waitFor('position', () => true);
  assert.deepEqual({ x, y, z, yaw }, { x: 1, y: 2, z: 3, yaw: 0 });
});

test('goes back to the usual folder', async () => {
  await post('/default-folder', { origin: url });
  await waitFor('status', (s) => s.watching && s.folder === usual && !s.custom);
  assert.deepEqual(saved, [chosen, null]);
});

test('serves the page and nothing else', async () => {
  for (const [pathname, type] of [['/', 'text/html'], ['/app.js', 'text/javascript'], ['/leaflet.css', 'text/css']]) {
    const res = await fetch(url + pathname);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type').startsWith(type));
  }
  for (const pathname of ['/package.json', '/server.js', '/..%2fserver%2fserver.js']) {
    assert.equal((await fetch(url + pathname)).status, 404);
  }
});
