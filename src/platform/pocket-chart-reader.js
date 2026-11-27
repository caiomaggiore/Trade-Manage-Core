// Roda na página da Pocket Option e lê o gráfico que o site já mantém.
// Linha horizontal: drawings tipo 0, preço em drawingPoints[0].price.
(function () {
  function plotFrom(start) {
    const root = start || document.querySelector('.chart-container');
    if (!root) return null;
    const fiberKey = Object.keys(root).find((key) => key.startsWith('__reactFiber'));
    if (!fiberKey) return null;
    const seen = new Set();
    const stack = [root[fiberKey]];
    while (stack.length) {
      const node = stack.pop();
      if (!node || seen.has(node)) continue;
      seen.add(node);
      if (node.memoizedProps && node.memoizedProps.plot) return node.memoizedProps.plot;
      if (node.child) stack.push(node.child);
      if (node.sibling) stack.push(node.sibling);
    }
    return null;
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

  function setZoomMinutes(minutes) {
    const plot = plotFrom(document.querySelector('.chart-container'));
    const windowMinutes = Number(minutes);
    if (!plot || !plot.width || typeof plot.zoomToChartEnd !== 'function') {
      return { ok: false, reason: 'ZOOM_UNAVAILABLE' };
    }
    if (!(windowMinutes >= 10 && windowMinutes <= 360)) return { ok: false, reason: 'ZOOM_RANGE' };
    plot.zoomToChartEnd(plot.width / (windowMinutes * 60));
    const visible = plot.width / plot.secondWidth / 60;
    const select = document.querySelector('.zoom-controls select');
    const label = `M${windowMinutes}`;
    if (select) {
      let option = Array.from(select.options).find((item) => item.text.trim() === label);
      if (!option) {
        option = document.createElement('option');
        option.value = String(windowMinutes);
        option.textContent = label;
        select.appendChild(option);
      }
      select.value = option.value;
      const shown = document.querySelector('.zoom-controls .filter-option-inner-inner');
      if (shown) shown.textContent = label;
    }
    const candles = plot.pointsManager && Array.isArray(plot.pointsManager.candles) ? plot.pointsManager.candles : [];
    const last = candles[candles.length - 1];
    const previous = candles.length > 1 ? candles[candles.length - 2] : null;
    return {
      ok: Math.abs(visible - windowMinutes) < 1.5,
      minutes: visible,
      chartPeriod: plot.chartPeriod,
      candleStepSeconds: last && previous ? last.time - previous.time : null
    };
  }

  function volumeNumber(point) {
    if (!point || typeof point !== 'object') return null;
    if (Number.isFinite(Number(point.value))) return Number(point.value);
    if (Number.isFinite(Number(point.exitValue))) return Number(point.exitValue);
    return null;
  }

  function volumeSeries(plot, candles) {
    const state = plot.store && typeof plot.store.getState === 'function' ? plot.store.getState() : null;
    const lists = []
      .concat(Array.isArray(plot.indicators) ? plot.indicators : [])
      .concat(plot.indicatorsManager && Array.isArray(plot.indicatorsManager.indicators) ? plot.indicatorsManager.indicators : [])
      .concat(state && Array.isArray(state.indicators) ? state.indicators : [])
      .concat(state && state.indicators && state.indicators.byId ? Object.values(state.indicators.byId) : []);
    for (let index = 0; index < lists.length; index += 1) {
      const indicator = lists[index];
      if (!indicator) continue;
      const title = String(indicator.name || indicator.title || indicator.label || indicator.typeName || indicator.shortName || indicator.type || '').toLowerCase();
      if (title !== 'vol' && !title.includes('volume')) continue;
      const data = indicator.points || indicator.values || indicator.data || indicator.result
        || (indicator.graph && (indicator.graph.data || indicator.graph.points))
        || indicator.indicatorPoints;
      if (!Array.isArray(data) || !data.length) continue;
      const byTime = new Map();
      data.forEach((point) => {
        const value = volumeNumber(point);
        if (value == null || !point || point.time == null) return;
        byTime.set(point.time, value);
      });
      if (!byTime.size) continue;
      const series = candles.map((candle) => (byTime.has(candle.time) ? byTime.get(candle.time) : null));
      if (series.some((value) => value != null && value !== 0)) return series;
    }
    return null;
  }

  function readChart() {
    const plot = plotFrom(document.querySelector('.chart-container'));
    if (!plot || !plot.store || !plot.pointsManager) {
      return { ok: false, reason: 'CHART_STORE_UNAVAILABLE' };
    }
    const managerLines = plot.drawingsManager && Array.isArray(plot.drawingsManager.drawings)
      ? plot.drawingsManager.drawings
      : [];
    const state = plot.store.getState();
    const stored = state && state.drawings && state.drawings.byId ? Object.values(state.drawings.byId) : [];
    const source = managerLines.length ? managerLines : stored;
    const horizontal = source
      .filter((drawing) => drawing && drawing.type === 0)
      .map((drawing) => {
        const point = (drawing.drawingPoints && drawing.drawingPoints[0]) || (drawing.points && drawing.points[0]);
        return {
          id: drawing.index || drawing.id || null,
          symbol: drawing.symbol || null,
          price: point ? Number(point.price) : null
        };
      })
      .filter((line) => Number.isFinite(line.price));
    const uniquePrices = [...new Set(horizontal.map((line) => line.price))].sort((a, b) => a - b);
    const candles = Array.isArray(plot.pointsManager.candles) ? plot.pointsManager.candles : [];
    const volumes = volumeSeries(plot, candles);
    const last = candles.length ? candles[candles.length - 1] : null;
    const previous = candles.length > 1 ? candles[candles.length - 2] : null;
    return {
      ok: true,
      symbol: horizontal[0] ? horizontal[0].symbol : null,
      chartPeriod: plot.chartPeriod,
      candleStepSeconds: last && previous ? last.time - previous.time : null,
      candleCount: candles.length,
      currentPrice: Number(plot.pointsManager.currentValue),
      candles: candles.map((candle, index) => ({
        time: candle.time,
        open: candle.enterValue,
        high: candle.maxValue,
        low: candle.minValue,
        close: candle.exitValue,
        volume: volumes && volumes[index] != null ? volumes[index] : null
      })),
      lastCandle: last ? {
        time: last.time,
        open: last.enterValue,
        high: last.maxValue,
        low: last.minValue,
        close: last.exitValue
      } : null,
      horizontalLines: horizontal,
      zonePrices: uniquePrices
    };
  }

  function allDrawingsTab() {
    return Array.from(document.querySelectorAll('.drop-down-modal--drawings-list a')).find((element) => {
      return (element.innerText || '').trim() === 'All';
    });
  }

  function deleteAllButtons() {
    return Array.from(document.querySelectorAll('a.btn.remove-all, .drop-down-modal--drawings-list a')).filter((element) => {
      return /^Delete all\b/i.test((element.innerText || '').trim());
    });
  }

  function drawingCount(element) {
    const match = ((element && element.innerText) || '').match(/\((\d+)\)/);
    return match ? Number(match[1]) : 0;
  }

  function deleteAllButton() {
    return deleteAllButtons().sort((a, b) => drawingCount(b) - drawingCount(a))[0] || null;
  }

  function storedDrawingCount() {
    return deleteAllButtons().reduce((highest, element) => Math.max(highest, drawingCount(element)), 0);
  }

  async function openDrawingsMenu() {
    if (document.body.classList.contains('open-drawings-modal') || document.querySelector('.drop-down-modal--drawings-list')) return;
    const opener = document.querySelector('a.items__link--drawings');
    if (opener) opener.click();
    await wait(400);
  }

  async function showAllDrawings() {
    await openDrawingsMenu();
    const all = allDrawingsTab();
    if (all) {
      all.click();
      await wait(300);
    }
  }

  async function clearDrawings() {
    await showAllDrawings();
    const menu = document.querySelector('.drop-down-modal--drawings-list');
    if (!menu) return { ok: false, left: null, reason: 'DRAWINGS_MENU' };
    const before = storedDrawingCount();
    if (before > 0) {
      const remove = deleteAllButton();
      if (!remove) return { ok: false, left: before, reason: 'DELETE_ALL_MISSING' };
      remove.click();
      await wait(700);
      await showAllDrawings();
    }
    const left = storedDrawingCount();
    closeOverlay();
    await wait(300);
    return { ok: left === 0, left, cleared: before, reason: left === 0 ? null : 'OLD_LINES' };
  }

  function horizontalLineButton() {
    return Array.from(document.querySelectorAll('a.list-item')).find((element) => {
      return (element.innerText || '').trim() === 'Horizontal Line';
    });
  }

  function yForPrice(plot, price) {
    const names = ['priceToY', 'getYByPrice', 'valueToY', 'priceToCoordinate'];
    const sources = [plot, plot && plot.pointsManager, plot && plot.priceScale];
    for (let source = 0; source < sources.length; source += 1) {
      const target = sources[source];
      if (!target) continue;
      for (let index = 0; index < names.length; index += 1) {
        const method = target[names[index]];
        if (typeof method !== 'function') continue;
        try {
          const y = method.call(target, price);
          if (Number.isFinite(y)) return y;
        } catch (error) {}
      }
    }
    const manager = plot && plot.pointsManager;
    const max = manager ? Number(manager.maxValue ?? manager.maxPrice ?? manager.highest) : NaN;
    const min = manager ? Number(manager.minValue ?? manager.minPrice ?? manager.lowest) : NaN;
    const height = Number(plot && (plot.height || plot.chartHeight));
    const top = Number(plot && (plot.chartY || plot.paddingTop || 0));
    if (Number.isFinite(max) && Number.isFinite(min) && max > min && height > 0) {
      return top + ((max - price) / (max - min)) * height;
    }
    return null;
  }

  function callKnown(target, names) {
    if (!target) return;
    names.forEach((name) => {
      if (typeof target[name] !== 'function') return;
      try { target[name](); } catch (error) {}
    });
  }

  function moveLineToPrice(plot, drawing, price) {
    const points = []
      .concat(drawing && drawing.drawingPoints || [])
      .concat(drawing && drawing.points || []);
    const y = yForPrice(plot, price);
    points.forEach((point) => {
      if (!point) return;
      point.price = price;
      if ('value' in point) point.value = price;
      if (Number.isFinite(y)) point.y = y;
    });
    if (drawing) {
      drawing.price = price;
      if (drawing.settings) drawing.settings.price = price;
    }
    callKnown(drawing, ['update', 'recalculate', 'render', 'redraw']);
    callKnown(plot && plot.drawingsManager, ['update', 'render', 'redraw', 'draw']);
    callKnown(plot, ['render', 'draw', 'requestRedraw', 'update']);
  }

  async function drawZones(prices) {
    const targets = [...new Set((prices || []).map(Number))]
      .filter((price) => Number.isFinite(price))
      .slice(0, 5);
    const cleared = await clearDrawings();
    if (!cleared.ok) return { ok: false, prices: [], reason: cleared.reason || 'OLD_LINES' };
    if (!targets.length) return { ok: true, prices: [] };
    const opener = document.querySelector('a.items__link--drawings');
    if (opener && !document.body.classList.contains('open-drawings-modal')) opener.click();
    await wait(700);
    if (!horizontalLineButton()) {
      const all = Array.from(document.querySelectorAll('.drop-down-modal--drawings-list a')).find((element) => {
        return (element.innerText || '').trim() === 'All';
      });
      if (all) all.click();
      await wait(200);
    }
    const placed = [];
    for (let index = 0; index < targets.length; index += 1) {
      const before = plotFrom()?.drawingsManager?.drawings?.length || 0;
      const button = horizontalLineButton();
      if (!button) break;
      button.click();
      const started = Date.now();
      let drawing = null;
      while (Date.now() - started < 1200) {
        const drawings = plotFrom()?.drawingsManager?.drawings || [];
        if (drawings.length > before) {
          drawing = drawings[drawings.length - 1];
          break;
        }
        await wait(100);
      }
      if (drawing && drawing.drawingPoints && drawing.drawingPoints[0]) {
        moveLineToPrice(plotFrom(), drawing, targets[index]);
        placed.push(targets[index]);
      }
      await wait(1000);
    }
    closeOverlay();
    return { ok: placed.length === targets.length, prices: placed };
  }

  function stamp(value) {
    if (value == null || value === '') return null;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric < 1e12 ? numeric * 1000 : numeric;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function asDeals(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== 'object') return [];
    if (Array.isArray(payload.deals)) return payload.deals;
    if (Array.isArray(payload.data)) return payload.data;
    if (payload.data && typeof payload.data === 'object') return [payload.data];
    if (payload.id || payload.asset || payload.symbol) return [payload];
    return [];
  }

  function normalizeDeal(raw) {
    if (!raw || typeof raw !== 'object' || raw._placeholder) return null;
    const asset = raw.asset || raw.symbol || '';
    if (!asset && !raw.id) return null;
    const openPrice = Number(raw.openPrice);
    const closePrice = Number(raw.closePrice);
    const profit = Number(raw.profit);
    const command = raw.command != null ? raw.command : raw.direction;
    const action = command === 0 || command === 'call' || command === 'up'
      ? 'call'
      : command === 1 || command === 'put' || command === 'down'
        ? 'put'
        : null;
    return {
      id: raw.id || raw.ticket || null,
      asset,
      action,
      profit: Number.isFinite(profit) ? profit : null,
      openPrice: Number.isFinite(openPrice) ? openPrice : null,
      closePrice: Number.isFinite(closePrice) && closePrice !== 0 ? closePrice : null,
      openAt: stamp(raw.openTimestamp || raw.openTime),
      closeAt: stamp(raw.closeTimestamp || raw.closeTime),
      currency: raw.currency || ''
    };
  }

  function installDealFeed() {
    if (window.__tmcDealFeed) return;
    const feed = { open: [], closed: [] };
    window.__tmcDealFeed = feed;

    function upsert(list, deal) {
      if (deal.id) {
        const index = list.findIndex((item) => item.id === deal.id);
        if (index >= 0) {
          list[index] = deal;
          return;
        }
      }
      list.unshift(deal);
    }

    function onRaw(data) {
      if (typeof data !== 'string' || (!data.includes('Deal') && !data.includes('Order'))) return;
      const start = data.indexOf('[');
      if (start < 0) return;
      let parsed;
      try { parsed = JSON.parse(data.slice(start)); } catch (error) { return; }
      if (!Array.isArray(parsed) || typeof parsed[0] !== 'string') return;
      const name = parsed[0];
      if (name !== 'updateOpenedDeals' && name !== 'updateClosedDeals' && name !== 'successcloseOrder' && name !== 'successopenOrder') return;
      const deals = asDeals(parsed[1]).map(normalizeDeal).filter(Boolean);
      if (!deals.length && name === 'updateOpenedDeals') feed.open = [];
      if (name === 'updateOpenedDeals') feed.open = deals;
      if (name === 'successopenOrder') deals.forEach((deal) => upsert(feed.open, deal));
      if (name === 'updateClosedDeals' || name === 'successcloseOrder') {
        deals.forEach((deal) => upsert(feed.closed, deal));
        feed.closed = feed.closed.slice(0, 80);
        const ids = new Set(deals.map((deal) => deal.id).filter(Boolean));
        if (ids.size) feed.open = feed.open.filter((deal) => !ids.has(deal.id));
      }
    }

    try {
      const Native = window.WebSocket;
      if (!Native || Native.__tmcPatched) return;
      const wrappers = new WeakMap();
      const originalAdd = Native.prototype.addEventListener;
      const originalRemove = Native.prototype.removeEventListener;
      Native.prototype.addEventListener = function (type, listener, options) {
        if (type !== 'message' || typeof listener !== 'function') return originalAdd.call(this, type, listener, options);
        let wrapped = wrappers.get(listener);
        if (!wrapped) {
          wrapped = function (event) {
            try { onRaw(event && event.data); } catch (error) { /* a sala segue do mesmo jeito */ }
            return listener.call(this, event);
          };
          wrappers.set(listener, wrapped);
        }
        return originalAdd.call(this, type, wrapped, options);
      };
      Native.prototype.removeEventListener = function (type, listener, options) {
        return originalRemove.call(this, type, (listener && wrappers.get(listener)) || listener, options);
      };
      const descriptor = Object.getOwnPropertyDescriptor(Native.prototype, 'onmessage');
      if (descriptor && descriptor.set && descriptor.get) {
        Object.defineProperty(Native.prototype, 'onmessage', {
          configurable: true,
          enumerable: descriptor.enumerable,
          get: descriptor.get,
          set(fn) {
            if (typeof fn !== 'function') {
              descriptor.set.call(this, fn);
              return;
            }
            descriptor.set.call(this, function (event) {
              try { onRaw(event && event.data); } catch (error) { /* a sala segue do mesmo jeito */ }
              return fn.call(this, event);
            });
          }
        });
      }
      Native.__tmcPatched = true;
    } catch (error) { /* sem a escuta, o ciclo ainda lê o gráfico do par aberto */ }
  }

  function parseMoney(text) {
    const match = String(text || '').match(/([+-])?\s*(?:R\$|US\$|\$|€)?\s*(\d[\d.,]*)/);
    if (!match) return null;
    let body = match[2];
    if (body.includes(',') && body.includes('.')) {
      body = body.lastIndexOf(',') > body.lastIndexOf('.')
        ? body.replace(/\./g, '').replace(',', '.')
        : body.replace(/,/g, '');
    } else if (body.includes(',')) {
      const tail = body.split(',').pop();
      body = tail.length === 2 ? body.replace(/\./g, '').replace(',', '.') : body.replace(/,/g, '');
    }
    const value = Number(body);
    if (!Number.isFinite(value)) return null;
    return match[1] === '-' ? -value : value;
  }

  function readClosedRows() {
    return Array.from(document.querySelectorAll('.deals-list__item')).map((node) => {
      const rows = Array.from(node.querySelectorAll('.item-row'));
      if (rows.length < 2) return null;
      const pairNode = Array.from(rows[0].querySelectorAll('a')).find((anchor) => {
        return /[A-Z]{3}\/[A-Z]{3}/.test(anchor.textContent || '');
      });
      const pair = pairNode
        ? pairNode.textContent.replace(/\s+/g, ' ').trim()
        : ((rows[0].innerText || '').match(/[A-Z]{3}\/[A-Z]{3}(?:\s+OTC)?/) || [''])[0];
      if (!/[A-Z]{3}\/[A-Z]{3}/.test(pair)) return null;
      const timeText = rows[0].children[1] ? rows[0].children[1].textContent.replace(/\s+/g, ' ').trim() : '';
      if (!/^\d{1,2}:\d{2}$/.test(timeText)) return null;
      const cells = Array.from(rows[1].children);
      const arrow = rows[1].querySelector('.fa-arrow-up, .fa-arrow-down, .fas.fa-arrow-up, .fas.fa-arrow-down');
      const stake = parseMoney(cells[0] ? cells[0].textContent : '');
      const payout = parseMoney(cells[1] ? cells[1].textContent : '');
      const profit = parseMoney(cells[2] ? cells[2].textContent : '');
      return {
        pair,
        action: arrow && /down/.test(arrow.className) ? 'put' : arrow ? 'call' : null,
        stake,
        payout,
        profit,
        timeText,
        key: `${pair}|${timeText}|${stake}|${profit}`
      };
    }).filter(Boolean);
  }

  function rememberCloseNotice(node) {
    if (!node || !node.classList || !node.classList.contains('deals-noty--close-success')) return;
    const pairNode = node.querySelector('.deals-noty__symbol-title');
    const pair = pairNode ? pairNode.textContent.replace(/\s+/g, ' ').trim() : '';
    const columns = Array.from(node.querySelectorAll('.deals-noty__text-col')).map((column) => ({
      label: column.querySelector('.deals-noty__label') ? column.querySelector('.deals-noty__label').textContent : '',
      value: parseMoney(column.querySelector('.deals-noty__value') ? column.querySelector('.deals-noty__value').textContent : '')
    }));
    const payout = columns.find((column) => /payout/i.test(column.label));
    const profit = columns.find((column) => /profit/i.test(column.label));
    const notice = {
      pair,
      payout: payout ? payout.value : null,
      profit: profit ? profit.value : null,
      at: Date.now(),
      text: (node.innerText || '').replace(/\s+/g, ' ').trim()
    };
    const list = window.__tmcCloseNotices || [];
    list.unshift(notice);
    window.__tmcCloseNotices = list.slice(0, 20);
  }

  function watchCloseNotices() {
    if (window.__tmcCloseWatch) return;
    window.__tmcCloseWatch = true;
    window.__tmcCloseNotices = window.__tmcCloseNotices || [];
    const start = () => {
      const root = document.body || document.documentElement;
      if (!root || window.__tmcCloseObs) return;
      window.__tmcCloseObs = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          mutation.addedNodes.forEach((node) => {
            if (!node || node.nodeType !== 1) return;
            if (node.classList && node.classList.contains('deals-noty--close-success')) rememberCloseNotice(node);
            if (node.querySelectorAll) node.querySelectorAll('.deals-noty--close-success').forEach(rememberCloseNotice);
          });
        });
      });
      window.__tmcCloseObs.observe(root, { childList: true, subtree: true });
    };
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
  }

  function inClosedSection(node) {
    let current = node;
    for (let depth = 0; depth < 8 && current; depth += 1) {
      const marker = [
        current.id || '',
        current.className || '',
        current.getAttribute ? (current.getAttribute('data-type') || '') : '',
        current.getAttribute ? (current.getAttribute('data-tab') || '') : ''
      ].join(' ');
      if (/opened|open-deal/i.test(marker)) return false;
      if (/closed|history/i.test(marker)) return true;
      current = current.parentElement;
    }
    return false;
  }

  function readOpenRows() {
    return Array.from(document.querySelectorAll('.deals-list__item')).map((node) => {
      if (inClosedSection(node)) return null;
      const rows = Array.from(node.querySelectorAll('.item-row'));
      if (rows.length < 2) return null;
      const pairNode = Array.from(rows[0].querySelectorAll('a')).find((anchor) => {
        return /[A-Z]{3}\/[A-Z]{3}/.test(anchor.textContent || '');
      });
      const pair = pairNode
        ? pairNode.textContent.replace(/\s+/g, ' ').trim()
        : ((rows[0].innerText || '').match(/[A-Z]{3}\/[A-Z]{3}(?:\s+OTC)?/) || [''])[0];
      if (!/[A-Z]{3}\/[A-Z]{3}/.test(pair)) return null;
      const values = Array.from(rows[1].children).filter((cell) => !cell.querySelector('i, svg'));
      if (values.length >= 3) return null;
      const arrow = rows[1].querySelector('.fa-arrow-up, .fa-arrow-down, [class*="arrow-up"], [class*="arrow-down"]');
      const colored = rows[1].querySelector('.price-up, .price-down, [class*="price-up"], [class*="price-down"]');
      const profit = parseMoney(colored ? colored.textContent : '');
      const tone = colored ? String(colored.className) : '';
      const state = /price-up|arrow-up/.test(tone) ? 'ganhando' : /price-down|arrow-down/.test(tone) ? 'perdendo' : null;
      if (!state && !arrow) return null;
      return {
        pair,
        action: arrow && /down/.test(arrow.className) ? 'put' : arrow ? 'call' : null,
        profit,
        state
      };
    }).filter(Boolean);
  }

  function readDeals() {
    const feed = window.__tmcDealFeed || { open: [], closed: [] };
    return {
      ok: true,
      open: feed.open.slice(),
      closed: feed.closed.slice(),
      opened: readOpenRows(),
      screen: readClosedRows(),
      notices: (window.__tmcCloseNotices || []).slice()
    };
  }

  installDealFeed();
  watchCloseNotices();

  if (!window.__tmcChartBound) {
    window.__tmcChartBound = true;
    window.addEventListener('message', (event) => {
      if (event.source !== window || event.data?.source !== 'tmc') return;
      const type = event.data.type;
      if (type !== 'READ_CHART' && type !== 'CLEAR_DRAWINGS' && type !== 'DRAW_ZONES' && type !== 'READ_DEALS' && type !== 'SET_ZOOM') return;
      const requestId = event.data.requestId;
      const finish = (report) => window.postMessage({ source: 'tmc-chart', requestId, report }, '*');
      if (type === 'READ_CHART') {
        try { finish(readChart()); } catch (error) { finish({ ok: false, reason: error.message }); }
        return;
      }
      if (type === 'READ_DEALS') {
        try { finish(readDeals()); } catch (error) { finish({ ok: false, reason: error.message }); }
        return;
      }
      if (type === 'SET_ZOOM') {
        try { finish(setZoomMinutes(event.data.minutes)); } catch (error) { finish({ ok: false, reason: error.message }); }
        return;
      }
      const job = type === 'CLEAR_DRAWINGS' ? clearDrawings() : drawZones(event.data.prices);
      job.then(finish).catch((error) => finish({ ok: false, reason: error.message }));
    });
  }
})();
