# Changelog - Trade Manager Core

Todas as mudanças importantes deste projeto serão documentadas neste arquivo.

## Nota — NUC com Linux (26/11/2026, não implementado)

Conversa sobre levar o Trade Manager Core para um NUC com Linux cru. Nada disso foi construído.

- O NUC liga e carrega o Chromium direto na página da Pocket Option, com a extensão já aberta
- O server que roda no NUC gerencia o login na Pocket Option. A extensão não faz o login
- O server sobe o Chromium na URL certa, espera a página renderizar e dispara o content script ou manda o comando pela porta de debug
- As credenciais ficam nos ajustes da extensão, cadastradas pelo usuário. O server usa esses dados para clicar em login e inserir
- Para não parecer bot, a digitação é simulada com atraso aleatório, em vez de colar de uma vez
- A extensão serve de interface para um comando que reinicia o Chromium. Ele volta com os dados de acesso e o server faz o login direto
- O NUC atual tem outro sistema embarcado e precisa de uma limpa antes

## [0.2.55] - 2026-11-26

### Botões no mesmo lugar
- Na lista e nos logs os botões ficam acima do texto, como no histórico
- A altura desses botões fica em 36 pixels nas três páginas

## [0.2.54] - 2026-11-26

### Limpar lista e logs
- A memória e o diário ganham Limpar, do mesmo jeito que o histórico
- No painel estreito os botões ficam um embaixo do outro. Quando cabe, dividem a largura em partes iguais
- O texto de cada botão fica em duas palavras

## [0.2.53] - 2026-11-26

### Iniciar já confere a regra
- O botão Conferir regra saiu. O Iniciar confere a regra, grava o resultado no diário e só então liga o ciclo
- Cada página exporta o próprio arquivo: histórico, memória ou diário
- Parado, a mão mostrada acompanha o campo e a sala não lista leituras vazias

## [0.2.52] - 2026-11-26

### Teste da conexão com a sala
- A cada 2 minutos o ciclo pergunta uma vez se a sala ainda responde
- Se a resposta some, o diário grava que a conexão caiu. Quando volta, grava também

## [0.2.51] - 2026-11-26

### Histórico e releitura quando o preço foge da zona
- O histórico guarda até 300 operações fechadas
- Se o preço se afasta da zona e a tendência continua no mesmo lado, o ciclo anota se ela ficou mais forte e, depois de 2 minutos, relê as zonas no mesmo gráfico
- Se não aparecer zona para entrar, a moeda segue para a espera e outra é analisada

## [0.2.50] - 2026-11-26

### Lateral fora da lista de liberadas
- A lista Liberadas fica só com tendência de alta ou de baixa
- Lateral continua na memória para ser relida depois da espera, na seção Sem operação

## [0.2.49] - 2026-11-24

### Folga da média, volume e histórico sem cópia
- A entrada espera a linha que está a pelo menos 1,5 vela da média
- O volume vem do painel Volume aberto no gráfico, não do zero da vela
- O mesmo fechamento não entra de novo no histórico nem no diário
- Cada ordem nova guarda, no clique, a distância até a média, o RSI e o volume

## [0.2.48] - 2026-11-24

### Leitura que parava no diário
- A faixa da ponta passa a existir na regra publicada
- Se essa conta faltar, o diário segue sem ela e o ciclo não para

## [0.2.47] - 2026-11-24

### Um botão por vez
- O estilo do botão não cobre mais o Iniciar ou o Parar que deve ficar escondido

## [0.2.46] - 2026-11-24

### Botões do painel
- A seta de voltar aparece no histórico, na memória e no diário
- Com o ciclo ligado fica só Parar. Parado, fica só Iniciar

## [0.2.45] - 2026-11-24

### Diário do ciclo
- O painel continua com os últimos passos. O diário guarda por dois dias o que o ciclo leu, esperou, deixou passar e como a ordem fechou, com preço, zona e a menor distância até a linha
- A exportação traz o diário junto do histórico e da memória

