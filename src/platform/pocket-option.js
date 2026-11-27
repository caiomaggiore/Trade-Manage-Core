// Adaptador de DOM da Pocket Option. A regra não mora aqui.
(function () {
  const CONTROLS = {
    pair: '.pair-number-wrap',
    currenciesTab: '.assets-block__nav-item--currency',
    zoom: '.zoom-controls select',
    timeframe: 'a.items__link--chart-type:not(.chart-layout-options-btn)',
    drawings: 'a.items__link--drawings',
    removeAllDrawings: 'a.btn.remove-all',
    expiration: '.block--expiration-inputs .value__val',
    expirationBlock: '.block--expiration-inputs',
    amount: '.block--bet-amount input',
    payout: '.block--payout',
    balance: '.balance-info-block',
    account: '.balance-info-block__label',
    movingAverage: '.chart-indicator-info',
    call: 'a.btn-call',
    put: 'a.btn-put',
    promoClose: 'a.modal-close'
  };

  const EXPECTED = {
    timeframe: 'M1',
    trendZoom: 40,
    zoneZoom: 50,
    expiration: '00:01:00',
    movingAverage: 'SMA 23',
    chartPeriod: 4,
    candleStepSeconds: 60
  };

  const PAIR_ORDER = [
    'EUR/USD OTC', 'GBP/USD OTC', 'USD/JPY OTC', 'EUR/JPY OTC', 'AUD/USD OTC',
    'USD/CAD OTC', 'NZD/USD OTC', 'EUR/GBP OTC', 'GBP/JPY OTC', 'AUD/JPY OTC'
  ];

  function textOf(selector) {
    const element = document.querySelector(selector);
    return element ? (element.innerText || element.textContent || element.value || '').replace(/\s+/g, ' ').trim() : '';
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function closeOverlay() {
    const wrap = document.querySelector('.drop-down-modal-wrap');
    if (!wrap) return;
    wrap.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 16, clientY: 70 }));
    wrap.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 16, clientY: 70 }));
  }

  function setInputValue(input, value) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function requestPage(type, extra, timeout) {
    return new Promise((resolve) => {
      const requestId = `tmc-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const timer = setTimeout(() => {
        window.removeEventListener('message', onMessage);
        resolve({ ok: false, reason: 'CHART_TIMEOUT' });
      }, timeout || 800);
      function onMessage(event) {
        if (event.source !== window || event.data?.source !== 'tmc-chart' || event.data.requestId !== requestId) return;
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        resolve(event.data.report || { ok: false, reason: 'CHART_EMPTY' });
      }
      window.addEventListener('message', onMessage);
      window.postMessage(Object.assign({ source: 'tmc', type, requestId }, extra || {}), '*');
    });
  }

  function readBalance() {
    const text = textOf(CONTROLS.balance);
    const match = text.match(/(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)/);
    if (!match) return null;
    const value = Number(match[1].replace(/,/g, ''));
    return Number.isFinite(value) ? value : null;
  }

  function assetKey(value) {
    const text = String(value || '').toUpperCase();
    const otc = text.includes('OTC');
    const core = text.replace(/[^A-Z]/g, '').replace(/OTC/g, '');
    if (core.length < 6) return '';
    return `${core.slice(0, 3)}/${core.slice(3, 6)}${otc ? ' OTC' : ''}`;
  }

  function readPayout() {
    const match = textOf(CONTROLS.payout).match(/(\d+)\s*%/);
    return match ? Number(match[1]) : null;
  }

  function screenChecks(chart) {
    const pair = textOf(CONTROLS.pair);
    const timeframe = textOf(CONTROLS.timeframe);
    const expiration = textOf(CONTROLS.expiration);
    const amount = Number((document.querySelector(CONTROLS.amount) || {}).value);
    const account = textOf(CONTROLS.account);
    const average = textOf(CONTROLS.movingAverage);
    const payout = readPayout();
    const promoOpen = document.body.classList.contains('open-turnover_promo_welcome')
      || !!document.querySelector('.turnover-promo-promocodes-modal');
    const zones = chart && chart.ok ? chart.zonePrices : [];
    const checks = [
      { id: 'pair', label: 'Par de moedas', pass: /[A-Z]{3}\/[A-Z]{3}/.test(pair), actual: pair || 'ausente' },
      { id: 'timeframe', label: 'Candle M1', pass: timeframe === EXPECTED.timeframe, actual: timeframe || 'ausente' },
      { id: 'expiration', label: 'Expiração 1 min', pass: expiration === EXPECTED.expiration, actual: expiration || 'ausente' },
      { id: 'amount', label: 'Mão definida', pass: amount > 0, actual: Number.isFinite(amount) ? String(amount) : 'ausente' },
      { id: 'account', label: 'Conta demo', pass: /demo/i.test(account), actual: account || 'ausente' },
      { id: 'average', label: 'Média SMA 23', pass: average.includes(EXPECTED.movingAverage), actual: average || 'ausente' },
      { id: 'payout', label: 'Payout legível', pass: payout != null, actual: payout != null ? `${payout}%` : 'ausente' },
      { id: 'buttons', label: 'Compra e venda presentes', pass: !!document.querySelector(CONTROLS.call) && !!document.querySelector(CONTROLS.put), actual: 'sem clique' },
      { id: 'promo', label: 'Sem propaganda cobrindo a sala', pass: !promoOpen, actual: promoOpen ? 'aberta' : 'fechada' }
    ];
    if (chart && chart.ok) {
      checks.push({
        id: 'candles',
        label: 'Candles de 1 minuto no gráfico',
        pass: chart.candleStepSeconds === EXPECTED.candleStepSeconds && chart.candleCount >= 24,
        actual: `${chart.candleCount} candles, passo ${chart.candleStepSeconds || 0}s`
      });
    }
    return {
      pair,
      timeframe,
      expiration,
      amount: Number.isFinite(amount) ? amount : null,
      account,
      payout,
      balance: readBalance(),
      zones,
      currentPrice: chart && chart.ok ? chart.currentPrice : null,
      checks,
      ready: checks.every((check) => check.pass)
    };
  }

  async function openCurrencyList() {
    const pair = document.querySelector(CONTROLS.pair);
    if (pair) pair.click();
    await wait(450);
    const tab = document.querySelector(CONTROLS.currenciesTab);
    if (tab) tab.click();
    await wait(400);
  }

  function pairItems() {
    return Array.from(document.querySelectorAll('.alist__link')).map((element) => {
      const text = (element.innerText || '').replace(/\s+/g, ' ').trim();
      const payoutMatch = text.match(/(\d+)\s*%/);
      const name = text.replace(/\+?\d+\s*%/, '').trim();
      return { name, payout: payoutMatch ? Number(payoutMatch[1]) : null, element };
    }).filter((item) => /[A-Z]{3}\/[A-Z]{3}/.test(item.name));
  }

  const adapter = {
    id: 'pocket-option',
    label: 'Pocket Option',
    controls: CONTROLS,
    expected: EXPECTED,
    matches(href) {
      return /^https:\/\/(www\.)?pocketoption\.com\//i.test(href || '');
    },
    readContext() {
      return {
        broker: this.id,
        label: this.label,
        asset: textOf(CONTROLS.pair) || null,
        payout: readPayout(),
        stake: Number((document.querySelector(CONTROLS.amount) || {}).value) || null,
        balance: readBalance(),
        expiration: textOf(CONTROLS.expiration) || null,
        account: textOf(CONTROLS.account) || null
      };
    },
    async readCandles() {
      const chart = await requestPage('READ_CHART');
      if (!chart.ok) return { ok: false, reason: chart.reason, timeframe: '1m', candles: [] };
      return {
        ok: true,
        timeframe: '1m',
        candles: chart.candles || [],
        currentPrice: chart.currentPrice,
        candleCount: chart.candleCount,
        candleStepSeconds: chart.candleStepSeconds,
        zonePrices: chart.zonePrices || []
      };
    },
    async readDeals() {
      return requestPage('READ_DEALS');
    },
    async readClosedBoard() {
      const tab = Array.from(document.querySelectorAll('a, li, button')).find((element) => {
        return (element.innerText || '').replace(/\s+/g, ' ').trim() === 'Closed';
      });
      if (tab && !tab.classList.contains('active')) {
        (tab.closest('a') || tab).click();
        await wait(500);
      }
      return requestPage('READ_DEALS');
    },
    async readScreen() {
      const chart = await requestPage('READ_CHART');
      const screen = screenChecks(chart);
      return {
        success: true,
        ready: screen.ready,
        screen,
        chart: chart.ok ? {
          ok: true,
          candleCount: chart.candleCount,
          currentPrice: chart.currentPrice,
          zonePrices: chart.zonePrices,
          horizontalLines: chart.horizontalLines
        } : { ok: false, reason: chart.reason }
      };
    },
    async setZoom(minutes) {
      return requestPage('SET_ZOOM', { minutes });
    },
    async ensureTimeframe() {
      if (textOf(CONTROLS.timeframe) === EXPECTED.timeframe) return { ok: true };
      const opener = document.querySelector(CONTROLS.timeframe);
      if (opener) opener.click();
      await wait(300);
      const item = Array.from(document.querySelectorAll('.drop-down-modal--chart-type a, .drop-down-modal--chart-type .list-item')).find((element) => {
        return (element.innerText || '').trim() === EXPECTED.timeframe;
      });
      if (item) item.click();
      await wait(400);
      closeOverlay();
      return { ok: textOf(CONTROLS.timeframe) === EXPECTED.timeframe };
    },
    async ensureExpiration() {
      if (textOf(CONTROLS.expiration) === EXPECTED.expiration) return { ok: true };
      const block = document.querySelector(CONTROLS.expirationBlock);
      if (block) block.click();
      await wait(300);
      const chip = Array.from(document.querySelectorAll('.dops__timeframes-item, .expiration-inputs-list-modal a, .trading-panel-modal a')).find((element) => {
        return (element.innerText || '').trim() === 'M1';
      });
      if (chip) chip.click();
      await wait(250);
      if (textOf(CONTROLS.expiration) !== EXPECTED.expiration) {
        const inputs = Array.from(document.querySelectorAll('.expiration-inputs-list-modal input, .block--expiration-inputs input'));
        ['00', '01', '00'].forEach((value, index) => {
          if (inputs[index]) setInputValue(inputs[index], value);
        });
        await wait(200);
      }
      closeOverlay();
      return { ok: textOf(CONTROLS.expiration) === EXPECTED.expiration };
    },
    async dismissPromo() {
      const open = document.body.classList.contains('open-turnover_promo_welcome')
        || !!document.querySelector('.turnover-promo-promocodes-modal');
      if (!open) return { ok: true };
      const close = document.querySelector(CONTROLS.promoClose);
      if (close) close.click();
      await wait(200);
      return { ok: true };
    },
    async listPairs() {
      await openCurrencyList();
      const pairs = pairItems().map((item) => ({ name: item.name, payout: item.payout }));
      closeOverlay();
      await wait(150);
      return pairs;
    },
    async switchPair(name) {
      await openCurrencyList();
      const item = pairItems().find((pair) => pair.name === name);
      if (!item) {
        closeOverlay();
        return { ok: false, reason: 'PAIR_NOT_FOUND', name };
      }
      item.element.click();
      await wait(400);
      closeOverlay();
      await wait(300);
      for (let attempt = 0; attempt < 16; attempt += 1) {
        await wait(250);
        const label = textOf(CONTROLS.pair);
        const chart = await requestPage('READ_CHART');
        if (label.includes(name) && chart.ok && chart.candleCount >= 30 && chart.candleStepSeconds === EXPECTED.candleStepSeconds) {
          return { ok: true, pair: label, candles: chart.candleCount };
        }
      }
      closeOverlay();
      return { ok: false, reason: 'PAIR_TIMEOUT', pair: textOf(CONTROLS.pair) };
    },
    async nextPair(currentName, minPayout, busyNames) {
      const pairs = await this.listPairs();
      const allowed = pairs.filter((pair) => pair.payout == null || pair.payout >= minPayout);
      const rankedNames = PAIR_ORDER.filter((name) => allowed.some((pair) => pair.name === name));
      allowed.forEach((pair) => {
        if (!rankedNames.includes(pair.name)) rankedNames.push(pair.name);
      });
      const blocked = new Set((busyNames || []).map(assetKey).filter(Boolean));
      const current = (currentName || '').replace(/\s+/g, ' ').trim();
      const currentKey = assetKey(current);
      const free = rankedNames.filter((name) => {
        const key = assetKey(name);
        return key && key !== currentKey && !blocked.has(key);
      });
      const start = rankedNames.findIndex((name) => assetKey(name) === currentKey);
      const next = free.find((name) => start < 0 || rankedNames.indexOf(name) > start) || free[0];
      if (!next) return { ok: false, reason: 'NO_PAIR' };
      return this.switchPair(next);
    },
    setStake(amount) {
      const input = document.querySelector(CONTROLS.amount);
      if (!input) return { ok: false, reason: 'AMOUNT_MISSING' };
      setInputValue(input, amount);
      const actual = Number(input.value);
      return { ok: actual === Number(amount), amount: Number.isFinite(actual) ? actual : null };
    },
    async clearZones() {
      return requestPage('CLEAR_DRAWINGS', null, 4000);
    },
    async drawZones(prices) {
      return requestPage('DRAW_ZONES', { prices }, 40000);
    },
    execute(action) {
      const account = textOf(CONTROLS.account);
      if (!/demo/i.test(account)) return { ok: false, reason: 'REAL_ACCOUNT_BLOCKED' };
      if (action !== 'call' && action !== 'put') return { ok: false, reason: 'NO_ACTION' };
      const button = document.querySelector(action === 'call' ? CONTROLS.call : CONTROLS.put);
      if (!button) return { ok: false, reason: 'BUTTON_MISSING' };
      button.click();
      return { ok: true, action, account };
    }
  };

  globalThis.BrokerRegistry?.register(adapter);
})();
