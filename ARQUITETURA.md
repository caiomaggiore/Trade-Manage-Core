## Arquitetura do Sistema — Trade Manager Core

O Core é o sistema atual. A interface é o painel lateral nativo do Chrome (`side_panel` no manifest, página `src/layout/index.html`). O content script não injeta iframe e não empurra o layout da corretora.

A regra Trend and Zones mora em `src/strategy/trend-and-zones.js` e não conhece a tela. Cada corretora implementa o contrato de `src/platform/broker-adapter.js`. A Pocket Option é o primeiro adaptador. O painel fala com a aba ativa por `chrome.tabs.sendMessage`. O clique de compra e venda permanece desligado até existir série de candles e a automação ser armada.

## Arquitetura do Sistema — Trade Manager Core

Este documento alinha o Core com a arquitetura do projeto completo (Trade Manager Pro), mantendo o escopo enxuto e sem duplicações. Referência do projeto completo: `https://github.com/caiomaggiore/trade-manager-pro`.

### 1) Visão Geral (Manifest V3) - Arquitetura de Camadas

#### **CAMADA IFRAME (UI - Contexto Isolado)**
- **Arquivos HTML:** `src/layout/index.html`, `src/layout/settings.html`, `src/layout/logs.html`
- **Scripts carregados DENTRO do iframe:**
  - `src/content/state-manager.js` (via `<script>` no HTML)
  - `src/content/log-sys.js` (via `<script>` no HTML)  
  - `src/content/settings.js` (via `<script>` no HTML - apenas em settings.html)
  - `src/content/index.js` (via `<script>` no HTML - apenas em index.html)
- **Responsabilidade:** Interface, eventos de UI, status e exibição. **SEM acesso ao DOM da Pocket Option**.
- **Comunicação interna:** `window.postMessage` com tipos `LOG_MESSAGE` e `UPDATE_STATUS`
- **Acesso a APIs:** `chrome.runtime.sendMessage` para comunicar com outras camadas

#### **CAMADA DOM (Content Scripts - Contexto da Página)**
- **Scripts carregados via manifest.json:**
  - `src/content/log-sys.js` (global na página)
  - `src/content/state-manager.js` (global na página)
  - `src/content/navigation.js` (global na página)
  - `src/content/capture-screen.js` (global na página)
  - `src/content/pocket-option-dom.js` (global na página)
  - `src/content/payout-controller.js` (global na página)
  - `src/content/asset-manager.js` (global na página)
  - `src/content/content.js` (global na página)
  - `src/content/index.js` (global na página)
- **Responsabilidade:** Manipulação do DOM da plataforma, injeção/controle do iframe, ponte entre UI e Background
- **Acesso:** DOM da Pocket Option, `window.TMCNavigation`, `window.StateManager`

#### **CAMADA BACKGROUND (Service Worker)**
- **Arquivo:** `src/background/background.js`
- **Responsabilidade:** Orquestração, `chrome.storage`, notificações, `chrome.tabs.captureVisibleTab`
- **Comunicação:** `chrome.runtime.onMessage.addListener`

#### **REGRA CRÍTICA - DUPLICAÇÃO INTENCIONAL:**
- **Scripts são carregados DUAS VEZES:** uma via manifest (DOM) e outra via `<script>` (iframe)
- **Isso é INTENCIONAL e NECESSÁRIO** para garantir disponibilidade em ambos os contextos
- **Exemplo:** `state-manager.js` fica disponível como `window.StateManager` tanto no DOM quanto no iframe

Diagrama simplificado do fluxo:

```mermaid
graph TD
  subgraph UI (Iframe)
    A[index.html] --> B[index.js]
  end

  subgraph Content
    C[content.js]
  end

  subgraph Background
    D[background.js]
  end

  B -- chrome.runtime.sendMessage --> C
  B -- chrome.runtime.sendMessage --> D
  C -- Ações no DOM --> G[Página Pocket Option]
  C -- Mensagens --> D
```

### 2) Sistema de Navegação (SPA com Slide Lateral)