## [0.2.44] - 2026-11-24

### Histórico além de 80
- O registro das ordens fechadas guarda até 200, para a contagem passar de 80 e chegar na análise

## [0.2.43] - 2026-11-22

### Contagem e volume no estudo
- O histórico mostra quantas ordens já têm estudo e quantas faltam para o primeiro olhar e para a análise
- O volume do indicador entra nas velas do estudo, da anterior à entrada até o fechamento

## [0.2.42] - 2026-11-22

### Estudo da operação no histórico
- Cada ordem guarda 30 velas antes da entrada até a vela do fechamento, com média, distância, RSI 6 e volume quando a sala envia
- As zonas riscadas ficam no estudo, com a linha escolhida marcada
- A exportação gera o arquivo de estudo junto do histórico

## [0.2.41] - 2026-11-19

### Entrada só na ponta da linha livre
- A ordem abre quando o preço chega na ponta da linha, sem a folga larga de antes
- Se a primeira linha está perto da média, a entrada espera a próxima

## [0.2.40] - 2026-11-19

### Saída, média e movimento forte
- O preço de saída deixa de aparecer como zero quando ainda não foi lido, e passa a ser gravado no fechamento
- Candle encostado na média não entra
- Queda ou alta muito maior que as velas recentes fica de espera
- As zonas são relidas depois que os candles antigos aparecem na tela
- Botão para exportar histórico e memória

## [0.2.39] - 2026-11-19

### Memória, força da tendência e zonas antigas
- A linha horizontal passa a ser movida para o preço da ponta do pavio
- Cada ordem guarda as linhas desenhadas e o preço de saída, e a tela permanece na moeda até o fechamento
- A tendência ganha força forte, média ou fraca
- Nova página de memória separa moedas em espera e liberadas pela hora da próxima leitura
- As zonas usam até 4 horas de candles M1: 3 linhas atuais e 2 antigas, com o preço atual na direita

## [0.2.38] - 2026-11-19

### Memória do par e toque na primeira zona
- Moeda lateral só volta a ser olhada depois de 10 minutos. Moeda que teve tendência espera 5 minutos
- A primeira linha que o preço toca abre a ordem

## [0.2.37] - 2026-11-19

### Modal fechado e card que sai
- Na Pocket Option a lista de moedas fecha antes da leitura da tendência
- O X do card apaga a ordem na hora, mesmo quando a sala não confirma

## [0.2.36] - 2026-11-19

### Linhas limpas na IQ Option
- Ao voltar num gráfico, as linhas antigas são apagadas. As novas zonas ficam só entre o preço e a média. O que está atrás da média não é riscado

## [0.2.35] - 2026-11-19

### A IQ Option usa o preço ao vivo
- O toque na zona era comparado com um preço antigo. Agora a cotação da tela é lida a cada segundo e, se bater na linha, a ordem abre

## [0.2.34] - 2026-11-19

### Card e histórico na IQ Option
- A conta prática entra em compra ou venda quando a zona é tocada
- Uma ordem aberta, pelo ciclo ou na mão, sobe no card. Ao fechar, o resultado vai para o histórico da IQ Option

## [0.2.33] - 2026-11-19

### Aguarda o toque na zona
- Com as linhas marcadas, o candle perto da zona ou na margem de 3% fica na moeda. Se tocar ou passar da linha, a operação abre na hora

## [0.2.32] - 2026-11-19

### Salas separadas
- O painel tem um seletor. Pocket Option e IQ Option passam a ter ciclo, cards, entradas, saídas e histórico próprios
- Na IQ Option, a ordem aberta sobe no card e, ao fechar, o resultado vai para o histórico dessa sala

## [0.2.31] - 2026-11-19

### Entrada colada na zona
- Os 3% passam a ser da oscilação recente do gráfico. Antes eram 3% do preço da moeda, e numa cotação de 1,08 a folga ficava maior que a tela inteira

## [0.2.30] - 2026-11-19

