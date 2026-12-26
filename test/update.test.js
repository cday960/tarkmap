import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, test } from 'node:test';
import { parseWikiExtracts } from '../src/updater/sources.js';
import { dataFiles, updateData } from '../src/updater/update-data.js';

const TABLE = `==Extractions==
{| class="wikitable"
!Extraction
!Name
!Faction
!Requirements
!Notes
|-
![[File:Gate.png|240px]]
! style="text-align: left;" |ZB-014
|PMC
|Green flares = Open
[[File:ZB-014-key-Icon.png|frameless|64px|link=ZB-014 key]]
|
|-
![[File:Tunnel.png|240px]]
! style="text-align: left;" |Smugglers' Tunnel<br/><font color="red">'''Note:'''</font> This extraction does currently not work.
|All
| -
|
|-
!
!  |Outskirts
|All
| -
|There are [[border snipers|snipers]].
|}
==Transits==
|-
!
!  |Transit to Factory
|All
| -
|`;

test('reads extracts from a wiki table', () => {
  assert.deepEqual(parseWikiExtracts(TABLE), {
    'ZB-014': { factions: ['pmc'], text: 'Green flares = Open ZB-014 key' },
    Outskirts: { factions: ['pmc', 'scav'], text: 'There are snipers.' },
  });
});

const FLARES = 'Green flares = Open ZB-014 key';
const HOST = 'https://assets.tarkov.dev';
let files;
let world; // what the fake websites currently say
let sources;

const spot = (x) => ({ map: 'w', position: { x, y: 0, z: 0 } });
const task = (id, x) => ({
  id, name: id, normalizedName: id, trader: 't', factionName: 'Any', experience: 10000, minPlayerLevel: 0, taskRequirements: [],
  objectives: [{ description: `${id} step`, type: 'visit', maps: ['w'], zones: [spot(x)] }],
});
const box = (x) => ({ lootContainer: 's', position: { x, y: 0, z: 0 } });
const extract = (name, x, faction = 'pmc') => ({ id: name, name, faction, position: { x, y: 0, z: 0 } });

beforeEach(() => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tarkmap-'));
  fs.mkdirSync(path.join(root, 'src', 'updater'), { recursive: true });
  files = dataFiles(root);
  world = {
    api: {
      mapData: { maps: { w: { id: 'w', normalizedName: 'woods', extracts: [extract('ZB-014', 0), extract('Outskirts', 50, 'shared')], lootContainers: [box(1), box(2)], locks: [{ key: 'k', position: { x: 5, y: 0, z: 0 } }] } }, lootContainers: { s: { name: 's Name', normalizedName: 'safe' } } },
      mapText: { 's Name': 'Safe' }, itemText: { 'k Name': 'Test key' }, taskText: {}, traders: {},
      taskData: { tasks: ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => task(id, i * 100)) },
    },
    maps: [{ key: 'woods', name: 'Woods', transform: [1, 0, 1, 0], coordinateRotation: 180, bounds: [[0, 0], [1, 1]], svgPath: `${HOST}/w.svg` }],
    wiki: { 'ZB-014': { factions: ['pmc'], text: FLARES }, Outskirts: { factions: ['pmc', 'scav'], text: '' } },
  };
  sources = {
    fetchApi: async () => structuredClone(world.api),
    fetchCalibration: async () => structuredClone(world.maps),
    fetchWikiExtracts: async () => {
      if (!world.wiki) throw new Error('HTTP 503');
      return structuredClone(world.wiki);
    },
  };
});

const update = (options) => updateData({ files, sources, ...options });
const markers = () => JSON.parse(fs.readFileSync(files.markers)).woods;
const linesOf = ({ changes }) => changes.flatMap((c) => c.lines);

test('reports what a patch changed, then nothing the next time', async () => {
  await update();
  world.api.mapData.maps.w.extracts[1].position.x = 300;
  world.api.mapData.maps.w.extracts.push(extract('New Gate', 500, 'scav'));
  world.api.taskData.tasks.shift();
  world.api.taskData.tasks.push(task('g', 900));
  world.api.taskData.tasks[0].minPlayerLevel = 12;
  assert.deepEqual(linesOf(await update()), [
    'New extract: New Gate', 'Outskirts: moved', 'New quest: g (Unknown)', 'Quest removed: a (Unknown)', 'b: now needs level 12, was none',
  ]);
  assert.deepEqual(linesOf(await update()), []);
  assert.equal(JSON.parse(fs.readFileSync(files.updates)).history.length, 1);
});

test('recognises a renamed extract while the wiki still has its old name', async () => {
  await update();
  world.api.mapText['ZB-014'] = 'UN Bunker';
  assert.deepEqual(linesOf(await update()), ['Extract renamed: ZB-014 is now UN Bunker']);
  const [extract] = markers().extracts;
  assert.equal(extract.unconfirmed, undefined);
  assert.match(extract.note, /ZB-014 key/);
  world.wiki['UN Bunker'] = world.wiki['ZB-014'];
  delete world.wiki['ZB-014'];
  await update();
  assert.equal(markers().extracts[0].unconfirmed, undefined);
  assert.deepEqual(markers().unplaced, []);
});

test('reports loot and locked door changes', async () => {
  await update();
  assert.deepEqual(markers().containers, { Safe: [[1, 0, 0], [2, 0, 0]] });
  world.api.mapData.maps.w.lootContainers.push(box(90));
  world.api.mapData.maps.w.locks = [];
  assert.deepEqual(linesOf(await update()), ['Safe: now 3, was 2', 'Lock removed: Test key']);
});

test('keeps the old files when the new data looks broken, unless forced', async () => {
  await update();
  const before = fs.readFileSync(files.markers, 'utf8');
  world.api.taskData.tasks = world.api.taskData.tasks.slice(0, 2);
  await assert.rejects(update(), /woods kept only 2 of 6 quests/);
  assert.equal(fs.readFileSync(files.markers, 'utf8'), before);
  await update({ force: true });
  assert.equal(markers().quests.length, 2);
});

test('rejects data whose English names have gone missing', async () => {
  world.api.taskText = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => [id, `Quest ${id}`]));
  await update();
  world.api.taskText = {};
  await assert.rejects(update(), /kept only 0 of 6 quests/);
});

test('uses the saved wiki page when the wiki is down', async () => {
  await update();
  world.wiki = null;
  const { changes, warnings } = await update();
  assert.deepEqual(changes, []);
  assert.match(warnings[0], /saved wiki page for Woods/);
  assert.ok(!markers().extracts[0].unconfirmed);
});

test('drops our note once the wiki text it was based on changes', async () => {
  await update();
  assert.match(markers().extracts[0].note, /Open only when green flares are lit/);
  world.wiki['ZB-014'].text = 'Always open';
  const { warnings } = await update();
  assert.equal(markers().extracts[0].note, 'Always open');
  assert.match(warnings[0], /woods: ZB-014/);
  await update({ notesReviewed: true });
  assert.match(markers().extracts[0].note, /Open only when green flares are lit/);
});

test('keeps the old map scale if the new one is unusable, and picks up new maps', async () => {
  await update();
  world.maps[0].transform = [1, null, 1, 0];
  assert.match((await update()).warnings[0], /Woods has no usable scale/);
  world.maps[0].transform = [1, 0, 1, 0];
  world.maps.push({ ...world.maps[0], key: 'end-of-the-line', name: 'End of the Line' });
  assert.deepEqual(linesOf(await update()), ['New map, with 0 extracts and 0 quests']);
});
