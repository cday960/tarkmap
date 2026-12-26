// The Settings button and window.
const $ = (id) => document.getElementById(id);
const post = (url) => fetch(url, { method: 'POST' });

function describe({ watching, screenshots, canChoose }) {
  const change = canChoose ? '' : ' To use another folder, start the app with its path: node src/server/server.js "D:\\path\\to\\Screenshots"';
  if (!watching) return `This folder doesn't exist. Tarkov creates it when you take your first screenshot.${change}`;
  if (!screenshots) return `Watching, but there were no Tarkov screenshots in it at the start. If you've taken some, this may be the wrong folder.${change}`;
  return `Watching. Found ${screenshots} Tarkov screenshot${screenshots === 1 ? '' : 's'} in it.${change}`;
}

export function createSettings() {
  $('settings-open').addEventListener('click', () => $('settings').showModal());
  $('settings-close').addEventListener('click', () => $('settings').close());
  $('settings-choose').addEventListener('click', () => post('/choose-folder'));
  $('settings-default').addEventListener('click', () => post('/default-folder'));

  return {
    onStatus(status) {
      $('settings-folder').textContent = status.folder;
      $('settings-status').textContent = describe(status);
      $('settings-choose').hidden = !status.canChoose;
      $('settings-default').hidden = !(status.canChoose && status.custom);
      $('settings-version').textContent = `Tarkmap ${status.version}`;
    },
  };
}
