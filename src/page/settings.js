// The Settings button and window.
const $ = (id) => document.getElementById(id);
const post = (url) => fetch(url, { method: 'POST' });

function describe({ watching, screenshots, canChoose }) {
  const change = canChoose ? '' : ' To use another folder, start the app with its path: node src/server/server.js "D:\\path\\to\\Screenshots"';
  if (!watching) return `This folder doesn't exist. Tarkov creates it when you take your first screenshot.${change}`;
  if (!screenshots) return `Watching, but there were no Tarkov screenshots in it at the start. If you've taken some, this may be the wrong folder.${change}`;
  return `Watching. Found ${screenshots} Tarkov screenshot${screenshots === 1 ? '' : 's'} in it.${change}`;
}

const TOGGLES = ['zoomButtons', 'mapCredit', 'windowButtons'];

export function createSettings() {
  const form = $('pin-options');
  let sending = null;

  const quick = $('quick-opacity'); // the same setting, on the pinned map

  function showOpacity() {
    $('pin-opacity').textContent = `${form.opacity.value}%`;
    quick.value = form.opacity.value;
  }

  quick.addEventListener('input', () => {
    form.opacity.value = quick.value;
    form.dispatchEvent(new Event('input'));
  });

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', () => {
    showOpacity();
    // Dragging the slider fires this constantly, so send the latest at most every 50 ms.
    sending ??= setTimeout(() => {
      sending = null;
      const options = new URLSearchParams({ opacity: form.opacity.value });
      for (const name of TOGGLES) options.set(name, form[name].checked);
      post(`/pin-options?${options}`);
    }, 50);
  });

  for (const action of ['minimize', 'maximize', 'close']) {
    $(`window-${action}`).addEventListener('click', () => post(`/${action}`));
  }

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
      $('settings-version').textContent = `Tarkmap ${status.version}.`;

      const { canPin, pinned, pinOptions } = status;
      form.hidden = !canPin;
      if (!canPin) return;
      const root = document.documentElement.classList;
      root.toggle('pinned', pinned);
      for (const name of TOGGLES) root.toggle(`no-${name}`, !pinOptions[name]);
      // Mid-change, the form is newer than this.
      if (sending || document.querySelector('input[type=range]:active')) return;
      form.opacity.value = pinOptions.opacity;
      for (const name of TOGGLES) form[name].checked = pinOptions[name];
      showOpacity();
    },
  };
}
