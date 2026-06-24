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
    const request = http.get(url, (response) => {
      response.resume();
      response.once('end', () => {
        resolve({ statusCode: response.statusCode || 0 });
      });
    });

    request.once('error', (error) => {
      resolve({ error });
    });

    request.setTimeout(timeoutMs, () => {
      request.destroy(new Error(`Timed out requesting ${url}`));
    });
  });
}

async function waitForHttp(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 30000;
  const intervalMs = options.intervalMs ?? 250;
  const deadline = Date.now() + timeoutMs;
  let lastStatusCode = null;
  let lastError = null;

  while (Date.now() <= deadline) {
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
  return spawnImpl(options.phpPath, createLaravelArgs(options.port), {
    cwd: options.repoRoot,
    env: options.env || process.env,
    windowsHide: true
  });
}

function stopLaravel(child, options = {}) {
  if (!child || child.killed) {
    return Promise.resolve();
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
      child.kill('SIGTERM');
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

module.exports = {
  createLaravelArgs,
  startLaravel,
  stopLaravel,
  waitForHttp
};
