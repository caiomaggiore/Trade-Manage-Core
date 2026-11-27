# Roteiro — Trade Manager Core

Ordem de trabalho, sem datas. O que está em "feito" já está na extensão até a versão 0.2.55. O que está em "a decidir" não vira código até uma escolha explícita.

A nota da conversa do NUC está no CHANGELOG, em "Nota — NUC com Linux (26/11/2026, não implementado)".

## Fase 1 — Estabilizar o que já existe

Feito. Não depende de nada à frente.

- Limpar histórico, limpar lista e limpar logs, cada um na sua página
- Botões com duas palavras, empilhados no painel estreito e em colunas iguais quando cabe
- Nas três páginas os botões ficam acima do texto e com a mesma altura
- Iniciar confere a regra, grava no diário e só então liga o ciclo
- Cada página exporta o próprio arquivo

## Fase 2 — Leitura e a regra Trend and Zones

Depende da fase 1, que já está feita. Pode seguir no PC, sem o NUC.

Feito na regra atual:

- A entrada usa a distância do preço até a média no momento do clique. A linha armada fica a pelo menos 1,5 vela da média
- Volume, RSI e força são gravados. Nenhum dos três autoriza nem veta a entrada
- Se o preço se afasta da zona e a tendência segue no mesmo lado, o ciclo anota a força e, depois de 2 minutos, relê as zonas no mesmo gráfico
- Lateral não entra na lista de liberadas

Aberto, a decidir:

- A leitura de 25 e 26/11, já com a folga de 1,5 vela, não separou vencedor de perdedor por ficar ainda mais longe da média. A força média repetiu perda, e a força forte ficou perto do equilíbrio. Outra regra de entrada só entra na conversa depois de mais um bloco de operações na mesma regra, perto de 100 fechamentos. Até lá a regra não muda

## Fase 3 — Server no NUC

Depende da fase 2 só no sentido de a regra que vai rodar lá ser a regra atual, sem filtro novo. Não depende de um filtro extra.

Ainda não existe no projeto: campo de credencial nos ajustes, server, comando de reiniciar o Chromium, digitação simulada.

Entra nesta fase:

- Linux cru no NUC. Um server local sobe o Chromium na URL da Pocket Option e espera a página renderizar
- Quem faz o login é o server, não a extensão. As credenciais ficam nos ajustes da extensão, cadastradas pelo usuário. O server lê esses dados, clica em login e insere
- A digitação é letra por letra, com atraso aleatório, em vez de colar o texto de uma vez
- A extensão é a interface de um comando que reinicia o Chromium. Ao voltar, o server usa os dados de acesso e faz o login de novo
- O server dispara o content script da extensão, ou manda o comando pela porta de debug

A decidir:

- Chromium em kiosk, com tela, ou headless. A leitura de hoje usa o gráfico da página aberta. Headless só segue se essa leitura continuar válida
- Qual dos dois caminhos dispara o ciclo: content script ou porta de debug
- O painel lateral não abre sozinho. No NUC, abrir o painel numa janela ao lado da sala fica para esta fase, se o kiosk não mostrar o ícone da extensão

## Fase 4 — Deploy no NUC

Depende da fase 3 pronta e da limpa da máquina.

- O NUC tem outro sistema embarcado. A limpa vem antes de instalar
- Instalar o Linux cru, o Chromium, a extensão e o server
- Validar um ciclo de 24 horas na conta demo, sem o PC no mesmo ciclo. As duas máquinas não operam juntas

A decidir:

- Como olhar o painel a partir do PC. Não faz parte do que já está construído

## Fase 5 — Depois, se couber

Depende do ciclo de 24 horas da fase 4 ter rodado, ou de uma leitura nova da fase 2 pedir ajuste. Sem data.

Só entra o que já apareceu no uso do painel:

- Nome visível nos três ícones do topo
- Separar ajuste (plataforma, mão, payout) do estado ao vivo (sala e decisão)
- A tabela do histórico é mais larga que o painel
- Limpar pede confirmação antes de apagar
- IQ Option continua fora. O seletor de plataforma fica, sem função nova lá
