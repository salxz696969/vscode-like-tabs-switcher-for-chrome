# VS Code-like Tabs Switcher for Chrome

Ctrl+Tab in Chrome, the way VS Code does it.

- Tap **Ctrl+Tab** to go to the last tab you used. Tap again to come back.
- Hold **Ctrl** and keep pressing **Tab** to move down the list. Release Ctrl to switch.
- **Ctrl+Shift+Tab** moves up. The arrow keys and the mouse work too.

The list covers the current window and follows Chrome's light or dark mode.
App windows, such as installed web apps, have no tabs. They get Ctrl+Tab themselves.

## Install

1. Download this repository, then open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the downloaded folder. Chrome runs the extension from here, so keep the folder.
3. Open `chrome://extensions/shortcuts`, press **Ctrl+Shift+J**, paste this and press Enter.
   Chrome's shortcut page does not accept Ctrl+Tab, so it has to be set this way once.

```js
chrome.developerPrivate.updateExtensionCommand({ extensionId: 'jnigpcpcndjmjhdelcallpajmipfabnf', commandName: 'next-recent-tab', keybinding: 'Ctrl+Tab' });
chrome.developerPrivate.updateExtensionCommand({ extensionId: 'jnigpcpcndjmjhdelcallpajmipfabnf', commandName: 'previous-recent-tab', keybinding: 'Ctrl+Shift+Tab' });
```

## Limits

- Chrome does not let extensions draw on its own pages (`chrome://`, the new tab page, the Web Store), or see
  the Ctrl key while the address bar is focused. There, Ctrl+Tab switches straight away without a list first.
- The colors in `theme.js` are Chrome's defaults. If you pick another Chrome theme color, change them there.
