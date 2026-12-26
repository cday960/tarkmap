// Extract and quest pins, plus the side panel that filters them.
import { createLoot } from '/loot.js';
import { el } from '/dom.js';

const L = window.L;
const $ = (id) => document.getElementById(id);

const QUEST_LABEL_ZOOM = 3.5;
const SAME_SPOT_METRES = 3;
const WIDE_AREA_METRES = 60; // outline only, so the map stays readable underneath

/** One pin per place, even when several objectives of a quest share it. */
function questPlaces(quest) {
  const places = [];
  for (const { text, spots } of quest.objectives) {
    for (const { position: p, outline } of spots) {
      let place = places.find(
        ({ position: q }) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < SAME_SPOT_METRES,
      );
      if (!place) places.push((place = { position: p, outline, texts: [] }));
      place.texts.push(text);
    }
  }
  return places;
}

export function createMarkers({ toLatLng, detectFloor, load, save }) {
  let map = null;
  let data = null;
  let layer = null;
  let focused = null; // id of the quest last clicked in the list
  const hidden = new Set(JSON.parse(load('hiddenQuests', '[]')));
  const collapsed = new Set(JSON.parse(load('collapsedTraders', '[]')));
  const loot = createLoot({ load, save, addPin, detectFloor, toLatLng, onChange: drawPins });

  function addPin({ position, outline }, { className, glyph, label, details, color }) {
    const latLng = toLatLng(position.x, position.z);
    if (outline?.length > 2) {
      const wide = outline.some(([x, z]) => Math.hypot(x - position.x, z - position.z) > WIDE_AREA_METRES);
      L.polygon(outline.map(([x, z]) => toLatLng(x, z)), {
        pane: 'zones', color, weight: 1.5, fillOpacity: wide ? 0 : 0.15, dashArray: wide ? '4 6' : null, interactive: false,
      }).addTo(layer);
    }
    details = details.filter(Boolean);
    const icon = el('div', {}, el('b', { textContent: glyph }), el('span', { textContent: label }));
    const floor = detectFloor(position);
    const tip = el('div', {}, el('strong', { textContent: label }), ...details.map((d) => el('div', { textContent: d })));
    if (floor) tip.append(el('div', { textContent: `Floor: ${floor}` }));
    L.marker(latLng, { alt: label, icon: L.divIcon({ className: `pin ${className}`, iconSize: [22, 22], html: icon }) })
      .bindTooltip(tip, { className: 'pin-tip', direction: 'top', offset: [0, -10] })
      .addTo(layer);
  }

  // The search box narrows the list only, so pins you've ticked stay on the map while you type.
  function visibleQuests() {
    const startingOnly = $('quest-scope').value === 'starting';
    return data.quests.filter(
      (q) => (q.faction === 'Any' || q.faction === $('faction').value) && (q.starting || !startingOnly),
    );
  }

  function listedQuests() {
    const search = $('quest-search').value.trim().toLowerCase();
    return visibleQuests().filter((q) => q.name.toLowerCase().includes(search));
  }

  function drawPins() {
    layer?.remove();
    layer = L.layerGroup();
    const css = getComputedStyle(document.documentElement);
    const shown = { pmc: $('show-pmc').checked, scav: $('show-scav').checked };

    for (const extract of data.extracts) {
      if (!extract.factions.some((f) => shown[f])) continue;
      const both = extract.factions.length > 1;
      addPin(extract, {
        className: `extract ${both ? 'both' : extract.factions[0]} ${extract.unconfirmed ? 'unconfirmed' : ''}`,
        glyph: '⇥',
        label: extract.unconfirmed ? `${extract.name} ?` : extract.name,
        details: [
          both ? 'PMC and Scav extract' : extract.factions[0] === 'pmc' ? 'PMC extract' : 'Scav extract',
          extract.note,
          extract.unconfirmed && 'Not on the wiki. Check your in-game extract list before relying on it.',
        ].filter(Boolean),
        color: css.getPropertyValue(`--${extract.factions[0]}`),
      });
    }

    for (const quest of visibleQuests()) {
      if (hidden.has(quest.id)) continue;
      for (const place of questPlaces(quest)) {
        addPin(place, {
          className: quest.id === focused ? 'quest focused' : 'quest',
          glyph: '!',
          label: quest.name,
          details: place.texts,
          color: css.getPropertyValue('--quest'),
        });
      }
    }
    loot.draw(layer, data);
    layer.addTo(map);
  }

  function setHidden(quest, hide) {
    if (hide) hidden.add(quest.id);
    else hidden.delete(quest.id);
    save('hiddenQuests', JSON.stringify([...hidden]));
  }

  function goTo(quest) {
    focused = quest.id === focused ? null : quest.id; // a second click clears the highlight
    setHidden(quest, false);
    refresh();
    if (!focused) return;
    const points = questPlaces(quest).map(({ position }) => toLatLng(position.x, position.z));
    map.fitBounds(L.latLngBounds(points), { maxZoom: 5, padding: [60, 60] });
  }

  function questRow(quest, onTick) {
    const box = el('input', { type: 'checkbox', checked: !hidden.has(quest.id), ariaLabel: `Show ${quest.name}` });
    box.addEventListener('change', () => {
      setHidden(quest, !box.checked);
      onTick();
    });
    const hasPlace = quest.objectives.some((o) => o.spots.length);
    const name = el('button', { type: 'button', textContent: quest.name, disabled: !hasPlace, ariaPressed: String(quest.id === focused) });
    if (hasPlace) name.title = 'Highlight this quest';
    name.addEventListener('click', () => goTo(quest));
    if (quest.level > 1) name.append(el('small', { textContent: ` level ${quest.level}` }));
    const steps = quest.objectives.map((o) => el('li', { textContent: o.text }));
    return { box, row: el('div', { className: 'quest-row' }, box, name, el('ul', {}, ...steps)) };
  }

  /** A trader's name with an arrow that folds the quests away, and a box that ticks or unticks them all. */
  function traderGroup(trader, quests) {
    const all = el('input', { type: 'checkbox', ariaLabel: `Show all ${trader} quests` });
    const update = () => {
      const ticked = quests.filter((q) => !hidden.has(q.id)).length;
      all.checked = ticked === quests.length;
      all.indeterminate = ticked > 0 && ticked < quests.length;
    };
    const rows = quests.map((quest) =>
      questRow(quest, () => {
        update();
        drawPins();
      }),
    );
    all.addEventListener('change', () => {
      quests.forEach((quest) => setHidden(quest, !all.checked));
      rows.forEach(({ box }) => (box.checked = all.checked));
      drawPins();
    });
    update();

    const list = el('div', {}, ...rows.map(({ row }) => row));
    const toggle = el('button', { type: 'button', className: 'fold' }, trader, el('small', { textContent: ` ${quests.length}` }));
    const setOpen = (open) => {
      list.hidden = !open;
      toggle.ariaExpanded = String(open);
    };
    toggle.addEventListener('click', () => {
      const open = list.hidden;
      setOpen(open);
      if (open) collapsed.delete(trader);
      else collapsed.add(trader);
      save('collapsedTraders', JSON.stringify([...collapsed]));
    });
    // A search opens every trader with a match, without forgetting which ones were folded.
    setOpen(!collapsed.has(trader) || $('quest-search').value.trim() !== '');
    return el('section', {}, el('h2', {}, all, toggle), list);
  }

  function drawList() {
    const groups = Map.groupBy(listedQuests(), (quest) => quest.trader);
    $('quest-list').replaceChildren(...[...groups].map(([trader, quests]) => traderGroup(trader, quests)));
    $('no-quests').hidden = groups.size > 0;
    $('no-quests').textContent = data.quests.length ? 'No quests match.' : 'No quest data for this map yet.';
  }

  function drawUnplaced() {
    $('unplaced').replaceChildren(
      ...data.unplaced.map(({ name, note }) =>
        el('li', {}, el('strong', { textContent: `${name} (no exact spot known)` }), ` ${note ?? ''}`),
      ),
    );
  }

  function refresh() {
    drawPins();
    drawList();
  }

  function setAll(hide) {
    listedQuests().forEach((q) => setHidden(q, hide));
    refresh();
  }

  for (const id of ['show-pmc', 'show-scav']) {
    $(id).checked = load(id, 'true') === 'true';
    $(id).addEventListener('change', () => {
      save(id, $(id).checked);
      drawPins();
    });
  }
  $('faction').value = load('faction', 'USEC');
  $('faction').addEventListener('change', () => {
    save('faction', $('faction').value);
    refresh();
  });
  $('quest-scope').value = load('questScope', 'all');
  $('quest-scope').addEventListener('change', () => {
    save('questScope', $('quest-scope').value);
    refresh();
  });
  $('quest-search').addEventListener('input', drawList);
  $('quests-all').addEventListener('click', () => setAll(false));
  $('quests-none').addEventListener('click', () => setAll(true));

  return {
    /** Swaps in fresh data for the map on screen, without moving the view. */
    replaceData(mapMarkers) {
      data = mapMarkers;
      if (!data) return;
      drawUnplaced();
      loot.drawFilters(data);
      refresh();
    },
    /** Call after the Leaflet map is recreated. mapMarkers is undefined for maps without data. */
    showOn(nextMap, mapMarkers) {
      map = nextMap;
      data = mapMarkers;
      layer = null;
      focused = null;
      if (!data) return;
      $('quest-search').value = '';
      drawUnplaced();
      loot.drawFilters(data);
      map.createPane('zones').style.zIndex = 450; // above the map image, below the pins
      map.createPane('loot').style.zIndex = 460;
      const toggleLabels = () =>
        map.getContainer().classList.toggle('zoomed-in', map.getZoom() >= QUEST_LABEL_ZOOM);
      map.on('zoomend', toggleLabels);
      toggleLabels();
      refresh();
    },
  };
}
