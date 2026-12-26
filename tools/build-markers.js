// Turns tarkov.dev and wiki data into the extracts and quests the page draws. No network or files here.

// Some maps have a second version in the API, with the same layout but partly different quests.
const VARIANTS = {
  factory: { 'night-factory': 'night raids only' },
  'ground-zero': { 'ground-zero-21': 'level 21+ raids only' },
  'the-lab': { 'the-lab-dark': 'dark version only' },
};

// The API doesn't label early quests, and unlock levels are mostly blank. Quest XP comes in
// fixed tiers though, and the first tier pays 3000, so that is what counts as a starting quest.
const STARTING_XP = 3000;
const MAX_START_LEVEL = 1; // leaves out event quests that share the XP tier
const SAME_SPOT_METRES = 10;

const round = (n) => Math.round(n * 100) / 100;
const point = ({ x, y, z }) => ({ x: round(x), y: round(y), z: round(z) });
const outline = (area) => area.outline?.map((p) => [round(p.x), round(p.z)]);
export const near = (a, b, metres = SAME_SPOT_METRES) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < metres;

function objectiveSpots(objective, mapIds) {
  const spots = [];
  const add = (spot) => {
    if (!spots.some((s) => near(s.position, spot.position))) spots.push(spot);
  };
  for (const zone of objective.zones ?? []) {
    if (mapIds.includes(zone.map)) add({ position: point(zone.position), outline: outline(zone) });
  }
  for (const { map, positions } of objective.possibleLocations ?? []) {
    if (mapIds.includes(map)) positions.forEach((p) => add({ position: point(p) }));
  }
  return spots;
}

// How many of the trader's other quests must be finished first.
function unlockOrder(task) {
  const counter = task.otherRequirements?.find((r) => r.type === 'globalVariable');
  return (counter?.value ?? 0) + (task.taskRequirements.length ? 100 : 0);
}

function mapQuests(map, variants, tasks, text, traders) {
  const mapIds = [map.id, ...variants.map((v) => v.id)];
  const describe = (objective) => {
    const description = text[objective.description] ?? objective.type;
    const variant = !objective.maps.includes(map.id) && variants.find((v) => objective.maps.includes(v.id));
    return variant ? `${description} (${variant.label})` : description;
  };
  const seen = new Set();
  return Object.values(tasks)
    .map((task) => ({
      id: task.id,
      name: (text[task.name] ?? task.normalizedName).replace(/ \[PV[EP] ZONE\]$/, ''),
      trader: traders[`${task.trader} Nickname`] ?? 'Unknown',
      faction: task.factionName,
      starting: task.experience === STARTING_XP && task.minPlayerLevel <= MAX_START_LEVEL,
      level: task.minPlayerLevel,
      order: unlockOrder(task),
      wiki: task.wikiLink,
      objectives: task.objectives
        .filter((o) => o.maps?.some((id) => mapIds.includes(id)))
        .map((o) => ({ text: describe(o), spots: objectiveSpots(o, mapIds) })),
    }))
    .filter((quest) => {
      // A few quests are in the API twice with identical steps.
      const content = JSON.stringify([quest.name, quest.faction, quest.objectives]);
      return quest.objectives.length && !seen.has(content) && seen.add(content);
    })
    .sort((a, b) => a.trader.localeCompare(b.trader) || b.starting - a.starting || a.level - b.level || a.order - b.order || a.name.localeCompare(b.name));
}

// Some maps list extracts copied from another map, at that other map's coordinates.
function belongsElsewhere(extract, map, { mapData }, wikiNameOf) {
  return Object.values(mapData.maps).some(
    (other) =>
      other !== map &&
      other.extracts.some(
        (e) => e.name === extract.name && near(e.position, extract.position) && wikiNameOf(other.normalizedName, e),
      ),
  );
}

