const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const inputPath = path.resolve(process.argv[2]);
const outputPath = path.resolve(process.argv[3] || path.join(__dirname, '..', 'video_crop_sheet.png'));
const crop = {
  x: Number(process.argv[4] || 230),
  y: Number(process.argv[5] || 520),
  w: Number(process.argv[6] || 260),
  h: Number(process.argv[7] || 340)
};

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');

function fileUrl(filePath) {
  return `file:///${filePath.replace(/\\/g, '/').replace(/ /g, '%20')}`;
}

ipcMain.handle('save-sheet', (_event, dataUrl) => {
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(outputPath, Buffer.from(base64, 'base64'));
  app.quit();
});

ipcMain.handle('save-error', (_event, message) => {
  fs.writeFileSync(outputPath.replace(/\.png$/i, '.log'), message);
  app.quit();
});

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1200,
    height: 900,
    show: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      backgroundThrottling: false,
      webSecurity: false
    }
  });

  const html = `<!doctype html>
<html><body style="margin:0;background:#181818">
<canvas id="sheet" width="1200" height="900"></canvas>
<video id="video" muted playsinline preload="auto" src="${fileUrl(inputPath)}"></video>
<script>
const { ipcRenderer } = require('electron');
const video = document.getElementById('video');
const canvas = document.getElementById('sheet');
const ctx = canvas.getContext('2d');
const crop = ${JSON.stringify(crop)};
const samples = 16;
const cols = 4;
const cellW = 300;
const cellH = 210;
function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
function waitMeta() {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 1) return resolve();
    const timer = setTimeout(() => reject(new Error('metadata timeout')), 8000);
    video.addEventListener('loadedmetadata', () => { clearTimeout(timer); resolve(); }, { once: true });
    video.load();
  });
}
function seek(t) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('seek timeout')), 8000);
    video.addEventListener('seeked', () => { clearTimeout(timer); resolve(); }, { once: true });
    video.currentTime = clamp(t, 0, Math.max(0, video.duration - 0.05));
  });
}
async function run() {
  await waitMeta();
  ctx.fillStyle = '#181818';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = '22px Arial';
  ctx.fillText('Effect video crop sheet', 18, 30);
  ctx.font = '14px Arial';
  ctx.fillText('crop x=' + crop.x + ' y=' + crop.y + ' w=' + crop.w + ' h=' + crop.h, 18, 52);
  for (let i = 0; i < samples; i++) {
    const t = video.duration * (i / samples);
    await seek(t);
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cellW;
    const y = 72 + row * cellH;
    ctx.fillStyle = '#282828';
    ctx.fillRect(x + 8, y + 8, cellW - 16, cellH - 16);
    const scale = Math.min((cellW - 20) / crop.w, (cellH - 44) / crop.h);
    const dw = crop.w * scale;
    const dh = crop.h * scale;
    ctx.drawImage(video, crop.x, crop.y, crop.w, crop.h, x + (cellW - dw) / 2, y + 14, dw, dh);
    ctx.fillStyle = '#fff';
    ctx.font = '13px Arial';
    ctx.fillText(t.toFixed(2) + 's', x + 16, y + cellH - 18);
  }
  await ipcRenderer.invoke('save-sheet', canvas.toDataURL('image/png'));
}
run().catch((error) => ipcRenderer.invoke('save-error', error.stack || error.message));
</script>
</body></html>`;

  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
});
