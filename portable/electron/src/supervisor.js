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
    let timeout = null;

    const finish = (result) => {
      if (settled) {
        return;
      }

      settled = true;
      if (timeout) {
        clearTimeout(timeout);
      }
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

    timeout = setTimeout(() => {
      finish({ error: new Error(`Timed out requesting ${url}`) });
    }, timeoutMs);
  });
}

function appendTail(value, chunk, max = 4000) {
  const text = chunk.toString();
  if (text.length >= max) {
    return text.slice(-max);
  }

  const next = `${value || ''}${text}`;
  return next.length > max ? next.slice(-max) : next;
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

      if (result.statusCode >= 500) {
        return {
          ok: false,
          statusCode: result.statusCode,
          message: `HTTP status ${result.statusCode} received from ${url}.`
        };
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
  const platform = options.platform ?? process.platform;
  const spawnOptions = {
    cwd: options.repoRoot,
    env: options.env || process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  };

  if (platform !== 'win32') {
    spawnOptions.detached = true;
  }

  const child = spawnImpl(options.phpPath, createLaravelArgs(options.port), spawnOptions);
  child.detached = spawnOptions.detached === true;
  child.stdoutTail = '';
  child.stderrTail = '';

  if (child.stdout) {
    child.stdout.on('data', (chunk) => {
      child.stdoutTail = appendTail(child.stdoutTail, chunk);
    });
  }

  if (child.stderr) {
    child.stderr.on('data', (chunk) => {
      child.stderrTail = appendTail(child.stderrTail, chunk);
    });
  }

  let startupCompleted = false;

  child.markStartupCompleted = () => {
    startupCompleted = true;
  };

  child.startErrorPromise = new Promise((_, reject) => {
    child.once('error', (error) => {
      child.startError = error;
      reject(error);
    });
  });
  child.startErrorPromise.catch(() => {});

  child.exitPromise = new Promise((_, reject) => {
    let settled = false;
    let exitCode = null;
    let signalCode = null;

    const rememberExit = (code, signal) => {
      exitCode = code;
      signalCode = signal;
    };

    const rejectIfStartupIncomplete = (code, signal) => {
      if (settled || startupCompleted) {
        return;
      }

      settled = true;
      child.removeListener('exit', rememberExit);
      child.removeListener('close', rejectIfStartupIncomplete);

      const error = new Error('Laravel process exited before startup completed');
      error.phase = 'startup';
      error.exitCode = exitCode ?? code;
      error.signal = signalCode ?? signal;
      error.stdout = child.stdoutTail;
      error.stderr = child.stderrTail;
      reject(error);
    };

    child.once('exit', rememberExit);
    child.once('close', rejectIfStartupIncomplete);
  });
  child.exitPromise.catch(() => {});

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
  const processKill = options.processKill ?? process.kill;

  if (platform === 'win32') {
    return killWindowsProcessTree(child, spawnImpl);
  }

  const timeoutMs = options.timeoutMs ?? 5000;
  const hasProcessGroup = child.detached === true && child.pid;
  const signalProcess = (nextSignal) => {
    if (hasProcessGroup) {
      return processKill(-child.pid, nextSignal);
    }

    return child.kill(nextSignal);
  };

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
        signalProcess('SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') {
          cleanup();
          reject(error);
          return;
        }
      }
    }, timeoutMs);

    try {
      signalProcess(signal);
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

function hasChildExited(child) {
  return child.exitCode !== undefined && child.exitCode !== null
    || child.signalCode !== undefined && child.signalCode !== null;
}

function stopLaravel(child, options = {}) {
  const platform = options.platform ?? process.platform;

  if (!child || hasChildExited(child)) {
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
