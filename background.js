// Chrome owns tab recency. The extension only remembers whether Ctrl+Tab
// has already been used during this hold of Ctrl.
const UNOBSERVED_CTRL_TIMEOUT = 1200;
const PAGE_REPLY_TIMEOUT = 100;
let queue = Promise.resolve();
let cycle;

function enqueue(task) {
  queue = queue.then(async () => {
    if (cycle === undefined) {
      cycle = (await chrome.storage.session.get('tabCycle')).tabCycle ?? null;
    }
    await task();
  }).catch((error) => console.warn('Recent Tabs:', error));
}

async function setCycle(value) {
  cycle = value;
  if (value) await chrome.storage.session.set({ tabCycle: value });
  else await chrome.storage.session.remove('tabCycle');
}

async function pageHasFocus(tabId) {
  // The address bar, built-in pages, and some embedded documents are outside
  // the content script. Use a short timeout when they cannot report Ctrl.
  let timer;
  try {
    return await Promise.race([
      chrome.tabs.sendMessage(tabId, { type: 'pageHasFocus' }, { frameId: 0 }),
      new Promise((resolve) => { timer = setTimeout(() => resolve(false), PAGE_REPLY_TIMEOUT); }),
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function mostRecentOtherTab(tabs, active) {
  let previous;
  for (const tab of tabs) {
    if (tab.id !== active.id && (!previous || (tab.lastAccessed ?? 0) > (previous.lastAccessed ?? 0))) {
      previous = tab;
    }
  }
  return previous;
}

async function adjacentTab(tabs, active, direction) {
  const groups = await chrome.tabGroups.query({ windowId: active.windowId, collapsed: true });
  const collapsed = new Set(groups.map((group) => group.id));
  const visible = tabs.filter((tab) => tab.active || !collapsed.has(tab.groupId));
  visible.sort((a, b) => a.index - b.index);
  const index = visible.findIndex((tab) => tab.id === active.id);
  return visible[(index + direction + visible.length) % visible.length];
}

// App windows have no tab strip. Keep delivering the shortcut to the page.
function pressInPage(shiftKey) {
  (document.activeElement ?? document).dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Tab', code: 'Tab', ctrlKey: true, shiftKey, bubbles: true, cancelable: true, composed: true,
  }));
}

async function switchTab(direction, tab, pressedAt) {
  const window = tab ? await chrome.windows.get(tab.windowId) : await chrome.windows.getLastFocused();
  if (window.type !== 'normal') {
    if (tab) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id }, func: pressInPage, args: [direction < 0], injectImmediately: true,
      });
    }
    return;
  }

  const tabs = await chrome.tabs.query({ windowId: window.id });
  const active = tabs.find((current) => current.active);
  if (!active || tabs.length < 2) return;

  const continuing = cycle?.windowId === window.id &&
    (pressedAt - cycle.pressedAt < UNOBSERVED_CTRL_TIMEOUT || await pageHasFocus(active.id));
  const target = direction > 0 && !continuing
    ? mostRecentOtherTab(tabs, active)
    : await adjacentTab(tabs, active, direction);
  if (target.id !== active.id) await chrome.tabs.update(target.id, { active: true });
  await setCycle({ windowId: window.id, pressedAt });
}

chrome.commands.onCommand.addListener((command, tab) => {
  const pressedAt = Date.now();
  if (command === 'next-recent-tab') enqueue(() => switchTab(1, tab, pressedAt));
  if (command === 'previous-recent-tab') enqueue(() => switchTab(-1, tab, pressedAt));
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type === 'resetCtrlCycle' && sender.tab) {
    enqueue(async () => {
      if (cycle?.windowId === sender.tab.windowId) await setCycle(null);
    });
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => enqueue(async () => {
  if (cycle && cycle.windowId !== windowId) await setCycle(null);
}));

// Start watching Ctrl in pages that were open when the extension was reloaded.
chrome.runtime.onInstalled.addListener(async () => {
  for (const tab of await chrome.tabs.query({ discarded: false })) {
    chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true }, files: ['content.js'], injectImmediately: true,
    }).catch(() => {});
  }
});
