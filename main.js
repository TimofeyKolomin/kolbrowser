const { app, BrowserWindow, session, Tray, Menu, globalShortcut, nativeImage } = require('electron');
const path = require('path');

let mainWindow = null;
let tray = null;

function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 780,
    minHeight: 560,
    title: 'КолБраузер v3.0',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true
    }
  });

  win.loadFile(path.join(__dirname, 'www', 'index.html'));
  mainWindow = win;
}

app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    details.requestHeaders['User-Agent'] =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 KolBrowser/3.0';
    callback({ cancel: false, requestHeaders: details.requestHeaders });
  });

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = Object.assign({}, details.responseHeaders);
    delete headers['x-frame-options'];
    delete headers['X-Frame-Options'];
    callback({ cancel: false, responseHeaders: headers });
  });

  createWindow();

  try {
    const iconPath = path.join(__dirname, 'build', 'icon.ico');
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) {
      tray = new Tray(img);
      tray.setToolTip('КолБраузер v3.0');
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: 'Открыть КолБраузер', click: () => mainWindow && mainWindow.show() },
        { type: 'separator' },
        { label: 'Выход', click: () => app.quit() }
      ]));
    }
  } catch (_) {}

  globalShortcut.register('CommandOrControl+Shift+K', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
