const { app, BrowserWindow, shell, Tray, Menu, globalShortcut, ipcMain, dialog, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const envPath = app.isPackaged
  ? path.join(process.resourcesPath, 'app', '.env')
  : path.join(__dirname, '../.env');
require('dotenv').config({ path: envPath });

let mainWindow;
let tray;

function startServer() {
  require('../server');
}

function getIconPath() {
  return path.join(__dirname, '../build/icon.png');
}

function createTray() {
  let trayImage;
  try {
    trayImage = nativeImage.createFromPath(getIconPath()).resize({ width: 22, height: 22 });
  } catch {
    trayImage = nativeImage.createEmpty();
  }

  tray = new Tray(trayImage);
  tray.setToolTip('Prompt Optimizer — Ctrl+Shift+P');

  const menu = Menu.buildFromTemplate([
    { label: 'Ouvrir', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
    { type: 'separator' },
    { label: 'Quitter', click: () => { app.isQuitting = true; app.quit(); } }
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => {
    if (mainWindow?.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow?.show();
      mainWindow?.focus();
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 820,
    minWidth: 800,
    minHeight: 600,
    title: 'Prompt Optimizer',
    icon: getIconPath(),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    show: false,
    autoHideMenuBar: true,
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.loadURL('http://localhost:3000');
  mainWindow.once('ready-to-show', () => mainWindow.show());
}

ipcMain.handle('export-file', async (_, { content, filename }) => {
  const { filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: filename,
    filters: [
      { name: 'Markdown', extensions: ['md'] },
      { name: 'Texte', extensions: ['txt'] }
    ]
  });
  if (filePath) {
    fs.writeFileSync(filePath, content, 'utf8');
    return { success: true };
  }
  return { success: false };
});

app.whenReady().then(() => {
  startServer();

  setTimeout(() => {
    createWindow();
    createTray();

    globalShortcut.register('CommandOrControl+Shift+P', () => {
      if (mainWindow?.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow?.show();
        mainWindow?.focus();
      }
    });
  }, 800);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  app.isQuitting = true;
  globalShortcut.unregisterAll();
});
