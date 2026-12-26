// Compares the old and new data: what to tell the player, and whether the new data looks broken.
import { near } from './build-markers.js';
import { IMAGE_HOSTS } from './sources.js';

const WHO = { 'pmc,scav': 'PMC and Scav', pmc: 'PMC only', scav: 'Scav only' };
const who = (extract) => WHO[extract.factions.join()] ?? 'unknown';

const samePlaces = (a, b) =>
  a.length === b.length && a.every((p) => b.some((q) => near(p, q))) && b.every((p) => a.some((q) => near(p, q)));

function extractChanges(before, after) {
  const all = (data) => [...data.extracts, ...data.unplaced.map((e) => ({ ...e, unplaced: true }))];
  const byName = (data) => Map.groupBy(all(data), (e) => e.wikiName ?? e.name);
  const [old, now] = [byName(before), byName(after)];
  const lines = [];
  for (const name of now.keys()) if (!old.has(name)) lines.push(`New extract: ${now.get(name)[0].name}`);
  for (const [name, was] of old) {
    const is = now.get(name);
    if (!is) {
      lines.push(`Extract removed: ${name}`);
      continue;
    }
    const [a, b] = [was[0], is[0]];
    const say = (text) => lines.push(`${b.name}: ${text}`);
    if (a.name !== b.name) lines.push(`Extract renamed: ${a.name} is now ${b.name}`);
    if (a.unplaced !== b.unplaced) say(b.unplaced ? 'position no longer known' : 'now has a pin');
    else if (!a.unplaced) {
      if (!samePlaces(was.map((e) => e.position), is.map((e) => e.position))) say('moved');
      if (who(a) !== who(b)) say(`now ${who(b)}, was ${who(a)}`);
    }
    if (Boolean(a.unconfirmed) !== Boolean(b.unconfirmed)) say(b.unconfirmed ? 'no longer on the wiki' : 'now confirmed by the wiki');
    if ((a.note ?? '') !== (b.note ?? '')) say(b.note ? `requirements changed: ${b.note}` : 'no longer needs anything');
  }
  return lines;
}

function questChanges(before, after) {
  const byId = (data) => new Map(data.quests.map((q) => [q.id, q]));
  const [old, now] = [byId(before), byId(after)];
  const lines = [];
  for (const [id, quest] of now) if (!old.has(id)) lines.push(`New quest: ${quest.name} (${quest.trader})`);
  for (const [id, was] of old) {
    const is = now.get(id);
    if (!is) {
      lines.push(`Quest removed: ${was.name} (${was.trader})`);
      continue;
    }
    const steps = (q) => q.objectives.map((o) => o.text).join('\n');
    const places = (q) => q.objectives.flatMap((o) => o.spots.map((s) => s.position));
    if (was.name !== is.name) lines.push(`Quest renamed: ${was.name} is now ${is.name}`);
    if (steps(was) !== steps(is)) lines.push(`Quest steps changed: ${is.name}`);
    if (!samePlaces(places(was), places(is))) lines.push(`Quest locations changed: ${is.name}`);
    if (was.level !== is.level) lines.push(`${is.name}: ${is.level ? `now needs level ${is.level}` : 'no longer needs a level'}, was ${was.level || 'none'}`);
  }
  return lines;
}

function lootChanges(before, after) {
  if (!before.containers) return []; // data from before loot was added
  const lines = [];
  const places = (list = []) => list.map(([x, y, z]) => ({ x, y, z }));
  for (const type of new Set([...Object.keys(before.containers), ...Object.keys(after.containers)])) {
    const [was, is] = [places(before.containers[type]), places(after.containers[type])];
    if (was.length !== is.length) lines.push(`${type}: now ${is.length}, was ${was.length}`);
    else if (/safe/i.test(type) && !samePlaces(was, is)) lines.push(`${type}: moved`);
  }
  const keys = (data) => new Set(data.locks.map((lock) => lock.key));
  const [old, now] = [keys(before), keys(after)];
  for (const key of now) if (!old.has(key)) lines.push(`New lock: ${key}`);
  for (const key of old) if (!now.has(key)) lines.push(`Lock removed: ${key}`);
  return lines;
}

