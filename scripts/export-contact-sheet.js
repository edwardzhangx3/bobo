const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const outputPath = path.join(root, 'sprite_contact_sheet.png');
const logPath = path.join(root, 'sprite_contact_sheet.log');

function log(message) {
  fs.appendFileSync(logPath, `${new Date().toISOString()} ${message}\n`);
}

process.on('uncaughtException', (error) => {
  log(`uncaughtException: ${error.stack || error.message}`);
  app.quit();
});

process.on('unhandledRejection', (error) => {
  log(`unhandledRejection: ${error.stack || error}`);
  app.quit();
});

ipcMain.handle('save-sheet', (_event, dataUrl) => {
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(outputPath, Buffer.from(base64, 'base64'));
  log(`saved=${outputPath}`);
  app.quit();
  return outputPath;
});

ipcMain.handle('save-error', (_event, message) => {
  log(`renderer-error: ${message}`);
  app.quit();
});

app.whenReady().then(async () => {
  fs.writeFileSync(logPath, 'starting contact sheet export\n');
  const win = new BrowserWindow({
    width: 1280,
    height: 960,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  await win.loadFile(path.join(__dirname, 'contact-sheet.html'));
  log('page loaded');
});
