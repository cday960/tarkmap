// The Updates button and window: when data was last checked, and what changed.
import { el } from '/dom.js';

const $ = (id) => document.getElementById(id);

const when = (time) => new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const countLines = (entries) => entries.flatMap((e) => e.changes.flatMap((c) => c.lines)).length;

export function createUpdates({ load, save, onNewData }) {
  let log = null;
  let status = { running: false, error: null };

  function draw() {
    if ($('updates').open) save('seenUpdate', log.history[0]?.time ?? 0);
    const seen = Number(load('seenUpdate', '0'));
    const unseen = countLines(log.history.filter((entry) => entry.time > seen));
    $('updates-open').textContent = unseen ? `Updates (${unseen} new)` : 'Updates';
    $('updates-open').classList.toggle('attention', unseen > 0 || Boolean(status.error));
    $('updates-check').disabled = status.running;

    const checked = log.checkedAt ? `Last checked ${when(log.checkedAt)}.` : 'Not checked yet.';
    $('updates-status').textContent = status.running
      ? 'Checking for updates…'
      : status.error
        ? `The last check didn't work, so you still have the earlier data. ${status.error}. ${checked}`
        : `${checked} It checks each time you start the app.`;

    $('updates-warnings').replaceChildren(...log.warnings.map((text) => el('li', { textContent: text })));
    $('updates-history').replaceChildren(
      ...log.history.flatMap(({ time, changes }) => [
        el('h2', { textContent: when(time) }),
        ...changes.map(({ map, lines }) =>
          el('details', { open: lines.length <= 12 },
            el('summary', { textContent: `${map} (${lines.length})` }),
            el('ul', {}, ...lines.map((text) => el('li', { textContent: text }))),
          ),
        ),
      ]),
    );
    if (!log.history.length) $('updates-history').textContent = 'Changes will be listed here once there are some.';
  }

  async function onStatus(next) {
    status = next;
    const before = log?.checkedAt;
    if (!status.running) {
      const latest = await (await fetch('/updates.json')).json();
      const isNew = before !== undefined && latest.checkedAt !== before;
      log = latest;
      if (isNew) await onNewData();
    }
    if (log) draw();
  }

  $('updates-open').addEventListener('click', () => {
    if (!log) return;
    $('updates').showModal();
    draw();
  });
  $('updates-close').addEventListener('click', () => $('updates').close());
  $('updates-check').addEventListener('click', () => fetch('/update', { method: 'POST' }));

  return { onStatus };
}
