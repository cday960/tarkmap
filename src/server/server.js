// Watches the screenshots folder and serves the page. The desktop app runs this inside itself;
// `npm run web` runs it alone, for use in a browser.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { parseScreenshotName } from './position.js';
import { dataFiles, updateData } from '../updater/update-data.js';

const ROOT = path.join(import.meta.dirname, '..', '..');
const PAGE = path.join(ROOT, 'src', 'page');
const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const LEAFLET = path.join(ROOT, 'node_modules', 'leaflet', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

export const screenshotFolder = (documents) => path.join(documents, 'Escape from Tarkov', 'Screenshots');

export const defaultFolders = () =>
  ['Documents', 'OneDrive/Documents'].map((docs) => screenshotFolder(path.join(os.homedir(), docs)));

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: https://assets.tarkov.dev https://maps.tarkov.dev",
  "connect-src 'self' https://assets.tarkov.dev",
  "style-src 'self' 'unsafe-inline'",
].join('; ');

/**
 * Resolves to { port, close }. Port 0 picks a free one.
 * `folders` are the usual places, tried in order. `savedFolder` is the player's own choice and replaces them.
 * `chooseFolder(current)` asks the player for one and returns its path or null.
 * `windowControls` is how the page works its window: `state()` returns { pinned, pinOptions }, and the rest are actions.
 * `saveFolder` stores the choice, or null for going back to the usual places.
 * Requests carrying `key` as x-tarkmap-key are trusted; it's how the desktop app forwards its page's requests.
 */
export function startServer({
  port = 0,
  folders = defaultFolders(),
  data = dataFiles(),
  savedFolder = null,
  key = null,
  chooseFolder = null,
  saveFolder = () => {},
  windowControls = null,
  update = () => updateData({ files: data }),
} = {}) {
  // Only these can be requested: URL path to file.
  const files = {
    '/': path.join(PAGE, 'index.html'),
    '/leaflet.js': path.join(LEAFLET, 'leaflet.js'),
    '/leaflet.css': path.join(LEAFLET, 'leaflet.css'),
    '/maps.json': data.maps,
    '/markers.json': data.markers,
    '/updates.json': data.updates,
  };
  for (const name of fs.readdirSync(PAGE)) files[`/${name}`] = path.join(PAGE, name);

  const clients = new Set();
  let candidates = savedFolder ? [savedFolder] : folders;
  let status = {
    watching: false,
    folder: candidates[0],
    custom: Boolean(savedFolder),
    screenshots: 0, // how many were there when watching started
    canChoose: Boolean(chooseFolder),
    canPin: Boolean(windowControls),
    ...windowControls?.state(),
    version,
  };
  let lastPosition = null;

  function send(res, event, data) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  function broadcast(event, data) {
    for (const res of clients) send(res, event, data);
  }

  function setStatus(change) {
    const next = { ...status, ...change };
    if (JSON.stringify(next) === JSON.stringify(status)) return;
    const moved = next.watching !== status.watching || next.folder !== status.folder;
    status = next;
    if (moved) console.log(next.watching ? `Watching ${next.folder}` : `Waiting for ${next.folder}`);
    broadcast('status', status);
  }

  /** Runs one of the window's controls, then tells the page what changed. */
  const control = (name) => (params) => {
    windowControls[name](params);
    setStatus(windowControls.state());
  };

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
    setStatus({ watching: true, folder, screenshots: [...seen].filter(parseScreenshotName).length });
  }

  function stopWatching() {
    watcher?.close();
    watcher = null;
  }

  // Covers the folder not existing yet, or being deleted and recreated.
  const folderCheck = setInterval(() => {
    if (watcher && !fs.existsSync(status.folder)) stopWatching();
    if (!watcher) startWatching();
  }, 3000);

  /** null goes back to the usual places. */
  function useFolder(folder) {
    saveFolder(folder);
    stopWatching();
    candidates = folder ? [folder] : folders;
    setStatus({ watching: false, folder: candidates[0], custom: Boolean(folder) });
    startWatching();
  }

  async function changeFolder() {
    const folder = await chooseFolder(status.folder);
    if (folder) useFolder(folder);
  }

  /* ---------- Data updates ---------- */

  let updateStatus = { running: false, error: null };
  let currentUpdate = null;

  function runUpdate() {
    if (!updateStatus.running) currentUpdate = checkForUpdates();
    return currentUpdate;
  }

  async function checkForUpdates() {
    updateStatus = { running: true, error: null };
    broadcast('update', updateStatus);
    try {
      const { changes, warnings } = await update();
      updateStatus = { running: false, error: null };
      const count = changes.reduce((sum, { lines }) => sum + lines.length, 0);
      console.log(`Checked for data updates: ${count ? `${count} changed` : 'nothing new'}`);
      warnings.forEach((warning) => console.log(`  Note: ${warning}`));
    } catch (err) {
      updateStatus = { running: false, error: err.message };
      console.log(`Couldn't update the data. ${err.message}`);
    }
    broadcast('update', updateStatus);
  }

  const server = http.createServer(async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');

    if (pathname === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      clients.add(res);
      req.on('close', () => clients.delete(res));
      send(res, 'status', status);
      send(res, 'update', updateStatus);
      if (lastPosition) send(res, 'position', lastPosition);
      return;
    }

    const action = {
      '/update': runUpdate,
      ...(chooseFolder && { '/choose-folder': changeFolder, '/default-folder': () => useFolder(null) }),
      ...(windowControls && {
        '/toggle-pin': control('togglePin'),
        '/pin-options': control('setPinOptions'),
        '/minimize': control('minimize'),
        '/maximize': control('maximize'),
        '/close': control('close'),
      }),
    }[pathname];
    if (action) {
      // Stops other websites from triggering these through your browser.
      const allowed = req.method === 'POST' && isOwnPage(req.headers);
      if (allowed) action(Object.fromEntries(searchParams));
      res.writeHead(allowed ? 202 : 403).end();
      return;
    }

    const file = files[pathname];
    if (!file) {
      res.writeHead(404).end('Not found');
      return;
    }
    // On the first ever run the data is still downloading.
    if (!fs.existsSync(file)) await currentUpdate;
    if (!fs.existsSync(file)) {
      res.writeHead(503).end('Not downloaded yet');
      return;
    }
    res.writeHead(200, {
      'Content-Type': `${TYPES[path.extname(file)]}; charset=utf-8`,
      'Cache-Control': 'no-cache',
      'Content-Security-Policy': CSP,
    });
    fs.createReadStream(file).pipe(res);
  });

  function isOwnPage(headers) {
    const { port: actual } = server.address();
    if (key && headers['x-tarkmap-key'] === key) return true;
    return [`http://localhost:${actual}`, `http://127.0.0.1:${actual}`].includes(headers.origin);
  }

  startWatching();
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      runUpdate();
      resolve({
        port: server.address().port,
        close() {
          clearInterval(folderCheck);
          stopWatching();
          server.close();
          server.closeAllConnections();
        },
      });
    });
  });
}

if (process.argv[1] === import.meta.filename) {
  // Pass a folder as the first argument to override the default locations.
  const folder = process.argv[2] && path.resolve(process.argv[2]);
  const port = Number(process.env.PORT) || 5173;
  try {
    await startServer({ port, ...(folder && { folders: [folder] }) });
    console.log(`Tarkmap: http://localhost:${port}`);
  } catch (err) {
    if (err.code !== 'EADDRINUSE') throw err;
    console.error(`Port ${port} is in use. Tarkmap may already be running.`);
    process.exit(1);
  }
}
