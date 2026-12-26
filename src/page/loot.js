// Safes, locked doors and other loot containers, plus their filters in the side panel.
import { el } from '/dom.js';

const L = window.L;
const STACKED_METRES = 2.5; // things above each other on different floors share a pin

// Containers missing from this list land in Other, so new types still show up after a patch.
const GROUPS = [
  { id: 'safes', name: 'Safes', color: '#ffb84d', glyph: 'S', on: true, types: ['Safe', 'Bank safe'] },
  { id: 'locks', name: 'Locked doors and cars', color: '#ff8f8f', glyph: 'K' },
  { id: 'stashes', name: 'Hidden stashes', color: '#c8e06a', types: ['Buried barrel cache', 'Ground cache', "Shturman's Stash"] },
  { id: 'weapons', name: 'Weapons and ammo', color: '#ff9d5c', types: ['Weapon box', 'Wooden ammo box', 'Grenade box'] },
  { id: 'medical', name: 'Medical', color: '#ff7eb6', types: ['Medbag', 'Medcase', 'Medical supply crate'] },
  { id: 'tech', name: 'Tech and tools', color: '#5fd4d0', types: ['PC block', 'Toolbox', 'Technical supply crate'] },
  { id: 'cash', name: 'Cash registers', color: '#f0e68c', types: ['Cash register', 'Bank cash register'] },
  { id: 'bags', name: 'Bags, coats, drawers', color: '#b0b8ff', types: ['Duffle bag', 'Plastic suitcase', 'Jacket', 'Drawer'] },
  { id: 'crates', name: 'Crates and food', color: '#d9b48f', types: ['Wooden crate', 'Ration supply crate'] },
  { id: 'bodies', name: 'Bodies', color: '#c4c4c4', types: ['Dead Scav', 'Scav body', 'PMC body', 'Civilian body', 'Lab technician body'] },
  { id: 'other', name: 'Other', color: '#ffffff' },
];
const KNOWN_TYPES = new Set(GROUPS.flatMap((group) => group.types ?? []));

/** Everything in a group on this map, as { name, position, note }. */
function itemsIn(group, { containers, locks }) {
  const isSafe = (lock) => lock.container && /safe key$/i.test(lock.key);
  if (group.id === 'locks') {
    return locks.filter((lock) => !isSafe(lock)).map(({ key, position, container }) => ({
      name: key, position, note: `Locked ${container ? 'car or container' : 'door'}. Needs this key.`,
    }));
  }
  const types = group.types ?? Object.keys(containers).filter((type) => !KNOWN_TYPES.has(type));
  const items = types.flatMap((type) => (containers[type] ?? []).map(([x, y, z]) => ({ name: type, position: { x, y, z } })));
  if (group.id === 'safes') {
    items.push(...locks.filter(isSafe).map(({ key, position }) => ({ name: 'Locked safe', position, note: `Needs the ${key}.` })));
  }
  return items;
}

function stack(items) {
  const stacks = [];
  for (const item of items) {
    const { x, z } = item.position;
    const match = stacks.find(([{ position: p }]) => Math.hypot(p.x - x, p.z - z) < STACKED_METRES);
    if (match) match.push(item);
    else stacks.push([item]);
  }
  return stacks;
}

export function createLoot({ load, save, addPin, detectFloor, toLatLng, onChange }) {
  const isOn = (group) => load(`loot-${group.id}`, String(Boolean(group.on))) === 'true';

  function drawPins(group, items) {
    for (const pile of stack(items)) {
      const names = [...new Set(pile.map((item) => item.name))];
      const label = names.length > 1 ? `${names[0]} +${names.length - 1}` : pile.length > 1 ? `${names[0]} ×${pile.length}` : names[0];
      const floors = pile.map((item) => `${item.name}: ${detectFloor(item.position) ?? 'Ground'}`);
      addPin(pile[0], {
        className: `loot ${group.id}`,
        glyph: group.glyph,
        label,
        details: [...new Set(pile.map((item) => item.note)), ...(pile.length > 1 ? floors : [])],
        color: group.color,
      });
    }
  }

  // There can be over a thousand of these, so they're drawn on one canvas instead of as separate pins.
  function drawDots(group, items, layer, renderer) {
    for (const { name, position } of items) {
      const floor = detectFloor(position);
      L.circleMarker(toLatLng(position.x, position.z), {
        renderer, pane: 'loot', radius: 5, weight: 1.5, color: '#14171a', fillColor: group.color, fillOpacity: 1,
      })
        .bindTooltip(el('div', { textContent: floor ? `${name} (${floor})` : name }), { className: 'pin-tip', direction: 'top', offset: [0, -4] })
        .addTo(layer);
    }
  }

  return {
    draw(layer, data) {
      const renderer = L.canvas({ pane: 'loot', padding: 0.3 });
      for (const group of GROUPS) {
        if (!isOn(group)) continue;
        const items = itemsIn(group, data);
        if (group.glyph) drawPins(group, items);
        else drawDots(group, items, layer, renderer);
      }
    },

    drawFilters(data) {
      const rows = GROUPS.flatMap((group) => {
        const count = itemsIn(group, data).length;
        if (!count) return [];
        const box = el('input', { type: 'checkbox', checked: isOn(group) });
        box.addEventListener('change', () => {
          save(`loot-${group.id}`, box.checked);
          onChange();
        });
        const key = el('i', { className: 'key dot' });
        key.style.setProperty('--c', group.color);
        return [el('label', {}, box, key, group.name, el('small', { textContent: count }))];
      });
      document.getElementById('loot-filters').replaceChildren(...rows);
      document.getElementById('loot').hidden = !rows.length;
    },
  };
}
