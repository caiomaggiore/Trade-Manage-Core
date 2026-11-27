(function () {
  const PLATFORMS = {
    'pocket-option': 'Pocket Option',
    'iq-option': 'IQ Option'
  };
  const HOSTS = {
    'pocket-option': ['https://pocketoption.com/*', 'https://www.pocketoption.com/*'],
    'iq-option': ['https://iqoption.com/*', 'https://www.iqoption.com/*']
  };
  let platformId = 'pocket-option';

  function memoryKey() {
    return `tmcPairMemory:${platformId}`;
  }

  function clock(value) {
    const time = Number(value);
    if (!time) return '-';
    return new Date(time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function sideText(side) {
    if (side === 'up') return 'alta';
    if (side === 'down') return 'baixa';
    if (side === 'flat') return 'lateral';
    return '-';
  }

  function nextAt(item) {
    return Number(item.nextAt || item.until || 0);
  }

  function cell(text) {
    const item = document.createElement('td');
    item.textContent = text;
    return item;
  }

  function fill(body, rows, columns, emptyText) {
    if (!body) return;
    body.replaceChildren();
    if (!rows.length) {
      const row = document.createElement('tr');
      const empty = document.createElement('td');
      empty.colSpan = columns;
      empty.textContent = emptyText;
      row.appendChild(empty);
      body.appendChild(row);
      return;
    }
    rows.forEach((item) => {
      const row = document.createElement('tr');
      const values = columns === 4
        ? [item.pair || '-', clock(item.readAt), sideText(item.side || (item.kind === 'lateral' ? 'flat' : null)), item.strength || '-']
        : [item.pair || '-', clock(item.readAt), clock(nextAt(item)), sideText(item.side || (item.kind === 'lateral' ? 'flat' : null)), item.strength || '-'];
      values.forEach((text) => row.appendChild(cell(text)));
      body.appendChild(row);
    });
  }

  function isLateral(item) {
    return item.kind === 'lateral' || item.side === 'flat' || sideText(item.side) === 'lateral';
  }

  function render(items) {
    const now = Date.now();
    const list = Array.isArray(items) ? items.filter((item) => item && item.pair) : [];
    const lateral = list.filter(isLateral).sort((a, b) => nextAt(a) - nextAt(b));
    const rest = list.filter((item) => !isLateral(item));
    const clear = (item) => item.side === 'up' || item.side === 'down';
    const waiting = rest.filter((item) => !clear(item) || nextAt(item) > now).sort((a, b) => nextAt(a) - nextAt(b));
    const free = rest.filter((item) => clear(item) && nextAt(item) <= now).sort((a, b) => (b.readAt || 0) - (a.readAt || 0));
    fill(document.getElementById('freeBody'), free, 4, 'Nenhuma tendência liberada');
    fill(document.getElementById('waitBody'), waiting, 5, 'Nenhuma tendência em espera');
    fill(document.getElementById('flatBody'), lateral, 5, 'Nenhuma moeda lateral');
  }

  function show() {
    const room = document.getElementById('memoryRoom');
    if (room) room.textContent = PLATFORMS[platformId] || PLATFORMS['pocket-option'];
    chrome.storage.local.get(memoryKey(), (saved) => render(saved[memoryKey()]));
  }

  async function send(message) {
    const open = await chrome.tabs.query({ url: HOSTS[platformId] || HOSTS['pocket-option'] });
    const tab = open.find((item) => item.active) || open.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
    if (!tab?.id) throw new Error('sala fechada');
    return chrome.tabs.sendMessage(tab.id, Object.assign({ broker: platformId }, message));
  }

  document.addEventListener('DOMContentLoaded', () => {
    const version = document.getElementById('app-version');
    if (version) version.textContent = chrome.runtime.getManifest?.().version || '-';
    chrome.storage.local.get('tmcPlatform', (saved) => {
      platformId = PLATFORMS[saved.tmcPlatform] ? saved.tmcPlatform : 'pocket-option';
      show();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.tmcPlatform) {
        platformId = PLATFORMS[changes.tmcPlatform.newValue] ? changes.tmcPlatform.newValue : 'pocket-option';
        show();
      }
      if (changes[memoryKey()]) render(changes[memoryKey()].newValue);
    });
    const clearButton = document.getElementById('clearMemory');
    if (clearButton) {
      clearButton.addEventListener('click', async () => {
        try {
          await send({ action: 'CLEAR_MEMORY' });
        } catch (error) {
          chrome.storage.local.set({ [memoryKey()]: [] });
        }
        show();
      });
    }
    const exportButton = document.getElementById('exportData');
    if (exportButton) {
      exportButton.addEventListener('click', () => {
        if (window.tmcExportBooks) window.tmcExportBooks(platformId, 'memoria');
      });
    }
    setInterval(show, 5000);
  });
})();
