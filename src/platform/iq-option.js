// Adaptador da IQ Option. A regra não mora aqui.
// A banca é clicada uma vez. O resultado fica guardado. O ciclo não repete essa leitura.
(function () {
  const STORAGE_KEY = 'tmcIqPractice';
  let requestId = 0;
  let saved = null;
  let pending = null;
  let waitUntil = 0;
  let lastAsset = null;

  function requestPage(type, timeout, extra) {
    const id = ++requestId;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        window.removeEventListener('message', onMessage);
        resolve({ ok: false, account: 'unknown', note: 'A sala não respondeu ao clique.' });
      }, timeout || 4000);
      function onMessage(event) {
        const data = event.data;
        if (event.source !== window || data?.source !== 'tmc-chart' || data.broker !== 'iq-option' || data.id !== id) return;
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        resolve(data.result || { ok: false, account: 'unknown' });
      }
      window.addEventListener('message', onMessage);
      window.postMessage(Object.assign({ source: 'tmc', broker: 'iq-option', id, type }, extra || {}), '*');
    });
  }

  function contextFrom(screen) {
    return {
      broker: 'iq-option',
      label: 'IQ Option',
      asset: lastAsset,
      payout: null,
      stake: null,
      balance: screen && screen.balance || null,
      expiration: null,
      account: screen && screen.account || null,
      note: screen && screen.note || ''
    };
  }

  function unavailable(reason) {
    return { ok: false, reason };
  }

  const adapter = {
    id: 'iq-option',
    label: 'IQ Option',
    matches(href) {
      return /^https:\/\/(www\.)?iqoption\.com\//i.test(href || '');
    },
    async readContext() {
      if (saved && saved.account === 'practice') return contextFrom(saved);
      if (!saved) {
        const stored = await chrome.storage.local.get(STORAGE_KEY);
        if (stored[STORAGE_KEY] && stored[STORAGE_KEY].account === 'practice') {
          saved = stored[STORAGE_KEY];
          return contextFrom(saved);
        }
      }
      if (Date.now() < waitUntil) {
        return contextFrom({ account: null, note: 'A confirmação da banca já foi tentada. Aguardo antes de clicar de novo.' });
      }
      if (!pending) {
        pending = requestPage('CONFIRM_PRACTICE').finally(() => {
          pending = null;
        });
      }
      const screen = await pending;
      if (screen.account === 'practice') {
        saved = screen;
        await chrome.storage.local.set({ [STORAGE_KEY]: { account: 'practice', balance: screen.balance, balanceText: screen.balanceText, at: Date.now() } });
        return contextFrom(screen);
      }
      if (screen.account !== 'real') waitUntil = Date.now() + 60000;
      return contextFrom(screen);
    },
    async readCandles() {
      const chart = await requestPage('READ_CANDLES', 12000);
      if (chart && chart.asset) lastAsset = chart.asset;
      if (!chart || !chart.ok) {
        return {
          ok: false,
          reason: chart && chart.reason || 'SERIES_UNAVAILABLE',
          timeframe: chart && chart.timeframe || null,
          candles: chart && chart.candles || [],
          currentPrice: chart && chart.currentPrice || null,
          candleCount: chart && chart.candleCount || 0,
          candleStepSeconds: chart && chart.candleStepSeconds || null,
          zonePrices: [],
          asset: chart && chart.asset || lastAsset
        };
      }
      return {
        ok: true,
        timeframe: '1m',
        asset: chart.asset || lastAsset,
        candles: chart.candles || [],
        currentPrice: chart.currentPrice,
        candleCount: chart.candleCount || (chart.candles || []).length,
        candleStepSeconds: 60,
        zonePrices: []
      };
    },
    async readDeals() {
      const report = await requestPage('READ_DEALS', 8000);
      if (report && report.ok) return report;
      return { ok: false, reason: 'DEALS_UNAVAILABLE', open: [], closed: [], notices: [], screen: [], opened: [] };
    },
    async readClosedBoard() {
      return this.readDeals();
    },
    async readScreen() {
      const context = await this.readContext();
      return { success: context.account === 'practice', ready: false, screen: context };
    },
    async setZoom(minutes, options) {
      const zoom = await requestPage('SET_ZOOM', 10000, { minutes, widen: !!(options && options.widen) });
      if (zoom && (zoom.ok || typeof zoom.minutes === 'number')) return zoom;
      return unavailable(zoom && zoom.reason || 'IQ_ZOOM_NOT_READY');
    },
    async ensureTimeframe() {
      return { ok: true };
    },
    async ensureExpiration() {
      return { ok: true };
    },
    async dismissPromo() {
      return { ok: true };
    },
    async clearZones() {
      const cleared = await requestPage('CLEAR_ZONES', 8000);
      return cleared && cleared.ok ? cleared : unavailable(cleared && cleared.reason || 'IQ_DRAW_NOT_READY');
    },
    async drawZones(prices) {
      const drawn = await requestPage('DRAW_ZONES', 30000, { prices: prices || [] });
      return drawn && drawn.ok ? drawn : unavailable(drawn && drawn.reason || 'IQ_DRAW_NOT_READY');
    },
    async switchPair(pair) {
      const moved = await requestPage('SWITCH_PAIR', 20000, { pair });
      if (moved && moved.pair) lastAsset = moved.pair;
      return moved && moved.ok ? moved : unavailable(moved && moved.reason || 'IQ_PAIRS_NOT_READY');
    },
    async nextPair(current, minPayout, busy) {
      const moved = await requestPage('NEXT_PAIR', 20000, { current: current || lastAsset, minPayout, busy: busy || [] });
      if (moved && moved.pair) lastAsset = moved.pair;
      return moved && moved.ok ? moved : unavailable(moved && moved.reason || 'IQ_PAIRS_NOT_READY');
    },
    async setStake(amount) {
      const written = await requestPage('SET_STAKE', 8000, { amount });
      if (written && written.ok) return written;
      return unavailable(written && written.reason || 'IQ_STAKE_NOT_READY');
    },
    async execute(action) {
      const context = await this.readContext();
      if (context.account !== 'practice') return { ok: false, reason: 'REAL_ACCOUNT_BLOCKED' };
      if (action !== 'call' && action !== 'put') return { ok: false, reason: 'NO_ACTION' };
      const placed = await requestPage('PLACE_ORDER', 8000, { action });
      if (placed && placed.ok) return placed;
      return { ok: false, reason: placed && placed.reason || 'IQ_EXECUTE_NOT_READY' };
    }
  };

  globalThis.BrokerRegistry?.register(adapter);
})();
