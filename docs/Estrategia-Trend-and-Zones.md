# Estratégia Trend and Zones

Sistema atual: **Trade Manager Core**. Esta é a regra operacional da extensão. Ela não usa modelo de linguagem nem leitura de print. A decisão sai de candles de 1 minuto, de uma média móvel e de zonas marcadas em pavios.

A regra foi tirada da sessão gravada em 17/11/2026, sem cortes, na Avalon, pares OTC. O gráfico estava em 1 minuto. A mão daquela sessão era R$ 2.200 e o payout exibido era 89%. Esses números são da sessão, não são padrão do Core. No Core a mão é um percentual da banca, o payout mínimo é configurável e entram até 5 ordens ao mesmo tempo, uma em cada par.

A corretora não faz parte da regra. A primeira implementação de DOM é a Pocket Option, porque o Core já lê essa tela. Outra plataforma entra como outro adaptador, com os mesmos quatro pedidos: contexto, candles, ajuste de mão/expiração e clique em compra ou venda.

## Os dois pilares

1. **Tendência.** Média móvel de período 23, lida no zoom M40. Com a média apontando para cima e o preço do lado de cima, é alta. Com a média apontando para baixo e o preço do lado de baixo, é baixa. Gráfico lateral é média quase parada ou preço dos dois lados da linha. Inversão é o preço fechando do lado contrário da média. Esses dois casos saem do par. A distância até a média não precisa ser enorme: uma tendência nítida já aparece com cerca de um candle de folga.
2. **Zona.** Zona é o preço em que os pavios param. A linha fica no topo do pavio, não na média do grupo. Pavio longo dá mais força do que pavio curto. Pavio curto continua sendo zona e continua sendo oportunidade. Dois pavios que se tocam formam zona. Pavios das últimas 15 velas não são engolidos por uma zona mais antiga. No gráfico entram no máximo 5 linhas, as mais próximas do preço, só até a média móvel. Zona que passa da média fica de fora: isso já é região de reversão. Chegar perto não autoriza entrada. A linha só é desenhada no lado que o candle precisa tocar: suporte na alta, resistência na baixa. O lado inverso não é marcado.

## Condições de entrada

- Tempo gráfico: 1 minuto.
- Expiração: 1 minuto.
- Janela da zona: os últimos 50 candles, no zoom M50. A tendência é lida antes, no zoom M40, em cerca de 4 segundos. O candle continua em M1.
- Compra: tendência de alta e o candle atual toca a zona de pavios inferiores (suporte).
- Venda: tendência de baixa e o candle atual toca a zona de pavios superiores (resistência).
- A mão é um percentual da banca definido no painel. A regra de entrada não muda com esse número.
- Se o preço se afasta da zona mais do que quatro vezes a amplitude média dos últimos 30 candles, a análise recomeça e as linhas são desenhadas de novo. Sem toque e perto da zona, a observação continua. As linhas não saem só porque o tempo passou.
- O candle fica em M1. O zoom M40 serve para ver a tendência. O zoom M50 serve para marcar as zonas nos últimos 50 candles. O controle de tempo do candle não muda.
- Compra em qualquer zona de suporte em que o preço estiver dentro. Venda segue o mesmo critério na resistência. A entrada pede a média fora do candle, com folga de cerca de três quartos da amplitude. Colada na média, o candle pode atravessar, então não entra. Folga de dois candles inteiros não é exigida: isso descartava tendência nítida.
- Se a distância do preço até a zona mais próxima passar do intervalo entre a primeira e a última zona, o ciclo deixa o par e procura outro.
- Se o preço não tocar a zona, o ciclo procura outra moeda e guarda o par que já tem linha para voltar a ele.
- Depois da entrada, o ciclo procura outro par. Podem ficar até 5 ordens abertas, uma por moeda.
- Se a banca cair 15% no ciclo, ele para e entrega um resumo. A regra não muda sem aprovação.
- O resultado sai do aviso que a sala mostra ao encerrar a ordem e da coluna de trades fechados. O preço do gráfico só vale para o par que está na tela.
- Cada ordem expira em 1 minuto. Sem Gale.
- Pullback contra a média não vira operação. Em alta, um toque lá em cima não é venda.
- Payout abaixo do mínimo configurado: troca de par.
- O clique só acontece na conta demo, com o ciclo iniciado no painel.

## O que a sessão mostrou e a regra não copia

A banca foi de R$ 75.432,85 para cerca de R$ 81.272 se a última venda fechasse no lucro esperado. No meio houve perda cheia de R$ 2.200 e um empate por expiração errada. Isso é uma sessão, não uma taxa de acerto. A ferramenta guarda o filtro que ele mesmo usou quando o preço só chegou perto: fica de fora.

## Onde a regra vive no código

| Peça | Arquivo | Função |
| --- | --- | --- |
| Regra pura | `src/strategy/trend-and-zones.js` | Média 23, zonas de pavio, toque, distância, mão pela banca |
| Contrato da corretora | `src/platform/broker-adapter.js` | O que qualquer tela precisa entregar |
| Pocket Option | `src/platform/pocket-option.js` | Leitura do DOM, linhas, troca de par e clique na demo |
| Leitor do gráfico | `src/platform/pocket-chart-reader.js` | Preço, candles, linhas e a lista de ordens da sala |
| Ciclo | `src/content/trend-runner.js` | Observa, desenha, espera, refaz ou troca de par |
| Painel | `src/layout/index.html` | Percentual da banca, payout mínimo, iniciar e parar |