/** Returns [{ map, lines }], leaving out maps where nothing a player would notice has changed. */
export function describeChanges(oldMarkers, newMarkers, maps) {
  const changes = [];
  for (const { key, name } of maps) {
    if (!oldMarkers[key]) {
      const { extracts, quests } = newMarkers[key];
      changes.push({ map: name, lines: [`New map, with ${extracts.length} extracts and ${quests.length} quests`] });
      continue;
    }
    const lines = [
      ...extractChanges(oldMarkers[key], newMarkers[key]),
      ...questChanges(oldMarkers[key], newMarkers[key]),
      ...lootChanges(oldMarkers[key], newMarkers[key]),
    ];
    if (lines.length) changes.push({ map: name, lines });
  }
  return changes;
}

const MIN_KEPT = 0.6; // losing more than this share at once is far more likely a fault than a patch
const MIN_COUNT = 5;

/** Reasons not to trust the new markers. Empty when they look fine. */
export function findProblems(oldMarkers, newMarkers) {
  const problems = [];
  for (const [key, old] of Object.entries(oldMarkers)) {
    const now = newMarkers[key];
    if (!now) {
      problems.push(`${key} has disappeared`);
      continue;
    }
    for (const kind of ['extracts', 'quests']) {
      // Compares names rather than counts, which also catches missing English text.
      const names = new Set(now[kind].flatMap((item) => [item.name, item.wikiName]));
      const had = old[kind].length;
      const kept = old[kind].filter((item) => names.has(item.name)).length;
      if ((had && !now[kind].length) || (had >= MIN_COUNT && kept < had * MIN_KEPT)) problems.push(`${key} kept only ${kept} of ${had} ${kind}`);
    }
    const boxes = (data) => Object.values(data.containers ?? {}).flat().length;
    if (boxes(old) >= MIN_COUNT && boxes(now) < boxes(old) * MIN_KEPT) problems.push(`${key} went from ${boxes(old)} loot containers to ${boxes(now)}`);
    const pins = (data) => data.quests.flatMap((q) => q.objectives.flatMap((o) => o.spots)).length;
    if (pins(old) >= MIN_COUNT && pins(now) < pins(old) * MIN_KEPT) problems.push(`${key} went from ${pins(old)} quest pins to ${pins(now)}`);
  }
  const places = Object.values(newMarkers).flatMap((data) => [
    ...data.extracts, ...data.locks, ...data.quests.flatMap((q) => q.objectives.flatMap((o) => o.spots)),
  ]);
  if (places.some(({ position: p }) => ![p.x, p.y, p.z].every(Number.isFinite))) problems.push('some positions are not numbers');
  if (Object.values(newMarkers).some((data) => data.extracts.some((e) => who(e) === 'unknown'))) problems.push('some extracts have an unknown faction');
  return problems;
}

/** Reasons not to trust new map calibration. A bad scale would put the player in the wrong place. */
export function findMapProblems(oldMaps, newMaps) {
  const problems = [];
  const numbers = (list, length) => Array.isArray(list) && list.length === length && list.every(Number.isFinite);
  for (const { key, name } of oldMaps) if (!newMaps.some((m) => m.key === key)) problems.push(`${name} has disappeared`);
  for (const map of newMaps) {
    if (!numbers(map.transform, 4) || !Number.isFinite(map.coordinateRotation) || !numbers(map.bounds?.flat(), 4)) {
      problems.push(`${map.name} has no usable scale`);
    }
    const images = [map, ...(map.layers ?? [])].flatMap((l) => [l.svgPath, l.tilePath]).filter(Boolean);
    if (!images.length || images.some((url) => !IMAGE_HOSTS.some((host) => url.startsWith(`${host}/`)))) {
      problems.push(`${map.name} has no image from a known site`);
    }
  }
  return problems;
}