#### **Arquitetura Atual (Core) - Simples e Funcional**
- **Arquivo:** `src/content/navigation.js` (carregado globalmente via manifest)
- **API Global:** `window.TMCNavigation` disponível em ambos os contextos
- **Métodos principais:**
  - `TMCNavigation.openSettings()` - Abre página de configurações
  - `TMCNavigation.openLogs()` - Abre página de logs  
  - `TMCNavigation.close()` - Fecha página atual
- **Funcionamento:**
  1. Carrega HTML da página via `fetch(chrome.runtime.getURL(path))`
  2. Injeta conteúdo no overlay `#tmc-subpage-overlay`
  3. Executa scripts da página carregada dinamicamente
  4. Aplica animação CSS com classe `.active`

#### **Vantagens do Sistema Atual:**
- **✅ Simplicidade:** ~133 linhas vs ~589 do legado
- **✅ Funcional:** IIFE sem classes complexas
- **✅ Performático:** Carregamento dinâmico apenas quando necessário
- **✅ Limpo:** Sem over-engineering

#### **Limitações Conhecidas:**
- **⚠️ Cross-origin:** Scripts executam no contexto do iframe, pode gerar erros
- **⚠️ Menos robusto:** Sem tratamento avançado de edge cases

### 3) Padrões de Comunicação

#### **QUANDO USAR CADA TIPO:**

**🔹 DENTRO DO IFRAME:**
```javascript
// Para logs
window.logToSystem('Mensagem', 'INFO', 'SOURCE');

// Para status  
window.postMessage({ type: 'UPDATE_STATUS', data: { message, type: 'success' } }, '*');
```

**🔹 ENTRE CAMADAS (iframe ↔ DOM ↔ Background):**
```javascript
// Do iframe para DOM/Background
chrome.runtime.sendMessage({ action: 'SAVE_CONFIG', config: data });

// Listener no DOM/Background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'SAVE_CONFIG') {
    // Processar e responder
    sendResponse({ success: true });
    return true; // CRÍTICO: manter porta aberta para async
  }
});
```

**🔹 ACESSO DIRETO (apenas na camada DOM):**
```javascript
// Disponível apenas nos scripts carregados via manifest
window.StateManager.getConfig();
window.TMCNavigation.openSettings();
```

Exemplo de listener correto:

```javascript
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'CAPTURE_SCREENSHOT') {
    (async () => {
      try {
        const dataUrl = await captureVisibleTab();
        sendResponse({ success: true, dataUrl });
      } catch (error) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true; // Mantém a porta aberta para resposta assíncrona
  }
});
```

### 3) Sistema Global de Logs e Status (Iframe)

- Funções globais disponíveis no iframe:
  - `window.sendLog(message, level = 'INFO', source = 'SYSTEM')`
  - `window.sendStatus(message, type = 'info', duration = 3000)`
- Responsabilidades:
  - `log-sys.js`: recebe e processa `LOG_MESSAGE`.
  - `index.js`: recebe e processa `UPDATE_STATUS`.

**POLÍTICA DE LOGS CENTRALIZADOS:**
- **OBRIGATÓRIO:** Todos os arquivos do projeto devem enviar logs para o sistema centralizado (página de logs), NÃO para `console.log`.
- **Função:** Use `logToSystem(message, level, source)` disponível globalmente em todos os arquivos.
- **Níveis:** 'DEBUG', 'INFO', 'SUCCESS', 'WARNING', 'ERROR'
- **Fontes:** Identificar arquivo/módulo (ex: 'SYSTEM', 'NAVIGATION', 'SETTINGS', 'CONTENT', 'BACKGROUND')
- **Formato de exibição:** `[timestamp] [ícone] [TIPO] [FONTE] mensagem`
- **Visual:** Fundo cinza claro, texto preto, ícones coloridos por tipo, alinhamento à esquerda, linhas separadoras

Formato das mensagens:

```javascript
// Log (USAR SEMPRE ESTA FUNÇÃO)
logToSystem('Sistema inicializado', 'SUCCESS', 'SYSTEM');
logToSystem('Erro ao carregar configuração', 'ERROR', 'SETTINGS');

// Status no footer
window.postMessage({ type: 'UPDATE_STATUS', data: { message, type: 'success', duration: 3000 } }, '*');
```

