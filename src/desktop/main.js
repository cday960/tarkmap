// The desktop app: one ordinary window showing the page, with server.js running inside this process.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, Menu, net, protocol, screen, shell } from 'electron';
import { defaultFolders, screenshotFolder, startServer } from '../server/server.js';
import { dataFiles } from '../updater/update-data.js';

// A fixed address of our own, because saved choices are tied to it and the server's port varies.
const ORIGIN = 'tarkmap://app';
protocol.registerSchemesAsPrivileged([
  { scheme: 'tarkmap', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

// The portable version keeps everything in its own folder, unless it can't write there.
const appFolder = path.dirname(process.execPath);
if (app.isPackaged && fs.existsSync(path.join(appFolder, 'portable.txt'))) {
  try {
    const folder = path.join(appFolder, 'data');
    fs.mkdirSync(folder, { recursive: true });
    fs.accessSync(folder, fs.constants.W_OK);
    app.setPath('userData', folder);
  } catch {
    // Keep the normal AppData folder.
  }
}

const settingsFile = path.join(app.getPath('userData'), 'settings.json');
let settings = {};
try {
  settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
} catch {
  // First run, or a damaged file: start with the defaults.
}
function saveSettings(change) {
  settings = { ...settings, ...change };
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 1));
}

let window = null;

/** Where it was last time if that screen is still there, otherwise the second monitor if there is one. */
function startingBounds() {
  const displays = screen.getAllDisplays();
  const { bounds } = settings;
  const visible = ({ workArea: a }) =>
    bounds.x < a.x + a.width - 100 && bounds.x + bounds.width > a.x + 100 && bounds.y >= a.y - 20 && bounds.y < a.y + a.height - 100;
  if (bounds && displays.some(visible)) return bounds;
  const primary = screen.getPrimaryDisplay();
  const { workArea } = displays.find((d) => d.id !== primary.id) ?? primary;
  const width = Math.min(1440, workArea.width);
  const height = Math.min(900, workArea.height);
  return {
    width,
    height,
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + (workArea.height - height) / 2),
  };
}

async function chooseFolder(current) {
  const { filePaths } = await dialog.showOpenDialog(window, {
    title: 'Choose your Tarkov screenshots folder',
    defaultPath: current,
    properties: ['openDirectory'],
  });
  return filePaths[0] ?? null;
}

function openWindow() {
  window = new BrowserWindow({
    ...startingBounds(),
    minWidth: 600,
    minHeight: 400,
    show: false,
    backgroundColor: '#14171a',
    webPreferences: { backgroundThrottling: false }, // keep up to date while the game has focus
  });
  if (settings.maximized) window.maximize();
  window.once('ready-to-show', () => window.show());
  window.on('close', () => saveSettings({ bounds: window.getNormalBounds(), maximized: window.isMaximized() }));

  // Links such as the map credits open in the normal browser.
  const openOutside = (url) => {
    if (url.startsWith('https://')) shell.openExternal(url);
  };
  window.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => {
    if (event.url.startsWith(`${ORIGIN}/`)) return;
    event.preventDefault();
    openOutside(event.url);
  });
  window.loadURL(`${ORIGIN}/`);
}

async function start() {
  const key = randomUUID();
  const server = await startServer({
    folders: [screenshotFolder(app.getPath('documents')), ...defaultFolders()],
    savedFolder: settings.folder,
    // An installed app can't write to its own folder. From source, share data/ with the npm scripts.
    data: app.isPackaged ? dataFiles(undefined, path.join(app.getPath('userData'), 'data')) : dataFiles(),
    key,
    chooseFolder,
    saveFolder: (folder) => saveSettings({ folder }),
  });
  protocol.handle('tarkmap', (request) => {
    const { pathname } = new URL(request.url);
    return net.fetch(`http://127.0.0.1:${server.port}${pathname}`, {
      method: request.method,
      headers: { 'x-tarkmap-key': key },
      signal: request.signal,
    });
  });
  if (app.isPackaged) Menu.setApplicationMenu(null);
  openWindow();
}

// Opening it twice brings the first window forward.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start).catch((err) => {
    dialog.showErrorBox("Tarkmap couldn't start", err.message);
    app.quit();
  });
} else {
  app.quit();
}