### Só expiração de 1 minuto
- Antes de escolher a moeda, a lista da IQ Option fica filtrada em 1 minute. Par de 15 minutos, 1 hora ou fim do dia não entra

## [0.2.29] - 2026-11-19

### Entrada a 3% da zona
- O preço a até 3% da linha, para cima ou para baixo, entra na operação. Na IQ Option cada zona arma o lápis de novo, então as outras linhas também são marcadas

## [0.2.28] - 2026-11-19

### Lista por profit e zonas
- A busca não fica mais presa em EUR. O ciclo ordena a lista pelo profit e pega o próximo par de cima para baixo. Com tendência, risca as linhas de zona

## [0.2.27] - 2026-11-19

### Cards de moeda na IQ Option
- Reusa o card que já está aberto no topo. A busca escolhe o maior profit e não repete a mesma moeda em seguida. Acima de 6 cards, fecha um antes de abrir outro

## [0.2.26] - 2026-11-19

### Tendência em 30 minutos
- Abre o par, afasta o zoom até o gráfico mostrar pelo menos 30 minutos, e só então lê a tendência. Escala menor não decide a entrada

## [0.2.25] - 2026-11-19

### Lista de moedas na IQ Option
- Depois de abrir Binary, a busca traz o par de forex para a tela e o clique pega a linha inteira. A lista parada em cripto ou índice deixa de impedir a troca

## [0.2.24] - 2026-11-19

### Saída quando faltam candles
- Se a leitura não trouxer candles suficientes, o ciclo afasta o zoom e lê o gráfico de novo. Se ainda faltar, procura outra moeda

## [0.2.23] - 2026-11-19

### Ponteiro parado na IQ Option
- A leitura das velas deixa de arrastar o ponteiro da esquerda para a direita o tempo todo. A varredura do gráfico espera um minuto e não corre com a lista de moedas aberta

## [0.2.22] - 2026-11-18

### Troca de moeda na IQ Option
- O ciclo clica no + do topo, entra em Options, depois em Binary, e abre um par de moedas OTC. A troca deixa de parar em "não achei outro par"

## [0.2.21] - 2026-11-18

### Card e zonas
- O card da ordem mostra compra ou venda e se está ganhando ou perdendo. O lucro zero da sala deixa de esconder a direção
- O gráfico recebe no máximo 5 zonas, as mais perto do preço, sem passar da média móvel

## [0.2.20] - 2026-11-18

### Pavios recentes
- A linha fica no topo do pavio. Pavios das últimas 15 velas deixam de ser juntados numa zona mais antiga

## [0.2.19] - 2026-11-18

### Linhas guardadas
- Antes de desenhar, abre a aba All e clica em Delete all. O gráfico vazio ainda pode guardar linhas de outros pares

## [0.2.18] - 2026-11-18

### Linhas da Pocket Option
- No máximo 15 zonas. Cada linha entra sozinha, com 1 segundo de intervalo, para a sala não recusar o desenho

## [0.2.17] - 2026-11-18

### Regra básica
- A tendência volta a receber o período da média. A Pocket Option deixava o ciclo nesse erro
- Depois de confirmar a prática, a IQ Option segue o mesmo ciclo e olha o gráfico movendo o ponteiro, sem varrer a sala a cada segundo

## [0.2.16] - 2026-11-18

### Clique na banca
- A conta de prática é lida num clique no valor da banca, uma vez, e fica guardada
- O ciclo deixa de vasculhar o motor da IQ Option a cada segundo

## [0.2.15] - 2026-11-18

### Conta de prática da IQ Option
- A banca do topo é comparada com a conta de prática e com a conta real
- $10.000,00 na prática deixa o ciclo passar. A conta real continua bloqueada

## [0.2.14] - 2026-11-18

### IQ Option
- A sala aberta passa a ser reconhecida pela página, Pocket Option ou IQ Option
- A IQ Option já entrega ativo, banca, mão, payout, expiração e o candle sob o cursor
- O ciclo ainda não clica em compra, venda ou troca de par na IQ Option

