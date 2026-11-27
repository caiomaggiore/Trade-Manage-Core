(function () {
  function csvEscape(value) {
    const text = value == null ? '' : String(value);
    if (/[",\n;]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  }

  function downloadJson(name, value) {
    const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }

  function download(name, rows) {
    const csv = rows.map((row) => row.map(csvEscape).join(';')).join('\n');
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }

  function price(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number === 0) return '';
    return String(number);
  }

  function clock(value) {
    const time = Number(value);
    if (!time) return '';
    return new Date(time).toLocaleString('pt-BR');
  }

  function lines(order) {
    const list = Array.isArray(order.zoneLines) ? order.zoneLines : [];
    if (!list.length) return price(order.zonePrice);
    return list.map((line) => `${line.age === 'antiga' ? 'antiga' : 'atual'} ${price(line.price)}`).join(' | ');
  }

  function ordersSheet(book) {
    const rows = [[
      'Hora', 'Par', 'Tipo', 'Entrada', 'Saída', 'Zona', 'Força', 'Linhas', 'Mão', 'Lucro', 'Resultado', 'Tendência',
      'Média em velas', 'RSI no clique', 'Volume'
    ]];
    const closed = book && Array.isArray(book.closed) ? book.closed : [];
    closed.forEach((order) => {
      rows.push([
        clock(order.closedAt || order.openedAt),
        order.pair || '',
        order.action === 'call' ? 'Compra' : order.action === 'put' ? 'Venda' : '',
        price(order.entryPrice),
        price(order.exitPrice),
        price(order.zonePrice),
        order.trendStrength || '',
        lines(order),
        Number.isFinite(Number(order.stake)) ? String(order.stake) : '',
        Number.isFinite(Number(order.profit)) ? String(order.profit) : '',
        order.result || '',
        order.trendSide || '',
        numberText(readingOf(order).maRanges),
        numberText(readingOf(order).rsi),
        numberText(readingOf(order).volume)
      ]);
    });
    return rows;
  }

  function memorySheet(items) {
    const rows = [['Par', 'Leitura', 'Próxima leitura', 'Tendência', 'Força', 'Situação', 'Zonas']];
    const now = Date.now();
    (Array.isArray(items) ? items : []).forEach((item) => {
      const next = Number(item.nextAt || item.until || 0);
      const side = item.side === 'up' ? 'alta' : item.side === 'down' ? 'baixa' : item.side === 'flat' || item.kind === 'lateral' ? 'lateral' : '';
      rows.push([
        item.pair || '',
        clock(item.readAt),
        clock(next),
        side,
        item.strength || '',
        side === 'lateral' ? 'sem operação' : next > now ? 'espera' : 'liberada',
        Array.isArray(item.zonePrices) ? item.zonePrices.join(' | ') : ''
      ]);
    });
    return rows;
  }

  function diarySheet(items) {
    const rows = [[
      'Hora', 'Até', 'Duração s', 'Repetições', 'Par', 'Tipo', 'Registro',
      'Preço', 'Mais perto', 'Média', 'Tendência', 'Força', 'Zona', 'Linha mais próxima',
      'Distância', 'Faixa da ponta', 'Zonas', 'Ação', 'Mão', 'Entrada', 'Saída', 'Lucro', 'Resultado'
    ]];
    (Array.isArray(items) ? items : []).forEach((item) => {
      const side = item.side === 'up' ? 'alta' : item.side === 'down' ? 'baixa' : item.side === 'flat' ? 'lateral' : '';
      const seconds = Math.max(0, Math.round((Number(item.until || item.at) - Number(item.at || 0)) / 1000));
      rows.push([
        clock(item.at),
        clock(item.until),
        String(seconds),
        String(item.count || 1),
        item.pair || '',
        item.kind || '',
        item.message || '',
        numberText(item.price),
        numberText(item.nearPrice),
        numberText(item.ma),
        side,
        item.strength || '',
        numberText(item.zone),
        numberText(item.closest),
        numberText(item.nearGap != null ? item.nearGap : item.lastGap),
        numberText(item.band),
        Array.isArray(item.zones) ? item.zones.join(' | ') : '',
        item.action === 'call' ? 'Compra' : item.action === 'put' ? 'Venda' : '',
        Number.isFinite(Number(item.stake)) ? String(item.stake) : '',
        numberText(item.entry),
        numberText(item.exit),
        Number.isFinite(Number(item.profit)) ? String(item.profit) : '',
        item.result || ''
      ]);
    });
    return rows;
  }

  function numberText(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '';
    return String(number);
  }

  function readingOf(order) {
    if (order.reading) return order.reading;
    return order.study && order.study.leitura ? order.study.leitura : {};
  }

  function stamp() {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  }

  window.tmcExportBooks = function (platformId, part) {
    const id = platformId || 'pocket-option';
    chrome.storage.local.get([`tmcOrderBook:${id}`, `tmcPairMemory:${id}`, `tmcDecisionLog:${id}`], (saved) => {
      const mark = stamp();
      const book = saved[`tmcOrderBook:${id}`];
      const diary = Array.isArray(saved[`tmcDecisionLog:${id}`]) ? saved[`tmcDecisionLog:${id}`] : [];
      const closed = book && Array.isArray(book.closed) ? book.closed : [];
      const packs = {
        historico: [
          () => download(`historico-${id}-${mark}.csv`, ordersSheet(book)),
          () => downloadJson(`estudo-${id}-${mark}.json`, closed.map((order) => ({
            hora: clock(order.closedAt || order.openedAt),
            par: order.pair || '',
            tipo: order.action === 'call' ? 'Compra' : order.action === 'put' ? 'Venda' : '',
            resultado: order.result || '',
            entrada: order.entryPrice,
            saida: order.exitPrice,
            estudo: order.study || null,
            leitura: order.reading || (order.study && order.study.leitura) || null
          })))
        ],
        memoria: [
          () => download(`memoria-${id}-${mark}.csv`, memorySheet(saved[`tmcPairMemory:${id}`]))
        ],
        diario: [
          () => download(`diario-${id}-${mark}.csv`, diarySheet(diary)),
          () => downloadJson(`diario-${id}-${mark}.json`, diary)
        ]
      };
      const files = packs[part] || packs.historico.concat(packs.memoria, packs.diario);
      files.forEach((save, index) => setTimeout(save, index * 300));
    });
  };
})();
