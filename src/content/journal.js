(function () {
  const PLATFORMS = {
    'pocket-option': 'Pocket Option',
    'iq-option': 'IQ Option'
  };
  const HOSTS = {
    'pocket-option': ['https://pocketoption.com/*', 'https://www.pocketoption.com/*'],
    'iq-option': ['https://iqoption.com/*', 'https://www.iqoption.com/*']
  };
  const KINDS = {
    leitura: 'Leitura',
    espera: 'Espera',
    passou: 'Passou',
    entrada: 'Entrada',
    fechamento: 'Fechou',
    passo: 'Passo'
  };
  let platformId = 'pocket-option';

  function journalKey() {
    return `tmcDecisionLog:${platformId}`;
  }

  function clock(value) {
    const time = Number(value);
    if (!time) return '-';
    return new Date(time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function duration(row) {
    const seconds = Math.max(0, Math.round((Number(row.until || row.at) - Number(row.at || 0)) / 1000));
    if (seconds < 2) return '-';
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`;
  }

  function priceText(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '-';
    return number.toFixed(Math.abs(number) >= 20 ? 3 : 5);
  }

  function gapText(row) {
    const gap = row.nearGap != null ? row.nearGap : row.lastGap;
    const number = Number(gap);
    if (!Number.isFinite(number)) return '-';
    const digits = Math.abs(number) >= 20 ? 3 : 5;
    const sign = number > 0 ? '+' : '';
    return `${sign}${number.toFixed(digits)}`;
  }

  function cell(text) {
    const item = document.createElement('td');
    item.textContent = text;
    return item;
  }

  function render(items) {
    const body = document.getElementById('journalBody');
    const count = document.getElementById('journalCount');
    const rows = Array.isArray(items) ? items.filter((item) => item && item.at) : [];
    if (count) {
      count.textContent = rows.length
        ? `${rows.length} registros nos últimos 2 dias. A tabela mostra os 120 mais recentes. A exportação traz todos.`
        : '0 registros. O diário começa a encher quando o ciclo estiver ligado nesta versão.';
    }
    if (!body) return;
    body.replaceChildren();
    const shown = rows.slice().sort((a, b) => b.at - a.at).slice(0, 120);
    if (!shown.length) {
      const row = document.createElement('tr');
      const empty = document.createElement('td');
      empty.colSpan = 8;
      empty.textContent = 'Nenhum passo gravado';
      row.appendChild(empty);
      body.appendChild(row);
      return;
    }
    shown.forEach((item) => {
      const row = document.createElement('tr');
      if (item.kind === 'entrada') row.className = 'entrada';
      else if (item.result === 'venceu') row.className = 'win';
      else if (item.result === 'perdeu') row.className = 'loss';
      else if (item.result === 'empate') row.className = 'tie';
      [
        clock(item.at),
        duration(item),
        item.pair || '-',
        KINDS[item.kind] || 'Passo',
        item.message || '-',
        priceText(item.nearPrice != null ? item.nearPrice : item.price),
        priceText(item.zone),
        gapText(item)
      ].forEach((text) => row.appendChild(cell(text)));
      body.appendChild(row);
    });
  }

  function show() {
    const room = document.getElementById('journalRoom');
    if (room) room.textContent = PLATFORMS[platformId] || PLATFORMS['pocket-option'];
    chrome.storage.local.get(journalKey(), (saved) => render(saved[journalKey()]));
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
      if (changes[journalKey()]) render(changes[journalKey()].newValue);
    });
    const clearButton = document.getElementById('clearJournal');
    if (clearButton) {
      clearButton.addEventListener('click', async () => {
        try {
          await send({ action: 'CLEAR_JOURNAL' });
        } catch (error) {
          chrome.storage.local.set({ [journalKey()]: [] });
        }
        show();
      });
    }
    const exportButton = document.getElementById('exportData');
    if (exportButton) {
      exportButton.addEventListener('click', () => {
        if (window.tmcExportBooks) window.tmcExportBooks(platformId, 'diario');
      });
    }
    setInterval(show, 5000);
  });
})();