## [0.2.13] - 2026-11-18

### Leitura da tendência
- A tendência é lida em cerca de 4 segundos, no zoom M40, sem esperar a pausa longa de troca
- As zonas saem dos últimos 50 candles, com o zoom em M50
- Lateral e inversão saem do par. A folga da média passou de duas amplitudes para cerca de três quartos de um candle, para não perder tendência nítida

## [0.2.12] - 2026-11-18

### Tendência forte
- O candle continua em M1 e o zoom do gráfico vai para M30
- Gráfico lateral, ou com a média colada no candle, deixa o par
- A entrada continua em qualquer zona em que o preço estiver, desde que a média esteja longe do candle

## [0.2.11] - 2026-11-18

### Coluna Closed
- A conferência lia a estrela de favorito no lugar do par e a planilha ficava vazia

## [0.2.10] - 2026-11-18

### Histórico e cards
- O botão de histórico ficou no topo
- Cada card aberto tem um X para fechar se ficar preso
- O histórico limpa a lista e confere as ordens fechadas da sala

## [0.2.9] - 2026-11-18

### Resultado da ordem
- O aviso do canto inferior esquerdo entra no histórico: par, payout e lucro
- A coluna Closed também fecha a ordem quando a linha nova aparece

## [0.2.8] - 2026-11-18

### Zona do meio, memória e análise
- Toque na zona 1 ou 2 também entra. O risco fica anotado. Preço que já saiu da linha não é perseguido
- Sem toque, procura outra moeda e guarda os pares que já têm zona
- Queda de 15% na banca para o ciclo e entrega um resumo para aprovação

## [0.2.7] - 2026-11-18

### Várias ordens e o painel
- Até 5 ordens abertas, uma por par. O resultado vem da lista da sala, não do gráfico de outro par
- Ordens abertas em cards. Histórico em outra página, em planilha

## [0.2.6] - 2026-11-18

### Força do pavio
- Saiu o filtro que comparava o pavio com o corpo. Todo topo de pavio entra
- Pavio longo pesa mais na força. Pavio curto continua sendo zona

## [0.2.5] - 2026-11-18

### Pavios que se tocam
- Dois pavios no mesmo preço passam a formar zona, mesmo com pavio curto em relação ao corpo

## [0.2.4] - 2026-11-18

### Última zona e troca de par
- Passar da última zona, com o preço ainda ali, também é entrada
- Se o preço se afasta mais do que o intervalo entre a primeira e a última zona, o ciclo procura outro par

## [0.2.3] - 2026-11-18

### Entrada e memória
- A entrada é na zona mais próxima da média, e só enquanto o preço ainda está na linha
- O preço é lido a cada segundo. O clique não espera o fim da observação
- Ao encerrar a ordem, o ciclo guarda entrada, saída, zonas e o resultado, e segue para outro par

## [0.2.2] - 2026-11-18

### Painel
- O painel procura a aba da Pocket Option que já está aberta, mesmo com o painel lateral em foco

## [0.2.1] - 2026-11-18

### Ritmo do ciclo
- O ciclo lê o preço a cada 5 segundos e não redesenha as zonas a cada leitura
- Depois de desenhar, observa 10 segundos. Se o preço estiver perto e não tocar, espera mais 10
- Só apaga as linhas se o preço se afastar muito ou a tendência mudar de lado
- Entre um desenho e outro, e entre uma troca de par e outra, há pausa de 30 segundos

## [0.2.0] - 2026-11-18

### Ciclo Trend and Zones
- O painel ficou com a regra, o percentual da banca, o payout mínimo e os botões iniciar e parar
- Saíram a captura de tela, o teste solto de payout, o Gale e os leitores antigos de DOM
- O ciclo lê os candles do gráfico, desenha só o lado da tendência, espera o toque e entra na demo
- Se o preço se afasta da zona, as linhas são refeitas. Se a média lateraliza, o ciclo troca de par
- A mão é o percentual da banca definido no painel. O padrão inicial é 0,02%

