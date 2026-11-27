const strategy = require('./trend-and-zones.js');
const report = strategy.selfCheck();
report.results.forEach((item) => {
  console.log(`${item.pass ? 'ok' : 'falhou'} ${item.name}`);
});
if (!report.pass) process.exit(1);
console.log('Trend and Zones: regras conferidas');
