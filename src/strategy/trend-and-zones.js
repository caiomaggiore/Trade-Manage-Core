// Regra Trend and Zones. Sem DOM e sem corretora.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TrendAndZones = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const RULES = {
    name: 'Trend and Zones',
    maPeriod: 23,
    maType: 'sma',
    chartTimeframe: '1m',
    expirationMinutes: 1,
    minZoneWicks: 2,
    lookback: 240,
    recentCandles: 15,
    recentZoneLines: 3,
    olderZoneLines: 2,
    flatSlopeRatio: 0.00015,
    minMaDistanceRanges: 1.5,
    nearRangeMultiplier: 1,
    approachRangeMultiplier: 3,
    farRangeMultiplier: 4,
    zoneTolerance: 0.03,
    watchMs: 10000
  };

  function sma(values, period) {
    if (!values || values.length < period || period < 1) return null;
    let sum = 0;
    for (let i = values.length - period; i < values.length; i++) sum += values[i];
    return sum / period;
  }

  function averageRange(candles) {
    if (!candles.length) return 0;
    const total = candles.reduce((sum, candle) => sum + Math.max(0, candle.high - candle.low), 0);
    return total / candles.length;
  }

  function trendFromCandles(candles, rules) {
    const active = Object.assign({}, RULES, rules || {});
    const period = active.maPeriod;
    const closes = candles.map((candle) => candle.close);
    if (closes.length < period + 2) {
      return { side: 'unknown', reason: 'INSUFFICIENT_CANDLES', ma: null, slope: null };
    }
    const maNow = sma(closes, period);
    const back = closes.length >= period + 8 ? 8 : 3;
    const maPrev = sma(closes.slice(0, -back), period);
    const slope = maPrev ? (maNow - maPrev) / Math.abs(maPrev) : 0;
    const last = closes[closes.length - 1];
    const recent = closes.slice(-10);
    const above = recent.filter((close) => close >= maNow).length;
    const below = recent.length - above;
    const chop = above >= 4 && below >= 4;
    const reversed = (slope > 0 && last < maNow) || (slope < 0 && last > maNow);
    const gap = Math.abs(last - maNow);
    if (Math.abs(slope) < active.flatSlopeRatio || chop || reversed) {
      return { side: 'flat', reason: reversed ? 'REVERSAL' : 'LATERAL', ma: maNow, slope, gap, strength: null };
    }
    const range = averageRange(candles.slice(-active.lookback));
    return {
      side: slope > 0 ? 'up' : 'down',
      reason: slope > 0 ? 'MA_UP' : 'MA_DOWN',
      ma: maNow,
      slope,
      gap,
      strength: trendStrength(slope, gap, range, active.flatSlopeRatio)
    };
  }

  function trendStrength(slope, gap, range, flatSlope) {
    const slopeScore = flatSlope > 0 ? Math.abs(slope) / flatSlope : 0;
    const gapScore = range > 0 ? gap / range : 0;
    if (slopeScore >= 4 && gapScore >= 2) return 'forte';
    if (slopeScore >= 2 || gapScore >= 1.25) return 'média';
    return 'fraca';
  }

  function medianRange(candles) {
    if (!candles || !candles.length) return 0;
    const ranges = candles.map((candle) => Math.max(0, candle.high - candle.low)).sort((a, b) => a - b);
    const mid = Math.floor(ranges.length / 2);
    return ranges.length % 2 ? ranges[mid] : (ranges[mid - 1] + ranges[mid]) / 2;
  }

  function wickTips(candles, side) {
    const tips = [];
    candles.forEach((candle, index) => {
      const bodyTop = Math.max(candle.open, candle.close);
      const bodyBottom = Math.min(candle.open, candle.close);
      if (side === 'support') {
        const wick = bodyBottom - candle.low;
        if (wick > 0) tips.push({ price: candle.low, wick, index });
      } else {
        const wick = candle.high - bodyTop;
        if (wick > 0) tips.push({ price: candle.high, wick, index });
      }
    });
    return tips;
  }

  function clusterPoints(tips, tolerance) {
    const sorted = tips.slice().sort((a, b) => a.price - b.price);
    const groups = [];
    sorted.forEach((tip) => {
      const group = groups[groups.length - 1];
      if (!group || tip.price - group.anchor > tolerance) {
        groups.push({
          anchor: tip.price,
          low: tip.price,
          high: tip.price,
          prices: [tip.price],
          reaches: [tip.wick],
          indexes: [tip.index]
        });
        return;
      }
      group.high = tip.price;
      group.prices.push(tip.price);
      group.reaches.push(tip.wick);
      group.indexes.push(tip.index);
    });
    return groups.map((group) => {
      const reach = group.reaches.reduce((sum, value) => sum + value, 0);
      return {
        low: group.low,
        high: group.high,
        wicks: group.prices.length,
        reach,
        strength: reach,
        indexes: group.indexes
      };
    });
  }

  function zonesFor(candles, side, tolerance, recentFrom, minWicks) {
    return clusterPoints(wickTips(candles, side), tolerance)
      .filter((zone) => zone.wicks >= minWicks)
      .map((zone) => Object.assign({
        side,
        price: side === 'support' ? zone.low : zone.high,
        recent: zone.indexes.some((index) => index >= recentFrom)
      }, zone));
  }

  function buildZones(candles, rules) {
    const activeRules = Object.assign({}, RULES, rules || {});
    const sample = candles.slice(-activeRules.lookback);
    const recentFrom = sample.length - activeRules.recentCandles;
    const tolerance = Math.max(medianRange(sample.slice(-activeRules.recentCandles)) * 0.35, 0);
    const support = zonesFor(sample, 'support', tolerance, recentFrom, activeRules.minZoneWicks);
    const resistance = zonesFor(sample, 'resistance', tolerance, recentFrom, activeRules.minZoneWicks);
    return support.concat(resistance).sort((a, b) => Number(b.recent) - Number(a.recent) || b.strength - a.strength);
  }

  function playableZones(zones, price, ma) {
    const near = (zones || []).filter((zone) => {
      if (!Number.isFinite(price) || !Number.isFinite(ma) || !Number.isFinite(zone.price)) return false;
      if (zone.side === 'support') return zone.price <= price && zone.price >= ma;
      if (zone.side === 'resistance') return zone.price >= price && zone.price <= ma;
      return false;
    });
    const byDistance = (a, b) => Math.abs(a.price - price) - Math.abs(b.price - price);
    near.sort(byDistance);
    const recent = near.filter((zone) => zone.recent !== false);
    const older = near.filter((zone) => zone.recent === false);
    const picked = recent.slice(0, activeRulesFrom().recent).concat(older.slice(0, activeRulesFrom().older));
    near.forEach((zone) => {
      if (picked.length >= 5 || picked.includes(zone)) return;
      picked.push(zone);
    });
    return picked.slice(0, 5);
  }

  function activeRulesFrom() {
    return { recent: RULES.recentZoneLines, older: RULES.olderZoneLines };
  }

  function touches(candle, zone) {
    return candle.low <= zone.high && candle.high >= zone.low;
  }

  function evaluate(candles, rules) {
    const activeRules = Object.assign({}, RULES, rules || {});
    if (!Array.isArray(candles) || candles.length < activeRules.maPeriod + 2) {
      return { action: 'wait', reason: 'INSUFFICIENT_CANDLES', trend: null, zone: null, rules: activeRules };
    }
    const trend = trendFromCandles(candles, activeRules);
    if (trend.side !== 'up' && trend.side !== 'down') {
      return { action: 'wait', reason: trend.reason, trend, zone: null, rules: activeRules };
    }
    const current = candles[candles.length - 1];
    const zones = buildZones(candles, activeRules);
    const wantedSide = trend.side === 'up' ? 'support' : 'resistance';
    const candidates = zones.filter((zone) => zone.side === wantedSide);
    const touched = candidates.filter((zone) => touches(current, zone));
    if (!touched.length) {
      return {
        action: 'wait',
        reason: candidates.length ? 'NO_TOUCH' : 'NO_ZONE',
        trend,
        zone: candidates[0] || null,
        rules: activeRules
      };
    }
    const zone = touched.slice().sort((a, b) => b.strength - a.strength)[0];
    const broke = trend.side === 'up' ? current.close < zone.low : current.close > zone.high;
    if (broke) {
      return { action: 'wait', reason: 'BROKE_ZONE', trend, zone, rules: activeRules };
    }
    return {
      action: trend.side === 'up' ? 'call' : 'put',
      reason: trend.side === 'up' ? 'TOUCH_SUPPORT' : 'TOUCH_RESISTANCE',
      trend,
      zone,
      rules: activeRules
    };
  }

  function tradableZones(candles, rules) {
    const activeRules = Object.assign({}, RULES, rules || {});
    const trend = trendFromCandles(candles, activeRules);
    if (!trend || (trend.side !== 'up' && trend.side !== 'down')) return [];
    const wantedSide = trend.side === 'up' ? 'support' : 'resistance';
    return buildZones(candles, activeRules).filter((zone) => zone.side === wantedSide);
  }

  function zoneDistance(price, zones) {
    if (!Number.isFinite(price) || !zones || !zones.length) return null;
    return Math.min.apply(null, zones.map((zone) => {
      if (price >= zone.low && price <= zone.high) return 0;
      return Math.min(Math.abs(price - zone.low), Math.abs(price - zone.high));
    }));
  }

  function priceIsFar(price, zones, candles, rules) {
    const activeRules = Object.assign({}, RULES, rules || {});
    const sample = (candles || []).slice(-activeRules.lookback);
    const range = averageRange(sample);
    const distance = zoneDistance(price, zones);
    if (!(range > 0) || distance == null) return false;
    return distance > range * activeRules.farRangeMultiplier;
  }

  function approachLimit(candles, rules) {
    const activeRules = Object.assign({}, RULES, rules || {});
    const sample = (candles || []).slice(-activeRules.lookback);
    const range = averageRange(sample);
    return Math.max(range * activeRules.approachRangeMultiplier, swingPad(candles));
  }

  function priceIsNear(price, zones, candles, rules) {
    const distance = zoneDistance(price, zones);
    const limit = approachLimit(candles, rules);
    if (!(limit > 0) || distance == null) return false;
    return distance <= limit;
  }

  function swingPad(candles) {
    const sample = (candles || []).slice(-RULES.lookback);
    if (!sample.length) return 0;
    let high = -Infinity;
    let low = Infinity;
    sample.forEach((item) => {
      if (Number.isFinite(item.high) && item.high > high) high = item.high;
      if (Number.isFinite(item.low) && item.low < low) low = item.low;
    });
    const span = high - low;
    if (!(span > 0)) return 0;
    return span * RULES.zoneTolerance;
  }

  function zoneReach(zone, candles) {
    const line = Number(zone && zone.price);
    const pad = swingPad(candles);
    const low = Math.min(Number(zone.low), line - pad);
    const high = Math.max(Number(zone.high), line + pad);
    return { low, high };
  }

  function priceAtZone(price, zone, candles) {
    if (!zone || !Number.isFinite(price)) return false;
    const reach = zoneReach(zone, candles);
    return price >= reach.low && price <= reach.high;
  }

  function zoneSpan(zones) {
    const prices = (zones || []).map((zone) => zone.price).filter((price) => Number.isFinite(price));
    if (prices.length < 2) return 0;
    return Math.max.apply(null, prices) - Math.min.apply(null, prices);
  }

  function deepestZone(zones) {
    if (!zones || !zones.length) return null;
    const side = zones[0].side;
    return zones.slice().sort((a, b) => (side === 'support' ? a.price - b.price : b.price - a.price))[0];
  }

  function priceLeftPair(price, zones) {
    const span = zoneSpan(zones);
    const distance = zoneDistance(price, zones);
    if (!(span > 0) || distance == null) return false;
    return distance > span;
  }

  function maIsFar(price, ma, candles, rules) {
    const activeRules = Object.assign({}, RULES, rules || {});
    if (!Number.isFinite(price) || !Number.isFinite(ma)) return false;
    const range = averageRange((candles || []).slice(-activeRules.lookback));
    if (!(range > 0)) return false;
    return Math.abs(price - ma) >= range * activeRules.minMaDistanceRanges;
  }

  function tipBand(zone, candles) {
    const range = averageRange((candles || []).slice(-RULES.lookback));
    const cluster = zone && Number.isFinite(zone.high) && Number.isFinite(zone.low)
      ? Math.abs(zone.high - zone.low) / 2
      : 0;
    return Math.max(range * 0.15, cluster);
  }

  function impulsiveMove(candle, candles) {
    if (!candle || !candles || candles.length < 8) return false;
    const prior = candles.slice(-21, -1);
    const typical = medianRange(prior.length ? prior : candles.slice(0, -1));
    const range = candle.high - candle.low;
    return typical > 0 && range >= typical * 2.5;
  }

  function entryHold(candle, ma, candles) {
    if (impulsiveMove(candle, candles)) return 'IMPULSE';
    return null;
  }

  function clickReading(candles, price, zonePrice) {
    const source = Array.isArray(candles) ? candles : [];
    const closes = source.map((item) => Number(item.close)).filter((value) => Number.isFinite(value));
    if (closes.length && Number.isFinite(Number(price))) closes[closes.length - 1] = Number(price);
    const ma = closes.length >= RULES.maPeriod ? sma(closes, RULES.maPeriod) : null;
    const range = averageRange(source.slice(-RULES.lookback));
    const rsiValues = rsiSeries(closes, 6);
    const rsi = rsiValues.length ? rsiValues[rsiValues.length - 1] : null;
    const zone = Number(zonePrice);
    return {
      ma,
      range,
      maRanges: ma != null && range > 0 && Number.isFinite(Number(price)) ? Math.abs(Number(price) - ma) / range : null,
      zoneRanges: ma != null && range > 0 && Number.isFinite(zone) ? Math.abs(zone - ma) / range : null,
      rsi
    };
  }

  function armedZone(ma, price, zones, candles) {
    if (!zones || !zones.length || !Number.isFinite(price)) return null;
    const range = averageRange((candles || []).slice(-RULES.lookback));
    const gap = range * RULES.minMaDistanceRanges;
    const ordered = zones.slice().sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price));
    return ordered.find((zone) => {
      if (!Number.isFinite(zone.price)) return false;
      if (!Number.isFinite(ma) || !(gap > 0)) return true;
      return Math.abs(zone.price - ma) >= gap;
    }) || null;
  }

  function entryZone(ma, candle, price, zones, candles) {
    if (!candle || !zones || !zones.length) return null;
    if (entryHold(candle, ma, candles)) return null;
    const zone = armedZone(ma, price, zones, candles);
    if (!zone || !Number.isFinite(price) || Math.abs(price - zone.price) > tipBand(zone, candles)) return null;
    const ordered = zones.slice().sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price));
    const rank = Math.max(1, ordered.findIndex((item) => item.price === zone.price) + 1);
    const far = Array.isArray(candles) && candles.length && maIsFar(price, ma, candles);
    const risk = far ? 'forte' : rank <= 1 ? 'menor' : rank === 2 ? 'médio' : 'maior';
    return Object.assign({}, zone, { rank, risk });
  }

  function watchPlan(input) {
    if (input.trendChanged) return input.nextSide === 'up' || input.nextSide === 'down' ? 'redraw' : 'switch';
    if (input.atZone) return 'enter';
    if (input.near) return 'watch';
    if (input.left || input.far) return 'switch';
    if (input.elapsedMs < RULES.watchMs) return 'watch';
    return 'rotate';
  }

  function rsiSeries(closes, period) {
    const values = new Array(closes.length).fill(null);
    if (!closes || closes.length <= period || period < 1) return values;
    let gain = 0;
    let loss = 0;
    for (let index = 1; index <= period; index += 1) {
      const change = closes[index] - closes[index - 1];
      if (change >= 0) gain += change;
      else loss -= change;
    }
    gain /= period;
    loss /= period;
    values[period] = loss === 0 ? 100 : 100 - (100 / (1 + gain / loss));
    for (let index = period + 1; index < closes.length; index += 1) {
      const change = closes[index] - closes[index - 1];
      const up = change > 0 ? change : 0;
      const down = change < 0 ? -change : 0;
      gain = (gain * (period - 1) + up) / period;
      loss = (loss * (period - 1) + down) / period;
      values[index] = loss === 0 ? 100 : 100 - (100 / (1 + gain / loss));
    }
    return values;
  }

  function buildStudy(candles, options) {
    const source = Array.isArray(candles) ? candles : [];
    const settings = options || {};
    const entryTime = Number(settings.entryTime);
    let entryIndex = source.length - 1;
    if (Number.isFinite(entryTime)) {
      const found = source.findIndex((item) => Number(item.time) >= entryTime);
      if (found >= 0) entryIndex = found;
    }
    if (entryIndex < 0) return null;
    const start = Math.max(0, entryIndex - 29);
    const end = Math.min(source.length - 1, entryIndex + 15);
    const closes = source.map((item) => item.close);
    const rsiValues = rsiSeries(closes, 6);
    const rows = [];
    for (let index = start; index <= end; index += 1) {
      const item = source[index];
      const ma = index >= RULES.maPeriod - 1 ? sma(closes.slice(0, index + 1), RULES.maPeriod) : null;
      const volume = Number(item.volume);
      rows.push({
        time: Number.isFinite(Number(item.time)) ? Number(item.time) : null,
        open: item.open,
        high: item.high,
        low: item.low,
        close: item.close,
        volume: Number.isFinite(volume) ? volume : null,
        ma,
        distance: ma == null ? null : item.close - ma,
        rsi: rsiValues[index],
        place: index < entryIndex ? 'antes' : index === entryIndex ? 'entrada' : 'depois'
      });
    }
    const chosen = Number(settings.chosenPrice);
    const zones = (settings.zones || []).map((zone) => {
      const zonePrice = Number(zone.price);
      return {
        price: zonePrice,
        side: zone.side || null,
        age: zone.recent === false || zone.age === 'antiga' ? 'antiga' : 'atual',
        wicks: Number.isFinite(Number(zone.wicks)) ? Number(zone.wicks) : null,
        chosen: Number.isFinite(chosen) && Number.isFinite(zonePrice) && Math.abs(zonePrice - chosen) <= Math.max(Math.abs(chosen) * 1e-6, 1e-8)
      };
    });
    const entryRow = rows.find((row) => row.place === 'entrada');
    const entryPrice = Number(settings.entryPrice);
    return {
      entryTime: entryRow && entryRow.time != null ? entryRow.time : (Number.isFinite(entryTime) ? entryTime : null),
      chosenPrice: Number.isFinite(chosen) ? chosen : null,
      entryDistance: entryRow && entryRow.ma != null && Number.isFinite(entryPrice) ? entryPrice - entryRow.ma : null,
      volume: rows.some((row) => Number(row.volume) > 0) ? 'painel' : 'ausente',
      leitura: settings.reading || null,
      candles: rows,
      zones
    };
  }

  function drawdownReached(startBalance, balance) {
    if (!(startBalance > 0) || !Number.isFinite(balance)) return false;
    return balance <= startBalance * 0.85;
  }

  function reviewHistory(input) {
    const closed = Array.isArray(input && input.closed) ? input.closed : [];
    const byRank = {};
    closed.forEach((order) => {
      const rank = order.zoneRank || 0;
      if (!byRank[rank]) byRank[rank] = { venceu: 0, perdeu: 0, empate: 0 };
      const bucket = order.result === 'venceu' || order.result === 'perdeu' || order.result === 'empate' ? order.result : 'empate';
      byRank[rank][bucket] += 1;
    });
    const proposals = [];
    Object.keys(byRank).forEach((rank) => {
      const row = byRank[rank];
      if (Number(rank) >= 2 && row.perdeu > row.venceu && row.perdeu >= 2) {
        proposals.push(`A zona ${rank} perdeu mais do que ganhou. Ela continua sendo entrada, com risco maior, até você decidir o contrário.`);
      }
    });
    if ((input && input.rotations) >= 3) {
      proposals.push('Várias vezes o preço não tocou a zona. O ciclo foi procurar outra moeda e guardou as que já tinham linha.');
    }
    if (!proposals.length) proposals.push('Ainda não há um ajuste para propor. A regra segue como está.');
    const startBalance = input ? input.startBalance : null;
    const balance = input ? input.balance : null;
    return {
      at: Date.now(),
      status: 'pendente',
      startBalance,
      balance,
      drawdown: startBalance > 0 && Number.isFinite(balance) ? (startBalance - balance) / startBalance : null,
      closed: closed.length,
      wins: closed.filter((order) => order.result === 'venceu').length,
      losses: closed.filter((order) => order.result === 'perdeu').length,
      ties: closed.filter((order) => order.result === 'empate').length,
      byRank,
      proposals,
      note: 'Nada na regra muda sem a sua aprovação.'
    };
  }

  function stakeFromBalance(balance, percent) {
    const stakePercent = Number(percent);
    if (!Number.isFinite(balance) || balance <= 0 || !Number.isFinite(stakePercent) || stakePercent <= 0) return null;
    return Math.max(1, Math.round(balance * (stakePercent / 100)));
  }

  function candle(open, high, low, close) {
    return { open, high, low, close };
  }

  function risingCandles(count, start, step) {
    const candles = [];
    const body = Math.abs(step) * 0.7;
    const wick = Math.max(Math.abs(step) * 0.2, 0.01);
    const direction = step === 0 ? 1 : Math.sign(step);
    for (let i = 0; i < count; i++) {
      const close = start + i * step;
      const open = close - direction * body;
      const top = Math.max(open, close);
      const bottom = Math.min(open, close);
      candles.push(candle(open, top + wick, bottom - wick, close));
    }
    return candles;
  }

  function selfCheck() {
    const up = risingCandles(40, 100, 0.2);
    up[12].low = 101.0;
    up[16].low = 101.05;
    up[20].low = 101.02;
    const noTouch = up.map((item) => Object.assign({}, item));
    const callSetup = up.map((item) => Object.assign({}, item));
    callSetup[callSetup.length - 1] = candle(107.4, 107.8, 101.03, 107.5);

    const down = risingCandles(40, 120, -0.2);
    down[30].high = 114.8;
    down[33].high = 114.82;
    down[36].high = 114.78;
    const putSetup = down.map((item) => Object.assign({}, item));
    putSetup[putSetup.length - 1] = candle(112.5, 114.81, 112.1, 112.3);

    const against = up.map((item) => Object.assign({}, item));
    against[12].high = 112;
    against[16].high = 112.05;
    against[20].high = 112.02;
    against[against.length - 1] = candle(110.5, 112.04, 110.2, 111.2);

    const flat = risingCandles(40, 100, 0);
    const almost = up.map((item) => Object.assign({}, item));
    almost[almost.length - 1] = candle(106, 106.4, 105.5, 106.1);

    const checks = [
      ['candles insuficientes', evaluate(up.slice(0, 10)).action === 'wait' && evaluate(up.slice(0, 10)).reason === 'INSUFFICIENT_CANDLES'],
      ['lateral fica de fora', evaluate(flat).action === 'wait'],
      ['toque na zona de alta compra', evaluate(callSetup).action === 'call'],
      ['toque na zona de baixa vende', evaluate(putSetup).action === 'put'],
      ['alta não vende resistência', evaluate(against).action !== 'put'],
      ['quase tocar não entra', evaluate(almost).action === 'wait' && evaluate(noTouch).action === 'wait'],
      ['alta só marca suporte', tradableZones(up).every((zone) => zone.side === 'support') && tradableZones(up).length > 0],
      ['dois pavios que se tocam formam zona', (() => {
        const candles = risingCandles(12, 90, 0.05).map((item) => Object.assign({}, item));
        candles[8] = candle(100.2, 100.25, 100.0, 101.0);
        candles[10] = candle(100.9, 101.0, 100.0, 100.15);
        const zones = buildZones(candles);
        return zones.some((zone) => zone.side === 'support' && zone.wicks >= 2 && Math.abs(zone.price - 100) < 0.05);
      })()],
      ['cinco zonas entre o preço e a média', (() => {
        const zones = [];
        for (let i = 0; i < 8; i += 1) {
          const level = 1.966 + i * 0.001;
          zones.push({ side: 'resistance', low: level - 0.00005, high: level + 0.00005, price: level, strength: 8 - i });
        }
        zones.push({ side: 'resistance', low: 1.98, high: 1.9801, price: 1.98, strength: 30 });
        const picked = playableZones(zones, 1.9665, 1.972);
        const support = playableZones([
          { side: 'support', low: 1.089, high: 1.091, price: 1.09 },
          { side: 'support', low: 1.039, high: 1.041, price: 1.04 },
          { side: 'support', low: 1.119, high: 1.121, price: 1.12 }
        ], 1.1, 1.05);
        return picked.length === 5
          && picked.every((zone) => zone.price >= 1.9665 && zone.price <= 1.972)
          && Math.abs(picked[0].price - 1.967) < 0.0001
          && !picked.some((zone) => zone.price > 1.972)
          && support.length === 1
          && support[0].price === 1.09;
      })()],
      ['três zonas atuais e duas antigas', (() => {
        const zones = [
          { side: 'support', price: 100, low: 99.9, high: 100.1, recent: true },
          { side: 'support', price: 99, low: 98.9, high: 99.1, recent: true },
          { side: 'support', price: 98, low: 97.9, high: 98.1, recent: true },
          { side: 'support', price: 97, low: 96.9, high: 97.1, recent: true },
          { side: 'support', price: 90, low: 89.9, high: 90.1, recent: false },
          { side: 'support', price: 88, low: 87.9, high: 88.1, recent: false },
          { side: 'support', price: 86, low: 85.9, high: 86.1, recent: false }
        ];
        const prices = playableZones(zones, 101, 85).map((zone) => zone.price);
        return prices.length === 5
          && prices.filter((price) => price >= 98).length === 3
          && prices.includes(90)
          && prices.includes(88)
          && !prices.includes(86)
          && !prices.includes(97);
      })()],
      ['força da tendência', (() => {
        const strong = [];
        for (let i = 0; i < 40; i += 1) strong.push(candle(100 + i, 100.4 + i, 99.7 + i, 100.2 + i));
        const mild = [];
        for (let i = 0; i < 40; i += 1) mild.push(candle(100 + i * 0.0025, 100.2 + i * 0.0025, 99.8 + i * 0.0025, 100.05 + i * 0.0025));
        const steep = trendFromCandles(strong, RULES);
        const soft = trendFromCandles(mild, RULES);
        return steep.side === 'up' && steep.strength === 'forte' && soft.side === 'up' && soft.strength === 'fraca';
      })()],
      ['pavios recentes não somem na zona antiga', (() => {
        const candles = [];
        for (let i = 0; i < 25; i += 1) {
          const close = 1.9715 - i * 0.00004;
          candles.push(candle(close + 0.00002, close + 0.00004, close - 0.00006, close));
        }
        for (let i = 0; i < 15; i += 1) {
          const close = 1.9662 - i * 0.00015;
          candles.push(candle(close + 0.00002, close + 0.00004, close - 0.00016, close));
        }
        candles[5].high = 1.97300;
        candles[8].high = 1.97302;
        candles[10].high = 1.97298;
        candles[32].high = 1.96651;
        candles[36].high = 1.96655;
        const zones = tradableZones(candles);
        const near = zones.find((zone) => Math.abs(zone.price - 1.96655) < 0.0002);
        const old = zones.find((zone) => Math.abs(zone.price - 1.97302) < 0.0003);
        return !!near && near.price === 1.96655 && !!old && zones.indexOf(near) < zones.indexOf(old);
      })()],
      ['pavios em escada não viram uma linha só', (() => {
        const candles = [];
        for (let i = 0; i < 20; i += 1) {
          const close = 1.96 - i * 0.0001;
          candles.push(candle(close, close + 0.00002, close - 0.00018, close - 0.00001));
        }
        const tips = [1.9665, 1.9680, 1.9695, 1.9710];
        tips.forEach((tip, index) => {
          const at = 4 + index * 2;
          candles[at].high = tip;
          candles[at].open = tip - 0.0002;
          candles[at].close = tip - 0.00015;
          candles[at].low = tip - 0.0003;
          candles[at + 1].high = tip + 0.00002;
          candles[at + 1].open = tip - 0.00018;
          candles[at + 1].close = tip - 0.00012;
          candles[at + 1].low = tip - 0.00028;
        });
        const zones = buildZones(candles).filter((zone) => zone.side === 'resistance' && zone.wicks >= 2);
        return tips.every((tip) => zones.some((zone) => Math.abs(zone.price - (tip + 0.00002)) < 0.0001));
      })()],
      ['pavio longo tem mais força e o curto continua zona', (() => {
        const candles = risingCandles(12, 90, 0.05).map((item) => Object.assign({}, item));
        candles[4] = candle(70.2, 70.3, 70.0, 70.25);
        candles[6] = candle(70.3, 70.35, 70.0, 70.2);
        candles[8] = candle(80.2, 82.0, 80.0, 80.3);
        candles[10] = candle(80.4, 82.2, 80.0, 80.5);
        const zones = buildZones(candles);
        const shortZone = zones.find((zone) => Math.abs(zone.price - 70) < 0.2);
        const longZone = zones.find((zone) => Math.abs(zone.price - 80) < 0.2);
        return !!shortZone && !!longZone && longZone.strength > shortZone.strength;
      })()],
      ['preço longe da zona', (() => {
        const zones = tradableZones(up);
        const inside = zones[0] ? (zones[0].low + zones[0].high) / 2 : 0;
        return priceIsFar(inside, zones, up) === false && priceIsFar(inside - 50, zones, up) === true;
      })()],
      ['mão sai da banca', stakeFromBalance(50000, 0.02) === 10 && stakeFromBalance(50000, 1) === 500],
      ['entra na hora se o preço está na zona', watchPlan({ elapsedMs: 1000, atZone: true, near: true, far: false, trendChanged: false }) === 'enter'
        && watchPlan({ elapsedMs: 1000, atZone: false, near: true, far: false, trendChanged: false }) === 'watch'
        && watchPlan({ elapsedMs: 60000, atZone: false, near: true, far: false, extended: true, trendChanged: false }) === 'watch'
        && watchPlan({ elapsedMs: 20000, atZone: false, near: false, far: true, extended: true, trendChanged: false }) === 'switch'],
      ['a primeira zona que o preço toca entra', (() => {
        const calm = [];
        for (let i = 0; i < 30; i += 1) calm.push(candle(100, 101, 99, 100.1));
        const zones = [
          { side: 'support', low: 99.8, high: 100.4, price: 100.1 },
          { side: 'support', low: 97, high: 97.4, price: 97.2 }
        ];
        const glued = entryZone(100.05, candle(100.1, 100.4, 99.9, 100.15), 100.12, zones, calm);
        const clear = entryZone(97, candle(100.1, 100.4, 99.9, 100.15), 100.12, zones, calm);
        const stretched = [];
        for (let i = 0; i < 40; i += 1) {
          const close = 100 + i * 0.4;
          stretched.push(candle(close - 0.05, close + 0.1, close - 0.15, close));
        }
        const wave = entryZone(108, candle(111.45, 111.6, 111.4, 111.5), 111.5, [
          { side: 'support', low: 111.2, high: 111.8, price: 111.5 }
        ], stretched);
        const spike = calm.slice();
        spike[spike.length - 1] = candle(100, 106, 94, 95);
        const dump = entryHold(spike[spike.length - 1], 90, spike);
        return glued === null && clear && Math.abs(clear.price - 100.1) < 0.01 && wave && wave.risk === 'forte' && dump === 'IMPULSE';
      })()],
      ['toque na zona do meio também entra', (() => {
        const zones = [
          { side: 'resistance', low: 230.08, high: 230.11, price: 230.098 },
          { side: 'resistance', low: 229.61, high: 229.65, price: 229.630 },
          { side: 'resistance', low: 229.44, high: 229.47, price: 229.455 },
          { side: 'resistance', low: 229.32, high: 229.36, price: 229.340 }
        ];
        const pick = entryZone(230.2, candle(229.5, 229.64, 229.4, 229.55), 229.62, zones);
        const gone = entryZone(230.2, candle(210, 211, 209, 210), 210, zones);
        return pick && Math.abs(pick.price - 229.630) < 0.001 && pick.rank === 1 && gone === null;
      })()],
      ['queda de 15% pede análise e não muda a regra', drawdownReached(1000, 850) === true
        && drawdownReached(1000, 860) === false
        && reviewHistory({
          startBalance: 1000,
          balance: 850,
          rotations: 3,
          closed: [
            { zoneRank: 2, result: 'perdeu' },
            { zoneRank: 2, result: 'perdeu' },
            { zoneRank: 1, result: 'venceu' }
          ]
        }).proposals.some((line) => line.indexOf('zona 2') >= 0)],
      ['tendência nítida com uma vela de folga não é lateral e ainda não entra', (() => {
        const candles = [];
        for (let i = 0; i < 40; i += 1) {
          const close = 100 + i * 0.08;
          candles.push(candle(close - 0.02, close + 0.3, close - 0.35, close));
        }
        const trend = trendFromCandles(candles, RULES);
        const range = candles.reduce((sum, item) => sum + (item.high - item.low), 0) / candles.length;
        const gap = Math.abs(candles[candles.length - 1].close - trend.ma);
        const zone = [{ side: 'support', low: candles[39].low, high: candles[39].close, price: candles[39].close - 0.1 }];
        const entry = entryZone(trend.ma, candles[39], candles[39].close, zone, candles);
        const glued = entryZone(trend.ma, candles[39], trend.ma, zone, candles);
        return trend.side === 'up' && gap < range * 2 && gap >= range && entry === null && glued === null;
      })()],
      ['gráfico que cruza a média fica de fora', (() => {
        const chop = [];
        for (let i = 0; i < 40; i += 1) {
          const close = 100 + (i % 2 === 0 ? 1.2 : -1.2) + i * 0.02;
          chop.push(candle(close - 0.1, close + 0.3, close - 0.3, close));
        }
        return trendFromCandles(chop, RULES).side === 'flat';
      })()],
      ['zona da média vence a última zona', (() => {
        const zones = [
          { side: 'support', low: 99, high: 101, price: 100 },
          { side: 'support', low: 89, high: 91, price: 90 }
        ];
        const pick = entryZone(100.2, candle(100.35, 100.55, 100.3, 100.45), 100.4, zones);
        const late = entryZone(100.2, candle(104, 105, 99.5, 104.5), 104.5, zones);
        return pick && pick.price === 100 && late === null;
      })()],
      ['abaixo da última zona entra e o afastamento troca de par', (() => {
        const zones = [
          { side: 'support', low: 0.9614, high: 0.96166, price: 0.96153 },
          { side: 'support', low: 0.9602, high: 0.9605, price: 0.96036 },
          { side: 'support', low: 0.959, high: 0.9593, price: 0.95915 }
        ];
        const sample = [];
        for (let i = 0; i < 40; i += 1) {
          const close = 0.956 + i * 0.00025;
          sample.push(candle(close, close + 0.0004, close - 0.0004, close));
        }
        const dip = entryZone(0.961, candle(0.9592, 0.9593, 0.95905, 0.95915), 0.95915, zones, sample);
        const broken = entryZone(0.961, candle(0.9594, 0.9595, 0.9587, 0.9589), 0.9589, zones, sample);
        const gone = entryZone(0.961, candle(1.02, 1.021, 1.019, 1.02), 1.02, zones);
        return dip && dip.price === 0.95915 && broken === null && gone === null
          && priceLeftPair(0.96407, zones) === true
          && priceLeftPair(0.9589, zones) === false
          && watchPlan({ elapsedMs: 1000, atZone: false, left: true, far: false, trendChanged: false }) === 'switch';
      })()],
      ['toque ou passagem na linha entra e o perto não troca de moeda', (() => {
        const line = 1.08;
        const zone = [{ side: 'support', low: line, high: line, price: line }];
        const candles = [];
        for (let i = 0; i < 40; i += 1) {
          const close = 1.09 - i * 0.00015;
          candles.push(candle(close, close + 0.0002, close - 0.0002, close));
        }
        const touched = entryZone(1.02, candle(1.08002, 1.08005, 1.07998, 1.08002), 1.08002, zone, candles);
        const away = entryZone(1.02, candle(1.09, 1.091, 1.089, 1.09), 1.09, zone, candles);
        const waiting = watchPlan({ elapsedMs: 60000, atZone: false, near: true, far: false, trendChanged: false }) === 'watch';
        return !!touched && away === null && waiting;
      })()],
      ['só a ponta da linha entra', (() => {
        const line = 1.08;
        const zone = [{ side: 'resistance', low: line, high: line, price: line }];
        const candles = [];
        for (let i = 0; i < 40; i += 1) {
          const close = 1.076 + i * 0.0002;
          candles.push(candle(close, close + 0.0001, close - 0.0001, close));
        }
        const near = entryZone(1.05, candle(1.08002, 1.08004, 1.08, 1.08002), 1.08002, zone, candles);
        const early = entryZone(1.05, candle(1.0802, 1.0803, 1.0801, 1.0802), 1.0802, zone, candles);
        return !!near && early === null;
      })()],
      ['linha colada na média espera a próxima', (() => {
        const candles = [];
        for (let i = 0; i < 30; i += 1) candles.push(candle(100, 101, 99, 100.2));
        const zones = [
          { side: 'support', low: 100.05, high: 100.15, price: 100.1 },
          { side: 'support', low: 97.9, high: 98.1, price: 98 },
          { side: 'support', low: 95.9, high: 96.1, price: 96 }
        ];
        const early = entryZone(100, candle(100.1, 100.3, 100, 100.12), 100.12, zones, candles);
        const middle = entryZone(100, candle(98.05, 98.2, 97.95, 98.02), 98.02, zones, candles);
        const second = entryZone(100, candle(96.05, 96.2, 95.95, 96.02), 96.02, zones, candles);
        return early === null && middle === null && second && Math.abs(second.price - 96) < 0.01;
      })()],
      ['estudo guarda 30 velas, a média e a zona escolhida', (() => {
        const candles = [];
        for (let i = 0; i < 40; i += 1) candles.push(Object.assign({ time: 1000 + i, volume: i + 1 }, candle(100 + i * 0.1, 100.2 + i * 0.1, 99.8 + i * 0.1, 100.05 + i * 0.1)));
        const study = buildStudy(candles, {
          entryTime: 1030,
          entryPrice: candles[30].close,
          chosenPrice: 103,
          zones: [
            { price: 103, side: 'support', recent: true, wicks: 3 },
            { price: 101, side: 'support', recent: false, wicks: 2 }
          ]
        });
        const later = buildStudy(candles, { entryTime: study.entryTime, entryPrice: candles[30].close, chosenPrice: 103, zones: study.zones });
        const entry = study.candles.find((row) => row.place === 'entrada');
        return study.candles.filter((row) => row.place === 'antes').length === 29
          && entry && entry.ma != null && entry.distance === entry.close - entry.ma && entry.rsi != null && entry.volume === 31
          && study.zones.find((zone) => zone.chosen).price === 103
          && later.candles.filter((row) => row.place === 'depois').length === 9
          && study.volume === 'painel';
      })()],
      ['só redesenha quando a tendência muda de lado', watchPlan({ elapsedMs: 20000, atZone: false, near: false, far: true, extended: true, trendChanged: false }) === 'switch'
        && watchPlan({ elapsedMs: 20000, atZone: false, near: false, far: false, extended: true, trendChanged: true, nextSide: 'down' }) === 'redraw']
    ];
    return {
      pass: checks.every((item) => item[1]),
      results: checks.map((item) => ({ name: item[0], pass: item[1] }))
    };
  }

  return {
    RULES,
    sma,
    trendFromCandles,
    buildZones,
    playableZones,
    evaluate,
    tradableZones,
    priceIsFar,
    priceIsNear,
    entryZone,
    entryHold,
    armedZone,
    clickReading,
    tipBand,
    buildStudy,
    maIsFar,
    priceLeftPair,
    watchPlan,
    drawdownReached,
    reviewHistory,
    stakeFromBalance,
    selfCheck
  };
});
