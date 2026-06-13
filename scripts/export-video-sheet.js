const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const inputPath = path.resolve(process.argv[2] || path.join(__dirname, '..', 'assets', 'pet.mp4'));
const outputPath = path.resolve(process.argv[3] || path.join(__dirname, '..', 'video_sheet.png'));
const sampleCount = Number(process.argv[4] || 20);
const logPath = outputPath.replace(/\.png$/i, '.log');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');

function log(message) {
  fs.appendFileSync(logPath, `${new Date().toISOString()} ${message}\n`);
}

function fileUrl(filePath) {
  return `file:///${filePath.replace(/\\/g, '/').replace(/ /g, '%20')}`;
}

ipcMain.handle('save-sheet', (_event, dataUrl) => {
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(outputPath, Buffer.from(base64, 'base64'));
  log(`saved ${outputPath}`);
  app.quit();
});

ipcMain.handle('save-error', (_event, message) => {
  log(`renderer-error ${message}`);
  app.quit();
});

app.whenReady().then(async () => {
  fs.writeFileSync(logPath, `input=${inputPath}\noutput=${outputPath}\n`);

  const win = new BrowserWindow({
    width: 1100,
    height: 820,
    show: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      backgroundThrottling: false,
      webSecurity: false
    }
  });

  win.webContents.on('console-message', (_event, level, message) => {
    log(`console[${level}] ${message}`);
  });
  win.webContents.on('did-fail-load', (_event, code, description) => {
    log(`did-fail-load ${code} ${description}`);
  });

  const html = `<!doctype html>
<html>
<body style="margin:0;background:#181818;color:white;font:14px Arial">
<canvas id="sheet" width="1100" height="820"></canvas>
<video id="video" muted playsinline preload="auto" src="${fileUrl(inputPath)}" style="position:fixed;left:-9999px;top:-9999px;width:10px;height:10px"></video>
<script>
const { ipcRenderer } = require('electron');
const video = document.getElementById('video');
const canvas = document.getElementById('sheet');
const ctx = canvas.getContext('2d');
const samples = ${sampleCount};
const cols = samples > 30 ? 9 : 5;
const cellW = Math.floor(canvas.width / cols);
const cellH = samples > 30 ? 112 : 180;

function waitFor(event, ms = 10000) {
  return new Promise((resolve, reject) => {
    if (event === 'loadedmetadata' && video.readyState >= 1) {
      resolve();
      return;
    }
    const timer = setTimeout(() => reject(new Error(event + ' timeout readyState=' + video.readyState + ' networkState=' + video.networkState)), ms);
    video.addEventListener(event, () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

function seek(time) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('seek timeout at ' + time)), 8000);
    video.addEventListener('seeked', () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
    video.currentTime = Math.min(time, Math.max(0, video.duration - 0.05));
  });
}

async function run() {
  console.log('loading ' + video.src);
  video.load();
  await waitFor('loadedmetadata');
  console.log('metadata duration=' + video.duration + ' size=' + video.videoWidth + 'x' + video.videoHeight);

  ctx.fillStyle = '#181818';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = '24px Arial';
  ctx.fillText('Video contact sheet', 24, 34);
  ctx.font = '15px Arial';
  ctx.fillText('duration ' + video.duration.toFixed(2) + 's, size ' + video.videoWidth + 'x' + video.videoHeight, 24, 58);

  for (let i = 0; i < samples; i++) {
    const t = video.duration * (i / samples);
    await seek(t);
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cellW;
    const y = 82 + row * cellH;
    ctx.fillStyle = '#272727';
    ctx.fillRect(x + 8, y + 8, cellW - 16, cellH - 16);
    const scale = Math.min((cellW - 22) / video.videoWidth, (cellH - 46) / video.videoHeight);
    const dw = video.videoWidth * scale;
    const dh = video.videoHeight * scale;
    ctx.drawImage(video, x + (cellW - dw) / 2, y + 14, dw, dh);
    ctx.fillStyle = '#fff';
    ctx.font = samples > 30 ? '11px Arial' : '13px Arial';
    ctx.fillText('#' + i + '  ' + t.toFixed(2) + 's', x + 14, y + cellH - 18);
  }

  await ipcRenderer.invoke('save-sheet', canvas.toDataURL('image/png'));
}

run().catch((error) => ipcRenderer.invoke('save-error', error.stack || error.message));
</script>
</body>
</html>`;

  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
});