### 4) Padrão UI (Controle Centralizado de Elementos)

Cada arquivo que manipula UI no iframe deve declarar um objeto `UI` no topo, com os elementos relevantes e verificações de existência.

```javascript
const UI = {
  analyzeBtn: document.getElementById('analyzeBtn'),
  captureBtn: document.getElementById('captureBtn'),
  status: document.getElementById('dev-status'),
  result: document.getElementById('analysis-debug-result')
};

if (UI.analyzeBtn) {
  UI.analyzeBtn.addEventListener('click', () => window.sendStatus('Iniciando análise...', 'info'));
}
```

Vantagens: centralização, depuração simples, consistência, e menor acoplamento.

### 5) Arquitetura de Funcionalidades (Hub)

Para eliminar duplicações e organizar regras de negócio:

- `dev-tools.js` (Hub Central): concentra as funcionalidades principais (capturas, análises, coordenação de automação). Expõe operações via `chrome.runtime.sendMessage`.
- `content.js` (DOM Specialist): apenas operações diretas no DOM e respostas a requisições específicas do Hub.
- `index.js` (UI Controller): eventos, atualização de status, e delegação de ações ao Hub.

Fluxo típico:

```mermaid
graph TD
  UI[index.js - UI] -->|sendMessage| HUB[dev-tools.js - Hub]
  HUB -->|sendMessage| DOM[content.js - DOM]
  DOM -->|sendResponse| HUB
  HUB -->|sendResponse| UI
```

Observação: no Core, o Hub pode ser introduzido gradualmente. Enquanto não existir `dev-tools.js`, a coordenação mínima fica em `index.js` e `content.js`.

### 6) Clipboard em MV3 (Offscreen)

- Não usar `navigator.clipboard.writeText()` em offscreen (foco inexistente).
- Padrão robusto: `chrome.offscreen` + `document.execCommand('copy')` em documento offscreen.
- Respeitar CSP: scripts sempre em arquivos `.js` (sem inline em HTML do offscreen).

### 7) Versionamento e Publicação

1. Atualizar `version` no `manifest.json` (SemVer: MAJOR.MINOR.PATCH).
2. Commit das alterações.
3. Criar tag anotada correspondente à versão do `manifest.json`.
4. Push de branch e tags para o remoto.

```bash
git add .
git commit -m "feat: nova funcionalidade XYZ"
git tag -a v1.0.0 -m "Version 1.0.0"
git push origin master --tags
```

### 8) Estrutura Atual do Core (viva)

- `src/background/background.js`
- `src/content/content.js`
- `src/content/index.js`
- `src/content/log-sys.js`
- `src/content/state-manager.js`
- `src/content/capture-screen.js`
- `src/layout/index.html`, `src/layout/settings.html`, `src/layout/logs.html`
- `src/assets/styles/style.css`

Obs.: o `manifest.json` do Core deve referenciar apenas arquivos existentes. Novas entradas só após os arquivos existirem.

### 9) Roadmap (alinhado aos docs)

Prioridade Alta:
- `payout-controller.js`
  - `getCurrentPayout()` com captura robusta no DOM e logs
  - `checkPayoutBeforeAnalysis()` com políticas `wait` e `switch`
- `asset-manager.js`
  - `listAssets()` | `switchTo(asset)` | `switchToBest(minPayout)`
  - Integração com o payout-controller
- Painel Dev (`index.html` + binds em `index.js`)
  - Botões: dimensões do gráfico, crop do gráfico, teste de payout, listar/trocar ativo
  - Exibir status/logs no painel

Mensageria (actions):
- `CAPTURE_SCREENSHOT` (pronto)
- `GET_CURRENT_PAYOUT`
- `LIST_ASSETS`, `SWITCH_ASSET`, `SWITCH_BEST_ASSET`
- Garantir `return true` para respostas assíncronas

### 10) Definition of Done (Core)

