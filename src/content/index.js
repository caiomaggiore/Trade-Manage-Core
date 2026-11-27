(function () {
  const statusText = () => document.querySelector('.status-text');
  const stakePercentInput = () => document.getElementById('stakePercent');
  const minPayoutInput = () => document.getElementById('minPayout');
  let poll = null;

  function setStatus(message) {
    const element = statusText();
    if (element) element.textContent = message;
  }

  function decisionText(decision) {
    if (!decision) return 'Aguardando';
    const names = { call: 'Compra', put: 'Venda', wait: 'Espera' };
    const reasons = {
      FLAT_OR_TURNING: 'média lateral',
      LATERAL: 'gráfico lateral',
      REVERSAL: 'preço cruzou a média',
      WEAK_OR_FLAT: 'média colada no candle',
      NO_ZONE: 'sem zona',
      NO_TOUCH: 'ainda não tocou',
      BROKE_ZONE: 'rompeu a zona',
      TOUCH_SUPPORT: 'tocou o suporte',
      TOUCH_RESISTANCE: 'tocou a resistência',
      INSUFFICIENT_CANDLES: 'candles insuficientes'
    };
    return `${names[decision.action] || decision.action}: ${reasons[decision.reason] || decision.reason || ''}`.trim();
  }

  function render(report) {
    const room = document.getElementById('roomStatus');
    const decision = document.getElementById('decisionStatus');
    const stake = document.getElementById('stakeNow');
    const log = document.getElementById('runLog');
    if (room) {
      if (!report.running && !report.pair) {
        room.textContent = 'Aguardando o ciclo';
      } else {
        const side = report.trend && report.trend.side ? report.trend.side : 'sem leitura';
        const price = Number.isFinite(report.price) ? Number(report.price).toFixed(5) : 'sem preço';
        const zones = (report.zones || []).map((zone) => Number(zone.price).toFixed(5)).join(', ') || 'sem zona';
        room.textContent = `${report.pair || 'sem par'} · ${side} · ${price} · ${zones}`;
      }
    }
    if (decision) decision.textContent = report.note || decisionText(report.decision);
    if (stake) {
      const percent = report.running && report.stakePercent != null ? report.stakePercent : stakePercentInput().value;
      stake.textContent = report.running && report.balance
        ? `${percent}% de ${Number(report.balance).toLocaleString('en-US')} = ${report.stake || 'calcula na entrada'}`
        : `${percent}% da banca`;
    }
    if (log) {
      log.innerHTML = '';
      (report.events || []).forEach((event) => {
        const item = document.createElement('li');
        const clock = new Date(event.time).toLocaleTimeString('pt-BR');
        item.textContent = `${clock} ${event.message}`;
        log.appendChild(item);
      });
    }
    renderOrders(report);
    renderReview(report.review);
    showCycleButton(!!report.running);
    setStatus(report.running ? 'Ciclo ligado' : 'Ciclo parado');
  }

  function showCycleButton(running) {
    const start = document.getElementById('startBtn');
    const stop = document.getElementById('stopBtn');
    if (start) {
      start.hidden = running;
      start.classList.toggle('hidden', running);
    }
    if (stop) {
      stop.hidden = !running;
      stop.classList.toggle('hidden', !running);
    }
  }

  function renderReview(review) {
    const box = document.getElementById('reviewBox');
    if (!box) return;
    if (!review) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    box.hidden = false;
    box.replaceChildren();
    const title = document.createElement('h4');
    title.className = 'sub-panel-header';
    title.textContent = review.status === 'aprovado' ? 'Análise aprovada' : review.status === 'mantido' ? 'Análise vista' : 'Análise da banca';
    box.appendChild(title);
    const summary = document.createElement('p');
    summary.className = 'review-copy';
    const drop = Number.isFinite(review.drawdown) ? `${Math.round(review.drawdown * 100)}%` : '-';
    summary.textContent = `${review.wins || 0} vitórias, ${review.losses || 0} perdas, ${review.ties || 0} empates. Queda de ${drop}. ${review.note || ''}`;
    box.appendChild(summary);
    (review.proposals || []).forEach((line) => {
      const item = document.createElement('p');
      item.className = 'review-copy';
      item.textContent = line;
      box.appendChild(item);
    });
    if (review.status === 'pendente') {
      const actions = document.createElement('div');
      actions.className = 'panel-grid-2';
      const approve = document.createElement('button');
      approve.className = 'btn primary md';
      approve.type = 'button';
      approve.textContent = 'Aprovar resumo';
      approve.addEventListener('click', () => decideReview('aprovado'));
      const keep = document.createElement('button');
      keep.className = 'btn secondary md';
      keep.type = 'button';
      keep.textContent = 'Manter a regra';
      keep.addEventListener('click', () => decideReview('mantido'));
      actions.appendChild(approve);
      actions.appendChild(keep);
      box.appendChild(actions);
    }
  }

  async function decideReview(decision) {
    try {
      const report = await send({ action: 'DECIDE_REVIEW', decision });
      if (report) render(report);
    } catch (error) {
      setStatus(error.message);
    }
  }

  function moneyText(value, currency) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '';
    const formatted = Math.abs(number).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const sign = number > 0 ? '+' : number < 0 ? '−' : '';
    const prefix = currency === 'BRL' ? 'R$ ' : currency === 'USD' ? '$ ' : '';
    return `${sign}${prefix}${formatted}`;
  }

  function clock(expiresAt) {
    const left = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
    const minutes = Math.floor(left / 60);
    const seconds = left % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  function renderOrders(report) {
    const count = document.getElementById('openCount');
    const host = document.getElementById('openOrders');
    const open = report.openOrders || [];
    if (count) count.textContent = String(open.length);
    if (!host) return;
    host.replaceChildren();
    if (!open.length) {
      const empty = document.createElement('p');
      empty.className = 'order-empty';
      empty.textContent = 'Nenhuma ordem aberta';
      host.appendChild(empty);
      return;
    }
    open.forEach((order) => {
      const card = document.createElement('article');
      const profit = Number(order.liveProfit);
      const waiting = Date.now() >= order.expiresAt;
      const direction = order.action === 'put' ? 'Venda' : 'Compra';
      const state = order.liveState === 'ganhando' || order.liveState === 'perdendo' || order.liveState === 'empate'
        ? order.liveState
        : null;
      const showMoney = Number.isFinite(profit) && profit !== 0;
      card.className = state === 'ganhando' ? 'order-card up' : state === 'perdendo' ? 'order-card down' : 'order-card';
      const top = document.createElement('div');
      top.className = 'order-card-top';
      const name = document.createElement('div');
      name.className = 'order-card-name';
      const pair = document.createElement('span');
      const raw = String(order.pair || '');
      pair.textContent = raw.replace(/\s*OTC\s*/i, ' ').replace(/\s+/g, ' ').trim() || raw;
      name.appendChild(pair);
      if (/OTC/i.test(raw)) {
        const badge = document.createElement('span');
        badge.className = 'otc-badge';
        badge.textContent = 'OTC';
        name.appendChild(badge);
      }
      const time = document.createElement('span');
      time.className = 'order-card-time';
      time.textContent = waiting ? 'lendo' : clock(order.expiresAt);
      top.appendChild(name);
      top.appendChild(time);
      const side = document.createElement('div');
      side.className = 'order-card-side';
      side.textContent = state ? `${direction} · ${state}` : direction;
      const line = document.createElement('div');
      line.className = 'order-card-profit';
      if (showMoney) line.textContent = moneyText(profit, order.currency);
      else if (waiting) line.textContent = 'lendo a sala';
      else line.textContent = state || direction;
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'order-card-close';
      close.textContent = '×';
      close.setAttribute('aria-label', 'Fechar card');
      close.addEventListener('click', async () => {
        const key = bookKey();
        const dismissKey = `tmcDismissed:${platformId}`;
        const saved = await chrome.storage.local.get([key, dismissKey]);
        const stored = saved[key] || { open: [], closed: [] };
        stored.open = (stored.open || []).filter((item) => item.id !== order.id);
        const dismissed = Array.isArray(saved[dismissKey]) ? saved[dismissKey] : [];
        dismissed.push({ id: order.id, pair: order.pair || '', at: Date.now() });
        await chrome.storage.local.set({ [key]: stored, [dismissKey]: dismissed.slice(-40) });
        renderOrders({ openOrders: stored.open });
        try {
          const next = await send({ action: 'DISMISS_ORDER', id: order.id });
          if (next) render(next);
        } catch (error) {
          setStatus('Card fechado.');
        }
      });
      card.appendChild(close);
      card.appendChild(top);
      card.appendChild(side);
      if (showMoney || waiting) card.appendChild(line);
      host.appendChild(card);
    });
  }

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

  function reviewKey() {
    return `tmcReview:${platformId}`;
  }

  async function findRoomTab() {
    const open = await chrome.tabs.query({ url: platform().urls });
    if (!open.length) return null;
    const [current] = await chrome.tabs.query({ active: true, currentWindow: true });
    return open.find((tab) => tab.id === current?.id)
      || open.find((tab) => tab.active)
      || open.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  }

  async function send(message) {
    const tab = await findRoomTab();
    if (!tab?.id) {
      throw new Error(`Não achei a ${platform().label} aberta nesta janela.`);
    }
    try {
      return await chrome.tabs.sendMessage(tab.id, Object.assign({ broker: platformId }, message));
    } catch (error) {
      throw new Error(`A aba da ${platform().label} está aberta. Atualiza a página da sala para a extensão entrar nela.`);
    }
  }

  async function stopPlatform(id) {
    const target = PLATFORMS[id];
    if (!target) return;
    const tabs = await chrome.tabs.query({ url: target.urls });
    await Promise.all(tabs.map((tab) => chrome.tabs.sendMessage(tab.id, { action: 'STOP_TREND_RUN', broker: id }).catch(() => null)));
  }

  function showStoredBook() {
    chrome.storage.local.get([bookKey(), reviewKey()], (saved) => {
      const stored = saved[bookKey()] || { open: [] };
      renderOrders({ openOrders: stored.open || [] });
      renderReview(saved[reviewKey()] || null);
    });
  }

  function savePreset() {
    chrome.storage.sync.set({
      stakePercent: Number(stakePercentInput().value),
      minPayout: Number(minPayoutInput().value)
    });
  }

  function startPolling() {
    if (poll) clearInterval(poll);
    poll = setInterval(async () => {
      try {
        const report = await send({ action: 'TREND_RUN_STATUS' });
        if (report) render(report);
        if (report && !report.running) {
          clearInterval(poll);
          poll = null;
        }
      } catch (error) {
        setStatus(error.message);
      }
    }, 1000);
  }

  document.addEventListener('DOMContentLoaded', () => {
    const version = document.getElementById('app-version');
    if (version) version.textContent = chrome.runtime.getManifest?.().version || '-';
    chrome.storage.sync.get(['stakePercent', 'minPayout'], (saved) => {
      if (saved.stakePercent) stakePercentInput().value = saved.stakePercent;
      if (saved.minPayout) minPayoutInput().value = saved.minPayout;
    });
    stakePercentInput().addEventListener('change', savePreset);
    minPayoutInput().addEventListener('change', savePreset);

    document.getElementById('startBtn').addEventListener('click', async () => {
      savePreset();
      try {
        const other = platformId === 'pocket-option' ? 'iq-option' : 'pocket-option';
        await stopPlatform(other);
        const report = await send({
          action: 'START_TREND_RUN',
          stakePercent: Number(stakePercentInput().value),
          minPayout: Number(minPayoutInput().value)
        });
        render(report);
        startPolling();
      } catch (error) {
        setStatus(error.message);
      }
    });

    document.getElementById('stopBtn').addEventListener('click', async () => {
      try {
        const report = await send({ action: 'STOP_TREND_RUN' });
        render(report);
      } catch (error) {
        setStatus(error.message);
      }
    });

    const platformSelect = document.getElementById('platformSelect');
    function usePlatform(id, persist) {
      platformId = PLATFORMS[id] ? id : 'pocket-option';
      if (platformSelect) platformSelect.value = platformId;
      if (persist) chrome.storage.local.set({ tmcPlatform: platformId });
      if (poll) {
        clearInterval(poll);
        poll = null;
      }
      const room = document.getElementById('roomStatus');
      if (room) room.textContent = platform().label;
      showStoredBook();
      send({ action: 'TREND_RUN_STATUS' }).then((report) => {
        if (!report) return;
        render(report);
        if (report.running) startPolling();
      }).catch((error) => setStatus(error.message));
    }
    if (platformSelect) {
      platformSelect.addEventListener('change', async () => {
        const previous = platformId;
        if (platformSelect.value === previous) return;
        await stopPlatform(previous);
        usePlatform(platformSelect.value, true);
      });
    }
    chrome.storage.local.get('tmcPlatform', (saved) => {
      usePlatform(saved.tmcPlatform || 'pocket-option', !saved.tmcPlatform);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[bookKey()]) return;
      const stored = changes[bookKey()].newValue || { open: [] };
      renderOrders({ openOrders: stored.open || [] });
    });
  });
})();
