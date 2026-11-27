// Liga o painel à regra. Avaliar não clica. O ciclo é que entra na operação.
(function () {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const action = message?.action;
    if (action !== 'EVALUATE_TREND_ZONES' && action !== 'CHECK_SCREEN') return false;
    const adapter = globalThis.BrokerRegistry?.forPage();
    if (!adapter) {
      sendResponse({ success: false, error: 'BROKER_NOT_SUPPORTED' });
      return false;
    }
    if (action === 'CHECK_SCREEN') {
      Promise.resolve(adapter.readScreen())
        .then((result) => sendResponse(result))
        .catch((error) => sendResponse({ success: false, error: error.message }));
      return true;
    }
    Promise.resolve(adapter.readCandles())
      .then((candles) => Promise.resolve(adapter.readContext()).then((context) => ({ candles, context })))
      .then(({ candles, context }) => {
        const decision = globalThis.TrendAndZones.evaluate(candles.candles || []);
        sendResponse({
          success: true,
          context,
          candles: { ok: candles.ok, reason: candles.reason, count: (candles.candles || []).length },
          decision,
          zones: globalThis.TrendAndZones.tradableZones(candles.candles || [])
        });
      })
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true;
  });
})();
