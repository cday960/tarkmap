import { createMarkers } from '/markers.js';
import { createSettings } from '/settings.js';
import { createUpdates } from '/updates.js';

const $ = (id) => document.getElementById(id);
const L = window.L;

// A position older than this is assumed to be from an earlier raid when the map is changed.
const KEEP_ON_MAP_CHANGE_MS = 2 * 60 * 1000;
const FOLLOW_ZOOM = 4;

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
const fetchData = () => Promise.all(['/maps.json', '/markers.json'].map(fetchJson));

let [maps, markerData] = await fetchData().catch((err) => {
  $('notice').textContent = "Couldn't download the map data. Check your internet connection, then start the app again.";
  throw err;
});

const svgCache = new Map();

let map; // Leaflet map
let info; // calibration entry for the selected map
let floorLayers = [];
let marker = null;
let position = null;
let folderStatus = null;
let connected = true;

const load = (key, fallback) => localStorage.getItem(key) ?? fallback;
const save = (key, value) => localStorage.setItem(key, value);

// The desktop app has no title bar of its own, so the page draws one.
document.documentElement.classList.toggle('desktop', location.protocol === 'tarkmap:');

/* ---------- Compact view ---------- */

// Hides the top bar, side panel and zoom buttons, leaving the map. Problems still show above it.
function setCompact(on) {
  document.body.classList.toggle('compact', on);
  $('compact').textContent = on ? 'Menu' : 'Hide menu';
  save('compact', on);
}
setCompact(load('compact', 'false') === 'true');
$('compact').addEventListener('click', () => setCompact(!document.body.classList.contains('compact')));

// Pinning shrinks the window into a corner, so the menus make way. Unpinning brings them back.
$('pin').addEventListener('click', () => {
  setCompact(!folderStatus.pinned);
  fetch('/toggle-pin', { method: 'POST' });
});

/* ---------- Coordinates ---------- */

// Leaflet positions are [lat, lng]; the game's ground plane is x/z.
const toLatLng = (x, z) => L.latLng(z, x);
const toBounds = ([[x1, z1], [x2, z2]]) => L.latLngBounds([z1, x1], [z2, x2]);

function rotate({ lat, lng }, degrees) {
  const a = (degrees * Math.PI) / 180;
  return L.latLng(lng * Math.sin(a) + lat * Math.cos(a), lng * Math.cos(a) - lat * Math.sin(a));
}

function makeCRS({ transform: [scaleX, offsetX, scaleY, offsetY], coordinateRotation }) {
  return L.extend({}, L.CRS.Simple, {
    transformation: new L.Transformation(scaleX, offsetX, -scaleY, offsetY),
    projection: L.extend({}, L.Projection.LonLat, {
      project: (latLng) => L.Projection.LonLat.project(rotate(latLng, coordinateRotation)),
      unproject: (point) => rotate(L.Projection.LonLat.unproject(point), -coordinateRotation),
    }),
  });
}

// Projecting a point ahead of the player accounts for each map's own rotation.
function screenAngle({ x, z, yaw }) {
  const a = (yaw * Math.PI) / 180;
  const from = map.project(toLatLng(x, z), 0);
  const to = map.project(toLatLng(x + Math.sin(a) * 10, z + Math.cos(a) * 10), 0);
  return (Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI;
}

const inBounds = (bounds, { x, z }) => toBounds(bounds).contains(toLatLng(x, z));

const escapeHtml = (text) => L.Util.trim(String(text ?? 'unknown')).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/* ---------- Map layers ---------- */

function currentStyle() {
  if (!info.svgPath) return 'tile';
  if (!info.tilePath) return 'svg';
  return $('style-select').value;
}

function fetchSvg(url) {
  if (!svgCache.has(url)) {
    const request = fetch(url).then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return new DOMParser().parseFromString(await res.text(), 'image/svg+xml').documentElement;
    });
    request.catch(() => svgCache.delete(url));
    svgCache.set(url, request);
  }
  return svgCache.get(url);
}

// Every floor is a top-level group in one SVG, so show only the group we want.
async function svgLayer(groupId) {
  const svg = document.importNode(await fetchSvg(info.svgPath), true);
  for (const group of svg.children) {
    if (group.nodeName !== 'g' || !group.id) continue;
    group.classList.toggle('off', group.id !== groupId && group.dataset.keepWithGroup !== groupId);
  }
  return L.svgOverlay(svg, toBounds(info.svgBounds ?? info.bounds));
}

