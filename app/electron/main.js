const { app, BrowserWindow, dialog, ipcMain, nativeImage } = require('electron');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const net = require('node:net');
const path = require('node:path');

app.setName('Vectra');
const ENGINE_BIN =
  process.env.PDC_ENGINE_BIN ||
  (app.isPackaged
    ? path.join(process.resourcesPath, 'pdc-engine')
    : path.resolve(__dirname, '../../engine/target/release/pdc-engine'));
const APP_ICON_PATH = path.join(__dirname, 'icon.png');
const DIST_INDEX_PATH = path.join(__dirname, '../dist/index.html');
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5174';

let mainWindow = null;
let activeChild = null;

function isPortReachable(host, port, timeoutMs = 250) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function loadAppWindow(win) {
  const distExists = await fs
    .access(DIST_INDEX_PATH)
    .then(() => true)
    .catch(() => false);

  let targetUrl = null;
  if (process.env.VITE_DEV_SERVER_URL) {
    targetUrl = process.env.VITE_DEV_SERVER_URL;
  } else if (!app.isPackaged) {
    const devReachable = await isPortReachable('127.0.0.1', 5174);
    if (devReachable || !distExists) {
      targetUrl = DEV_SERVER_URL;
    }
  }

  let fellBackToDist = false;
  win.webContents.on('did-fail-load', (_event, _code, desc, validatedURL) => {
    if (!fellBackToDist && distExists && validatedURL && validatedURL.startsWith('http')) {
      fellBackToDist = true;
      win.loadFile(DIST_INDEX_PATH).catch(() => {});
      return;
    }
    console.error(`Failed to load ${validatedURL}: ${desc}`);
  });

  if (targetUrl) {
    await win.loadURL(targetUrl).catch(() => {
      if (distExists && !fellBackToDist) {
        fellBackToDist = true;
        return win.loadFile(DIST_INDEX_PATH);
      }
    });
  } else {
    await win.loadFile(DIST_INDEX_PATH);
  }
}

function createWindow() {
  const appIcon = nativeImage.createFromPath(APP_ICON_PATH);

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    title: 'Vectra',
    icon: appIcon,
    backgroundColor: '#11161d',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (!appIcon.isEmpty()) {
    mainWindow.setIcon(appIcon);
    if (process.platform === 'darwin' && app.dock) {
      app.dock.setIcon(appIcon);
    }
  }

  const showWindow = () => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  };
  const showFallbackTimer = setTimeout(showWindow, 1500);
  mainWindow.once('ready-to-show', () => {
    clearTimeout(showFallbackTimer);
    showWindow();
  });

  loadAppWindow(mainWindow);

  mainWindow.on('closed', () => {
    clearTimeout(showFallbackTimer);
    if (activeChild && !activeChild.killed) {
      activeChild.kill('SIGTERM');
    }
    mainWindow = null;
  });
}

function runEngineOnce(args) {
  return new Promise((resolve, reject) => {
    execFile(ENGINE_BIN, args, { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr || stdout || err.message));
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (parseErr) {
        reject(new Error(`Invalid engine JSON: ${parseErr.message}`));
      }
    });
  });
}

ipcMain.handle('pdc:get-system-info', () => runEngineOnce(['info']));
ipcMain.handle('pdc:get-telemetry', () => runEngineOnce(['telemetry']));
ipcMain.handle('pdc:run-once', (_event, args) => runEngineOnce(args));

ipcMain.handle('pdc:start-stream', (_event, args) => {
  if (activeChild && !activeChild.killed) {
    activeChild.kill('SIGTERM');
    activeChild = null;
  }

  return new Promise((resolve, reject) => {
    const child = spawn(ENGINE_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    activeChild = child;

    let stdoutBuf = '';
    let stderrBuf = '';
    let lastResult = null;
    let settled = false;

    const sendEvent = (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pdc:event', payload);
      }
    };

    const flushLine = (raw) => {
      const line = raw.trim();
      if (!line) return;
      try {
        const parsed = JSON.parse(line);
        if (parsed.type === 'result') {
          lastResult = parsed.data;
        }
        sendEvent(parsed);
      } catch {
        sendEvent({ type: 'log', message: line });
      }
    };

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      let nlIdx;
      while ((nlIdx = stdoutBuf.indexOf('\n')) !== -1) {
        flushLine(stdoutBuf.slice(0, nlIdx));
        stdoutBuf = stdoutBuf.slice(nlIdx + 1);
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (activeChild === child) activeChild = null;
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    child.on('close', (code, signal) => {
      if (stdoutBuf.trim()) {
        flushLine(stdoutBuf);
        stdoutBuf = '';
      }
      if (activeChild === child) activeChild = null;
      if (settled) return;
      settled = true;
      if (signal === 'SIGTERM') {
        sendEvent({ type: 'cancelled' });
        resolve({ cancelled: true });
      } else if (code !== 0) {
        reject(new Error(stderrBuf.trim() || `Engine exited with code ${code}`));
      } else {
        resolve({ cancelled: false, result: lastResult });
      }
    });
  });
});

ipcMain.handle('pdc:cancel-stream', () => {
  if (activeChild && !activeChild.killed) {
    activeChild.kill('SIGTERM');
    return true;
  }
  return false;
});

ipcMain.handle('pdc:save-file', async (_event, { defaultName, filters, content, isBase64 }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName,
    filters: filters || [{ name: 'All Files', extensions: ['*'] }],
  });
  if (canceled || !filePath) {
    return { saved: false };
  }
  const data = isBase64
    ? Buffer.from(content.replace(/^data:[^;]+;(?:[^;]+;)*base64,/, ''), 'base64')
    : content;
  await fs.writeFile(filePath, data);
  return { saved: true, filePath };
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