function mapExtracts(map, sources, wiki, noteFor, wikiNameOf) {
  const key = map.normalizedName;
  const listed = wiki[key] ?? {};
  const merged = [];
  for (const extract of map.extracts) {
    const name = sources.mapText[extract.name] ?? extract.name;
    const factions = extract.faction === 'shared' ? ['pmc', 'scav'] : [extract.faction];
    const position = point(extract.position);
    const wikiName = wikiNameOf(key, extract);
    if (!wikiName && belongsElsewhere(extract, map, sources, wikiNameOf)) continue;
    const twin = merged.find((e) => (e.wikiName ?? e.name) === (wikiName ?? name) && near(e.position, position));
    if (twin) {
      twin.factions = [...new Set([...twin.factions, ...factions])].sort();
      // PMCs and Scavs can see different names for the same exit.
      if (!twin.name.split(' / ').includes(name)) twin.name += ` / ${name}`;
    } else merged.push({ name, wikiName, factions, position, outline: outline(extract) });
  }
  for (const extract of merged) {
    const entry = listed[extract.wikiName];
    if (!entry) extract.unconfirmed = true;
    if (entry?.factions) extract.factions = entry.factions;
    const note = entry && noteFor(key, extract.wikiName);
    if (note) extract.note = note;
  }
  // Real extracts the API has no position for. The panel lists them without a pin.
  const unplaced = Object.keys(listed)
    .filter((name) => !merged.some((e) => e.wikiName === name))
    .map((name) => ({ name, note: noteFor(key, name) }));
  return { extracts: merged, unplaced };
}

// These keys are also on containers on other maps, by mistake. Per the wiki, the cottage key's extra
// safes on Streets are always empty, and the Factory key isn't listed as opening anything off Factory.
const KEY_HOME_MAP = {
  'Factory emergency exit key': 'factory',
  'USEC cottage first safe key': 'lighthouse',
  'USEC cottage second safe key': 'lighthouse',
};
const SAME_LOCK_METRES = 2;

function mapLoot(map, { mapData, mapText, itemText }) {
  const containers = {};
  for (const { lootContainer, position: p } of map.lootContainers ?? []) {
    const container = mapData.lootContainers[lootContainer];
    const type = mapText[container?.name] ?? container?.normalizedName ?? 'Unknown container';
    (containers[type] ??= []).push([round(p.x), round(p.y), round(p.z)]);
  }
  const locks = [];
  for (const lock of map.locks ?? []) {
    const key = itemText[`${lock.key} Name`] ?? 'Unknown key';
    const container = lock.lockType === 'trunk'; // a car, safe or other box instead of a door
    if (container && KEY_HOME_MAP[key] && KEY_HOME_MAP[key] !== map.normalizedName) continue;
    const position = point(lock.position);
    // Double doors are listed once per side.
    if (locks.some((l) => l.key === key && near(l.position, position, SAME_LOCK_METRES))) continue;
    locks.push({ key, position, container });
  }
  return { containers, locks };
}

/**
 * `wiki` is { mapKey: { extractName: { factions, text } } }; noteFor(mapKey, wikiName) returns the text to show.
 * wikiNameOf(mapKey, apiExtract) returns its name on the wiki, which can lag behind the game's, or undefined.
 */
export function buildMarkers(maps, sources, wiki, noteFor, wikiNameOf) {
  const find = (name) => Object.values(sources.mapData.maps).find((m) => m.normalizedName === name);
  const result = {};
  for (const { key } of maps) {
    const map = find(key);
    if (!map) {
      result[key] = { extracts: [], unplaced: [], quests: [], containers: {}, locks: [] }; // drawn, but not in the API yet
      continue;
    }
    const variants = Object.entries(VARIANTS[key] ?? {}).flatMap(([name, label]) => {
      const variant = find(name);
      return variant ? [{ id: variant.id, label }] : [];
    });
    result[key] = {
      ...mapExtracts(map, sources, wiki, noteFor, wikiNameOf),
      ...mapLoot(map, sources),
      quests: mapQuests(map, variants, sources.taskData.tasks, sources.taskText, sources.traders),
    };
  }
  return result;
}
