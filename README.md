# Trade Manager Core

Sistema atual da operação em opções binárias. A regra é Trend and Zones: média móvel 23, zona de pavio e toque do candle de 1 minuto. A interface é o painel lateral nativo do Chrome, não mais uma barra injetada na página.

Versão: 0.1.0

A estratégia está em `docs/Estrategia-Trend-and-Zones.md`. A Pocket Option é o primeiro adaptador de DOM. Outra corretora entra em `src/platform/` sem mudar a regra.

As pastas antigas `Trading Bot` e `Trade-Manager-Pro-new` saíram da raiz de Projetos e ficaram em `C:\Users\caiom\OneDrive\LEGADO`.

## Instalação

1. Abra `chrome://extensions`
2. Ative o modo do desenvolvedor
3. Carregue a pasta deste projeto sem compactação
4. Clique no ícone da extensão. O painel abre na lateral do Chrome
5. Atalho: Ctrl+Shift+Y

## O que o painel faz agora

- Conferir a regra com seis casos, sem corretora
- Avaliar o setup na aba ativa da Pocket Option
- Ler payout, capturar tela, abrir configurações e logs

Sem a série de candles a avaliação responde espera e não clica em comprar ou vender.
