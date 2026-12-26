// Downloads and tidies the three data sources: tarkov.dev's API, its map calibration, and the wiki.
const GAME_MODE = 'pve'; // or 'regular' for PvP; some quests differ
const API = `https://json.tarkov.dev/${GAME_MODE}/`;
const CALIBRATION = 'https://raw.githubusercontent.com/the-hideout/tarkov-dev/main/src/data/maps.json';
const WIKI = 'https://escapefromtarkov.fandom.com/api.php?action=parse&prop=wikitext&format=json&redirects=1&page=';
const TIMEOUT_MS = 60_000;

/** The page's security policy only allows map images from these. */
export const IMAGE_HOSTS = ['https://assets.tarkov.dev', 'https://maps.tarkov.dev'];

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}`);
  return res.json();
}

export async function fetchApi() {
  const names = ['maps', 'maps_en', 'tasks', 'tasks_en', 'traders_en', 'items_en'];
  const [mapData, mapText, taskData, taskText, traders, itemText] = await Promise.all(
    names.map(async (name) => (await getJson(API + name)).data),
  );
  return { mapData, mapText, taskData, taskText, traders, itemText };
}

/* ---------- Map calibration ---------- */

const MAP_FIELDS = [
  'key', 'minZoom', 'maxZoom', 'transform', 'coordinateRotation', 'bounds', 'svgBounds', 'svgPath',
  'svgLayer', 'tilePath', 'tileSize', 'heightRange', 'layers', 'labels', 'author',
];

export function parseCalibration(groups, { mapData, mapText }) {
  const maps = groups.flatMap((group) => group.maps.filter((m) => m.projection === 'interactive'));
  return maps
    .map((map) => {
      const id = Object.values(mapData.maps).find((m) => m.normalizedName === map.key)?.id;
      const words = map.key.split('-').map((word) => word[0].toUpperCase() + word.slice(1));
      const fields = MAP_FIELDS.filter((field) => field in map).map((field) => [field, map[field]]);
      return { name: mapText[`${id} Name`] ?? words.join(' '), ...Object.fromEntries(fields) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const fetchCalibration = async (api) => parseCalibration(await getJson(CALIBRATION), api);

/* ---------- Wiki extract tables ---------- */

function plainText(wikitext) {
  return wikitext
    .replace(/\[\[File:([^\]]*)\]\]/g, (_, file) => file.match(/link=([^|{]+)/)?.[1] ?? '') // item icons
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/<br\s*\/?>|\n/g, ' ')
    .replace(/<[^>]*>|'{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^-$/, '');
}

const FACTIONS = { All: ['pmc', 'scav'], PMC: ['pmc'], Scav: ['scav'] };

/** Returns { extractName: { factions, text } } from a map page's Extractions table. */
export function parseWikiExtracts(wikitext) {
  const start = wikitext.search(/^==\s*Extractions?\s*==/m);
  if (start < 0) return {};
  const section = wikitext.slice(start).split(/\n==[^=]/)[0];
  const [head, ...rows] = section.split(/\n\|-/);
  const columns = head.split(/\n\s*!/).slice(1).map((cell) => plainText(cell.replace(/^[^|\n]*\|/, '')));
  const extracts = {};
  for (const row of rows) {
    const cells = row
      .split(/\n\|\}/)[0]
      .split(/\n\s*[!|]/)
      .slice(1)
      .map((cell) => cell.replace(/^\s*(?:style="[^"]*"\s*)?\|/, ''));
    const cell = (name) => cells[columns.indexOf(name)] ?? '';
    const name = plainText(cell('Name').trim().split(/\n|<br/)[0]);
    if (!name || /currently not work|not currently work/i.test(cell('Name'))) continue;
    const text = [plainText(cell('Requirements')), plainText(cell('Notes'))].filter(Boolean).join(' ');
    extracts[name] = { factions: FACTIONS[plainText(cell('Faction'))], text };
  }
  return extracts;
}

export async function fetchWikiExtracts(mapName) {
  const page = await getJson(WIKI + encodeURIComponent(mapName));
  if (!page.parse) throw new Error(page.error?.info ?? 'no such page');
  return parseWikiExtracts(page.parse.wikitext['*']);
}
