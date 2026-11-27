// Settings Module - Trade Manager Core
// Página de configurações otimizada baseada no sistema legado

(async function() {
  'use strict';

  // ================== ELEMENTOS DA UI ==================
  const elements = {
    // Botões de ação
    closeBtn: document.getElementById('close-settings'),
    saveBtn: document.getElementById('save-settings'),
    
    // Informações do sistema
    versionEl: document.getElementById('settings-version'),
    lastUpdateEl: document.getElementById('last-update'),
    statusEl: document.getElementById('config-status'),
    
    // Configurações de Trading - Controle de Risco
    toggleGale: document.getElementById('toggle-gale'),
    galeProfit: document.getElementById('gale-profit'),
    dailyProfit: document.getElementById('daily-profit'),
    stopLoss: document.getElementById('stop-loss'),
    
    // Configurações de Trading - Parâmetros de Operação
    toggleAutomation: document.getElementById('toggle-automation'),
    tradeValue: document.getElementById('trade-value'),
    tradeTime: document.getElementById('trade-time'),
    
    // Configurações de Payout
    minPayout: document.getElementById('min-payout'),
    payoutBehavior: document.getElementById('payout-behavior'),
    payoutTimeout: document.getElementById('payout-timeout'),
    payoutTimeoutContainer: document.getElementById('payout-timeout-container'),
    assetCategory: document.getElementById('asset-category'),
    assetSwitchingContainer: document.getElementById('asset-switching-container'),
    
    // Configurações Avançadas
    toggleTestMode: document.getElementById('toggle-test-mode'),
    toggleDevMode: document.getElementById('toggle-dev-mode')
  };

  // ================== INICIALIZAÇÃO ==================
  
  // Log de inicialização
  if (window.logToSystem) {
    window.logToSystem('Página de configurações inicializada', 'INFO', 'SETTINGS');
  }

  // Verificar elementos críticos
  const missingElements = Object.entries(elements)
    .filter(([key, element]) => !element)
    .map(([key]) => key);

  if (missingElements.length > 0) {
    if (window.logToSystem) {
      window.logToSystem(`Elementos não encontrados: ${missingElements.join(', ')}`, 'WARN', 'SETTINGS');
    }
  }

  // ================== FUNÇÕES DE SISTEMA ==================

  // Carregar informações do sistema
  async function loadSystemInfo() {
    try {
      // Versão do manifest
      const manifest = chrome.runtime.getManifest();
      if (elements.versionEl && manifest?.version) {
        elements.versionEl.textContent = `v${manifest.version}`;
        if (window.logToSystem) {
          window.logToSystem(`Versão carregada: ${manifest.version}`, 'INFO', 'SETTINGS');
        }
      } else {
        if (elements.versionEl) elements.versionEl.textContent = 'Indisponível';
        if (window.logToSystem) {
          window.logToSystem('Erro ao carregar versão do manifest', 'WARN', 'SETTINGS');
        }
      }

      // Última atualização das configurações
      const lastUpdate = await chrome.storage.sync.get(['lastConfigUpdate']);
      if (elements.lastUpdateEl) {
        if (lastUpdate.lastConfigUpdate) {
          const date = new Date(lastUpdate.lastConfigUpdate);
          elements.lastUpdateEl.textContent = date.toLocaleString('pt-BR');
        } else {
          elements.lastUpdateEl.textContent = 'Nunca';
        }
      }
    } catch (error) {
      if (window.logToSystem) {
        window.logToSystem(`Erro ao carregar informações do sistema: ${error.message}`, 'ERROR', 'SETTINGS');
      }
      if (elements.versionEl) elements.versionEl.textContent = 'Erro';
      if (elements.lastUpdateEl) elements.lastUpdateEl.textContent = 'Erro';
    }
  }

  // Atualizar status baseado nas configurações
  function updateConfigStatus() {
    const value = parseFloat(elements.tradeValue?.value || 0);
    const period = parseInt(elements.tradeTime?.value || 0);
    const payout = parseInt(elements.minPayout?.value || 0);

    let status = 'Não Configurado';
    let statusClass = 'status-error';

    if (value > 0 && period > 0 && payout >= 50) {
      status = 'Configurado';
      statusClass = 'status-success';
    } else if (value > 0 || period > 0 || payout >= 50) {
      status = 'Configuração Parcial';
      statusClass = 'status-warning';
    }

    if (elements.statusEl) {
      elements.statusEl.textContent = status;
      elements.statusEl.className = `status-badge ${statusClass}`;
    }
  }

  // Atualizar visibilidade dos campos condicionais baseado no comportamento de payout
  function updatePayoutBehaviorVisibility() {
    if (!elements.payoutBehavior || !elements.payoutTimeoutContainer || !elements.assetSwitchingContainer) {
      return;
    }

    const behavior = elements.payoutBehavior.value;

    // Resetar visibilidade
    elements.payoutTimeoutContainer.style.display = 'none';
    elements.assetSwitchingContainer.style.display = 'none';

    // Mostrar campos baseado no comportamento
    switch (behavior) {
      case 'wait':
        elements.payoutTimeoutContainer.style.display = 'flex';
        break;
      case 'switch':
        elements.assetSwitchingContainer.style.display = 'flex';
        break;
      case 'cancel':
      default:
        // Todos os campos condicionais mantidos ocultos
        break;
    }
  }

  // Controlar disponibilidade do select de gale
  function updateGaleSelectState() {
    if (elements.toggleGale && elements.galeProfit) {
      elements.galeProfit.disabled = !elements.toggleGale.checked;
    }
  }

  // ================== FUNÇÕES DE CONFIGURAÇÃO ==================

  // Carregar configurações da UI
  function getSettingsFromUI() {
    return {
      // Controle de Risco
      gale: {
        active: elements.toggleGale?.checked || false,
        profit: parseInt(elements.galeProfit?.value || 20)
      },
      dailyProfit: parseFloat(elements.dailyProfit?.value || 0),
      stopLoss: parseFloat(elements.stopLoss?.value || 0),

      // Parâmetros de Operação
      automation: elements.toggleAutomation?.checked || false,
      value: parseFloat(elements.tradeValue?.value || 0),
      period: parseInt(elements.tradeTime?.value || 0),

      // Configurações de Payout
      minPayout: parseInt(elements.minPayout?.value || 80),
      payoutBehavior: elements.payoutBehavior?.value || 'wait',
      payoutTimeout: parseInt(elements.payoutTimeout?.value || 5),
      
      // Troca de Ativos
      assetSwitching: {
        enabled: elements.payoutBehavior?.value === 'switch',
        preferredCategory: elements.assetCategory?.value || 'crypto'
      },
      
      // Configurações Avançadas
      testMode: elements.toggleTestMode?.checked || false,
      devMode: elements.toggleDevMode?.checked || false
    };
  }

  // Aplicar configurações na UI
  function applySettingsToUI(config) {
    if (!config) {
      if (window.logToSystem) {
        window.logToSystem('⚠️ Configurações vazias - aplicando valores padrão', 'WARN', 'SETTINGS');
      }
      config = {}; // Garantir que config seja um objeto
    }

    try {
      if (window.logToSystem) {
        window.logToSystem(`🔧 Aplicando configurações na UI: ${JSON.stringify(config)}`, 'DEBUG', 'SETTINGS');
      }

      // ===== CONTROLE DE RISCO =====
      // Gale
      if (elements.toggleGale) {
        elements.toggleGale.checked = config.gale?.active ?? true;
        if (window.logToSystem) {
          window.logToSystem(`Toggle Gale: ${elements.toggleGale.checked}`, 'DEBUG', 'SETTINGS');
        }
      }
      if (elements.galeProfit) {
        elements.galeProfit.value = config.gale?.profit || 20;
      }
      
      // Lucros e perdas
      if (elements.dailyProfit) {
        elements.dailyProfit.value = config.dailyProfit || '';
      }
      if (elements.stopLoss) {
        elements.stopLoss.value = config.stopLoss || '';
      }

      // ===== PARÂMETROS DE OPERAÇÃO =====
      if (elements.toggleAutomation) {
        elements.toggleAutomation.checked = config.automation || false;
        if (window.logToSystem) {
          window.logToSystem(`Toggle Automação: ${elements.toggleAutomation.checked}`, 'DEBUG', 'SETTINGS');
        }
      }
      if (elements.tradeValue) {
        elements.tradeValue.value = config.value || '';
        if (window.logToSystem) {
          window.logToSystem(`Valor de Trade: ${elements.tradeValue.value}`, 'DEBUG', 'SETTINGS');
        }
      }
      if (elements.tradeTime) {
        elements.tradeTime.value = config.period || '';
      }

      // ===== CONFIGURAÇÕES DE PAYOUT =====
      if (elements.minPayout) {
        elements.minPayout.value = config.minPayout || 80;
        if (window.logToSystem) {
          window.logToSystem(`Payout Mínimo: ${elements.minPayout.value}%`, 'DEBUG', 'SETTINGS');
        }
      }
      if (elements.payoutBehavior) {
        elements.payoutBehavior.value = config.payoutBehavior || 'wait';
      }
      if (elements.payoutTimeout) {
        elements.payoutTimeout.value = config.payoutTimeout || 5;
      }

      // Troca de Ativos
      if (elements.assetCategory && config.assetSwitching) {
        elements.assetCategory.value = config.assetSwitching.preferredCategory || 'crypto';
      }
      
      // ===== CONFIGURAÇÕES AVANÇADAS =====
      if (elements.toggleTestMode) {
        elements.toggleTestMode.checked = config.testMode || false;
      }
      if (elements.toggleDevMode) {
        elements.toggleDevMode.checked = config.devMode || false;
      }

      // ===== ATUALIZAR ESTADOS DEPENDENTES =====
      updateGaleSelectState();
      updatePayoutBehaviorVisibility();
      updateConfigStatus();

      if (window.logToSystem) {
        window.logToSystem('✅ Configurações aplicadas na UI com sucesso', 'SUCCESS', 'SETTINGS');
      }
    } catch (error) {
      if (window.logToSystem) {
        window.logToSystem(`❌ Erro ao aplicar configurações na UI: ${error.message}`, 'ERROR', 'SETTINGS');
      }
    }
  }

  // ================== HANDLERS ==================

  // Salvar configurações
  async function saveSettings() {
    if (!elements.saveBtn) return;

    try {
      // Atualizar UI do botão
      const originalHTML = elements.saveBtn.innerHTML;
      elements.saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>Salvando...</span>';
      elements.saveBtn.disabled = true;

      if (window.logToSystem) {
        window.logToSystem('Usuário iniciou salvamento de configurações', 'INFO', 'SETTINGS');
      }

      // Coletar configurações da UI
      const config = getSettingsFromUI();

      // Salvar via StateManager
      if (window.StateManager && typeof window.StateManager.saveConfig === 'function') {
        const success = await window.StateManager.saveConfig(config);
        if (!success) {
          throw new Error('StateManager.saveConfig retornou false');
        }

        // Atualizar timestamp de última atualização
        await chrome.storage.sync.set({ lastConfigUpdate: Date.now() });

        if (window.logToSystem) {
          window.logToSystem('Configurações salvas com sucesso via StateManager', 'SUCCESS', 'SETTINGS');
        }
      } else {
        // Fallback para chrome.storage
        await new Promise((resolve, reject) => {
          chrome.storage.sync.set({ 
            userConfig: config,
            lastConfigUpdate: Date.now()
          }, () => {
            if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
            } else {
              resolve();
            }
          });
        });

        if (window.logToSystem) {
          window.logToSystem('Configurações salvas via chrome.storage (fallback)', 'SUCCESS', 'SETTINGS');
        }
      }

      // Notificar outras partes do sistema
      try {
        chrome.runtime.sendMessage({
          action: 'configUpdated',
          config: config
        });
      } catch (error) {
        // Erro silencioso na notificação
      }

      // Atualizar UI de sucesso
      elements.saveBtn.innerHTML = '<i class="fas fa-check"></i><span>Salvo!</span>';
      elements.saveBtn.style.backgroundColor = '#4CAF50';

      // Atualizar informações do sistema
      await loadSystemInfo();

      // Fechar página após 1 segundo
      setTimeout(() => {
        closeSettings();
      }, 1000);

    } catch (error) {
      if (window.logToSystem) {
        window.logToSystem(`Erro ao salvar configurações: ${error.message}`, 'ERROR', 'SETTINGS');
      }

      // Restaurar botão em caso de erro
      elements.saveBtn.innerHTML = '<i class="fas fa-times"></i><span>Erro!</span>';
      elements.saveBtn.style.backgroundColor = '#dc3545';

      setTimeout(() => {
        elements.saveBtn.innerHTML = '<i class="fas fa-save"></i><span>Salvar Configurações</span>';
        elements.saveBtn.style.backgroundColor = '';
        elements.saveBtn.disabled = false;
      }, 2000);
    }
  }

  // Fechar página
  function closeSettings() {
    try {
      // Método 1: Usar TMCNavigation global (disponível no iframe)
      if (window.TMCNavigation && window.TMCNavigation.close) {
        window.TMCNavigation.close();
        window.logToSystem?.('Página fechada via TMCNavigation', 'INFO', 'SETTINGS');
        return;
      }

      // Método 2: Usar postMessage como fallback
      window.parent.postMessage({ type: 'NAV_CLOSE_SUBPAGE' }, '*');
      window.logToSystem?.('Página fechada via postMessage', 'INFO', 'SETTINGS');
    } catch (error) {
      window.logToSystem?.(`Erro ao fechar página: ${error.message}`, 'ERROR', 'SETTINGS');
    }
  }

  // ================== EVENT LISTENERS ==================

  // DOMContentLoaded
  document.addEventListener('DOMContentLoaded', async () => {
    try {
      // Carregar informações do sistema
      await loadSystemInfo();

      // ===== CORREÇÃO BASEADA NO LEGADO =====
      // Aguardar StateManager com timeout e fallback garantido
      let config = {};
      let stateManagerAvailable = false;
      
      // Tentar por até 3 segundos
      for (let i = 0; i < 30; i++) {
        if (window.StateManager && typeof window.StateManager.getConfig === 'function') {
          stateManagerAvailable = true;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      
      if (stateManagerAvailable) {
        // Usar StateManager
        config = window.StateManager.getConfig() || {};
        if (window.logToSystem) {
          window.logToSystem(`✅ StateManager disponível - Configurações carregadas: ${JSON.stringify(config)}`, 'SUCCESS', 'SETTINGS');
        }
      } else {
        // Fallback garantido para chrome.storage
        if (window.logToSystem) {
          window.logToSystem(`⚠️ StateManager indisponível - Usando chrome.storage diretamente`, 'WARN', 'SETTINGS');
        }
        
        try {
          const result = await new Promise((resolve) => {
            chrome.storage.sync.get(['userConfig'], (data) => {
              resolve(data.userConfig || {});
            });
          });
          config = result;
          if (window.logToSystem) {
            window.logToSystem(`📦 Configurações carregadas via chrome.storage: ${JSON.stringify(config)}`, 'INFO', 'SETTINGS');
          }
        } catch (storageError) {
          if (window.logToSystem) {
            window.logToSystem(`❌ Erro no chrome.storage: ${storageError.message}`, 'ERROR', 'SETTINGS');
          }
          config = {}; // Configurações vazias como último recurso
        }
      }

      // Aplicar configurações na UI
      applySettingsToUI(config);

    } catch (error) {
      if (window.logToSystem) {
        window.logToSystem(`❌ Erro crítico na inicialização: ${error.message}`, 'ERROR', 'SETTINGS');
      }
      // Carregar configurações padrão em caso de erro
      applySettingsToUI({});
    }
  });

  // Toggle Gale
  if (elements.toggleGale) {
    elements.toggleGale.addEventListener('change', updateGaleSelectState);
  }

  // Comportamento de Payout
  if (elements.payoutBehavior) {
    elements.payoutBehavior.addEventListener('change', updatePayoutBehaviorVisibility);
  }

  // Atualização dinâmica do status
  const statusUpdateElements = [
    elements.tradeValue,
    elements.tradeTime,
    elements.minPayout
  ].filter(Boolean);

  statusUpdateElements.forEach(element => {
    element.addEventListener('input', updateConfigStatus);
    element.addEventListener('change', updateConfigStatus);
  });

  // Botão Salvar
  // Botão de carregar
  if (document.getElementById('load-config')) {
    document.getElementById('load-config').addEventListener('click', loadConfigFromFile);
  }
  
  if (elements.saveBtn) {
    elements.saveBtn.addEventListener('click', saveSettings);
  }

  // Botão Fechar
  if (elements.closeBtn) {
    elements.closeBtn.addEventListener('click', closeSettings);
  }

  // ================== FUNÇÕES DE LOAD/SAVE ARQUIVO ==================
  
  // Função para carregar configurações do arquivo config.json
  async function loadConfigFromFile() {
    try {
      window.logToSystem?.('🔄 Carregando configurações do arquivo config.json...', 'INFO', 'SETTINGS');
      
      const response = await fetch(chrome.runtime.getURL('config/config.json'));
      if (!response.ok) {
        throw new Error(`Erro ao carregar config.json: ${response.status}`);
      }
      
      const config = await response.json();
      window.logToSystem?.(`📋 Configurações do arquivo: ${JSON.stringify(config)}`, 'SUCCESS', 'SETTINGS');
      
      // Aplicar configurações do arquivo na UI
      applySettingsToUI(config);
      
      // Salvar as configurações carregadas
      if (window.StateManager && typeof window.StateManager.saveConfig === 'function') {
        await window.StateManager.saveConfig(config);
        window.logToSystem?.('✅ Configurações do arquivo salvas via StateManager', 'SUCCESS', 'SETTINGS');
      } else {
        // Fallback para chrome.storage
        await new Promise((resolve, reject) => {
          chrome.storage.sync.set({ userConfig: config }, () => {
            if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
            } else {
              resolve();
            }
          });
        });
        window.logToSystem?.('✅ Configurações do arquivo salvas via chrome.storage', 'SUCCESS', 'SETTINGS');
      }
      
      // Mostrar feedback visual
      const loadBtn = document.getElementById('load-config');
      if (loadBtn) {
        const originalText = loadBtn.innerHTML;
        loadBtn.innerHTML = '<i class="fas fa-check"></i><span>Carregado!</span>';
        loadBtn.style.backgroundColor = '#4CAF50';
        
        setTimeout(() => {
          loadBtn.innerHTML = originalText;
          loadBtn.style.backgroundColor = '';
        }, 2000);
      }
      
    } catch (error) {
      window.logToSystem?.(`❌ Erro ao carregar config.json: ${error.message}`, 'ERROR', 'SETTINGS');
      
      // Mostrar feedback de erro
      const loadBtn = document.getElementById('load-config');
      if (loadBtn) {
        const originalText = loadBtn.innerHTML;
        loadBtn.innerHTML = '<i class="fas fa-times"></i><span>Erro!</span>';
        loadBtn.style.backgroundColor = '#f44336';
        
        setTimeout(() => {
          loadBtn.innerHTML = originalText;
          loadBtn.style.backgroundColor = '';
        }, 2000);
      }
    }
  }

  // ================== INICIALIZAÇÃO FINAL ==================

  // Configurar estados iniciais
  setTimeout(() => {
    updateGaleSelectState();
    updatePayoutBehaviorVisibility();
    updateConfigStatus();
  }, 100);

})();