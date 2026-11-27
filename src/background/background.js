// Background - Service Worker (MV3)

function enableSidePanel() {
  if (!chrome.sidePanel?.setPanelBehavior) return;
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

enableSidePanel();

chrome.runtime.onInstalled.addListener(() => {
  enableSidePanel();
  chrome.storage.sync.get(['automation', 'stakePercent', 'minPayout'], (current) => {
    chrome.storage.sync.set({
      automation: current.automation ?? false,
      stakePercent: current.stakePercent ?? 0.02,
      minPayout: current.minPayout ?? 80
    });
  });
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle_interface' || !chrome.sidePanel?.open) return;
  const win = await chrome.windows.getCurrent();
  chrome.sidePanel.open({ windowId: win.id }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  sendResponse({ success: false, error: 'ACTION_NOT_HANDLED' });
  return false;
});
