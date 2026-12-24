// Keeps the recently-used order of tabs per window and runs the Ctrl+Tab gesture.
//
// A gesture ("session") starts on the first Ctrl+Tab and ends when Ctrl is released.
// The tab order is frozen for its whole duration, like in VS Code.
//   overlay mode: the current page shows the list, and the tab only changes on release.
//   direct mode:  the page cannot show a list (chrome:// pages, address bar focused), so
//                 each press switches tab straight away. Once a normal page is showing,
//                 further presses use the list there.

const REPLY_TIMEOUT = 250; // How long a busy page may take to show the list.
const DIRECT_TIMEOUT = 1200; // Ends a direct gesture if the Ctrl release was not seen.
const CONTENT_FILES = ['theme.js', 'content.js'];

let state = null; // { orders: { [windowId]: tabId[] }, session }
let directTimer;

// Events run one at a time, so fast key presses cannot overlap.
let queue = Promise.resolve();
function enqueue(task) {
  queue = queue.then(async () => {
    state ??= (await chrome.storage.session.get('state')).state ?? { orders: {}, session: null };
    await task();
    await chrome.storage.session.set({ state });
  }).catch((error) => console.warn('Recent Tabs:', error));
  return queue;
}

// --- Recently-used order

function touch(windowId, tabId) {
  const rest = (state.orders[windowId] ?? []).filter((id) => id !== tabId);
  state.orders[windowId] = [tabId, ...rest];
}

function forget(windowId, tabId) {
  const order = state.orders[windowId];
  if (order) state.orders[windowId] = order.filter((id) => id !== tabId);
}

async function tabsByRecency(windowId) {
  const tabs = await chrome.tabs.query({ windowId });
  const rank = new Map((state.orders[windowId] ?? []).map((id, i) => [id, i]));
  const position = (tab) => (tab.active ? -1 : rank.get(tab.id) ?? Infinity);
  return tabs.sort((a, b) => {
    const pa = position(a), pb = position(b);
    return pa === pb ? (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0) : pa - pb;
  });
}

// --- Talking to pages

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

const tell = (tabId, message) => chrome.tabs.sendMessage(tabId, message).catch(() => {});

async function askTopFrame(tabId, message) {
  const ask = () => withTimeout(chrome.tabs.sendMessage(tabId, message, { frameId: 0 }), REPLY_TIMEOUT);
  try {
    return await ask();
  } catch (error) {
    if (error.message === 'timeout') {
      tell(tabId, { type: 'close', session: message.session });
      return null;
    }
  }
  try { // The tab was open before the extension was installed or reloaded.
    await withTimeout(inject(tabId), REPLY_TIMEOUT);
    return await ask();
  } catch {
    return null;
  }
}

function inject(tabId) {
  return chrome.scripting.executeScript({
    target: { tabId, allFrames: true }, files: CONTENT_FILES, injectImmediately: true,
  });
}

// --- Icons, sent as bytes so a site's security policy cannot block them

const iconCache = new Map();
async function iconFor(url) {
  let key = url;
  try { const u = new URL(url); if (u.protocol.startsWith('http')) key = u.origin + u.pathname; } catch {}
  if (!iconCache.has(key)) {
    if (iconCache.size > 300) iconCache.clear();
    const src = new URL(chrome.runtime.getURL('/_favicon/'));
    src.searchParams.set('pageUrl', url);
    src.searchParams.set('size', '32');
    const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
    iconCache.set(key, btoa(String.fromCharCode(...bytes)));
  }
  return iconCache.get(key);
}

async function sendIcons(tabId, session, tabs) {
  const icons = await Promise.all(tabs.map((tab) => iconFor(tab.url ?? '').catch(() => null)));
  tell(tabId, { type: 'icons', session, icons });
}

// --- The gesture

function describe(tab) {
  let site = '';
  try {
    const url = new URL(tab.url);
    site = url.protocol.startsWith('http') ? url.host.replace(/^www\./, '') : url.protocol + '//' + url.host;
  } catch {}
  return { title: tab.title || tab.url || 'Untitled', site };
}

async function openOverlay(session, held) {
  const byId = new Map((await chrome.tabs.query({ windowId: session.windowId })).map((tab) => [tab.id, tab]));
  const tabs = session.ids.map((id) => byId.get(id)).filter(Boolean);
  if (tabs.length !== session.ids.length) return null;
  const zoom = await chrome.tabs.getZoom(session.activeId).catch(() => 1);
  const reply = await askTopFrame(session.activeId, {
    type: 'open', session: session.id, items: tabs.map(describe), index: session.index, held, zoom,
  });
  if (!reply?.ok) return null;
  if (!reply.released) {
    // Focus may be inside an embedded frame, so every frame watches for the Ctrl release.
    tell(session.activeId, { type: 'watch', session: session.id, held, overlay: true });
    sendIcons(session.activeId, session.id, tabs);
  }
  return reply;
}

