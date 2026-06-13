const { app, BrowserWindow, Menu, ipcMain, screen } = require('electron');
const path = require('path');

let petWindow;
let locked = false;
let dragOffset = null;
let cursorTimer = null;

const WINDOW_SIZE = 220;
const EDGE_MARGIN = 32;

function getDefaultBounds() {
  const display = screen.getPrimaryDisplay();
  const area = display.workArea;

  return {
    width: WINDOW_SIZE,
    height: WINDOW_SIZE,
    x: area.x + area.width - WINDOW_SIZE - EDGE_MARGIN,
    y: area.y + area.height - WINDOW_SIZE - EDGE_MARGIN
  };
}

function createWindow() {
  petWindow = new BrowserWindow({
    ...getDefaultBounds(),
    frame: false,
    transparent: true,
    resizable: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  petWindow.setAlwaysOnTop(true, 'screen-saver');
  petWindow.loadFile(path.join(__dirname, 'index.html'));

  cursorTimer = setInterval(() => {
    if (!petWindow || petWindow.isDestroyed()) return;
    petWindow.webContents.send('cursor-point', {
      cursor: screen.getCursorScreenPoint(),
      bounds: petWindow.getBounds()
    });
  }, 50);

  petWindow.on('blur', () => {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.setAlwaysOnTop(true, 'screen-saver');
    }
  });

  petWindow.on('closed', () => {
    if (cursorTimer) clearInterval(cursorTimer);
    cursorTimer = null;
    petWindow = null;
  });
}

function showContextMenu() {
  const template = [
    {
      label: locked ? 'Unlock dragging' : 'Lock position',
      click: () => {
        locked = !locked;
        petWindow.webContents.send('lock-changed', locked);
      }
    },
    {
      label: 'Reset to bottom right',
      click: () => petWindow.setBounds(getDefaultBounds())
    },
    { type: 'separator' },
    {
      label: 'Rotate mapping left',
      click: () => petWindow.webContents.send('calibrate-mapping', { type: 'rotate', degrees: -15 })
    },
    {
      label: 'Rotate mapping right',
      click: () => petWindow.webContents.send('calibrate-mapping', { type: 'rotate', degrees: 15 })
    },
    {
      label: 'Flip mapping direction',
      click: () => petWindow.webContents.send('calibrate-mapping', { type: 'flip' })
    },
    {
      label: 'Reset mapping',
      click: () => petWindow.webContents.send('calibrate-mapping', { type: 'reset' })
    },
    {
      label: 'Toggle direction debug',
      click: () => petWindow.webContents.send('toggle-debug')
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => app.quit()
    }
  ];

  Menu.buildFromTemplate(template).popup({ window: petWindow });
}

ipcMain.on('show-menu', showContextMenu);

ipcMain.on('drag-start', (_event, point) => {
  if (locked || !petWindow) return;
  const bounds = petWindow.getBounds();
  dragOffset = {
    x: point.screenX - bounds.x,
    y: point.screenY - bounds.y
  };
});

ipcMain.on('drag-move', (_event, point) => {
  if (locked || !petWindow || !dragOffset) return;
  petWindow.setPosition(
    Math.round(point.screenX - dragOffset.x),
    Math.round(point.screenY - dragOffset.y),
    false
  );
});

ipcMain.on('drag-end', () => {
  dragOffset = null;
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
