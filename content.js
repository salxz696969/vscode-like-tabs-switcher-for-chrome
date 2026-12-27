(() => {
  if (globalThis.__recentTabsCtrlListener) return;
  globalThis.__recentTabsCtrlListener = true;

  function resetCycle(event) {
    if (!event.isTrusted || event.key !== 'Control' || event.repeat) return;
    if (event.type === 'keyup' && event.ctrlKey) return;
    // A fresh Ctrl press also resets the gesture if the previous release
    // happened outside the page.
    if (chrome.runtime?.id) chrome.runtime.sendMessage({ type: 'resetCtrlCycle' }).catch(() => {});
  }

  window.addEventListener('keydown', resetCycle, { capture: true });
  window.addEventListener('keyup', resetCycle, { capture: true });

  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message.type === 'pageHasFocus') reply(document.hasFocus());
  });
})();
