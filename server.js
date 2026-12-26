import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { parseScreenshotName } from './position.js';
import { dataFiles, updateData } from './tools/update-data.js';

const PORT = Number(process.env.PORT) || 5173;
const ROOT = import.meta.dirname;
const LEAFLET = path.join(ROOT, 'node_modules', 'leaflet', 'dist');

// Pass a folder as the first argument to override the default locations.
const candidates = process.argv[2]
  ? [path.resolve(process.argv[2])]
  : ['Documents', 'OneDrive/Documents'].map((docs) =>
      path.join(os.homedir(), docs, 'Escape from Tarkov', 'Screenshots'),
    );

const DATA = dataFiles();
const FILES = {
  '/': [path.join(ROOT, 'public', 'index.html'), 'text/html'],
  '/app.js': [path.join(ROOT, 'public', 'app.js'), 'text/javascript'],
  '/style.css': [path.join(ROOT, 'public', 'style.css'), 'text/css'],
  '/markers.js': [path.join(ROOT, 'public', 'markers.js'), 'text/javascript'],
  '/loot.js': [path.join(ROOT, 'public', 'loot.js'), 'text/javascript'],
  '/dom.js': [path.join(ROOT, 'public', 'dom.js'), 'text/javascript'],
  '/markers.json': [DATA.markers, 'application/json'],
  '/maps.json': [DATA.maps, 'application/json'],
  '/updates.js': [path.join(ROOT, 'public', 'updates.js'), 'text/javascript'],
  '/updates.json': [DATA.updates, 'application/json'],
  '/leaflet.js': [path.join(LEAFLET, 'leaflet.js'), 'text/javascript'],
  '/leaflet.css': [path.join(LEAFLET, 'leaflet.css'), 'text/css'],
};

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: https://assets.tarkov.dev https://maps.tarkov.dev",
  "connect-src 'self' https://assets.tarkov.dev",
  "style-src 'self' 'unsafe-inline'",
].join('; ');

const clients = new Set();
let status = { watching: false, folder: candidates[0] };
let lastPosition = null;

function send(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function broadcast(event, data) {
  for (const res of clients) send(res, event, data);
}

function setStatus(next) {
  if (next.watching === status.watching && next.folder === status.folder) return;
  status = next;
  console.log(next.watching ? `Watching ${next.folder}` : `Waiting for ${next.folder}`);
  broadcast('status', status);
}

let watcher = null;

function startWatching() {
  const folder = candidates.find((dir) => fs.existsSync(dir));
  if (!folder) {
    setStatus({ watching: false, folder: candidates[0] });
    return;
  }

  const seen = new Set(fs.readdirSync(folder));
  watcher = fs.watch(folder, (_event, name) => {
    // One screenshot fires several events, and deleting a file fires one too.
    if (!name || seen.has(name) || !fs.existsSync(path.join(folder, name))) return;
    seen.add(name);
    const position = parseScreenshotName(name);
    if (!position) return;
    lastPosition = { ...position, time: Date.now() };
    console.log(`x ${position.x}  y ${position.y}  z ${position.z}  facing ${position.yaw.toFixed(0)}`);
    broadcast('position', lastPosition);
  });
  watcher.on('error', stopWatching);
  setStatus({ watching: true, folder });
}

function stopWatching() {
  watcher?.close();
  watcher = null;
}

// Covers the folder not existing yet, or being deleted and recreated.
setInterval(() => {
  if (watcher && !fs.existsSync(status.folder)) stopWatching();
  if (!watcher) startWatching();
}, 3000);

/* ---------- Data updates ---------- */

let update = { running: false, error: null };
let currentUpdate = null;

function runUpdate() {
  if (!update.running) currentUpdate = checkForUpdates();
  return currentUpdate;
}

async function checkForUpdates() {
  update = { running: true, error: null };
  broadcast('update', update);
  try {
    const { changes, warnings } = await updateData();
    update = { running: false, error: null };
    const count = changes.reduce((sum, { lines }) => sum + lines.length, 0);
    console.log(`Checked for data updates: ${count ? `${count} changed` : 'nothing new'}`);
    warnings.forEach((warning) => console.log(`  Note: ${warning}`));
  } catch (err) {
    update = { running: false, error: err.message };
    console.log(`Couldn't update the data. ${err.message}`);
  }
  broadcast('update', update);
}

// Stops other websites from triggering updates through your browser.
const ORIGINS = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`];

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');

  if (pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    clients.add(res);
    req.on('close', () => clients.delete(res));
    send(res, 'status', status);
    send(res, 'update', update);
    if (lastPosition) send(res, 'position', lastPosition);
    return;
  }

  if (pathname === '/update') {
    const allowed = req.method === 'POST' && ORIGINS.includes(req.headers.origin);
    if (allowed) runUpdate();
    res.writeHead(allowed ? 202 : 403).end();
    return;
  }

  const file = FILES[pathname];
  if (!file) {
    res.writeHead(404).end('Not found');
    return;
  }
  // On the first ever run the data is still downloading.
  if (!fs.existsSync(file[0])) await currentUpdate;
  if (!fs.existsSync(file[0])) {
    res.writeHead(503).end('Not downloaded yet');
    return;
  }
  res.writeHead(200, {
    'Content-Type': `${file[1]}; charset=utf-8`,
    'Cache-Control': 'no-cache',
    'Content-Security-Policy': CSP,
  });
  fs.createReadStream(file[0]).pipe(res);
});

server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  console.error(`Port ${PORT} is in use. Tarkmap may already be running.`);
  process.exit(1);
});

startWatching();
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Tarkmap: http://localhost:${PORT}`);
  runUpdate();
});