function tileLayer(url) {
  return L.tileLayer(url, {
    tileSize: info.tileSize ?? 256,
    bounds: toBounds(info.bounds),
    minNativeZoom: info.minZoom,
    maxNativeZoom: info.maxZoom,
    minZoom: -2,
    maxZoom: info.maxZoom + 2,
  });
}

// Some floors exist in only one style, so fall back to the other.
function buildLayer(source, style) {
  const useSvg = source.svgLayer && info.svgPath && (style === 'svg' || !source.tilePath);
  return useSvg ? svgLayer(source.svgLayer) : tileLayer(source.tilePath);
}

let drawCount = 0;

async function drawFloor() {
  const draw = ++drawCount;
  const target = map;
  const style = currentStyle();
  const floor = info.layers?.find((l) => l.name === activeFloor());
  try {
    const layers = await Promise.all([info, floor].filter(Boolean).map((s) => buildLayer(s, style)));
    if (draw !== drawCount) return; // the user switched again while this was loading
    floorLayers.forEach((l) => l.remove());
    floorLayers = layers.map((l) => l.addTo(target));
    if (floor) (layers[0].getElement?.() ?? layers[0].getContainer()).classList.add('dimmed');
    mapError = '';
  } catch (err) {
    if (draw !== drawCount) return;
    mapError = `Couldn't load the map image (${err.message}). Check your connection, then pick the map again.`;
  }
  updateNotice();
}

/* ---------- Floors ---------- */

function detectFloor({ x, y, z }) {
  let match = null;
  for (const layer of info.layers ?? []) {
    for (const { height, bounds } of layer.extents ?? []) {
      if (y < height[0] || y >= height[1]) continue;
      // A floor tied to a specific building beats a map-wide height range.
      if (bounds?.some((b) => inBounds(b, { x, z }))) return layer.name;
      if (!bounds) match ??= layer.name;
    }
  }
  return match;
}

let detectedFloor = null;
let drawnFloor = null;

function activeFloor() {
  const choice = $('floor-select').value;
  if (choice === 'auto') return detectedFloor;
  return choice === 'ground' ? null : choice;
}

function refreshFloor() {
  detectedFloor = position && onThisMap() ? detectFloor(position) : null;
  $('floor-select').options[0].text = `Auto (${detectedFloor ?? 'Ground'})`;
  if (activeFloor() === drawnFloor) return;
  drawnFloor = activeFloor();
  drawFloor();
}

/* ---------- Player ---------- */

const onThisMap = () => inBounds(info.bounds, position);

let findMeButton = null;

// Sits under the + and - buttons. Position updates never change the zoom, so this is the way back in.
function addFindMeButton() {
  const control = L.control({ position: 'topleft' });
  control.onAdd = () => {
    const box = L.DomUtil.create('div', 'leaflet-bar');
    findMeButton = L.DomUtil.create('button', 'find-me', box);
    findMeButton.type = 'button';
    findMeButton.title = 'Zoom to me';
    findMeButton.ariaLabel = 'Zoom to me';
    findMeButton.innerHTML = '<svg viewBox="0 0 34 34"><path d="M17 2 29 30 17 23 5 30Z"/></svg>';
    findMeButton.addEventListener('click', () => map.setView(marker.getLatLng(), FOLLOW_ZOOM));
    L.DomEvent.disableClickPropagation(box);
    return box;
  };
  control.addTo(map);
}

function drawPlayer() {
  marker?.remove();
  marker = null;
  findMeButton.disabled = !position || !onThisMap();
  if (!position || !onThisMap()) return;
  marker = L.marker(toLatLng(position.x, position.z), {
    interactive: false,
    keyboard: false,
    zIndexOffset: 1000,
    icon: L.divIcon({
      className: 'me',
      iconSize: [34, 34],
      html: `<svg viewBox="0 0 34 34" style="--turn:${screenAngle(position)}deg"><path d="M17 2 29 30 17 23 5 30Z"/></svg>`,
    }),
  }).addTo(map);
  if ($('follow').checked) map.panTo(marker.getLatLng());
}

function updateReadout() {
  if (!position) {
    $('readout').textContent = 'Take a screenshot in raid to see where you are';
    return;
  }
  const seconds = Math.max(0, Math.round((Date.now() - position.time) / 1000));
  const age = seconds < 60 ? `${seconds}s ago` : `${Math.floor(seconds / 60)}m ago`;
  $('readout').textContent = `x ${position.x.toFixed(0)}, z ${position.z.toFixed(0)}, height ${position.y.toFixed(0)} · ${age}`;
}

let mapError = '';

