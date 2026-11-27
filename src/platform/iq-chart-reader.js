// A IQ Option desenha os botões no canvas. O ciclo clica neles como um ponteiro.
// A banca é aberta uma vez. O ponteiro não passeia pelo gráfico: a leitura das velas
// acontece no máximo uma vez por minuto, e nunca com a lista de moedas aberta.
(function () {
  function engine() {
    return window.GLEngineModule || null;
  }

  function readElement(module, id) {
    try {
      return JSON.parse(module['automation.getElementJsonView'](id));
    } catch (error) {
      return null;
    }
  }

  function collect(module) {
    const view = module['automation.getCurrentView']();
    const list = module['automation.getElementViaQueryAll'](view, '*');
    const root = readElement(module, list);
    const found = { balance: null, opener: null, header: '', accounts: [] };
    if (!root) return found;
    const seen = new Set();
    const stack = (root.children || []).map((id) => [id, 0]);
    while (stack.length && seen.size < 14000) {
      const [id, depth] = stack.pop();
      if (!id || seen.has(id) || depth > 26) continue;
      seen.add(id);
      const data = readElement(module, id);
      if (!data) continue;
      if (data.name === 'bBalance' && data.visible && data.text && data.y < 80) {
        found.balance = data;
        found.header = data.text;
      }
      if (data.name === 'bBalanceDown' && data.visible && data.y < 80) found.opener = data;
      if (data.name === 'bAccountType' && data.text) found.accounts.push(data);
      if (found.balance && found.accounts.length >= 2) break;
      (data.children || []).forEach((child) => stack.push([child, depth + 1]));
    }
    return found;
  }

  function rowBalance(module, typeElement) {
    const parent = readElement(module, typeElement.parent);
    const grand = parent && readElement(module, parent.parent);
    if (!grand) return '';
    let balance = '';
    function scan(id, depth) {
      if (!id || depth > 4) return;
      const element = readElement(module, id);
      if (!element) return;
      if (element.name === 'bAccountBalance' && element.text) balance = element.text;
      (element.children || []).forEach((child) => scan(child, depth + 1));
    }
    (grand.children || []).forEach((child) => scan(child, 0));
    return balance;
  }

  function sameMoney(left, right) {
    return String(left || '').replace(/\s+/g, '') === String(right || '').replace(/\s+/g, '');
  }

  function accountKind(module, header, accountTypes) {
    const matches = accountTypes.map((element) => ({
      type: element.text,
      balance: rowBalance(module, element)
    })).filter((row) => row.balance && sameMoney(row.balance, header));
    if (matches.length !== 1) return 'unknown';
    if (/practice|demo/i.test(matches[0].type)) return 'practice';
    if (/real/i.test(matches[0].type)) return 'real';
    return 'unknown';
  }

  function clickCanvas(element) {
    const canvas = document.querySelector('#glcanvas');
    if (!canvas || !element) return false;
    const rect = canvas.getBoundingClientRect();
    const clientX = rect.left + element.x + element.width / 2;
    const clientY = rect.top + element.y + element.height / 2;
    const down = { bubbles: true, cancelable: true, composed: true, clientX, clientY, button: 0, buttons: 1, view: window };
    const up = Object.assign({}, down, { buttons: 0 });
    canvas.dispatchEvent(new MouseEvent('mousemove', down));
    canvas.dispatchEvent(new MouseEvent('mousedown', down));
    canvas.dispatchEvent(new MouseEvent('mouseup', up));
    canvas.dispatchEvent(new MouseEvent('click', up));
    return true;
  }

  function clickPoint(x, y) {
    const canvas = document.querySelector('#glcanvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const down = { bubbles: true, cancelable: true, composed: true, clientX: rect.left + x, clientY: rect.top + y, button: 0, buttons: 1, view: window };
    const up = Object.assign({}, down, { buttons: 0 });
    canvas.dispatchEvent(new MouseEvent('mousemove', down));
    canvas.dispatchEvent(new MouseEvent('mousedown', down));
    canvas.dispatchEvent(new MouseEvent('mouseup', up));
    canvas.dispatchEvent(new MouseEvent('click', up));
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function confirmPractice() {
    const module = engine();
    if (!module || typeof module['automation.getElementJsonView'] !== 'function') {
      return { ok: false, account: 'unknown', note: 'A sala ainda não desenhou a banca.' };
    }
    const before = collect(module);
    if (!before.balance) {
      return { ok: false, account: 'unknown', note: 'Não achei o valor da banca para clicar.' };
    }
    const target = before.opener || before.balance;
    clickCanvas(target);
    await wait(700);
    const opened = collect(module);
    const header = opened.header || before.header;
    const account = accountKind(module, header, opened.accounts);
    clickCanvas(target);
    const balance = header ? Number(String(header).replace(/[^0-9.]/g, '')) : null;
    if (account === 'practice') {
      return { ok: true, account, balance, balanceText: header, note: 'Conta de prática confirmada no clique da banca.' };
    }
    if (account === 'real') {
      return { ok: false, account, balance, balanceText: header, note: 'A banca aberta é a conta real.' };
    }
    return { ok: false, account: 'unknown', balance, balanceText: header, note: 'O clique na banca não mostrou a conta de prática.' };
  }

  const SWEEP_GAP_MS = 60000;
  const chartCache = { at: 0, candles: [], price: null, step: null, located: null, asset: null, zoomLevel: 0 };

  function forgetChart() {
    chartCache.at = 0;
    chartCache.candles = [];
    chartCache.price = null;
    chartCache.step = null;
    chartCache.located = null;
  }

  function locateChart(module) {
    const view = module['automation.getCurrentView']();
    const list = module['automation.getElementViaQueryAll'](view, '*');
    const root = readElement(module, list);
    const found = { plot: null, open: 0, high: 0, low: 0, close: 0, minute: false, asset: null, assetX: 0 };
    if (!root) return found;
    const seen = new Set();
    const stack = (root.children || []).map((id) => [id, 0]);
    while (stack.length && seen.size < 14000) {
      const [id, depth] = stack.pop();
      if (!id || seen.has(id) || depth > 26) continue;
      seen.add(id);
      const data = readElement(module, id);
      if (!data) continue;
      if (data.name === 'ViewPlotRoot' && data.visible && data.width > 400 && data.height > 200) found.plot = data;
      if (data.name === 'bCandleOpenValue') found.open = id;
      if (data.name === 'bCandleHighValue') found.high = id;
      if (data.name === 'bCandleLowValue') found.low = id;
      if (data.name === 'bCandleCloseValue') found.close = id;
      if (data.visible && data.text === '1m') found.minute = true;
      if (data.visible && data.name === 'bActiveName' && data.y < 50 && data.x >= found.assetX) {
        found.asset = data.text;
        found.assetX = data.x;
      }
      (data.children || []).forEach((child) => stack.push([child, depth + 1]));
    }
    return found;
  }

  function moveCanvas(x, y) {
    const canvas = document.querySelector('#glcanvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const event = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: rect.left + x,
      clientY: rect.top + y,
      button: 0,
      buttons: 0,
      view: window
    };
    canvas.dispatchEvent(new MouseEvent('mousemove', event));
  }

  function candleAt(module, located) {
    const open = Number((readElement(module, located.open) || {}).text);
    const high = Number((readElement(module, located.high) || {}).text);
    const low = Number((readElement(module, located.low) || {}).text);
    const close = Number((readElement(module, located.close) || {}).text);
    if (![open, high, low, close].every((value) => value > 0)) return null;
    if (high < low) return null;
    return { open, high, low, close };
  }

  async function lookAcross(module, located) {
    const plot = located.plot;
    const y = plot.y + plot.height * 0.45;
    const rows = [];
    const seen = new Set();
    const left = plot.x + 30;
    const right = plot.x + plot.width - 90;
    for (let x = left; x <= right; x += 22) {
      if (pairRead) break;
      moveCanvas(x, y);
      await wait(55);
      const candle = candleAt(module, located);
      if (!candle) continue;
      const key = `${candle.open}|${candle.high}|${candle.low}|${candle.close}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(candle);
    }
    return rows;
  }

  let quoteNode = 0;

  function numberFrom(text) {
    const value = Number(String(text || '').replace(/[^\d.]/g, ''));
    return value > 0 ? value : null;
  }

  function liveQuote(module) {
    if (!module) return null;
    const cached = quoteNode ? readElement(module, quoteNode) : null;
    const cachedValue = numberFrom(cached && (cached.name === 'bAskPlot' || cached.name === 'bBidPlot' || cached.name === 'bCurrentValueLabel') ? cached.text : '');
    if (cachedValue) return cachedValue;
    quoteNode = 0;
    const view = module['automation.getCurrentView']();
    const root = readElement(module, module['automation.getElementViaQueryAll'](view, '*'));
    if (!root) return chartCache.price;
    const seen = new Set();
    const stack = (root.children || []).map((id) => [id, 0]);
    let label = null;
    while (stack.length && seen.size < 8000) {
      const [id, depth] = stack.pop();
      if (!id || seen.has(id) || depth > 28) continue;
      seen.add(id);
      const data = readElement(module, id);
      if (!data) continue;
      if (data.visible && (data.name === 'bAskPlot' || data.name === 'bBidPlot')) {
        const value = numberFrom(data.text);
        if (value) {
          quoteNode = id;
          return value;
        }
      }
      if (data.visible && data.name === 'bCurrentValueLabel') label = { id, value: numberFrom(data.text) };
      (data.children || []).forEach((child) => stack.push([child, depth + 1]));
    }
    if (label && label.value) {
      quoteNode = label.id;
      return label.value;
    }
    return chartCache.price;
  }

  function chartReply(ok, reason, module) {
    const live = liveQuote(module);
    if (live) {
      chartCache.price = live;
      const last = chartCache.candles[chartCache.candles.length - 1];
      if (last) {
        last.close = live;
        last.high = Math.max(last.high, live);
        last.low = Math.min(last.low, live);
      }
    }
    return {
      ok,
      reason: reason || null,
      timeframe: chartCache.step === 60 ? '1m' : null,
      candles: chartCache.candles,
      currentPrice: chartCache.price,
      candleCount: chartCache.candles.length,
      candleStepSeconds: chartCache.step,
      asset: chartCache.asset || null
    };
  }

  function pointerBusy(module) {
    if (pairRead) return true;
    return visibleElements(module, (data) => {
      return data.name === 'tbSearch'
        || data.name === 'pDrawingButtons'
        || data.name === 'bIndicatorsLabel'
        || data.name === 'pTurboOptions';
    }, 1).length > 0;
  }

  async function readCandles() {
    const module = engine();
    if (Date.now() - chartCache.at < SWEEP_GAP_MS) {
      const ready = chartCache.candles.length >= 25 && chartCache.step === 60;
      return chartReply(ready, ready ? null : 'INSUFFICIENT_CANDLES', module);
    }
    if (!module) return { ok: false, reason: 'ENGINE_UNAVAILABLE', candles: [] };
    if (pointerBusy(module)) {
      return chartReply(chartCache.candles.length >= 25 && chartCache.step === 60, 'POINTER_BUSY', module);
    }
    const located = locateChart(module);
    chartCache.located = located;
    chartCache.at = Date.now();
    if (!located.plot || !located.open) return { ok: false, reason: 'CHART_MISSING', candles: chartCache.candles };
    const candles = await lookAcross(module, located);
    const last = candles[candles.length - 1];
    chartCache.at = Date.now();
    chartCache.candles = candles;
    chartCache.price = last ? last.close : null;
    chartCache.step = located.minute ? 60 : null;
    chartCache.asset = located.asset || chartCache.asset;
    return chartReply(candles.length >= 25 && chartCache.step === 60, candles.length >= 25 ? null : 'INSUFFICIENT_CANDLES', module);
  }

  const FOREX_OTC = /^(EUR|GBP|USD|JPY|AUD|CAD|CHF|NZD)\/(EUR|GBP|USD|JPY|AUD|CAD|CHF|NZD) \(OTC\)$/;

  function visibleElements(module, match, limit) {
    const view = module['automation.getCurrentView']();
    const list = module['automation.getElementViaQueryAll'](view, '*');
    const root = readElement(module, list);
    const found = [];
    if (!root) return found;
    const seen = new Set();
    const stack = (root.children || []).map((id) => [id, 0]);
    while (stack.length && seen.size < 8000 && found.length < (limit || 40)) {
      const [id, depth] = stack.pop();
      if (!id || seen.has(id) || depth > 24) continue;
      seen.add(id);
      const data = readElement(module, id);
      if (!data) continue;
      if (data.visible && match(data)) found.push(data);
      (data.children || []).forEach((child) => stack.push([child, depth + 1]));
    }
    return found;
  }

  function pairKey(value) {
    return String(value || '').replace(/\s+/g, ' ').trim().toUpperCase();
  }

  async function openBinaryList(module) {
    const plus = visibleElements(module, (data) => data.name === 'bAddPlot', 1)[0];
    if (!plus) return false;
    clickCanvas(plus);
    await wait(800);
    const options = visibleElements(module, (data) => data.name === 'bName' && data.text === 'Options', 1)[0];
    if (!options) return false;
    clickCanvas(options);
    await wait(700);
    const binary = visibleElements(module, (data) => data.name === 'bName' && data.text === 'Binary', 1)[0];
    if (!binary) return false;
    clickCanvas(binary);
    await wait(800);
    return ensureMinuteList(module);
  }

  async function ensureMinuteList(module) {
    const shown = visibleElements(module, (data) => data.name === 'bCurrentValue' && data.y > 600, 4);
    const expiration = shown.find((item) => /minute|hour|day|week|expiration/i.test(item.text || ''));
    if (expiration && expiration.text === '1 minute') return true;
    const opener = expiration || visibleElements(module, (data) => data.name === 'bCurrentValue' && data.text === 'All Expirations', 1)[0];
    if (!opener) return false;
    clickCanvas(opener);
    await wait(400);
    const minute = visibleElements(module, (data) => data.name === 'bItemValue' && data.text === '1 minute', 1)[0];
    if (!minute) return false;
    clickCanvas(minute);
    await wait(500);
    return true;
  }

  function clickTimes(element) {
    const canvas = document.querySelector('#glcanvas');
    if (!canvas || !element) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = rect.left + element.x + element.width / 2;
    const clientY = rect.top + element.y + element.height / 2;
    for (let detail = 1; detail <= 3; detail += 1) {
      const down = { bubbles: true, cancelable: true, composed: true, clientX, clientY, button: 0, buttons: 1, view: window, detail };
      const up = Object.assign({}, down, { buttons: 0 });
      canvas.dispatchEvent(new MouseEvent('mousedown', down));
      canvas.dispatchEvent(new MouseEvent('mouseup', up));
      canvas.dispatchEvent(new MouseEvent('click', up));
    }
  }

  function childText(module, node, name, depth) {
    if (!node || depth > 6) return '';
    if (node.name === name && node.text) return node.text;
    for (const child of node.children || []) {
      const hit = childText(module, readElement(module, child), name, depth + 1);
      if (hit) return hit;
    }
    return '';
  }

  function listedRows(module) {
    const view = module['automation.getCurrentView']();
    const root = readElement(module, module['automation.getElementViaQueryAll'](view, '*'));
    const rows = [];
    const profits = [];
    if (!root) return rows;
    const seen = new Set();
    const stack = (root.children || []).map((id) => [id, 0]);
    while (stack.length && seen.size < 12000) {
      const [id, depth] = stack.pop();
      if (!id || seen.has(id) || depth > 26) continue;
      seen.add(id);
      const data = readElement(module, id);
      if (!data) continue;
      if (data.visible && data.name === 'pActiveWrapper' && data.ss_y > 140 && data.ss_y < 650) {
        rows.push({ element: data, text: childText(module, data, 'bName', 0), sy: data.ss_y, payout: null });
      }
      if (data.visible && data.name === 'bProfitNew' && data.text) {
        const payout = Number(String(data.text).replace(/[^0-9.]/g, ''));
        if (payout > 0) profits.push({ y: data.ss_y || data.y, payout });
      }
      (data.children || []).forEach((child) => stack.push([child, depth + 1]));
    }
    rows.forEach((row) => {
      const near = profits.find((item) => Math.abs(item.y - row.sy) < 30);
      if (near) row.payout = near.payout;
    });
    return rows;
  }

  async function typeSearch(module, query) {
    const box = visibleElements(module, (data) => data.name === 'tbSearch', 1)[0];
    if (!box || typeof module['automation.pushc'] !== 'function') return false;
    if (String(box.text || '') === query) return true;
    clickTimes(box);
    await wait(150);
    for (const char of query) {
      module['automation.pushc'](char.charCodeAt(0));
      await wait(40);
    }
    await wait(450);
    return true;
  }

  async function sortByProfit(module) {
    const header = visibleElements(module, (data) => data.name === 'bProfit' && data.text === 'Profit', 1)[0];
    if (!header) return;
    clickCanvas(header);
    await wait(500);
    const rows = listedRows(module).filter((row) => row.payout != null).sort((a, b) => a.sy - b.sy);
    if (rows.length > 2 && rows[0].payout < rows[rows.length - 1].payout) {
      clickCanvas(header);
      await wait(400);
    }
  }

  async function selectForex(module, options) {
    const blocked = options.blocked || new Set();
    const minPayout = Number(options.minPayout) || 0;
    const wanted = options.wanted ? pairKey(options.wanted) : '';
    if (wanted) {
      await typeSearch(module, String(options.wanted).replace(/\s*\(OTC\)\s*/i, ' ').trim().slice(0, 7));
    } else {
      const box = visibleElements(module, (data) => data.name === 'tbSearch', 1)[0];
      if (box && String(box.text || '').trim() && typeof module['automation.setValueString'] === 'function') {
        const view = module['automation.getCurrentView']();
        const root = readElement(module, module['automation.getElementViaQueryAll'](view, '*'));
        const seen = new Set();
        const stack = ((root && root.children) || []).map((id) => [id, 0]);
        while (stack.length && seen.size < 8000) {
          const [id, depth] = stack.pop();
          if (!id || seen.has(id) || depth > 26) continue;
          seen.add(id);
          const data = readElement(module, id);
          if (!data) continue;
          if (data.visible && data.name === 'tbSearch') {
            try { module['automation.setValueString'](String(id), ''); } catch (error) { /* a lista segue pelo profit */ }
            break;
          }
          (data.children || []).forEach((child) => stack.push([child, depth + 1]));
        }
        await wait(200);
      }
      await sortByProfit(module);
    }
    const rows = listedRows(module).filter((row) => {
      if (!row.text) return false;
      if (blocked.has(pairKey(row.text))) return false;
      if (wanted && pairKey(row.text) !== wanted) return false;
      if (minPayout && (row.payout == null || row.payout < minPayout)) return false;
      return true;
    }).sort((a, b) => a.sy - b.sy);
    const pick = rows[0];
    if (!pick) return null;
    clickCanvas(pick.element);
    await wait(1000);
    const tabs = visibleElements(module, (data) => data.name === 'bActiveName' && data.y < 50, 12);
    if (tabs.some((tab) => pairKey(tab.text) === pairKey(pick.text))) return pick.text;
    return null;
  }

  async function priceAt(module, x, y) {
    moveCanvas(x, y);
    await wait(120);
    const label = visibleElements(module, (data) => data.name === 'bMouseYValue' && data.text, 1)[0];
    const value = Number(label && label.text);
    return value > 0 ? value : null;
  }

  function drawPencil(module) {
    return visibleElements(module, (data) => data.name === 'pDrawFigure' && data.width < 80 && data.height < 80, 1)[0];
  }

  async function clearZoneLines(leaveOpen) {
    const module = engine();
    if (!module) return { ok: false, reason: 'IQ_DRAW_NOT_READY' };
    let pencil = drawPencil(module);
    if (!pencil) return { ok: false, reason: 'IQ_DRAW_NOT_READY' };
    const menuOpen = visibleElements(module, (data) => data.name === 'bDeleteAllDrawFigure' || data.name === 'bDrawHorizontalLine', 1)[0];
    if (!menuOpen) {
      clickCanvas(pencil);
      await wait(400);
    }
    const wipe = visibleElements(module, (data) => data.name === 'bDeleteAllDrawFigure', 1)[0];
    if (wipe) {
      clickCanvas(wipe);
      await wait(500);
    }
    if (!leaveOpen) {
      pencil = drawPencil(module);
      if (pencil) clickCanvas(pencil);
      await wait(300);
    }
    return { ok: true, cleared: !!wipe };
  }

  async function drawZoneLines(prices) {
    const module = engine();
    const list = (Array.isArray(prices) ? prices : []).map(Number).filter((price) => price > 0).slice(0, 5);
    if (!module || !list.length) return { ok: false, reason: 'IQ_DRAW_NOT_READY', prices: [] };
    await clearZoneLines(true);
    const plot = locateChart(module).plot;
    if (!plot) return { ok: false, reason: 'IQ_DRAW_NOT_READY', prices: [] };
    const x = plot.x + plot.width * 0.45;
    const y1 = plot.y + plot.height * 0.28;
    const y2 = plot.y + plot.height * 0.72;
    const p1 = await priceAt(module, x, y1);
    const p2 = await priceAt(module, x, y2);
    if (p1 == null || p2 == null || p1 === p2) return { ok: false, reason: 'IQ_DRAW_NOT_READY', prices: [] };
    const pencil = drawPencil(module);
    if (!pencil) return { ok: false, reason: 'IQ_DRAW_NOT_READY', prices: [] };
    clickCanvas(pencil);
    await wait(400);
    const tool = visibleElements(module, (data) => data.name === 'bDrawHorizontalLine', 1)[0];
    if (!tool) return { ok: false, reason: 'IQ_DRAW_NOT_READY', prices: [] };
    clickCanvas(tool);
    await wait(300);
    const placed = [];
    for (const price of list) {
      const y = y1 + ((price - p1) / (p2 - p1)) * (y2 - y1);
      if (y < plot.y + 24 || y > plot.y + plot.height - 24) continue;
      let tool = visibleElements(module, (data) => data.name === 'bDrawHorizontalLine', 1)[0];
      if (!tool) {
        clickCanvas(pencil);
        await wait(400);
        tool = visibleElements(module, (data) => data.name === 'bDrawHorizontalLine', 1)[0];
      }
      if (!tool) break;
      clickCanvas(tool);
      await wait(400);
      clickPoint(x, y);
      placed.push(price);
      await wait(1000);
    }
    clickCanvas(pencil);
    return { ok: placed.length > 0, prices: placed };
  }

  function stampFrom(text) {
    const match = String(text || '').match(/(\d{4})\.(\d{2})\.(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
    if (!match) return null;
    return Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +match[6]);
  }

  async function visibleMinutes(module) {
    const plot = locateChart(module).plot;
    if (!plot) return null;
    const y = plot.y + Math.min(plot.height * 0.45, 420);
    moveCanvas(plot.x + 80, y);
    await wait(140);
    const left = stampFrom((visibleElements(module, (data) => data.name === 'bMouseXValue', 1)[0] || {}).text);
    moveCanvas(plot.x + plot.width - 140, y);
    await wait(140);
    const right = stampFrom((visibleElements(module, (data) => data.name === 'bMouseXValue', 1)[0] || {}).text);
    if (left == null || right == null) return null;
    return Math.abs(right - left) / 60000;
  }

  async function adjustZoom(minutes, widen) {
    const module = engine();
    if (!module) return { ok: false, reason: 'IQ_ZOOM_NOT_READY' };
    if (pointerBusy(module)) return { ok: false, reason: 'POINTER_BUSY' };
    const target = Math.max(30, Number(minutes) || 30);
    if (!widen && chartCache.zoomMinutes >= target) {
      return { ok: true, minutes: chartCache.zoomMinutes, level: chartCache.zoomMinutes };
    }
    let span = await visibleMinutes(module);
    for (let step = 0; span != null && span < target && step < 14; step += 1) {
      const plot = locateChart(module).plot;
      if (plot) moveCanvas(plot.x + plot.width / 2, plot.y + plot.height - 30);
      await wait(200);
      const button = visibleElements(module, (data) => data.name === 'bZoomOut', 1)[0];
      if (!button) return { ok: false, reason: 'IQ_ZOOM_NOT_READY', minutes: span };
      clickCanvas(button);
      await wait(350);
      span = await visibleMinutes(module);
    }
    const end = visibleElements(module, (data) => data.name === 'bScrollToEnd', 1)[0];
    if (end) {
      clickCanvas(end);
      await wait(250);
    }
    forgetChart();
    chartCache.zoomMinutes = span || 0;
    chartCache.zoomLevel = chartCache.zoomMinutes;
    return {
      ok: span != null && span >= target,
      minutes: span,
      level: span,
      reason: span != null && span >= target ? null : 'ZOOM_TOO_TIGHT'
    };
  }

  const MAX_CARDS = 6;
  const turned = [];

  function markTurned(pair) {
    const key = pairKey(pair);
    if (!key || turned.includes(key)) return;
    turned.push(key);
    if (turned.length > 12) turned.shift();
  }

  function openTabs(module) {
    const view = module['automation.getCurrentView']();
    const root = readElement(module, module['automation.getElementViaQueryAll'](view, '*'));
    const tabs = [];
    const names = [];
    const closes = [];
    if (!root) return tabs;
    const seen = new Set();
    const stack = (root.children || []).map((id) => [id, 0]);
    while (stack.length && seen.size < 12000) {
      const [id, depth] = stack.pop();
      if (!id || seen.has(id) || depth > 26) continue;
      seen.add(id);
      const data = readElement(module, id);
      if (!data || !data.visible || data.y > 70) {
        if (data) (data.children || []).forEach((child) => stack.push([child, depth + 1]));
        continue;
      }
      if (data.name === 'layout_plot_tab') tabs.push(data);
      if (data.name === 'bActiveName' && data.y < 50) names.push(data);
      if (data.name === 'bClose' && data.width < 30) closes.push(data);
      (data.children || []).forEach((child) => stack.push([child, depth + 1]));
    }
    return tabs.map((tab) => {
      const name = names.find((item) => item.x >= tab.x && item.x <= tab.x + tab.width);
      const close = closes.find((item) => item.x >= tab.x && item.x <= tab.x + tab.width);
      return name ? { text: name.text, name, close, x: tab.x } : null;
    }).filter(Boolean).sort((a, b) => a.x - b.x);
  }

  async function trimCards(module, protect) {
    let tabs = openTabs(module);
    let guard = 0;
    while (tabs.length > MAX_CARDS && guard < 8) {
      const victim = tabs.find((tab) => turned.includes(pairKey(tab.text)) && !protect.has(pairKey(tab.text)) && tab.close)
        || tabs.find((tab) => !protect.has(pairKey(tab.text)) && tab.close);
      if (!victim) break;
      clickCanvas(victim.close);
      await wait(450);
      tabs = openTabs(module);
      guard += 1;
    }
  }

  function resetZoom() {
    forgetChart();
    chartCache.zoomMinutes = 0;
    chartCache.zoomLevel = 0;
  }

  async function nextListedPair(current, busy, minPayout) {
    const module = engine();
    if (!module) return { ok: false, reason: 'IQ_PAIRS_NOT_READY' };
    markTurned(current);
    const protect = new Set([current].concat(busy || []).map(pairKey).filter(Boolean));
    await trimCards(module, protect);
    const tabs = openTabs(module);
    const recycle = tabs.find((tab) => {
      const key = pairKey(tab.text);
      return key && !protect.has(key) && !turned.includes(key);
    });
    if (recycle) {
      clickCanvas(recycle.name);
      await wait(700);
      resetZoom();
      return { ok: true, pair: recycle.text };
    }
    if (tabs.length >= MAX_CARDS) {
      const victim = tabs.find((tab) => !protect.has(pairKey(tab.text)) && tab.close);
      if (victim) {
        clickCanvas(victim.close);
        await wait(450);
      }
    }
    const openKeys = openTabs(module).map((tab) => pairKey(tab.text));
    const blocked = new Set([...protect, ...openKeys]);
    const opened = await openBinaryList(module);
    if (!opened) return { ok: false, reason: 'IQ_PAIRS_NOT_READY' };
    const pair = await selectForex(module, { blocked, minPayout });
    if (pair) resetZoom();
    return pair ? { ok: true, pair } : { ok: false, reason: 'NO_PAIR' };
  }

  async function switchListedPair(pair) {
    const module = engine();
    if (!module || !pair) return { ok: false, reason: 'IQ_PAIRS_NOT_READY' };
    forgetChart();
    chartCache.zoomMinutes = 0;
    chartCache.zoomLevel = 0;
    const tab = visibleElements(module, (data) => {
      return data.name === 'bActiveName' && data.y < 50 && pairKey(data.text) === pairKey(pair);
    }, 1)[0];
    if (tab) {
      clickCanvas(tab);
      await wait(700);
      return { ok: true, pair: tab.text };
    }
    const opened = await openBinaryList(module);
    if (!opened) return { ok: false, reason: 'IQ_PAIRS_NOT_READY' };
    const chosen = await selectForex(module, { wanted: pair });
    return chosen ? { ok: true, pair: chosen } : { ok: false, reason: 'NO_PAIR' };
  }

  let candleRead = null;
  let pairRead = null;
  let knownOpen = null;
  let dealCache = { at: 0, report: null };

  function signedMoney(text) {
    const raw = String(text || '').replace(/\s/g, '').replace('–', '-').replace('−', '-');
    const match = raw.match(/([+-])?\$?(\d+(?:\.\d+)?)/);
    if (!match) return null;
    const value = Number(match[2]);
    if (!Number.isFinite(value)) return null;
    return match[1] === '-' ? -value : value;
  }

  async function setStakeAmount(amount) {
    const module = engine();
    const text = String(amount);
    if (!module || !Number.isFinite(Number(amount)) || typeof module['automation.pushc'] !== 'function') {
      return { ok: false, reason: 'AMOUNT_MISSING' };
    }
    const field = visibleElements(module, (data) => data.name === 'tbValue' && data.x > 1000 && data.y < 180, 1)[0];
    if (!field) return { ok: false, reason: 'AMOUNT_MISSING' };
    const current = Number(String(field.text || '').replace(/[^\d.]/g, ''));
    if (current === Number(amount)) return { ok: true, amount: current };
    clickTimes(field);
    await wait(150);
    for (const char of text) {
      module['automation.pushc'](char.charCodeAt(0));
      await wait(40);
    }
    await wait(250);
    const again = visibleElements(module, (data) => data.name === 'tbValue' && data.x > 1000 && data.y < 180, 1)[0];
    const actual = Number(String(again && again.text || '').replace(/[^\d.]/g, ''));
    if (actual > 0) return { ok: true, amount: actual };
    return { ok: false, reason: 'AMOUNT_MISMATCH', amount: null };
  }

  async function placeOrder(action) {
    const module = engine();
    if (!module || (action !== 'call' && action !== 'put')) return { ok: false, reason: 'NO_ACTION' };
    const name = action === 'call' ? 'bCall' : 'bPut';
    const before = visibleElements(module, (data) => data.name === 'bOpenOptionsCount', 1)[0];
    const beforeCount = before ? String(before.text || '') : '(0)';
    const button = visibleElements(module, (data) => data.name === name, 1)[0];
    if (!button) return { ok: false, reason: 'BUTTON_MISSING' };
    clickCanvas(button);
    await wait(1000);
    let after = visibleElements(module, (data) => data.name === 'bOpenOptionsCount', 1)[0];
    let afterCount = after ? String(after.text || '') : '';
    if (!/\([1-9]/.test(afterCount) || afterCount === beforeCount) {
      clickCanvas(button);
      await wait(1000);
      after = visibleElements(module, (data) => data.name === 'bOpenOptionsCount', 1)[0];
      afterCount = after ? String(after.text || '') : '';
    }
    dealCache = { at: 0, report: null };
    const opened = /\([1-9]/.test(afterCount) && afterCount !== beforeCount;
    if (opened || !after) return { ok: true, action };
    return { ok: false, reason: 'ORDER_NOT_OPEN', action };
  }

  let shownPositionsAt = 0;

  async function readRoomBook(allowReveal) {
    if (dealCache.report && Date.now() - dealCache.at < 5000) return dealCache.report;
    const module = engine();
    const empty = { ok: false, reason: 'DEALS_UNAVAILABLE', open: [], closed: [], notices: [], screen: [], opened: [] };
    if (!module) return empty;
    const nodes = [];
    const view = module['automation.getCurrentView']();
    const root = readElement(module, module['automation.getElementViaQueryAll'](view, '*'));
    const seen = new Set();
    const stack = ((root && root.children) || []).map((id) => [id, 0]);
    while (stack.length && seen.size < 12000) {
      const [id, depth] = stack.pop();
      if (!id || seen.has(id) || depth > 30) continue;
      seen.add(id);
      const data = readElement(module, id);
      if (!data) continue;
      const useful = data.visible && data.text && (data.y > 600 || /bExpiration|bValue|bSelectedActiveName|bActiveName|bActive|bAmount|bPrice|bTime/.test(data.name || ''));
      if (useful) nodes.push(data);
      (data.children || []).forEach((child) => stack.push([child, depth + 1]));
    }
    const byName = (name) => nodes.filter((item) => item.name === name);
    const assetNode = byName('bSelectedActiveName')[0] || byName('bActiveName').find((item) => item.y < 50);
    const asset = assetNode ? assetNode.text : '';
    const header = nodes.find((item) => item.text === 'Open' && item.y > 600);
    const open = [];
    const notices = [];
    if (header) {
      const columns = nodes.filter((item) => item.y > header.y - 8 && item.y < header.y + 8 && item.x > 80);
      const columnAt = (label) => columns.find((item) => item.text === label);
      const openCol = columnAt('Open');
      const investCol = columnAt('Investment');
      const pnlCol = columnAt('P/L after sell') || columnAt('Expected P/L');
      const values = nodes.filter((item) => item.y > header.y + 16 && item.y < header.y + 70 && item.text && item.text !== 'Sell');
      const bands = [];
      values.forEach((item) => {
        let band = bands.find((row) => Math.abs(row.y - item.y) < 18);
        if (!band) {
          band = { y: item.y, cells: [] };
          bands.push(band);
        }
        band.cells.push(item);
      });
      bands.forEach((band) => {
        const pair = band.cells.find((cell) => /[A-Z]{3}\/[A-Z]{3}/.test(cell.text));
        if (!pair) return;
        const nearest = (column) => {
          if (!column) return null;
          return band.cells.filter((cell) => /\d/.test(cell.text)).sort((a, b) => {
            const left = Math.abs((a.x + a.width / 2) - column.x);
            const right = Math.abs((b.x + b.width / 2) - column.x);
            return left - right;
          })[0];
        };
        const openCell = nearest(openCol);
        const investCell = nearest(investCol);
        const pnlCell = nearest(pnlCol);
        const openPrice = openCell ? Number(String(openCell.text).replace(/[^\d.]/g, '')) : null;
        open.push({
          asset: pair.text,
          openPrice: Number.isFinite(openPrice) ? openPrice : null,
          stake: investCell ? signedMoney(investCell.text) : null,
          profit: pnlCell ? signedMoney(pnlCell.text) : null,
          action: null
        });
      });
    }
    const countNode = byName('bOpenOptionsCount')[0];
    const openCount = countNode ? Number(String(countNode.text).replace(/[^\d]/g, '')) : open.length;
    if (!open.length && openCount > 0 && asset) {
      const pnl = byName('bOpenOptionsPnl')[0];
      const invest = byName('bInvestmentValue')[0];
      open.push({
        asset,
        openPrice: null,
        stake: invest ? Math.abs(signedMoney(invest.text)) : null,
        profit: pnl ? signedMoney(pnl.text) : null,
        action: null
      });
    }
    if (!header && allowReveal !== false && openCount > 0 && Date.now() - shownPositionsAt > 20000) {
      const show = nodes.find((item) => item.name === 'bShowPortfolio' || item.text === 'Show positions');
      if (show) {
        shownPositionsAt = Date.now();
        clickCanvas(show);
        await wait(700);
        dealCache = { at: 0, report: null };
        return readRoomBook(false);
      }
    }
    const keys = new Set(open.map((item) => pairKey(item.asset)));
    const profitLabel = byName('bExpirationValueLabelProfit')[0];
    const closeLabel = byName('bExpirationValue')[0];
    const entryLabel = byName('bValue').find((item) => item.y > 180 && item.y < 420);
    if (knownOpen && asset) {
      const left = Array.from(knownOpen).filter((key) => !keys.has(key) && key === pairKey(asset));
      if (left.length && profitLabel) {
        const closePrice = closeLabel ? Number(String(closeLabel.text).replace(/[^\d.]/g, '')) : null;
        const entryPrice = entryLabel ? Number(String(entryLabel.text).replace(/[^\d.]/g, '')) : null;
        notices.push({
          pair: asset,
          profit: signedMoney(profitLabel.text),
          openPrice: Number.isFinite(entryPrice) ? entryPrice : null,
          closePrice: Number.isFinite(closePrice) ? closePrice : null,
          at: Date.now()
        });
        knownOpen = keys;
      } else if (!left.length) {
        knownOpen = keys;
      }
    } else {
      knownOpen = keys;
    }
    const screen = [];
    byName('bActive').forEach((item) => {
      if (!/[A-Z]{3}\/[A-Z]{3}/.test(item.text || '')) return;
      const amount = byName('bAmount').find((row) => Math.abs(row.y - item.y) < 28);
      const price = byName('bPrice').find((row) => Math.abs(row.y - item.y) < 28);
      const time = byName('bTime').find((row) => Math.abs(row.y - item.y) < 28);
      if (!amount) return;
      const profit = signedMoney(amount.text);
      const stake = price ? Math.abs(signedMoney(price.text)) : null;
      screen.push({
        pair: item.text,
        profit,
        payout: profit,
        stake,
        timeText: time ? time.text : '',
        key: `${item.text}|${time ? time.text : ''}|${amount.text}`
      });
    });
    const report = { ok: true, open, closed: [], notices, screen, opened: open };
    dealCache = { at: Date.now(), report };
    return report;
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.data?.source !== 'tmc' || event.data.broker !== 'iq-option') return;
    const request = event.data;
    if (request.type === 'CONFIRM_PRACTICE') {
      confirmPractice().then((result) => {
        window.postMessage({ source: 'tmc-chart', broker: 'iq-option', id: request.id, type: request.type, result }, '*');
      });
      return;
    }
    if (request.type === 'CLEAR_ZONES') {
      clearZoneLines().then((result) => {
        window.postMessage({ source: 'tmc-chart', broker: 'iq-option', id: request.id, type: request.type, result }, '*');
      });
      return;
    }
    if (request.type === 'DRAW_ZONES') {
      drawZoneLines(request.prices).then((result) => {
        window.postMessage({ source: 'tmc-chart', broker: 'iq-option', id: request.id, type: request.type, result }, '*');
      });
      return;
    }
    if (request.type === 'SET_ZOOM') {
      adjustZoom(request.minutes, request.widen).then((result) => {
        window.postMessage({ source: 'tmc-chart', broker: 'iq-option', id: request.id, type: request.type, result }, '*');
      });
      return;
    }
    if (request.type === 'READ_DEALS') {
      Promise.resolve(readRoomBook()).then((result) => {
        window.postMessage({ source: 'tmc-chart', broker: 'iq-option', id: request.id, type: request.type, result }, '*');
      });
      return;
    }
    if (request.type === 'SET_STAKE') {
      setStakeAmount(request.amount).then((result) => {
        window.postMessage({ source: 'tmc-chart', broker: 'iq-option', id: request.id, type: request.type, result }, '*');
      });
      return;
    }
    if (request.type === 'PLACE_ORDER') {
      placeOrder(request.action).then((result) => {
        window.postMessage({ source: 'tmc-chart', broker: 'iq-option', id: request.id, type: request.type, result }, '*');
      });
      return;
    }
    if (request.type === 'READ_CANDLES') {
      if (!candleRead) {
        candleRead = readCandles().finally(() => {
          candleRead = null;
        });
      }
      candleRead.then((result) => {
        window.postMessage({ source: 'tmc-chart', broker: 'iq-option', id: request.id, type: request.type, result }, '*');
      });
      return;
    }
    if (request.type === 'NEXT_PAIR' || request.type === 'SWITCH_PAIR') {
      if (!pairRead) {
        const job = request.type === 'NEXT_PAIR'
          ? nextListedPair(request.current, request.busy, request.minPayout)
          : switchListedPair(request.pair);
        pairRead = job.finally(() => {
          pairRead = null;
        });
      }
      pairRead.then((result) => {
        window.postMessage({ source: 'tmc-chart', broker: 'iq-option', id: request.id, type: request.type, result }, '*');
      });
    }
  });
})();
