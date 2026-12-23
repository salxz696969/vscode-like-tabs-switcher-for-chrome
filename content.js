// Draws the tab list in the page and reports when Ctrl is released.
(() => {
  const previous = globalThis.__recentTabs;
  if (previous?.alive()) return;
  previous?.destroy();

  const SHOW_DELAY = 100; // A quick tap switches without flashing the list.
  const listeners = new AbortController();
  let ctrlDown = false;
  let watching = null; // { session, overlay }
  let ui = null; // Only in the top frame.

  const alive = () => { try { return Boolean(chrome.runtime?.id); } catch { return false; } };
  const send = (type, extra) => {
    if (!watching || !alive()) return;
    chrome.runtime.sendMessage({ type, session: watching.session, ...extra }).catch(() => {});
  };
  function end(type, extra) {
    send(type, extra);
    watching = null;
    closeUi();
  }

  // True when this exact frame receives the keyboard, not a frame inside it.
  const hasKeyboard = () =>
    document.hasFocus() && !['IFRAME', 'FRAME'].includes(document.activeElement?.tagName);

  // --- Keyboard and focus

  const on = (type, handler) =>
    window.addEventListener(type, handler, { capture: true, passive: false, signal: listeners.signal });

  on('keydown', (event) => {
    if (!event.isTrusted) return;
    ctrlDown = event.key === 'Control' || event.ctrlKey;
    if (!watching) return;
    if (!ctrlDown) return end('release');
    if (!watching.overlay) return;
    const actions = {
      ArrowDown: () => send('move', { delta: 1 }),
      ArrowUp: () => send('move', { delta: -1 }),
      Enter: () => end('release'),
      Escape: () => end('cancel'),
    };
    if (!actions[event.key]) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    actions[event.key]();
  });
  on('keyup', (event) => {
    if (!event.isTrusted || event.key !== 'Control') return;
    ctrlDown = false;
    if (watching) end('release');
  });
  // Catches a release that happened while the page was not listening.
  on('mousemove', (event) => {
    if (!event.isTrusted) return;
    ctrlDown = event.ctrlKey;
    if (watching && !ctrlDown) end('release');
  });
  on('blur', (event) => {
    if (event.target !== window) return;
    ctrlDown = false;
    if (watching?.overlay && !document.hasFocus()) end('cancel');
  });

  // --- The list

  const css = `
    :host { color-scheme: light dark; }
    .box { box-sizing: border-box; padding: 8px; border-radius: 12px; overflow: hidden;
      background: var(--surface); color: var(--text); border: 1px solid var(--border);
      box-shadow: 0 2px 6px 2px rgb(0 0 0 / .15), 0 8px 24px rgb(0 0 0 / .3);
      font: 13px/20px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; text-align: left;
      user-select: none; cursor: default; }
    .list { overflow-y: auto; max-height: var(--max-height); scrollbar-width: thin;
      scrollbar-color: var(--border) transparent; }
    .row { display: flex; align-items: center; gap: 12px; height: 36px; box-sizing: border-box;
      padding: 0 12px; border-radius: 8px; white-space: nowrap; }
    .row:hover { background: var(--hover); }
    .row[aria-selected=true] { background: var(--selected); color: var(--selected-text); }
    canvas { width: 16px; height: 16px; flex: none; }
    .title { overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; }
    .site { overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 60px; max-width: 40%;
      margin-left: auto; text-align: right; font-size: 12px; color: var(--subtle); }
    .row[aria-selected=true] .site { color: inherit; opacity: .8; }
    @media (forced-colors: active) { .row[aria-selected=true] { outline: 2px solid Highlight; } }
  `;

  function createUi({ items, index, zoom }) {
    const host = document.createElement('recent-tabs-switcher');
    // Inline and !important, so the page's own styles cannot change it.
    const style = {
      all: 'initial', position: 'fixed', inset: '12px auto auto 50%', transform: 'translateX(-50%)',
      width: '600px', 'max-width': 'calc(100% - 32px)', margin: '0', padding: '0', border: '0',
      background: 'transparent', overflow: 'visible', 'z-index': '2147483647', zoom: String(1 / (zoom || 1)),
      '--max-height': `${Math.round(innerHeight * (zoom || 1) * 0.6)}px`,
    };
    const theme = globalThis.__recentTabsTheme;
    const colors = matchMedia('(prefers-color-scheme: dark)').matches ? theme.dark : theme.light;
    for (const [name, value] of Object.entries(colors)) style[`--${name}`] = value;
    for (const [name, value] of Object.entries(style)) host.style.setProperty(name, value, 'important');
    host.popover = 'manual'; // Puts the list above everything, including full-screen video.

    const root = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
    const element = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    };
    const box = element('div', 'box');
    const list = element('div', 'list');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Recent tabs');
    const rows = items.map((item, i) => {
      const row = element('div', 'row');
      row.setAttribute('role', 'option');
      const icon = element('canvas');
      icon.width = icon.height = 32;
      row.append(icon, element('span', 'title', item.title), element('span', 'site', item.site));
      row.addEventListener('click', (event) => event.isTrusted && end('pick', { index: i }));
      return row;
    });
    list.append(...rows);
    box.append(list);
    root.append(box);
    // Keep keyboard focus in the page, and clicks out of it.
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      host.addEventListener(type, (event) => { event.preventDefault(); event.stopPropagation(); });
    }

    const select = (selected) => {
      rows.forEach((row, i) => row.setAttribute('aria-selected', String(i === selected)));
      rows[selected]?.scrollIntoView({ block: 'nearest' });
    };
    const timer = setTimeout(() => {
      document.documentElement.append(host);
      host.showPopover();
      select(index);
    }, SHOW_DELAY);

    return {
      select(selected) { index = selected; select(selected); },
      async icons(encoded) {
        await Promise.all(encoded.map(async (data, i) => {
          if (!data || !rows[i]) return;
          const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes])).catch(() => null);
          if (bitmap) rows[i].firstChild.getContext('2d').drawImage(bitmap, 0, 0, 32, 32);
        }));
      },
      close() { clearTimeout(timer); host.remove(); },
    };
  }

  function closeUi() {
    ui?.close();
    ui = null;
  }

  // --- Messages from the background script

  function onMessage(message, _sender, reply) {
    if (message.type === 'open') {
      if (!document.hasFocus() || !document.documentElement) return reply({ ok: false });
      if (!message.held && hasKeyboard() && !ctrlDown) return reply({ ok: true, released: true });
      closeUi();
      try {
        ui = createUi(message);
        watching = { session: message.session, overlay: true };
        reply({ ok: true });
      } catch {
        reply({ ok: false });
      }
    } else if (message.type === 'watch') {
      // The top frame of an overlay is already watching, or has already finished.
      if (message.overlay && window === top) return;
      watching = { session: message.session, overlay: message.overlay };
      if (!message.held && hasKeyboard() && !ctrlDown) end('release');
    } else if (message.session === watching?.session) {
      if (message.type === 'select') ui?.select(message.index);
      if (message.type === 'icons') ui?.icons(message.icons);
      if (message.type === 'close') { watching = null; closeUi(); }
    }
  }
  chrome.runtime.onMessage.addListener(onMessage);

  globalThis.__recentTabs = {
    alive,
    destroy() { listeners.abort(); watching = null; closeUi(); },
  };
})();
