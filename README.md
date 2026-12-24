# VS Code-like Tabs Switcher for Chrome

Ctrl+Tab in Chrome, the way VS Code does it.

- Tap **Ctrl+Tab** to go to the last tab you used. Tap again to come back.
- Hold **Ctrl** and keep pressing **Tab** to move down the list. Release Ctrl to switch.
- **Ctrl+Shift+Tab** moves up. The arrow keys and the mouse work too.

The list covers the current window and follows Chrome's light or dark mode.
App windows, such as installed web apps, have no tabs. They get Ctrl+Tab themselves.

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

To check it, open a few websites and tap **Ctrl+Tab**: you should go back to the last tab you used.
If Ctrl+Tab still goes to the next tab in the row, repeat step 4.

## Limits

- Chrome does not let extensions draw on its own pages (`chrome://`, the new tab page, the Web Store), or see
  the Ctrl key while the address bar is focused. There, Ctrl+Tab switches straight away without a list first.
- The colors in `theme.js` are Chrome's defaults. If you pick another Chrome theme color, change them there.