// Runs in the page. Chrome gives the shortcut to the extension only, so this presses it again there.
function pressInPage(shiftKey) {
  (document.activeElement ?? document).dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Tab', code: 'Tab', ctrlKey: true, shiftKey, bubbles: true, cancelable: true, composed: true,
  }));
}

async function press(delta, tab) {
  const windowId = tab?.windowId ?? (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id;
  if (state.session && state.session.windowId !== windowId) await finish(false);
  // App windows and pop-ups have no tabs, so the shortcut belongs to the page.
  if (tab && (await chrome.windows.get(windowId)).type !== 'normal') {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id }, func: pressInPage, args: [delta < 0], injectImmediately: true,
    });
    return;
  }
  if (!state.session) {
    const ids = (await tabsByRecency(windowId)).map((t) => t.id);
    if (ids.length < 2) return;
    state.session = { id: crypto.randomUUID(), windowId, ids, index: 0, activeId: ids[0], mode: 'new' };
  }
  const session = state.session;
  clearTimeout(directTimer);
  session.index = (session.index + delta + session.ids.length) % session.ids.length;

  if (session.mode === 'overlay') {
    tell(session.activeId, { type: 'select', session: session.id, index: session.index });
    return;
  }
  const reply = await openOverlay(session, session.mode === 'direct');
  if (reply) {
    session.mode = 'overlay';
    if (reply.released) await finish(true);
    return;
  }
  session.mode = 'direct';
  session.activeId = session.ids[session.index];
  await chrome.tabs.update(session.activeId, { active: true });
  tell(session.activeId, { type: 'watch', session: session.id, held: true, overlay: false });
  directTimer = setTimeout(() => enqueue(() => state.session?.id === session.id && finish(true)), DIRECT_TIMEOUT);
}

async function finish(commit) {
  const session = state.session;
  if (!session) return;
  state.session = null;
  clearTimeout(directTimer);
  tell(session.activeId, { type: 'close', session: session.id });
  const target = commit ? session.ids[session.index] : session.activeId;
  // Tabs that were only passed over keep their place in the order.
  state.orders[session.windowId] = [target, ...session.ids.filter((id) => id !== target)];
  if (target !== session.activeId) await chrome.tabs.update(target, { active: true });
}

// --- Events

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'next-recent-tab') enqueue(() => press(1, tab));
  if (command === 'previous-recent-tab') enqueue(() => press(-1, tab));
});

chrome.runtime.onMessage.addListener((message, sender) => {
  enqueue(async () => {
    const session = state.session;
    if (!session || session.id !== message.session || sender.tab?.id !== session.activeId) return;
    if (message.type === 'release') await finish(true);
    if (message.type === 'cancel') await finish(false);
    if (message.type === 'move') await press(message.delta, sender.tab);
    if (message.type === 'pick' && message.index < session.ids.length) {
      session.index = message.index;
      await finish(true);
    }
  });
});

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => enqueue(async () => {
  const session = state.session;
  if (session?.windowId === windowId) {
    if (tabId === session.activeId || (session.mode === 'direct' && session.ids.includes(tabId))) return;
    await finish(false); // The tab was changed some other way, such as a click.
  }
  touch(windowId, tabId);
}));

chrome.tabs.onCreated.addListener((tab) => enqueue(() => {
  if (tab.active) return touch(tab.windowId, tab.id);
  // A tab opened in the background goes right behind the current one, as in VS Code.
  const order = (state.orders[tab.windowId] ?? []).filter((id) => id !== tab.id);
  order.splice(1, 0, tab.id);
  state.orders[tab.windowId] = order;
}));

async function tabLeft(windowId, tabId) {
  if (state.session?.ids.includes(tabId)) await finish(false);
  forget(windowId, tabId);
}
chrome.tabs.onRemoved.addListener((tabId, { windowId }) => enqueue(() => tabLeft(windowId, tabId)));
chrome.tabs.onDetached.addListener((tabId, { oldWindowId }) => enqueue(() => tabLeft(oldWindowId, tabId)));
chrome.tabs.onReplaced.addListener((added, removed) => enqueue(() => {
  for (const [id, order] of Object.entries(state.orders)) {
    state.orders[id] = order.map((tabId) => (tabId === removed ? added : tabId));
  }
}));
chrome.windows.onRemoved.addListener((windowId) => enqueue(() => {
  if (state.session?.windowId === windowId) state.session = null;
  delete state.orders[windowId];
}));

// Make tabs that are already open work without reloading them.
chrome.runtime.onInstalled.addListener(async () => {
  for (const tab of await chrome.tabs.query({ discarded: false })) inject(tab.id).catch(() => {});
});
