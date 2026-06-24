const { spawn } = require('node:child_process');
const http = require('node:http');

function createLaravelArgs(port) {
  return [
    'artisan',
    'serve',
    '--host=127.0.0.1',
    `--port=${port}`
  ];
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestHttp(url, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    let request = null;

    const finish = (result) => {
      if (settled) {
        return;
      }

      settled = true;
      resolve(result);

      if (request) {
        request.destroy();
      }
    };

    request = http.get(url, (response) => {
      const statusCode = response.statusCode || 0;
      response.resume();
      response.destroy();
      finish({ statusCode });
    });

    request.once('error', (error) => {
      finish({ error });
    });

    request.setTimeout(timeoutMs, () => {
      finish({ error: new Error(`Timed out requesting ${url}`) });
    });
  });
}

async function waitForHttp(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 30000;
  const intervalMs = options.intervalMs ?? 250;
  const deadline = Date.now() + timeoutMs;
  let lastStatusCode = null;
  let lastError = null;

  while (Date.now() < deadline) {
    const remainingMs = Math.max(1, deadline - Date.now());
    const result = await requestHttp(url, remainingMs);

    if (result.statusCode) {
      lastStatusCode = result.statusCode;

      if (result.statusCode >= 200 && result.statusCode < 500) {
        return { ok: true, statusCode: result.statusCode };
      }
    } else if (result.error) {
      lastError = result.error;
    }

    const waitMs = Math.min(intervalMs, Math.max(0, deadline - Date.now()));
    if (waitMs > 0) {
      await delay(waitMs);
    }
  }

  const suffix = lastStatusCode
    ? ` Last HTTP status was ${lastStatusCode}.`
    : lastError
      ? ` Last error was ${lastError.message}.`
      : '';

  return {
    ok: false,
    message: `Timed out waiting for ${url}.${suffix}`
  };
}

function startLaravel(options, spawnImpl = spawn) {
  const child = spawnImpl(options.phpPath, createLaravelArgs(options.port), {
    cwd: options.repoRoot,
    env: options.env || process.env,
    stdio: 'ignore',
    windowsHide: true
  });

  child.startErrorPromise = new Promise((_, reject) => {
    child.once('error', (error) => {
      child.startError = error;
      reject(error);
    });
  });
  child.startErrorPromise.catch(() => {});

  return child;
}

function killWindowsProcessTree(child, spawnImpl) {
  if (!child.pid) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback, value) => {
      if (settled) {
        return;
      }

      settled = true;
      taskkill.removeListener('error', onError);
      taskkill.removeListener('exit', onExit);
      taskkill.removeListener('close', onExit);
      callback(value);
    };

    const taskkill = spawnImpl('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    });

    const onError = (error) => {
      finish(reject, error);
    };

    const onExit = (code) => {
      if (code === 0) {
        finish(resolve);
        return;
      }

      finish(reject, new Error(`taskkill exit code ${code}`));
    };

    taskkill.once('error', onError);
    taskkill.once('exit', onExit);
    taskkill.once('close', onExit);
  });
}

function killProcessTree(child, signal, options = {}) {
  const platform = options.platform ?? process.platform;
  const spawnImpl = options.spawnImpl ?? spawn;

  if (platform === 'win32') {
    return killWindowsProcessTree(child, spawnImpl);
  }

  const timeoutMs = options.timeoutMs ?? 5000;

  return new Promise((resolve, reject) => {
    let settled = false;
    let timeout = null;

    const cleanup = () => {
      if (timeout) {
        clearTimeout(timeout);
      }
      child.removeListener('exit', finish);
      child.removeListener('close', finish);
    };

    const finish = () => {
      if (settled) {
        return;
      }

      settled = true;
      cleanup();
      resolve();
    };

    child.once('exit', finish);
    child.once('close', finish);

    timeout = setTimeout(() => {
      if (settled) {
        return;
      }

      try {
        child.kill('SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') {
          cleanup();
          reject(error);
          return;
        }
      }

      finish();
    }, timeoutMs);

    try {
      child.kill(signal);
    } catch (error) {
      if (error.code === 'ESRCH') {
        finish();
        return;
      }

      cleanup();
      reject(error);
    }
  });
}

function stopLaravel(child, options = {}) {
  const platform = options.platform ?? process.platform;

  if (!child || (child.killed && platform !== 'win32')) {
    return Promise.resolve();
  }

  return killProcessTree(child, 'SIGTERM', { ...options, platform });
}

module.exports = {
  createLaravelArgs,
  startLaravel,
  stopLaravel,
  waitForHttp
};
