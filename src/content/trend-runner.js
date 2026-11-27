// Lê o preço a cada segundo. Entra com o preço dentro de uma zona e a média longe do candle.
// Até 5 ordens, uma por par. O resultado vem da lista da sala, não do gráfico de outro par.
(function () {
  const READ_EVERY_MS = 1000;
  const DRAW_GAP_MS = 30000;
  const SWITCH_GAP_MS = 30000;
  const SETTLE_MS = 15000;
  const SCAN_GAP_MS = 4000;
  const SCAN_READ_MS = 4000;
  const ORDER_MS = 60000;
  const MAX_OPEN = 5;
  const HISTORY_KEEP = 300;
  const ZONE_RECHECK_MS = 2 * 60 * 1000;
  const LINK_CHECK_MS = 2 * 60 * 1000;
  const JOURNAL_MS = 2 * 24 * 60 * 60 * 1000;
  const JOURNAL_MAX = 3000;
  const PLATFORM_KEY = 'tmcPlatform';
  const LEGACY_BOOK_KEY = 'tmcOrderBook';

  const state = {
    running: false,
    phase: 'idle',
    stakePercent: 0.02,
    minPayout: 80,
    pair: null,
    trend: null,
    price: null,
    zones: [],
    decision: null,
    balance: null,
    stake: null,
    note: 'Parado',
    events: [],
    sessionStart: null,
    review: null
  };
  const book = { open: [], closed: [] };
  let timer = null;
  let busy = false;
  let settleUntil = 0;
  let lastDrawAt = 0;
  let lastSwitchAt = 0;
  let zoomAsset = '';
  let zoomTried = false;
  let watchStarted = 0;
  let extended = false;
  let anchorSide = null;
  let anchorStrength = null;
  let zoneRecheckAt = 0;
  let linkDown = false;
  let heldZones = [];
  let leavePair = false;
  let returnNext = false;
  let resumeWatch = null;
  const watched = [];
  const pairMemory = [];
  const journal = [];
  let journalTimer = null;
  const LOOK_LATERAL_MS = 10 * 60 * 1000;
  const LOOK_TREND_MS = 5 * 60 * 1000;
  const study = { rotations: 0 };
  let selectedPlatform = 'pocket-option';
  let roomSyncAt = 0;

  function brokerId() {
    const adapter = globalThis.BrokerRegistry?.forPage();
    return adapter && adapter.id || '';
  }

  function ownsThisRoom() {
    return selectedPlatform === brokerId();
  }

  function bookStorageKey() {
    return `tmcOrderBook:${brokerId()}`;
  }

  function reviewStorageKey() {
    return `tmcReview:${brokerId()}`;
  }

  function note(message, extra) {
    if (state.note !== message) {
      state.note = message;
      state.events.unshift({ time: Date.now(), message });
      state.events = state.events.slice(0, 8);
    }
    if (extra && extra.panelOnly) return;
    const immediate = extra && (extra.kind === 'entrada' || extra.kind === 'fechamento');
    writeJournal(message, extra, immediate);
  }

  function journalKey() {
    return `tmcDecisionLog:${brokerId()}`;
  }

  function finiteNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function journalStem(message) {
    return String(message || '').replace(/\s+\d+s$/, '').replace(/\s+/g, ' ').trim();
  }

  function tipWidth(rules, zone, candles) {
    if (!zone || !rules || typeof rules.tipBand !== 'function') return null;
    const band = rules.tipBand(zone, candles);
    return Number.isFinite(band) ? band : null;
  }

  function facts(kind, more) {
    const trend = state.trend;
    return Object.assign({
      kind,
      pair: state.pair,
      price: state.price,
      ma: trend && trend.ma,
      side: trend && trend.side,
      strength: trend && trend.strength
    }, more || {});
  }

  function applyFacts(row, extra) {
    if (!extra) return;
    if (extra.kind) row.kind = extra.kind;
    ['side', 'strength', 'action', 'result'].forEach((key) => {
      if (extra[key]) row[key] = extra[key];
    });
    ['price', 'ma', 'zone', 'closest', 'band', 'entry', 'exit', 'profit', 'stake', 'rank'].forEach((key) => {
      const number = finiteNumber(extra[key]);
      if (number != null) row[key] = number;
    });
    if (Array.isArray(extra.zones) && extra.zones.length) {
      row.zones = extra.zones.map((item) => finiteNumber(item)).filter((item) => item != null).slice(0, 5);
    }
    const gap = finiteNumber(extra.gap);
    if (gap != null) {
      row.lastGap = gap;
      if (row.nearGap == null || Math.abs(gap) < Math.abs(row.nearGap)) {
        row.nearGap = gap;
        const nearPrice = finiteNumber(extra.price);
        if (nearPrice != null) row.nearPrice = nearPrice;
      }
    }
  }

  function trimJournal(now) {
    const cutoff = now - JOURNAL_MS;
    let start = 0;
    while (start < journal.length && journal[start].at < cutoff) start += 1;
    if (start) journal.splice(0, start);
    if (journal.length > JOURNAL_MAX) journal.splice(0, journal.length - JOURNAL_MAX);
  }

  function saveJournal() {
    if (journalTimer) {
      clearTimeout(journalTimer);
      journalTimer = null;
    }
    const key = journalKey();
    if (!key || key.endsWith(':')) return;
    trimJournal(Date.now());
    chrome.storage.local.set({ [key]: journal.slice() }, () => {
      if (!chrome.runtime.lastError || journal.length <= 400) return;
      journal.splice(0, Math.floor(journal.length / 2));
      chrome.storage.local.set({ [key]: journal.slice() });
    });
  }

  function scheduleJournal() {
    if (journalTimer) return;
    journalTimer = setTimeout(saveJournal, 8000);
  }

  function writeJournal(message, extra, immediate) {
    const now = Date.now();
    const pair = (extra && extra.pair) || state.pair || '';
    const stem = journalStem(message);
    const last = journal[journal.length - 1];
    if (last && last.stem === stem && last.pair === pair && now - last.until < 3 * 60 * 1000) {
      last.until = now;
      last.count = (last.count || 1) + 1;
      last.message = message;
      applyFacts(last, extra);
    } else {
      const row = {
        at: now,
        until: now,
        pair,
        stem,
        message,
        count: 1,
        kind: (extra && extra.kind) || 'passo'
      };
      applyFacts(row, extra);
      journal.push(row);
      trimJournal(now);
    }
    if (immediate) saveJournal();
    else scheduleJournal();
  }

  function loadJournal() {
    const key = journalKey();
    chrome.storage.local.get(key, (saved) => {
      const stored = saved && Array.isArray(saved[key]) ? saved[key].filter((item) => item && item.at) : [];
      const merged = stored.slice();
      journal.forEach((item) => {
        const found = merged.find((row) => row.at === item.at && row.stem === item.stem && row.pair === item.pair);
        if (!found) merged.push(item);
        else if ((item.until || 0) >= (found.until || 0)) Object.assign(found, item);
      });
      merged.sort((a, b) => a.at - b.at);
      const collapsed = [];
      merged.forEach((row) => {
        if (row.kind === 'fechamento') {
          const copy = collapsed.find((item) => item.kind === 'fechamento' && item.pair === row.pair && item.result === row.result && Math.abs(item.at - row.at) < 20000);
          if (copy) return;
        }
        collapsed.push(row);
      });
      journal.splice(0, journal.length, ...collapsed);
      trimJournal(Date.now());
      if (collapsed.length < merged.length) saveJournal();
    });
  }

  function journalClose(order) {
    const entry = finiteNumber(order.entryPrice);
    const zone = finiteNumber(order.zonePrice);
    const recent = journal.find((row) => row.kind === 'fechamento' && row.pair === order.pair && row.result === order.result && Date.now() - row.at < 20000);
    if (recent) return;
    writeJournal(`${order.pair}: ${order.result}.`, {
      kind: 'fechamento',
      pair: order.pair,
      side: order.trendSide,
      strength: order.trendStrength,
      zone,
      action: order.action,
      stake: order.stake,
      rank: order.zoneRank,
      entry,
      exit: order.exitPrice,
      profit: order.profit,
      result: order.result,
      price: order.exitPrice,
      gap: entry != null && zone != null ? entry - zone : null
    }, true);
  }

  function assetKey(value) {
    const text = String(value || '').toUpperCase();
    const otc = text.includes('OTC');
    const core = text.replace(/[^A-Z]/g, '').replace(/OTC/g, '');
    if (core.length < 6) return '';
    return `${core.slice(0, 3)}/${core.slice(3, 6)}${otc ? ' OTC' : ''}`;
  }

  function chartReady(chart, minimum) {
    return !!(chart && chart.ok && chart.candleStepSeconds === 60 && chart.candles && chart.candles.length >= minimum);
  }

  async function widenAndReread(adapter, asset, chart, minimum) {
    if (chartReady(chart, minimum) || (chart && chart.reason === 'POINTER_BUSY')) return chart;
    if (!samePair(zoomAsset, asset)) {
      zoomAsset = asset || '';
      zoomTried = false;
    }
    if (zoomTried) return chart;
    zoomTried = true;
    note('Poucos candles. Ajusto o zoom e leio de novo.');
    await adapter.setZoom(40, { widen: true });
    return adapter.readCandles();
  }

  function samePair(left, right) {
    const a = assetKey(left);
    const b = assetKey(right);
    return !!a && a === b;
  }

  function snapshot() {
    return {
      success: true,
      running: state.running,
      phase: state.phase,
      stakePercent: state.stakePercent,
      minPayout: state.minPayout,
      pair: state.pair,
      trend: state.trend ? { side: state.trend.side, ma: state.trend.ma, slope: state.trend.slope } : null,
      price: state.price,
      zones: (state.zones || []).map((zone) => ({
        price: zone.price, low: zone.low, high: zone.high, strength: zone.strength, side: zone.side
      })),
      decision: state.decision ? { action: state.decision.action, reason: state.decision.reason } : null,
      balance: state.balance,
      stake: state.stake,
      note: state.note,
      events: state.events,
      watched: watched.map((item) => item.pair),
      review: state.review || null,
      broker: brokerId(),
      brokerLabel: globalThis.BrokerRegistry?.forPage()?.label || '',
      openOrders: book.open.slice(),
      closedOrders: book.closed.slice(0, 20),
      openCount: book.open.length
    };
  }

  const hiddenPairs = new Set();

  function hideDismissed(items) {
    const fresh = (items || []).filter((item) => item && Date.now() - item.at < 120000);
    fresh.forEach((item) => {
      const key = assetKey(item.pair);
      if (key) hiddenPairs.add(key);
    });
    if (!fresh.length) return;
    const ids = new Set(fresh.map((item) => item.id));
    const before = book.open.length;
    book.open = book.open.filter((order) => !ids.has(order.id) && !hiddenPairs.has(assetKey(order.pair)));
    if (book.open.length !== before) saveBook();
  }

  function collapseClosed(list) {
    const ordered = (list || []).slice().sort((left, right) => (left.closedAt || left.openedAt || 0) - (right.closedAt || right.openedAt || 0));
    const kept = [];
    ordered.forEach((order) => {
      const at = order.closedAt || order.openedAt || 0;
      const copy = kept.find((item) => samePair(item.pair, order.pair)
        && item.result === order.result
        && Math.abs((item.closedAt || item.openedAt || 0) - at) < 20000);
      if (copy) return;
      kept.push(order);
    });
    return kept.sort((left, right) => (right.closedAt || right.openedAt || 0) - (left.closedAt || left.openedAt || 0));
  }

  function saveBook() {
    const key = bookStorageKey();
    if (!key || key.endsWith(':')) return;
    book.closed = collapseClosed(book.closed);
    chrome.storage.local.set({ [key]: { open: book.open, closed: book.closed.slice(0, HISTORY_KEEP) } });
  }

  function memoryKey() {
    return `tmcPairMemory:${brokerId()}`;
  }

  function publishMemory() {
    const key = memoryKey();
    if (!key || key.endsWith(':')) return;
    chrome.storage.local.set({ [key]: pairMemory.slice(-40) });
  }

  function loadMemory() {
    const key = memoryKey();
    chrome.storage.local.get(key, (saved) => {
      const stored = saved && saved[key];
      if (!Array.isArray(stored)) return;
      pairMemory.splice(0, pairMemory.length, ...stored.filter((item) => item && item.pair));
    });
  }

  function loadBook() {
    const key = bookStorageKey();
    chrome.storage.local.get([key, LEGACY_BOOK_KEY], (saved) => {
      const legacy = brokerId() === 'pocket-option' ? saved[LEGACY_BOOK_KEY] : null;
      const stored = saved && (saved[key] || legacy);
      if (!stored) return;
      book.open = Array.isArray(stored.open) ? stored.open : [];
      book.closed = collapseClosed(Array.isArray(stored.closed) ? stored.closed : []);
      if (!saved[key] && legacy) saveBook();
      else if (Array.isArray(stored.closed) && stored.closed.length !== book.closed.length) saveBook();
      const now = Date.now();
      const kept = book.open.filter((order) => !order.expiresAt || now < order.expiresAt + 120000);
      if (kept.length !== book.open.length) {
        book.open = kept;
        saveBook();
      }
    });
  }

  function stop(message) {
    state.running = false;
    state.phase = 'idle';
    if (timer) clearInterval(timer);
    timer = null;
    if (message) note(message);
  }

  function priceResult(order, exitPrice) {
    const diff = exitPrice - order.entryPrice;
    const tie = Math.abs(diff) <= Math.abs(order.entryPrice) * 0.00002;
    if (tie) return 'empate';
    if (order.action === 'call') return diff > 0 ? 'venceu' : 'perdeu';
    return diff < 0 ? 'venceu' : 'perdeu';
  }

  function dealResult(order, deal, closed) {
    const open = Number(deal.openPrice);
    const close = Number(deal.closePrice);
    if (Number.isFinite(open) && Number.isFinite(close) && close !== 0) return priceResult({ action: order.action, entryPrice: open }, close);
    const profit = Number(deal.profit);
    if (profit > 0) return 'venceu';
    if (profit < 0) return 'perdeu';
    if (closed && profit === 0) return 'perdeu';
    return null;
  }

  function matchDeal(deals, order) {
    const list = (deals || []).filter((deal) => {
      if (!samePair(deal.asset, order.pair)) return false;
      if (deal.openAt && order.openedAt && deal.openAt < order.openedAt - 5000) return false;
      return true;
    });
    if (order.dealId) {
      const byId = list.find((deal) => deal.id === order.dealId);
      if (byId) return byId;
    }
    const ranked = list
      .map((deal) => ({ deal, gap: deal.openAt ? Math.abs(deal.openAt - order.openedAt) : Infinity }))
      .sort((a, b) => a.gap - b.gap);
    const best = ranked[0];
    if (!best || best.gap > 15000) return null;
    return best.deal;
  }

  function finishOrder(order, result, extra) {
    if (order.result || book.closed.some((item) => item.id === order.id)) return;
    order.result = result;
    order.closedAt = Date.now();
    if (extra) {
      if (Number.isFinite(extra.exitPrice) && extra.exitPrice !== 0) order.exitPrice = extra.exitPrice;
      if (Number.isFinite(extra.entryPrice)) order.entryPrice = extra.entryPrice;
      if (Number.isFinite(extra.profit)) order.profit = extra.profit;
      if (extra.currency) order.currency = extra.currency;
      if (extra.dealId) order.dealId = extra.dealId;
    }
    book.closed.unshift(order);
  }

  function moneyOutcome(profit, payout, stake) {
    if (profit > 0) return 'venceu';
    if (profit < 0) return 'perdeu';
    if (profit === 0 && payout === 0) return 'perdeu';
    if (profit === 0 && Number.isFinite(stake) && Number.isFinite(payout) && Math.abs(payout - stake) < 0.01) return 'empate';
    if (profit === 0) return 'perdeu';
    return null;
  }

  function closedRowFor(rows, order) {
    return (rows || []).find((row) => {
      if (!samePair(row.pair, order.pair)) return false;
      if (!Number.isFinite(Number(order.stake)) || !Number.isFinite(row.stake)) return true;
      return Math.abs(row.stake - Number(order.stake)) < 0.01;
    }) || null;
  }

  function usablePrice(value) {
    const number = Number(value);
    return Number.isFinite(number) && number !== 0 ? number : null;
  }

  function exitFor(order, chartPrice, currentPair, brokerPrice) {
    const broker = usablePrice(brokerPrice);
    if (broker) return broker;
    const sampled = usablePrice(order.exitPrice);
    if (sampled) return sampled;
    if (samePair(currentPair, order.pair)) return usablePrice(chartPrice);
    return null;
  }

  function settleOrders(report, chartPrice, currentPair, candles) {
    const openDeals = report && report.ok ? report.open || [] : [];
    const closedDeals = report && report.ok ? report.closed || [] : [];
    const finished = [];
    book.open.forEach((order) => {
      const live = matchDeal(openDeals, order);
      if (live) {
        order.dealId = live.id || order.dealId;
        if (live.action && !order.action) order.action = live.action;
        if (Number.isFinite(live.openPrice) && !Number.isFinite(Number(order.entryPrice))) order.entryPrice = live.openPrice;
        if (Number.isFinite(live.profit) && live.profit !== 0) {
          order.liveProfit = live.profit;
          order.liveState = live.profit > 0 ? 'ganhando' : 'perdendo';
        }
        if (live.currency) order.currency = live.currency;
      }
      if (samePair(currentPair, order.pair) && usablePrice(chartPrice)) {
        order.lastPrice = chartPrice;
        if (Date.now() >= order.expiresAt - 2000) order.exitPrice = chartPrice;
      }
      if (samePair(currentPair, order.pair) && Number.isFinite(chartPrice) && Number.isFinite(Number(order.entryPrice))) {
        const entry = Number(order.entryPrice);
        const diff = chartPrice - entry;
        const tie = Math.abs(diff) <= Math.abs(entry) * 0.00002;
        if (tie) order.liveState = 'empate';
        else if (order.action === 'put') order.liveState = diff < 0 ? 'ganhando' : 'perdendo';
        else order.liveState = diff > 0 ? 'ganhando' : 'perdendo';
      }
      const screenOpen = (report.opened || []).find((row) => samePair(row.pair, order.pair));
      if (screenOpen) {
        if (screenOpen.action) order.action = order.action || screenOpen.action;
        if (screenOpen.state) order.liveState = screenOpen.state;
        if (Number.isFinite(screenOpen.profit) && screenOpen.profit !== 0) order.liveProfit = screenOpen.profit;
      }
      const notice = (report && report.notices || []).filter((item) => samePair(item.pair, order.pair) && item.at >= order.openedAt).pop();
      if (notice && Number.isFinite(notice.profit)) {
        const outcome = moneyOutcome(notice.profit, notice.payout, order.stake);
        if (outcome) {
          const exitPrice = exitFor(order, chartPrice, currentPair, notice.closePrice);
          if (!exitPrice && samePair(currentPair, order.pair) && Date.now() < order.expiresAt + 8000) {
            order.profit = notice.profit;
            order.pendingResult = outcome;
            return;
          }
          finishOrder(order, outcome, {
            profit: notice.profit,
            currency: 'USD',
            entryPrice: notice.openPrice,
            exitPrice
          });
          finished.push(order);
          return;
        }
      }
      const row = closedRowFor(report && report.screen, order);
      if (row && Date.now() < order.expiresAt - 1500) order.priorClosed = order.priorClosed || row.key;
      if (row && Date.now() >= order.expiresAt - 1500 && row.key !== order.priorClosed) {
        const outcome = moneyOutcome(row.profit, row.payout, order.stake);
        if (outcome) {
          const exitPrice = exitFor(order, chartPrice, currentPair, null);
          if (!exitPrice && samePair(currentPair, order.pair) && Date.now() < order.expiresAt + 8000) {
            order.profit = row.profit;
            order.pendingResult = outcome;
            return;
          }
          finishOrder(order, outcome, { profit: row.profit, currency: 'USD', exitPrice });
          finished.push(order);
          return;
        }
      }
      const closed = matchDeal(closedDeals, order);
      const closedResult = closed ? dealResult(order, closed, true) : null;
      if (closedResult) {
        finishOrder(order, closedResult, {
          entryPrice: closed.openPrice,
          exitPrice: exitFor(order, chartPrice, currentPair, closed.closePrice),
          profit: closed.profit,
          currency: closed.currency,
          dealId: closed.id
        });
        finished.push(order);
        return;
      }
      const due = Date.now() >= order.expiresAt + 8000;
      const exitPrice = exitFor(order, chartPrice, currentPair, null);
      const outcome = order.pendingResult || (exitPrice ? priceResult(order, exitPrice) : null);
      if (due && !live && samePair(currentPair, order.pair) && outcome && exitPrice) {
        finishOrder(order, outcome, { exitPrice, profit: order.profit });
        finished.push(order);
      }
    });
    if (!finished.length) return;
    if (Array.isArray(candles) && candles.length && globalThis.TrendAndZones) {
      finished.forEach((order) => {
        if (!order.study) return;
        const next = globalThis.TrendAndZones.buildStudy(candles, {
          entryTime: order.study.entryTime,
          entryPrice: order.entryPrice,
          chosenPrice: order.zonePrice,
          zones: order.study.zones,
          reading: order.study.leitura || order.reading || null
        });
        const sameEntry = next && next.candles && next.candles.some((row) => row.place === 'entrada' && row.time === order.study.entryTime);
        if (sameEntry && next.candles.length >= order.study.candles.length) order.study = next;
      });
    }
    const ids = new Set(finished.map((order) => order.id));
    book.open = book.open.filter((order) => !ids.has(order.id));
    book.closed = book.closed.slice(0, HISTORY_KEEP);
    saveBook();
    finished.forEach(journalClose);
    note(`${finished[0].pair}: ${finished[0].result}.`, { panelOnly: true });
  }

  function strengthRank(value) {
    if (value === 'forte') return 3;
    if (value === 'média') return 2;
    if (value === 'fraca') return 1;
    return 0;
  }

  function trendLabel(trend) {
    if (!trend || (trend.side !== 'up' && trend.side !== 'down')) return 'lateral';
    const side = trend.side === 'up' ? 'alta' : 'baixa';
    return trend.strength ? `${side} ${trend.strength}` : side;
  }

  function checkLink() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    fetch(location.origin + '/', { method: 'HEAD', cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
      .then((response) => {
        clearTimeout(timer);
        if (!response) throw new Error('sem resposta');
        if (linkDown) {
          linkDown = false;
          note('A conexão com a sala voltou.');
        }
      })
      .catch(() => {
        clearTimeout(timer);
        if (linkDown) return;
        linkDown = true;
        note('A conexão com a sala caiu.');
      });
  }

  function resetWatch(side, zones) {
    watchStarted = Date.now();
    extended = false;
    anchorSide = side;
    anchorStrength = state.trend && state.trend.strength || null;
    zoneRecheckAt = 0;
    heldZones = zones;
    state.phase = 'watch';
  }

  async function drawOnce(adapter, zones, side) {
    if (Date.now() - lastDrawAt < DRAW_GAP_MS) {
      note('As linhas ficam. O próximo desenho espera 30 segundos.');
      state.phase = 'watch';
      return;
    }
    lastDrawAt = Date.now();
    note('Desenhando as zonas uma vez.');
    const drawn = await adapter.drawZones(zones.map((zone) => Number(zone.price.toFixed(5))));
    resetWatch(side, zones);
    const count = drawn && Array.isArray(drawn.prices) ? drawn.prices.length : zones.length;
    const blocked = drawn && (drawn.reason === 'OLD_LINES' || drawn.reason === 'DELETE_ALL_MISSING' || drawn.reason === 'DRAWINGS_MENU');
    note(drawn.ok
      ? `${count} zonas, uma por vez. Lendo o preço a cada segundo.`
      : blocked
        ? 'As linhas antigas continuam guardadas. Não desenhei por cima.'
        : 'As linhas não ficaram todas. Sigo lendo o preço.');
  }

  function rememberPair(pair, side, zones) {
    if (!pair || !side || !zones || !zones.length) return;
    const found = watched.find((item) => samePair(item.pair, pair));
    if (found) {
      found.pair = pair;
      found.side = side;
      found.zones = zones;
      found.lastSeen = Date.now();
      return;
    }
    watched.push({ pair, side, zones, lastSeen: Date.now() });
    if (watched.length > 8) watched.shift();
  }

  function forgetPair(pair) {
    for (let index = watched.length - 1; index >= 0; index -= 1) {
      if (samePair(watched[index].pair, pair)) watched.splice(index, 1);
    }
  }

  function rememberLook(pair, kind, extra) {
    const key = assetKey(pair);
    if (!key) return;
    const wait = kind === 'lateral' ? LOOK_LATERAL_MS : LOOK_TREND_MS;
    const now = Date.now();
    const found = pairMemory.find((item) => assetKey(item.pair) === key);
    const nextAt = Math.max(found && found.nextAt || 0, now + wait);
    const patch = Object.assign({
      pair,
      kind,
      side: kind === 'lateral' ? 'flat' : null,
      strength: null,
      zonePrices: [],
      readAt: now,
      nextAt
    }, extra || {}, { pair, kind, readAt: now, nextAt });
    if (found) Object.assign(found, patch);
    else pairMemory.push(patch);
    publishMemory();
  }

  function refreshLook(pair, extra) {
    const found = pairMemory.find((item) => samePair(item.pair, pair));
    if (!found) return;
    Object.assign(found, extra || {}, { pair, readAt: Date.now() });
    publishMemory();
  }

  function isCooling(pair) {
    const nextAt = (item) => item.nextAt || item.until || 0;
    return pairMemory.some((item) => samePair(item.pair, pair) && nextAt(item) > Date.now());
  }

  function coolingPairs() {
    const nextAt = (item) => item.nextAt || item.until || 0;
    return pairMemory.filter((item) => nextAt(item) > Date.now()).map((item) => item.pair);
  }

  function nextWatched(current) {
    return watched
      .filter((item) => !samePair(item.pair, current) && !isCooling(item.pair) && !book.open.some((order) => samePair(order.pair, item.pair)))
      .sort((a, b) => a.lastSeen - b.lastSeen)[0] || null;
  }

  async function switchOnce(adapter, asset, keep, pace) {
    const scan = pace === 'scan';
    const gap = scan ? SCAN_GAP_MS : SWITCH_GAP_MS;
    const settle = scan ? SCAN_READ_MS : SETTLE_MS;
    if (Date.now() - lastSwitchAt < gap) {
      note('Troca de par recente. Continuo nesta moeda.');
      return false;
    }
    lastSwitchAt = Date.now();
    zoomAsset = '';
    zoomTried = false;
    if (keep) rememberPair(asset, anchorSide, heldZones);
    else forgetPair(asset);
    const revisit = keep && !returnNext ? nextWatched(asset) : null;
    if (keep) returnNext = !returnNext;
    if (!keep && !scan) await adapter.clearZones();
    if (revisit) {
      const moved = await adapter.switchPair(revisit.pair);
      if (moved.ok) {
        resumeWatch = { pair: moved.pair || revisit.pair, side: revisit.side, zones: revisit.zones };
        revisit.lastSeen = Date.now();
        settleUntil = Date.now() + settle;
        state.phase = 'settle';
        heldZones = [];
        anchorSide = null;
        zoneRecheckAt = 0;
        study.rotations += 1;
        note(`Sem toque em ${asset}. Volto para ${resumeWatch.pair}, que já tem zona.`);
        return true;
      }
    }
    const moved = await adapter.nextPair(asset, state.minPayout, book.open.map((order) => order.pair).concat(coolingPairs()));
    settleUntil = Date.now() + settle;
    state.phase = 'settle';
    heldZones = [];
    anchorSide = null;
    zoneRecheckAt = 0;
    if (keep) {
      study.rotations += 1;
      note(moved.ok
        ? `Sem toque. Procurando em ${moved.pair}. As zonas anteriores continuam na lista.`
        : 'Sem toque. Não achei outro par.');
      return true;
    }
    note(moved.ok ? `Agora em ${moved.pair}. Lendo a tendência.` : 'Não achei outro par. Espero.');
    return true;
  }

  async function enterOnce(adapter, context, rules, zone, price, candles) {
    if (book.open.length >= MAX_OPEN) {
      note(`${MAX_OPEN} ordens abertas. Sem nova entrada.`);
      return false;
    }
    if (book.open.some((order) => samePair(order.pair, context.asset))) {
      note('Este par já tem ordem. Procurando outro.');
      return false;
    }
    const recent = book.closed.find((order) => samePair(order.pair, context.asset) && order.openedAt && Date.now() < order.openedAt + ORDER_MS);
    if (recent) {
      note('Este par acabou de operar. Aguardo o minuto.');
      return false;
    }
    const stake = rules.stakeFromBalance(context.balance, state.stakePercent);
    if (!stake) {
      note('Não consegui calcular a mão pela banca');
      return;
    }
    const amount = await Promise.resolve(adapter.setStake(stake));
    state.stake = amount.amount;
    if (!amount.ok) {
      note('A sala não aceitou a mão calculada');
      return false;
    }
    const action = zone.side === 'support' ? 'call' : 'put';
    const executed = await Promise.resolve(adapter.execute(action));
    if (!executed.ok) {
      note(executed.reason || 'O clique não saiu');
      return false;
    }
    const reading = typeof rules.clickReading === 'function' ? rules.clickReading(candles, price, zone.price) : {};
    const closestLine = (heldZones || []).slice().sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price))[0];
    const entryCandle = candles && candles.length ? candles[candles.length - 1] : null;
    const leitura = {
      maRanges: reading.maRanges,
      zoneRanges: reading.zoneRanges,
      rsi: reading.rsi,
      gap: Number(price) - Number(zone.price),
      band: tipWidth(rules, zone, candles),
      volume: entryCandle && Number(entryCandle.volume) > 0 ? Number(entryCandle.volume) : null,
      skipped: closestLine && closestLine.price !== zone.price ? closestLine.price : null
    };
    const order = {
      id: `${context.asset}-${Date.now()}`,
      pair: context.asset,
      side: zone.side,
      action,
      entryPrice: price,
      exitPrice: null,
      zonePrice: zone.price,
      zoneLow: zone.low,
      zoneHigh: zone.high,
      zoneCount: heldZones.length,
      zoneRank: zone.rank || 1,
      zoneRisk: zone.risk || 'menor',
      zoneLines: (heldZones || []).map((item) => ({
        price: item.price,
        age: item.recent === false ? 'antiga' : 'atual'
      })),
      trendSide: state.trend && state.trend.side,
      trendStrength: state.trend && state.trend.strength,
      reading: leitura,
      study: rules.buildStudy(candles, {
        entryTime: candles && candles.length ? candles[candles.length - 1].time : null,
        entryPrice: price,
        chosenPrice: zone.price,
        zones: heldZones,
        reading: leitura
      }),
      stake,
      profit: null,
      currency: '',
      liveProfit: null,
      liveState: null,
      openedAt: Date.now(),
      expiresAt: Date.now() + ORDER_MS,
      result: null
    };
    book.open.push(order);
    saveBook();
    leavePair = true;
    const band = tipWidth(rules, zone, candles);
    note(`${action === 'call' ? 'Compra' : 'Venda'} de ${stake} na zona ${zone.rank || 1}, risco ${zone.risk || 'menor'}.`, facts('entrada', {
      pair: context.asset,
      price,
      zone: zone.price,
      gap: Number(price) - Number(zone.price),
      band,
      zones: (heldZones || []).map((item) => item.price),
      action,
      stake,
      rank: zone.rank || 1,
      entry: price
    }));
    return true;
  }

  function adoptIqOrders(report) {
    if (brokerId() !== 'iq-option' || !report || !report.ok) return;
    let changed = false;
    (report.open || []).forEach((deal) => {
      if (!deal.asset || hiddenPairs.has(assetKey(deal.asset))) return;
      const current = book.open.find((order) => samePair(order.pair, deal.asset));
      if (current) {
        if (deal.action) current.action = deal.action;
        if (Number.isFinite(deal.openPrice)) current.entryPrice = deal.openPrice;
        if (Number.isFinite(deal.stake)) current.stake = deal.stake;
        if (Number.isFinite(deal.profit) && deal.profit !== 0) {
          current.liveProfit = deal.profit;
          current.liveState = deal.profit > 0 ? 'ganhando' : 'perdendo';
        }
        changed = true;
        return;
      }
      book.open.push({
        id: `iq-${assetKey(deal.asset) || 'par'}-${deal.openPrice || Date.now()}`,
        pair: deal.asset,
        action: deal.action || 'call',
        entryPrice: Number.isFinite(deal.openPrice) ? deal.openPrice : null,
        exitPrice: null,
        zonePrice: null,
        zoneCount: null,
        zoneRank: null,
        zoneRisk: null,
        stake: Number.isFinite(deal.stake) ? deal.stake : null,
        profit: null,
        currency: 'USD',
        liveProfit: Number.isFinite(deal.profit) ? deal.profit : null,
        liveState: Number.isFinite(deal.profit) && deal.profit !== 0 ? (deal.profit > 0 ? 'ganhando' : 'perdendo') : null,
        openedAt: Date.now(),
        expiresAt: Date.now() + ORDER_MS,
        result: null,
        source: 'sala'
      });
      changed = true;
    });
    if (changed) saveBook();
  }

  function syncRoomBook() {
    if (!ownsThisRoom() || brokerId() !== 'iq-option') return Promise.resolve();
    if (Date.now() - roomSyncAt < 5000) return Promise.resolve();
    roomSyncAt = Date.now();
    const adapter = globalThis.BrokerRegistry?.forPage();
    if (!adapter) return Promise.resolve();
    return Promise.resolve(adapter.readDeals()).then((report) => {
      adoptIqOrders(report);
      settleOrders(report, null, null);
    }).catch(() => {});
  }

  async function tick() {
    if (!state.running || busy) return;
    if (!ownsThisRoom()) {
      stop('Esta sala ficou de fora. O painel está na outra plataforma.');
      return;
    }
    const adapter = globalThis.BrokerRegistry?.forPage();
    const rules = globalThis.TrendAndZones;
    if (!adapter || !rules) {
      stop('Regra ou adaptador ausente');
      return;
    }
    busy = true;
    try {
      const context = await Promise.resolve(adapter.readContext());
      state.pair = context.asset;
      state.balance = context.balance;
      if (!/demo|practice/i.test(context.account || '')) {
        if (adapter.id === 'iq-option' && context.account !== 'real') {
          note(context.note || 'Abro a banca uma vez para confirmar a prática.');
          return;
        }
        stop('Conta real bloqueada. O ciclo só opera na demo.');
        return;
      }
      if (!state.sessionStart && context.balance) state.sessionStart = context.balance;
      if (rules.drawdownReached(state.sessionStart, context.balance)) {
        state.review = rules.reviewHistory({
          closed: book.closed,
          startBalance: state.sessionStart,
          balance: context.balance,
          rotations: study.rotations
        });
        chrome.storage.local.set({ [reviewStorageKey()]: state.review });
        stop(`A banca caiu 15%, de ${state.sessionStart} para ${context.balance}. Parei para a análise.`);
        return;
      }
      if (state.phase !== 'watch' && !state.skipZoom) {
        const trendZoom = await adapter.setZoom(40);
        const tight = typeof trendZoom.minutes === 'number' ? trendZoom.minutes < 30 : !trendZoom.ok;
        if (tight) {
          note('O gráfico ainda não mostra 30 minutos. Procurando outra moeda.');
          await switchOnce(adapter, context.asset, false, 'scan');
          return;
        }
        if (trendZoom.candleStepSeconds && trendZoom.candleStepSeconds !== 60) {
          await adapter.ensureTimeframe();
          state.skipZoom = true;
          note('O zoom mexeu no tempo do candle. Voltei para M1.');
          return;
        }
      }
      let chart = await adapter.readCandles();
      state.price = chart.ok ? chart.currentPrice : state.price;
      const deals = await adapter.readDeals();
      adoptIqOrders(deals);
      settleOrders(deals, chart.ok ? chart.currentPrice : null, context.asset, chart.ok ? chart.candles : null);
      if (book.open.length >= MAX_OPEN) {
        note(`${MAX_OPEN} ordens abertas. Acompanho pela sala, sem nova entrada.`);
        return;
      }
      const openHere = book.open.find((order) => samePair(order.pair, context.asset));
      if (openHere && Date.now() < openHere.expiresAt + 20000) {
        leavePair = false;
        note(`Ordem aberta em ${context.asset}. Fico nesta moeda até o fechamento para gravar o preço.`);
        return;
      }
      if (state.phase !== 'watch' && isCooling(context.asset)) {
        note(`${context.asset} está na espera. Procurando outra moeda.`);
        await switchOnce(adapter, context.asset, false, 'scan');
        return;
      }
      if (state.phase === 'watch' && !chartReady(chart, rules.RULES.maPeriod + 2)) {
        chart = await widenAndReread(adapter, context.asset, chart, rules.RULES.maPeriod + 2);
        if (!chartReady(chart, rules.RULES.maPeriod + 2)) {
          if (chart && chart.reason === 'POINTER_BUSY') {
            note('A lista está aberta. Espero para ler o gráfico.');
          } else {
            note('O zoom não trouxe os candles. Procurando outra moeda.');
            await switchOnce(adapter, context.asset, true, 'scan');
          }
          return;
        }
      }
      if (Date.now() < settleUntil) {
        const left = Math.ceil((settleUntil - Date.now()) / 1000);
        note(`Próximo par assentando. ${left}s`);
        return;
      }
      if (resumeWatch) {
        resumeWatch = null;
        note('Voltei no gráfico. Limpo as linhas antigas e risco só o que está à frente da média.');
      }

      const decision = rules.evaluate(chart.candles);
      const zones = state.phase === 'watch'
        ? rules.playableZones(rules.tradableZones(chart.candles), chart.currentPrice, decision.trend && decision.trend.ma)
        : [];
      const current = chart.candles && chart.candles.length ? chart.candles[chart.candles.length - 1] : null;
      state.trend = decision.trend;
      state.decision = decision;
      state.zones = heldZones.length ? heldZones : zones;

      if (state.phase !== 'watch') {
        await adapter.dismissPromo();
        const timeframe = await adapter.ensureTimeframe();
        const expiration = await adapter.ensureExpiration();
        if (!timeframe.ok || !expiration.ok) {
          note('A sala precisa ficar em M1 com expiração de 1 minuto');
          settleUntil = Date.now() + SETTLE_MS;
          return;
        }
        if (context.payout != null && context.payout < state.minPayout) {
          rememberLook(context.asset, 'tendencia');
          note(`${context.asset} paga ${context.payout}%. Abaixo do mínimo. Esta moeda espera 5 minutos.`, facts('passou'));
          await switchOnce(adapter, context.asset, false, 'scan');
          return;
        }
        let trendChart = await adapter.readCandles();
        trendChart = await widenAndReread(adapter, context.asset, trendChart, rules.RULES.maPeriod + 2);
        if (!chartReady(trendChart, rules.RULES.maPeriod + 2)) {
          if (trendChart && trendChart.reason === 'POINTER_BUSY') {
            note('A lista está aberta. Espero para ler o gráfico.');
          } else {
            note('O zoom não trouxe os candles. Procurando outra moeda.');
            await switchOnce(adapter, context.asset, false, 'scan');
          }
          return;
        }
        const trend = rules.trendFromCandles(trendChart.candles, rules.RULES);
        state.trend = trend;
        state.price = trendChart.currentPrice;
        if (!trend || (trend.side !== 'up' && trend.side !== 'down')) {
          note(trend && trend.reason === 'REVERSAL'
            ? 'O preço cruzou a média. Esta moeda espera 10 minutos.'
            : 'Gráfico lateral. Esta moeda espera 10 minutos.', facts('passou', {
            price: trendChart.currentPrice,
            ma: trend && trend.ma,
            side: trend && trend.side,
            strength: trend && trend.strength
          }));
          rememberLook(context.asset, 'lateral', { side: 'flat', strength: null });
          await switchOnce(adapter, context.asset, false, 'scan');
          return;
        }
        if (!state.skipZoom) await adapter.setZoom(240);
        let zoneChart = await adapter.readCandles();
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const wider = await adapter.readCandles();
        if (wider && wider.ok && wider.candles && (!zoneChart.candles || wider.candles.length >= zoneChart.candles.length)) {
          zoneChart = wider;
        }
        const zoneCandles = zoneChart.ok && zoneChart.candles.length ? zoneChart.candles : trendChart.candles;
        const freshZones = rules.tradableZones(zoneCandles);
        const playPrice = Number.isFinite(zoneChart.currentPrice) ? zoneChart.currentPrice : trendChart.currentPrice;
        const play = rules.playableZones(freshZones, playPrice, trend.ma);
        state.zones = play;
        state.decision = rules.evaluate(zoneCandles);
        if (!freshZones.length) {
          note('Tendência sem zona neste lado. Esta moeda espera 5 minutos.', facts('passou', {
            price: playPrice,
            ma: trend.ma,
            side: trend.side,
            strength: trend.strength
          }));
          rememberLook(context.asset, 'tendencia');
          await switchOnce(adapter, context.asset, false, 'scan');
          return;
        }
        if (!play.length) {
          note('As zonas passam da média. Esta moeda espera 5 minutos.', facts('passou', {
            price: playPrice,
            ma: trend.ma,
            side: trend.side,
            strength: trend.strength,
            zones: freshZones.map((zone) => zone.price)
          }));
          rememberLook(context.asset, 'tendencia');
          await switchOnce(adapter, context.asset, false, 'scan');
          return;
        }
        const oldCount = play.filter((zone) => zone.recent === false).length;
        rememberLook(context.asset, 'tendencia', {
          side: trend.side,
          strength: trend.strength || null,
          zonePrices: play.map((zone) => zone.price)
        });
        note(`Tendência ${trend.side === 'up' ? 'de alta' : 'de baixa'} ${trend.strength || ''}. ${play.length - oldCount} zonas atuais e ${oldCount} antigas.`.replace(/\s+/g, ' ').trim(), facts('leitura', {
          price: playPrice,
          ma: trend.ma,
          side: trend.side,
          strength: trend.strength,
          zones: play.map((zone) => zone.price),
          zone: play[0] && play[0].price
        }));
        await drawOnce(adapter, play, trend.side);
        return;
      }

      const watching = heldZones.length ? heldZones : zones;
      const elapsedMs = Date.now() - watchStarted;
      const liveCandle = current ? Object.assign({}, current) : null;
      if (liveCandle && Number.isFinite(chart.currentPrice)) {
        liveCandle.high = Math.max(liveCandle.high, chart.currentPrice);
        liveCandle.low = Math.min(liveCandle.low, chart.currentPrice);
        liveCandle.close = chart.currentPrice;
      }
      if (decision.trend && (decision.trend.side === 'up' || decision.trend.side === 'down')) {
        refreshLook(context.asset, { side: decision.trend.side, strength: decision.trend.strength || null, kind: 'tendencia' });
      }
      const ma = decision.trend && decision.trend.ma;
      const hold = rules.entryHold(liveCandle, ma, chart.candles);
      const armed = rules.armedZone(ma, chart.currentPrice, watching, chart.candles);
      const closest = watching.slice().sort((a, b) => Math.abs(a.price - chart.currentPrice) - Math.abs(b.price - chart.currentPrice))[0];
      const waitingNext = armed && closest && armed.price !== closest.price;
      const zone = hold ? null : rules.entryZone(ma, liveCandle, chart.currentPrice, watching, chart.candles);
      const trendChanged = !decision.trend || decision.trend.side !== anchorSide;
      const plan = rules.watchPlan({
        elapsedMs,
        extended,
        atZone: !!zone,
        near: rules.priceIsNear(chart.currentPrice, watching, chart.candles),
        far: rules.priceIsFar(chart.currentPrice, watching, chart.candles),
        left: rules.priceLeftPair(chart.currentPrice, watching),
        trendChanged,
        nextSide: decision.trend ? decision.trend.side : 'flat'
      });

      const lineFacts = (kind, zone) => facts(kind, {
        zone: zone && zone.price,
        closest: closest && closest.price,
        gap: zone && Number.isFinite(chart.currentPrice) ? chart.currentPrice - zone.price : null,
        band: tipWidth(rules, zone, chart.candles),
        zones: watching.map((item) => item.price)
      });

      const awayNow = rules.priceLeftPair(chart.currentPrice, watching) || rules.priceIsFar(chart.currentPrice, watching, chart.candles);
      if (!awayNow) zoneRecheckAt = 0;

      if (hold && plan !== 'switch' && plan !== 'rotate' && plan !== 'redraw') {
        note('Movimento forte demais. Aguardo o candle normalizar.', lineFacts('espera', armed || closest));
        return;
      }
      if (plan === 'watch') {
        const closeToLine = rules.priceIsNear(chart.currentPrice, watching, chart.candles);
        note(waitingNext
          ? 'A primeira linha está na média. Aguardo a próxima.'
          : closeToLine
            ? 'Candle perto da zona. Aguardo o toque na ponta.'
            : 'Lendo o preço. Ainda sem toque na zona.', lineFacts('espera', armed || closest));
        return;
      }
      if (plan === 'extend') {
        extended = true;
        note('Perto da zona. Continuo lendo a cada segundo.', lineFacts('espera', armed || closest));
        return;
      }
      if (plan === 'switch' || plan === 'rotate') {
        const away = awayNow;
        const trendStill = decision.trend && decision.trend.side === anchorSide && (anchorSide === 'up' || anchorSide === 'down');
        if (plan === 'switch' && away && trendStill) {
          const fresh = decision.trend;
          const rose = strengthRank(fresh.strength) > strengthRank(anchorStrength);
          const label = trendLabel(fresh);
          if (!zoneRecheckAt) {
            zoneRecheckAt = Date.now();
            note(rose
              ? `Preço longe da zona. A tendência ficou ${label}. Releio as zonas em 2 minutos.`
              : `Preço longe da zona. A tendência segue ${label}. Releio as zonas em 2 minutos.`, lineFacts('espera', armed || closest));
            return;
          }
          const leftMs = ZONE_RECHECK_MS - (Date.now() - zoneRecheckAt);
          if (leftMs > 0) {
            const left = Math.ceil(leftMs / 1000);
            note(`Preço longe da zona. Tendência ${label}. Nova leitura de zonas em ${left}s`, lineFacts('espera', armed || closest));
            return;
          }
          zoneRecheckAt = 0;
          heldZones = [];
          state.phase = 'scan';
          note('Releio a tendência e as zonas neste gráfico.', lineFacts('leitura', closest));
          return;
        }
        zoneRecheckAt = 0;
        const why = hold === 'IMPULSE'
          ? 'Movimento forte demais. Esta moeda espera 5 minutos.'
          : plan === 'rotate'
            ? 'Sem toque na zona. Esta moeda espera 5 minutos.'
            : away
              ? 'Preço distante das zonas. Esta moeda espera 5 minutos.'
              : 'Tendência lateral. Esta moeda espera 10 minutos.';
        note(why, lineFacts('passou', armed || closest));
        rememberLook(context.asset, !away && plan !== 'rotate' ? 'lateral' : 'tendencia');
        const left = await switchOnce(adapter, context.asset, plan === 'rotate');
        if (left) state.phase = 'scan';
        return;
      }
      if (plan === 'redraw') {
        state.phase = 'scan';
        if (Date.now() - lastDrawAt < DRAW_GAP_MS) {
          settleUntil = lastDrawAt + DRAW_GAP_MS;
          note(trendChanged ? 'A tendência mudou. Redesenho depois da pausa.' : 'Preço longe. Redesenho depois da pausa.', lineFacts('passou', armed || closest));
          return;
        }
        note(trendChanged ? 'A tendência mudou de lado.' : 'O preço se afastou das zonas.', lineFacts('passou', armed || closest));
        await adapter.clearZones();
        settleUntil = Date.now() + SETTLE_MS;
        heldZones = [];
        return;
      }
      if (!zone) {
        note('O preço já deixou a linha. A entrada não sai atrasada.', lineFacts('passou', armed || closest));
        return;
      }
      const entered = await enterOnce(adapter, context, rules, zone, chart.currentPrice, chart.candles);
      if (!entered) return;
      rememberLook(context.asset, 'tendencia', {
        side: state.trend && state.trend.side,
        strength: state.trend && state.trend.strength,
        zonePrices: (heldZones.length ? heldZones : [zone]).map((item) => item.price)
      });
      state.phase = 'scan';
      note('Ordem aberta. Continuo nesta tela até o preço de saída.');
    } catch (error) {
      note(error.message || 'Falha no ciclo');
    } finally {
      busy = false;
    }
  }

  async function importClosed(adapter) {
    const report = await adapter.readClosedBoard();
    const rows = report && Array.isArray(report.screen) ? report.screen : [];
    let added = 0;
    rows.forEach((row) => {
      const result = moneyOutcome(row.profit, row.payout, row.stake);
      if (!result) return;
      const openMatch = book.open.find((order) => samePair(order.pair, row.pair));
      if (openMatch) {
        openMatch.profit = row.profit;
        openMatch.result = result;
        openMatch.currency = 'USD';
        openMatch.timeText = row.timeText;
        openMatch.closedAt = Date.now();
        openMatch.roomKey = row.key;
        book.closed.unshift(openMatch);
        book.open = book.open.filter((order) => order.id !== openMatch.id);
        added += 1;
        return;
      }
      if (book.closed.some((order) => order.roomKey === row.key || order.id === `sala-${row.key}`)) return;
      book.closed.unshift({
        id: `sala-${row.key}`,
        roomKey: row.key,
        pair: row.pair,
        action: row.action || 'call',
        entryPrice: null,
        exitPrice: null,
        zonePrice: null,
        zoneCount: null,
        zoneRank: null,
        zoneRisk: null,
        stake: row.stake,
        profit: row.profit,
        currency: 'USD',
        result,
        timeText: row.timeText,
        openedAt: null,
        closedAt: Date.now(),
        source: 'sala'
      });
      added += 1;
    });
    book.closed = book.closed.slice(0, HISTORY_KEEP);
    saveBook();
    note(rows.length
      ? `${added} ordens lidas na sala.`
      : brokerId() === 'iq-option'
        ? 'Abre o Trading History na IQ Option e confere de novo.'
        : 'A coluna Closed não trouxe ordens.');
    return added;
  }

  function start(config) {
    if (config?.broker && config.broker !== brokerId()) {
      note('Este comando é da outra plataforma.');
      return snapshot();
    }
    if (!ownsThisRoom()) {
      note('O painel está na outra plataforma.');
      return snapshot();
    }
    const percent = Number(config?.stakePercent);
    const payout = Number(config?.minPayout);
    if (!Number.isFinite(percent) || percent < 0.01 || percent > 5) {
      note('O percentual da banca fica entre 0,01 e 5');
      return snapshot();
    }
    const check = globalThis.TrendAndZones && typeof globalThis.TrendAndZones.selfCheck === 'function'
      ? globalThis.TrendAndZones.selfCheck()
      : null;
    if (!check || !check.pass) {
      const names = check ? check.results.filter((item) => !item.pass).map((item) => item.name).join(', ') : 'regra ausente';
      note(`Regra falhou: ${names}. O ciclo não inicia.`);
      return snapshot();
    }
    const passed = check.results.filter((item) => item.pass).length;
    note(`Regra conferida: ${passed} de ${check.results.length}.`);
    state.stakePercent = percent;
    state.minPayout = Number.isFinite(payout) ? payout : 80;
    state.running = true;
    state.phase = 'scan';
    state.sessionStart = null;
    state.review = null;
    heldZones = [];
    anchorSide = null;
    anchorStrength = null;
    zoneRecheckAt = 0;
    resumeWatch = null;
    returnNext = false;
    watched.length = 0;
    study.rotations = 0;
    settleUntil = Date.now() + 3000;
    note(`Ciclo ligado. Até 5 ordens, uma por par. Mão ${percent}% da banca.`);
    if (timer) clearInterval(timer);
    timer = setInterval(tick, READ_EVERY_MS);
    return snapshot();
  }

  loadBook();
  loadMemory();
  loadJournal();
  chrome.storage.local.get(PLATFORM_KEY, (saved) => {
    if (saved && saved[PLATFORM_KEY]) selectedPlatform = saved[PLATFORM_KEY];
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[PLATFORM_KEY]) {
      selectedPlatform = changes[PLATFORM_KEY].newValue || 'pocket-option';
      if (state.running && !ownsThisRoom()) stop('Esta sala ficou de fora. O painel está na outra plataforma.');
    }
    const dismissKey = `tmcDismissed:${brokerId()}`;
    if (changes[dismissKey]) hideDismissed(changes[dismissKey].newValue);
  });
  setInterval(() => {
    if (busy) return;
    syncRoomBook();
  }, 5000);
  setInterval(checkLink, LINK_CHECK_MS);

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const action = message?.action;
    if (message?.broker && message.broker !== brokerId()) return false;
    if (action === 'TREND_RUN_STATUS') {
      if (!state.running && !book.open.length) {
        sendResponse(snapshot());
        return false;
      }
      syncRoomBook().then(() => sendResponse(snapshot()));
      return true;
    }
    if (action === 'STOP_TREND_RUN') {
      stop('Ciclo parado');
      sendResponse(snapshot());
      return false;
    }
    if (action === 'START_TREND_RUN') {
      sendResponse(start(message));
      return false;
    }
    if (action === 'DECIDE_REVIEW') {
      if (state.review) {
        state.review.status = message.decision === 'aprovado' ? 'aprovado' : 'mantido';
        chrome.storage.local.set({ [reviewStorageKey()]: state.review });
      }
      sendResponse(snapshot());
      return false;
    }
    if (action === 'DISMISS_ORDER') {
      book.open = book.open.filter((order) => order.id !== message.id);
      saveBook();
      note('Card fechado.');
      sendResponse(snapshot());
      return false;
    }
    if (action === 'CLEAR_HISTORY') {
      book.closed = [];
      saveBook();
      note('Histórico limpo.');
      sendResponse(snapshot());
      return false;
    }
    if (action === 'CLEAR_MEMORY') {
      pairMemory.splice(0, pairMemory.length);
      publishMemory();
      note('Lista limpa.');
      sendResponse(snapshot());
      return false;
    }
    if (action === 'CLEAR_JOURNAL') {
      journal.splice(0, journal.length);
      saveJournal();
      note('Logs limpos.', { panelOnly: true });
      sendResponse(snapshot());
      return false;
    }
    if (action === 'IMPORT_CLOSED') {
      const adapter = globalThis.BrokerRegistry?.forPage();
      if (!adapter) {
        sendResponse({ success: false, reason: 'Sala ausente' });
        return false;
      }
      importClosed(adapter).then((added) => {
        const report = snapshot();
        report.imported = added;
        sendResponse(report);
      }).catch((error) => {
        note(error.message || 'Não li a coluna Closed');
        sendResponse(snapshot());
      });
      return true;
    }
    return false;
  });
})();
