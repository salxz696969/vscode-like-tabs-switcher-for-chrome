# VS Code-like Tabs Switcher for Chrome

- Press **Ctrl+Tab** to switch immediately to the last tab you used in the current window.
- Keep holding **Ctrl** and press **Tab** again to move right in tab-strip order, wrapping at the end. Release **Ctrl** to start fresh.
- **Ctrl+Shift+Tab** moves left in tab-strip order. Switching happens directly on the tab strip.

## Install

Needs Chrome 121 or newer.

1. Download the zip from the [latest release](https://github.com/salxz696969/vscode-like-tabs-switcher-for-chrome/releases/latest) and extract it somewhere permanent.
   Chrome runs the extension from that folder, so do not move or delete it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the extracted `vscode-like-tabs-switcher-for-chrome` folder, the one with `manifest.json` in it.
4. Set the shortcut. Chrome's shortcut page does not accept Ctrl+Tab, so it has to be done this way once:
   open `chrome://extensions/shortcuts`, press **Ctrl+Shift+J** to open the Console, paste this and press Enter.
   If Chrome blocks the paste, type `allow pasting`, press Enter, then paste again.

```js
chrome.developerPrivate.updateExtensionCommand({ extensionId: 'jnigpcpcndjmjhdelcallpajmipfabnf', commandName: 'next-recent-tab', keybinding: 'Ctrl+Tab' });
chrome.developerPrivate.updateExtensionCommand({ extensionId: 'jnigpcpcndjmjhdelcallpajmipfabnf', commandName: 'previous-recent-tab', keybinding: 'Ctrl+Shift+Tab' });
```

To update a copy loaded from your checkout, click **Reload** on the extension's card in `chrome://extensions`. The existing shortcuts carry over.

To check it, open three tabs, select the first and then the third. Press **Ctrl+Tab** to jump to the first, then press **Tab** again while still holding **Ctrl** to move to the second.

## Limits

- On Chrome's own pages, the Chrome Web Store, and when the address bar has focus, Chrome withholds Ctrl key releases from extensions. Presses within 1.2 seconds can count as part of the same hold there.