- Extensão carrega sem erros (MV3)
- Iframe injeta e toggle funciona
- `sendStatus` atualiza a área de status
- Captura de tela retorna `dataUrl` válida
- Payout capturado ou fallback informado com log
- Listagem e troca de ativo via Painel Dev
- Settings salva/carrega configurações (storage.sync)
- Logs visíveis em `logs.html`


### 11) Guia de Estilo — Base Visual e Layout (Core)

Esta seção consolida os padrões de UI/UX utilizados no Core, alinhados ao projeto original. Toda nova página/feature deve seguir estas regras.

- Tipografia e Títulos
  - Família única: `Montserrat` para títulos e corpo (import local ou via Google Fonts).
  - Títulos de páginas e categorias em UPPERCASE.

- Ícones e Emojis
  - Sempre usar Font Awesome Classic (ícones sem borda e sem background), coerentes com o significado semântico do elemento.
  - **Status e Feedback:** Usar apenas ícones Font Awesome para estados (sucesso, erro, warning, info). Não duplicar com emojis redundantes (❌ ✅).
  - **Emojis Contextuais:** Permitidos apenas quando agregam valor semântico único (🧠 para análise inteligente, 📊 para dados específicos).
  - **Regra de Redundância:** Se o ícone Font Awesome já comunica o estado, não adicionar emoji equivalente.
  - Em produção MV3, preferir empacotar localmente os assets do FA (CSS/woff) para respeitar CSP. Durante desenvolvimento, pode-se referenciar o CDN, mas o alvo é local.

- Cabeçalho (Header)
  - Altura mínima: 56px, sticky no topo.
  - Botões do menu circulares (`.btn.menu`) com 38x38 px, `border-radius: 50%` e ícones Font Awesome (`fa-cog`, `fa-list`, `fa-times`, etc.).

- Containers
  - `main-panel`: fundo com leve gradiente, borda dupla (2px), `border-radius: 12px`, sombra suave e descrição opcional abaixo do título.
  - `sub-panel`: `border-radius: 8px`, borda 1px, sombra leve; header interno com ícone FA e linha divisória inferior.
  - Utilitários de grid: `panel-grid-2`, `panel-grid-3` e itens `panel-item` (par label/valor) com `panel-item-label` e `panel-item-value`.

- Subpáginas (Logs/Config)
  - Overlay transparente; subpágina ocupa 100% da área útil do painel.
  - O footer do index é sempre visível: a shell da subpágina ajusta o `bottom` conforme a altura real do footer.
  - Header das subpáginas segue o mesmo padrão do index (56px, uppercase, botão fechar circular com FA `fa-times`).

- Footer
  - 2 linhas centralizadas: linha 1 = status (pill), linha 2 = versão do `manifest`.
  - O conteúdo das subpáginas deve ter `padding-bottom` suficiente para não cobrir o footer.

- Status (pill)
  - Cores suaves para `info`, `success` e `error`; texto curto e objetivo.
  - **Layout:** Status ocupa toda largura do footer com `white-space: nowrap` e `text-overflow: ellipsis`.
  - **Inicialização:** "Sistema Pronto" aparece apenas quando a plataforma estiver completamente carregada, com log de timestamp.
  - **Mensagens:** Limitadas a uma linha, sem emojis redundantes aos ícones Font Awesome.
  - **Auto-reset:** Retorna ao estado padrão após duração configurada, exceto "Sistema Pronto" (permanente).

- Botões
  - Classes padronizadas: `.btn` com tamanhos `.sm | .md | .lg`, variantes `.primary` e `.secondary`.
  - Apenas botões possuem hover/focus/active; containers não.

- Formulários (Configurações)
  - Estrutura sem `<form>`: usar `<div>` por consistência com o projeto original.
  - Grid de labels/inputs: 2 colunas (150px | 1fr), `gap: 10px`.
  - Altura de inputs: ~34px; foco com `outline` visível.
  - Labels à esquerda (uppercase), inputs à direita. Ações alinhadas à direita (`.actions-right`).

- CSP e Assets
  - Sem scripts inline; todos os scripts em arquivos `.js` dedicados.
  - Para ícones, preferir empacotar FA localmente para produção MV3 (evita bloqueios CSP). CDN pode ser usado como atalho apenas durante desenvolvimento.

