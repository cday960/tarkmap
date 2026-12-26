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

const pinOptions = () => ({ opacity: 85, zoomButtons: false, mapCredit: true, windowButtons: true, ...settings.pinOptions });

function setPinOptions({ opacity, zoomButtons, mapCredit, windowButtons }) {
  saveSettings({
    pinOptions: {
      opacity: Math.min(100, Math.max(30, Number(opacity) || 85)),
      zoomButtons: zoomButtons === 'true',
      mapCredit: mapCredit === 'true',
      windowButtons: windowButtons === 'true',
    },
  });
  applyOpacity();
}

const applyOpacity = () => window.setOpacity(settings.pinned ? pinOptions().opacity / 100 : 1);

const isOnScreen = (bounds) =>
  screen.getAllDisplays().some(
    ({ workArea: a }) =>
      bounds.x < a.x + a.width - 100 && bounds.x + bounds.width > a.x + 100 && bounds.y >= a.y - 20 && bounds.y < a.y + a.height - 100,
  );

/** Where it was last time if that screen is still there, otherwise the second monitor if there is one. */
function normalBounds() {
  if (settings.bounds && isOnScreen(settings.bounds)) return settings.bounds;
  const primary = screen.getPrimaryDisplay();
  const { workArea } = screen.getAllDisplays().find((d) => d.id !== primary.id) ?? primary;
  const width = Math.min(1440, workArea.width);
  const height = Math.min(900, workArea.height);
  return {
    width,
    height,
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + (workArea.height - height) / 2),
  };
}

/** The pinned window has its own place: at first, the top right of the main screen, where the game usually is. */
function pinnedBounds() {
  if (settings.pinnedBounds && isOnScreen(settings.pinnedBounds)) return settings.pinnedBounds;
  const { workArea } = screen.getPrimaryDisplay();
  const [width, height] = [400, 320];
  return { width, height, x: workArea.x + workArea.width - width - 20, y: workArea.y + 20 };
}

function savePlace() {
  const bounds = window.getNormalBounds();
  saveSettings(settings.pinned ? { pinnedBounds: bounds } : { bounds, maximized: window.isMaximized() });
}

/** Stays above other windows, including a borderless game. It's still an ordinary window and draws nothing outside itself. */
function togglePin() {
  savePlace();
  saveSettings({ pinned: !settings.pinned });
  if (window.isMaximized()) window.unmaximize();
  window.setMaximizable(!settings.pinned);
  applyOpacity();
  window.setAlwaysOnTop(settings.pinned, 'screen-saver');
  window.setBounds(settings.pinned ? pinnedBounds() : normalBounds());
  if (!settings.pinned && settings.maximized) window.maximize();
}

const windowControls = {
  state: () => ({ pinned: Boolean(settings.pinned), pinOptions: pinOptions() }),
  togglePin,
  setPinOptions,
  minimize: () => window.minimize(),
  maximize: () => (window.isMaximized() ? window.unmaximize() : window.maximize()),
  close: () => window.close(),
};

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
    ...(settings.pinned ? pinnedBounds() : normalBounds()),
    minWidth: 320,
    minHeight: 240,
    show: false,
    titleBarStyle: 'hidden', // the page draws its own, which can shrink and lose its buttons when pinned
    maximizable: !settings.pinned,
    backgroundColor: '#14171a',
    webPreferences: { backgroundThrottling: false }, // keep up to date while the game has focus
  });
  if (settings.pinned) window.setAlwaysOnTop(true, 'screen-saver');
  else if (settings.maximized) window.maximize();
  window.once('ready-to-show', () => window.show());
  applyOpacity();
  window.on('close', savePlace);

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
    windowControls,
  });
  protocol.handle('tarkmap', (request) => {
    const { pathname, search } = new URL(request.url);
    return net.fetch(`http://127.0.0.1:${server.port}${pathname}${search}`, {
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
