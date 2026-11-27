(function () {
  const PLATFORMS = {
    'pocket-option': {
      label: 'Pocket Option',
      urls: ['https://pocketoption.com/*', 'https://www.pocketoption.com/*']
    },
    'iq-option': {
      label: 'IQ Option',
      urls: ['https://iqoption.com/*', 'https://www.iqoption.com/*']
    }
  };
  let platformId = 'pocket-option';

  function platform() {
    return PLATFORMS[platformId] || PLATFORMS['pocket-option'];
  }

  function bookKey() {
    return `tmcOrderBook:${platformId}`;
  }

  function priceText(value) {
    if (value == null || value === '') return '-';
    const number = Number(value);
    if (!Number.isFinite(number) || number === 0) return '-';
    return number.toFixed(Math.abs(number) >= 20 ? 3 : 5);
  }

  function moneyText(value, currency) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '-';
    const formatted = Math.abs(number).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const sign = number > 0 ? '+' : number < 0 ? '−' : '';
    const prefix = currency === 'BRL' ? 'R$ ' : currency === 'USD' ? '$ ' : '';
    return `${sign}${prefix}${formatted}`;
  }

  function linesText(order) {
    const lines = Array.isArray(order.zoneLines) ? order.zoneLines : [];
    if (!lines.length) return priceText(order.zonePrice);
    return lines.map((line) => `${line.age === 'antiga' ? 'antiga' : 'atual'} ${priceText(line.price)}`).join(' · ');
  }

  function readingOf(order) {
    if (order.reading) return order.reading;
    return order.study && order.study.leitura ? order.study.leitura : {};
  }

  function rangeText(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '-';
    return number.toFixed(2);
  }

  function cell(text) {
    const item = document.createElement('td');
    item.textContent = text;
    return item;
  }

  function countText(total) {
    if (total < 50) return `${total} ordens com estudo. Faltam ${50 - total} para o primeiro olhar.`;
    if (total < 150) return `${total} ordens com estudo. Faltam ${150 - total} para a análise.`;
    return `${total} ordens com estudo. Amostra para a análise.`;
  }

  function render(book) {
    const body = document.getElementById('historyBody');
    if (!body) return;
    const rows = book && Array.isArray(book.closed) ? book.closed : [];
    const studied = rows.filter((order) => order.study && Array.isArray(order.study.candles) && order.study.candles.length).length;
    const count = document.getElementById('historyCount');
    if (count) count.textContent = countText(studied);
    body.replaceChildren();
    if (!rows.length) {
      const row = document.createElement('tr');
      const empty = document.createElement('td');
      empty.colSpan = 17;
      empty.textContent = 'Nenhuma ordem encerrada';
      row.appendChild(empty);
      body.appendChild(row);
      return;
    }
    rows.forEach((order) => {
      const row = document.createElement('tr');
      row.className = order.result === 'venceu' ? 'win' : order.result === 'perdeu' ? 'loss' : 'tie';
      const when = order.closedAt || order.openedAt;
      [
        order.timeText || (when ? new Date(when).toLocaleString('pt-BR') : '-'),
        order.pair || '-',
        order.action === 'call' ? 'Compra' : 'Venda',
        priceText(order.entryPrice),
        priceText(order.exitPrice),
        priceText(order.zonePrice),
        order.zoneRank == null ? '-' : String(order.zoneRank),
        order.zoneRisk || '-',
        order.trendStrength || '-',
        linesText(order),
        order.zoneCount == null ? '-' : String(order.zoneCount),
        Number.isFinite(Number(order.stake)) ? String(order.stake) : '-',
        moneyText(order.profit, order.currency),
        order.result || '-',
        rangeText(readingOf(order).maRanges),
        rangeText(readingOf(order).rsi),
        readingOf(order).volume == null ? '-' : String(readingOf(order).volume)
      ].forEach((text) => row.appendChild(cell(text)));
      body.appendChild(row);
    });
  }

  function setNote(message) {
    const note = document.getElementById('historyNote');
    if (note) note.textContent = message;
  }

  function showRoom() {
    const room = document.getElementById('historyRoom');
    if (room) room.textContent = platform().label;
  }

  function showBook() {
    showRoom();
    chrome.storage.local.get(bookKey(), (saved) => render(saved[bookKey()]));
  }

  async function send(message) {
    const open = await chrome.tabs.query({ url: platform().urls });
    const tab = open.find((item) => item.active) || open.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
    if (!tab?.id) throw new Error(`Não achei a ${platform().label} aberta.`);
    return chrome.tabs.sendMessage(tab.id, Object.assign({ broker: platformId }, message));
  }

  document.addEventListener('DOMContentLoaded', () => {
    const version = document.getElementById('app-version');
    if (version) version.textContent = chrome.runtime.getManifest?.().version || '-';
    chrome.storage.local.get('tmcPlatform', (saved) => {
      platformId = PLATFORMS[saved.tmcPlatform] ? saved.tmcPlatform : 'pocket-option';
      showBook();
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.tmcPlatform) {
        platformId = PLATFORMS[changes.tmcPlatform.newValue] ? changes.tmcPlatform.newValue : 'pocket-option';
        showBook();
      }
      if (changes[bookKey()]) render(changes[bookKey()].newValue);
    });
    document.getElementById('clearHistory').addEventListener('click', async () => {
      try {
        await send({ action: 'CLEAR_HISTORY' });
        showBook();
        setNote(`Histórico da ${platform().label} limpo.`);
      } catch (error) {
        chrome.storage.local.set({ [bookKey()]: { open: [], closed: [] } });
        showBook();
        setNote(error.message || `Histórico da ${platform().label} limpo nesta página.`);
      }
    });
    document.getElementById('exportData').addEventListener('click', () => {
      if (window.tmcExportBooks) window.tmcExportBooks(platformId, 'historico');
      setNote('Histórico exportado.');
    });
    document.getElementById('importClosed').addEventListener('click', async () => {
      setNote(`Lendo as ordens fechadas da ${platform().label}.`);
      try {
        const report = await send({ action: 'IMPORT_CLOSED' });
        showBook();
        setNote(report && report.note ? report.note : `A ${platform().label} não trouxe ordens fechadas.`);
      } catch (error) {
        setNote(error.message || 'Atualiza a página da sala e tenta de novo.');
      }
    });
  });
})();