## [0.1.0] - 2026-11-17

### Painel lateral nativo
- A interface saiu do iframe injetado na página e passou para `chrome.sidePanel`
- O clique no ícone da extensão abre o painel. Ctrl+Shift+Y também abre
- O CSS do painel ocupa a largura da lateral, sem os 480px fixos do iframe

### Trend and Zones
- Regra registrada em `docs/Estrategia-Trend-and-Zones.md` e em `src/strategy/trend-and-zones.js`
- Média 23, zona de pavio nos últimos 30 candles, toque no candle de 1 minuto, expiração de 1 minuto
- Adaptador de DOM da Pocket Option separado da regra, para outra corretora entrar depois
- A execução não clica enquanto os candles da plataforma não estiverem ligados

## [0.0.2] - 2024-12-19

### 🎨 **Layout e UX - Parte 1**

#### ✨ **Adicionado**
- **Sistema CSS Unificado**: Consolidado todos os estilos em um único arquivo `style.css`
- **Navegação SPA**: Sistema de slide lateral suave para subpáginas (settings/logs)
- **Sistema de Status Avançado**: Footer com feedback visual completo
  - Ícones dinâmicos (Font Awesome)
  - Cores contextuais com gradientes
  - Animações de loading com shimmer effect
  - Auto-reset inteligente
- **Design System Consistente**: 
  - Containers padronizados (`main-panel`, `sub-panel`)
  - Sistema de botões unificado
  - Tipografia Montserrat
  - Cores baseadas no projeto legado

#### 🔧 **Melhorado**
- **HTML Estruturado**: Todos os layouts seguem padrões semânticos
- **Responsividade**: Layout otimizado para iframe 480px
- **Acessibilidade**: Adicionados `aria-label` e estrutura semântica
- **Isolamento CSS**: Namespace `.trade-manager-core` para não interferir com PocketOption

#### 🎬 **Animações**
- **Slide Lateral**: Transição suave de 0.3s com cubic-bezier
- **Status Footer**: Fade in/out com transform Y
- **Loading States**: Spinner + shimmer para operações assíncronas
- **Hover Effects**: Botões com elevação e sombras

#### 🏗️ **Arquitetura**
- **SPA Navigation**: Sistema de carregamento dinâmico de HTML
- **Z-index Inteligente**: 
  - Subpáginas: 2000 (cobrem index completamente)
  - Footer: 3000 (sempre visível)
- **CSS Encapsulado**: Não interfere com a plataforma de trading

#### 🎯 **Funcionalidades**
- **Footer Status**: Feedback visual para todas as ações
  - Captura de tela com preview melhorado
  - Análise com loading state
  - Teste de payout com ícones específicos
  - Navegação com status contextual
- **Subpáginas Aprimoradas**:
  - Settings com layout profissional
  - Logs com filtros e estatísticas
  - Sistema de fechamento (ESC + botões)

### 🔄 **Técnico**
- **Manifest V3**: Estrutura compatível com Chrome Extensions
- **Modularidade**: Separação clara de responsabilidades
- **Performance**: CSS otimizado e carregamento eficiente
- **Manutenibilidade**: Código limpo e bem documentado

---

## [0.0.1] - 2024-12-18

### 🚀 **Versão Inicial**
- Estrutura básica do projeto
- Manifest V3 configurado
- Sistema de logs rudimentar
- Layout inicial simples
- Funcionalidades de captura básica

---

## 📋 **Categorias de Mudanças**
- ✨ **Adicionado**: Novas funcionalidades
- 🔧 **Melhorado**: Melhorias em funcionalidades existentes
- 🐛 **Corrigido**: Correções de bugs
- ❌ **Removido**: Funcionalidades removidas
- 🔒 **Segurança**: Correções de segurança
- 📚 **Documentação**: Mudanças na documentação
