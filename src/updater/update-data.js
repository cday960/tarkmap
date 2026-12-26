// Refreshes the map, extract and quest data. The app runs this itself; by hand it's:
//   npm run update-data
//   npm run update-data -- --force            accept data that looks broken
//   npm run update-data -- --notes-reviewed   after editing extract-notes.js
import fs from 'node:fs';
import path from 'node:path';
import { buildMarkers } from './build-markers.js';
import { describeChanges, findMapProblems, findProblems } from './compare.js';
import { EXTRACT_NOTES } from './extract-notes.js';
import * as web from './sources.js';

const ROOT = path.join(import.meta.dirname, '..', '..');
const MAX_HISTORY = 30;

const read = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);

// Writing to a second file first means a crash can't leave a half-written one behind.
function write(file, data, indent) {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, indent));
  fs.renameSync(`${file}.tmp`, file);
}

/** `dataDir` must be writable. The files in src/updater/ ship with the app. */
export const dataFiles = (root = ROOT, dataDir = path.join(root, 'data')) => ({
  maps: path.join(dataDir, 'maps.json'),
  markers: path.join(dataDir, 'markers.json'),
  updates: path.join(dataDir, 'updates.json'),
  wiki: path.join(dataDir, 'wiki-cache.json'),
  learnedNames: path.join(dataDir, 'extract-names.json'),
  reviewed: path.join(root, 'src', 'updater', 'reviewed-wiki.json'),
  names: path.join(root, 'src', 'updater', 'extract-names.json'),
});

const readUpdates = (files = dataFiles()) => read(files.updates, { checkedAt: 0, warnings: [], history: [] });

/** Returns { changes, warnings }. Throws, leaving every file alone, if the new data can't be trusted. */
export async function updateData({ force = false, notesReviewed = false, files = dataFiles(), sources = web, now = Date.now() } = {}) {
  const warnings = [];
  const oldMaps = read(files.maps, []);
  const oldMarkers = read(files.markers, {});
  const api = await sources.fetchApi();

  let maps = oldMaps;
  try {
    const latest = await sources.fetchCalibration(api);
    const problems = findMapProblems(oldMaps, latest);
    if (problems.length && !force) throw new Error(problems.join('; '));
    maps = latest;
  } catch (err) {
    if (!oldMaps.length) throw err;
    warnings.push(`Kept the old map images and scales: ${err.message}`);
  }

  const wikiCache = read(files.wiki, {});
  const wiki = {};
  await Promise.all(
    maps.map(async ({ key, name }) => {
      const cached = wikiCache[key] ?? {};
      try {
        const latest = await sources.fetchWikiExtracts(name);
        const [had, has] = [cached, latest].map((extracts) => Object.keys(extracts).length);
        if (has < had / 2 && !force) throw new Error(`its extract table went from ${had} rows to ${has}`);
        wiki[key] = latest;
      } catch (err) {
        wiki[key] = cached;
        warnings.push(`Used the saved wiki page for ${name}: ${err.message}`);
      }
    }),
  );

  const reviewed = notesReviewed ? wiki : read(files.reviewed, wiki);
  const outdated = [];
  const noteFor = (key, name) => {
    const { text } = wiki[key][name];
    const note = EXTRACT_NOTES[key]?.[name];
    if (note && reviewed[key]?.[name]?.text === text) return note;
    if (note) outdated.push(`${key}: ${name}`);
    return text || undefined;
  };
  // Extracts keep their ID when they're renamed, so remember which wiki entry each ID goes with.
  const names = {};
  for (const { key } of maps) names[key] = { ...read(files.names, {})[key], ...read(files.learnedNames, {})[key] };
  const wikiNameOf = (key, extract) => {
    const name = api.mapText[extract.name] ?? extract.name;
    if (wiki[key]?.[name]) names[key][extract.id] = name;
    const known = names[key]?.[extract.id];
    return wiki[key]?.[known] ? known : undefined;
  };
  const markers = buildMarkers(maps, api, wiki, noteFor, wikiNameOf);
  if (outdated.length) warnings.push(`The wiki changed, so these show its text instead of our notes: ${outdated.join(', ')}`);

  const problems = findProblems(oldMarkers, markers);
  if (problems.length && !force) throw new Error(`The new data looks broken, so the old data was kept: ${problems.join('; ')}`);

  const firstRun = !Object.keys(oldMarkers).length;
  const changes = firstRun ? [] : describeChanges(oldMarkers, markers, maps);
  const { history } = readUpdates(files);
  if (changes.length) history.unshift({ time: now, changes });

  fs.mkdirSync(path.dirname(files.maps), { recursive: true });
  write(files.maps, maps);
  write(files.markers, markers);
  write(files.wiki, wiki, 1);
  write(files.learnedNames, names, 1);
  if (notesReviewed || !fs.existsSync(files.reviewed)) {
    write(files.reviewed, wiki, 1);
    write(files.names, names, 1);
  }
  write(files.updates, { checkedAt: now, warnings, history: history.slice(0, MAX_HISTORY) });
  return { changes, warnings };
}

if (process.argv[1] === import.meta.filename) {
  try {
    const { changes, warnings } = await updateData({
      force: process.argv.includes('--force'),
      notesReviewed: process.argv.includes('--notes-reviewed'),
    });
    for (const { map, lines } of changes) console.log(`\n${map}\n${lines.map((l) => `  ${l}`).join('\n')}`);
    if (!changes.length) console.log('Nothing has changed.');
    for (const warning of warnings) console.warn(`\nNote: ${warning}`);
  } catch (err) {
    console.error(`Update failed. ${err.message}`);
    process.exitCode = 1;
  }
}