function updateNotice() {
  let text = mapError;
  if (!connected) text = 'Lost connection to the app. Close it and start it again.';
  else if (folderStatus && !folderStatus.watching) text = `Screenshots folder not found: ${folderStatus.folder}`;
  else if (position && !onThisMap()) text = `Your last screenshot isn't on ${info.name}. Pick the map you're playing.`;
  $('notice').textContent = text;
  $('notice').hidden = !text;
  $('choose-folder').hidden = !(connected && folderStatus?.canChoose && !folderStatus.watching);
}

const markers = createMarkers({ toLatLng, detectFloor, load, save });

/* ---------- Switching maps ---------- */

function showMap(key) {
  info = maps.find((m) => m.key === key) ?? maps[0];
  save('map', info.key);
  if (position && Date.now() - position.time > KEEP_ON_MAP_CHANGE_MS) position = null;

  map?.remove();
  floorLayers = [];
  marker = null;
  map = L.map('map', {
    crs: makeCRS(info),
    minZoom: -1,
    maxZoom: info.maxZoom + 2,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
  });
  addFindMeButton();
  const view = toBounds(info.bounds);
  // Some extracts sit just past the edge of the drawn map.
  for (const { position: p } of markerData[info.key]?.extracts ?? []) view.extend(toLatLng(p.x, p.z));
  $('panel').hidden = !markerData[info.key]; // before fitting, because it changes the map's size
  map.invalidateSize().fitBounds(view);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  map.attributionControl.addAttribution(
    `Map: ${escapeHtml(info.author)}, <a href="https://tarkov.dev">tarkov.dev</a> (<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA</a>)`,
  );

  for (const { position: [x, z], text, rotation = 0, size = 100 } of info.labels ?? []) {
    const span = document.createElement('span');
    span.textContent = text;
    span.style.cssText = `--turn:${Number(rotation)}deg; font-size:${Number(size)}%`;
    L.marker(toLatLng(x, z), { interactive: false, keyboard: false, icon: L.divIcon({ className: 'place', html: span }) }).addTo(map);
  }

  $('style-label').hidden = !(info.svgPath && info.tilePath);
  $('floor-label').hidden = !info.layers?.length;
  $('floor-select').replaceChildren(
    new Option('Auto', 'auto'),
    new Option('Ground', 'ground'),
    ...(info.layers ?? []).map((l) => new Option(l.name, l.name)),
  );

  markers.showOn(map, markerData[info.key]);

  drawnFloor = undefined; // force a redraw
  refresh();
}

function refresh() {
  refreshFloor();
  drawPlayer();
  updateReadout();
  updateNotice();
}

/* ---------- Start ---------- */

const listMaps = () => $('map-select').replaceChildren(...maps.map((m) => new Option(m.name, m.key)));
listMaps();
$('map-select').value = maps.some((m) => m.key === load('map')) ? load('map') : 'customs';
$('style-select').value = load('style', 'svg');
$('follow').checked = load('follow', 'true') === 'true';

$('map-select').addEventListener('change', (e) => showMap(e.target.value));
$('floor-select').addEventListener('change', refreshFloor);
$('style-select').addEventListener('change', (e) => {
  save('style', e.target.value);
  drawFloor();
});
$('follow').addEventListener('change', (e) => {
  save('follow', e.target.checked);
  if (e.target.checked) drawPlayer();
});

$('choose-folder').addEventListener('click', () => fetch('/choose-folder', { method: 'POST' }));

showMap($('map-select').value);
new ResizeObserver(() => map.invalidateSize()).observe($('map'));
setInterval(updateReadout, 1000);

// Runs mid-raid too, so the view and player marker stay put. New map scales apply on the next map change.
const updates = createUpdates({
  load,
  save,
  async onNewData() {
    [maps, markerData] = await fetchData();
    listMaps();
    $('map-select').value = info.key;
    markers.replaceData(markerData[info.key]);
  },
});

const settings = createSettings();

const events = new EventSource('/events');
events.addEventListener('open', () => {
  connected = true;
  updateNotice();
});
events.addEventListener('error', () => {
  connected = false;
  updateNotice();
});
events.addEventListener('status', (e) => {
  folderStatus = JSON.parse(e.data);
  settings.onStatus(folderStatus);
  $('pin').hidden = !folderStatus.canPin;
  $('pin').textContent = folderStatus.pinned ? 'Unpin' : 'Pin on top';
  updateNotice();
});
events.addEventListener('update', (e) => updates.onStatus(JSON.parse(e.data)));
events.addEventListener('position', (e) => {
  const next = JSON.parse(e.data);
  if (next.time === position?.time) return; // resent after a reconnect
  position = next;
  $('floor-select').value = 'auto';
  refresh();
});
