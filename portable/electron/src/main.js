const path = require('node:path');

const { app, BrowserWindow, Menu, shell } = require('electron');

const { createHealthCheckError, createPhaseError } = require('./boot-diagnostics');
const { renderErrorPage } = require('./error-page');
const { buildPortableEnv, preparePortableData } = require('./first-run');
const { installNavigationPolicy } = require('./navigation-policy');
const { installApplicationMenu } = require('./menu');
const { createPaths } = require('./paths');
const { pickPort } = require('./ports');
const { resolvePhpRuntime } = require('./runtime');
const { startLaravel, stopLaravel, waitForHttp } = require('./supervisor');

let mainWindow = null;
let laravelProcess = null;
let currentAppUrl = null;
let booting = false;
let isQuittingAfterStop = false;
let isIntentionalShutdown = false;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    icon: path.join(__dirname, '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  return win;
}

function addDiagnostics(error, diagnostics) {
  for (const [key, value] of Object.entries(diagnostics)) {
    if (value !== undefined && error[key] === undefined) {
      error[key] = value;
    }
  }

  return error;
}

function toDataUrl(html) {
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

async function showErrorPage(error, diagnostics = {}) {
  const diagnosticError = addDiagnostics(error instanceof Error ? error : new Error(String(error)), diagnostics);
  console.error(diagnosticError);

  if (!mainWindow) {
    mainWindow = createWindow();
  }

  await mainWindow.loadURL(toDataUrl(renderErrorPage(diagnosticError)));
}

async function cleanupFailedBootProcess(processToStop) {
  if (!processToStop || laravelProcess !== processToStop) {
    return;
  }

  laravelProcess = null;

  try {
    await stopLaravel(processToStop);
  } catch (error) {
    console.error('Failed to stop Laravel process after boot failure', error);
  }
}

function rethrowStartupError(error) {
  if (error.phase === undefined) {
    error.phase = 'startup';
  }

  throw error;
}

async function boot() {
  if (booting) {
    return;
  }

  booting = true;
  const paths = createPaths();
  let phpPath = null;

  if (!mainWindow) {
  mainWindow = createWindow();
  }

  try {
    const runtime = resolvePhpRuntime({ paths });
    phpPath = runtime.phpPath;

    if (!phpPath) {
      throw createPhaseError('runtime', runtime.message, {
        phpPath,
        dataRoot: paths.dataRoot
      });
    }

    const port = await pickPort();
    const appUrl = `http://127.0.0.1:${port}`;

    await preparePortableData({ paths, phpPath, port });

    laravelProcess = startLaravel({
      phpPath,
      port,
      repoRoot: paths.repoRoot,
      env: buildPortableEnv({ paths, port })
    });

    const startupError = laravelProcess.startErrorPromise.catch(rethrowStartupError);
    const startupExit = laravelProcess.exitPromise.catch(rethrowStartupError);

    const health = await Promise.race([
      waitForHttp(appUrl, { timeoutMs: 30000, intervalMs: 250 }),
      startupError,
      startupExit
    ]);

    if (!health?.ok) {
      throw createHealthCheckError({
        health,
        appUrl,
        phpPath,
        dataRoot: paths.dataRoot,
        laravelProcess
      });
    }

    laravelProcess.markStartupCompleted();
    currentAppUrl = appUrl;
    installNavigationPolicy(mainWindow, appUrl, shell);
    installApplicationMenu({ Menu, appUrl, getMainWindow: () => mainWindow });
    await mainWindow.loadURL(appUrl);
  } catch (error) {
    if (isIntentionalShutdown) {
      return;
    }

    await cleanupFailedBootProcess(laravelProcess);
    await showErrorPage(error, {
      phpPath,
      dataRoot: paths.dataRoot
    });
  } finally {
    booting = false;
  }
}

app.whenReady().then(boot);

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length > 0) {
    return;
  }

    mainWindow = createWindow();
  if (currentAppUrl) {
    installNavigationPolicy(mainWindow, currentAppUrl, shell);
    installApplicationMenu({ Menu, appUrl: currentAppUrl, getMainWindow: () => mainWindow });
    mainWindow.loadURL(currentAppUrl).catch((error) => {
      showErrorPage(error).catch(console.error);
    });
    return;
  }

  boot().catch((error) => {
    showErrorPage(error).catch(console.error);
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', async (event) => {
  if (isQuittingAfterStop || !laravelProcess) {
    return;
  }

  event.preventDefault();
  isIntentionalShutdown = true;
  const processToStop = laravelProcess;
  laravelProcess = null;

  try {
    await stopLaravel(processToStop);
  } catch (error) {
    console.error('Failed to stop Laravel process', error);
  } finally {
    isQuittingAfterStop = true;
    app.quit();
  }
});
