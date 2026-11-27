// Contrato de corretora. A regra Trend and Zones não conhece a tela.
// Um adaptador novo implementa estes métodos e se registra.
(function () {
  const adapters = [];

  function register(adapter) {
    if (!adapter || !adapter.id || typeof adapter.matches !== 'function') return;
    const index = adapters.findIndex((item) => item.id === adapter.id);
    if (index >= 0) adapters.splice(index, 1, adapter);
    else adapters.push(adapter);
  }

  function forLocation(href) {
    return adapters.find((adapter) => {
      try {
        return adapter.matches(href);
      } catch (error) {
        return false;
      }
    }) || null;
  }

  function forPage() {
    return forLocation(globalThis.location ? globalThis.location.href : '');
  }

  const contract = {
    readContext: 'ativo, payout, expiração e mão visíveis na tela',
    readScreen: 'confere par, M1, expiração, valor, média e o preço das linhas de zona',
    readCandles: 'candles de 1 minuto, do mais antigo ao mais novo',
    execute: 'call ou put, só quando a regra e a armação autorizarem'
  };

  globalThis.BrokerRegistry = { register, forLocation, forPage, contract, list: () => adapters.slice() };
})();
