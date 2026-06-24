const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const http = require('node:http');
const net = require('node:net');
const { performance } = require('node:perf_hooks');
const test = require('node:test');

const {
  createLaravelArgs,
  startLaravel,
  stopLaravel,
  waitForHttp
} = require('../src/supervisor');

async function findUnusedPort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test('createLaravelArgs builds artisan serve arguments', () => {
  assert.deepEqual(createLaravelArgs(45123), [
    'artisan',
    'serve',
    '--host=127.0.0.1',
    '--port=45123'
  ]);
});

test('createLaravelArgs preserves numeric port as a string in --port=', () => {
  const args = createLaravelArgs(51741);

  assert.equal(args[3], '--port=51741');
  assert.equal(typeof args[3], 'string');
});

test('waitForHttp resolves when a local server responds', async () => {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.end('ok');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    const result = await waitForHttp(`http://127.0.0.1:${port}/`, { timeoutMs: 2000, intervalMs: 50 });
    assert.equal(result.ok, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('waitForHttp resolves when response headers arrive', async () => {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.flushHeaders();
    setTimeout(() => response.end('ok'), 250);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    const startedAt = performance.now();
    const result = await waitForHttp(`http://127.0.0.1:${port}/`, { timeoutMs: 500, intervalMs: 50 });
    const elapsedMs = performance.now() - startedAt;

    assert.equal(result.ok, true);
    assert.ok(elapsedMs < 150, `expected headers-only readiness under 150ms, got ${elapsedMs}ms`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('waitForHttp returns promptly when 500 response headers arrive', async () => {
  const server = http.createServer((request, response) => {
    response.writeHead(500, { 'content-type': 'text/plain' });
    response.flushHeaders();
    setTimeout(() => response.end('failed'), 250);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    const startedAt = performance.now();
    const result = await waitForHttp(`http://127.0.0.1:${port}/`, { timeoutMs: 500, intervalMs: 50 });
    const elapsedMs = performance.now() - startedAt;

    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 500);
    assert.match(result.message, /500/);
    assert.ok(elapsedMs < 150, `expected 500 response under 150ms, got ${elapsedMs}ms`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('waitForHttp times out for an unused localhost port', async () => {
  const port = await findUnusedPort();

  const result = await waitForHttp(`http://127.0.0.1:${port}/`, { timeoutMs: 50, intervalMs: 10 });

  assert.equal(result.ok, false);
  assert.match(result.message, /Timed out/);
});

test('waitForHttp enforces an absolute timeout before response headers', async () => {
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => {});
    socket.write('HTTP/1.1 ');
    const interval = setInterval(() => {
      if (!socket.destroyed) {
        socket.write(' ');
      }
    }, 20);
    socket.on('close', () => {
      clearInterval(interval);
      sockets.delete(socket);
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    const startedAt = performance.now();
    const result = await waitForHttp(`http://127.0.0.1:${port}/`, { timeoutMs: 80, intervalMs: 10 });
    const elapsedMs = performance.now() - startedAt;

    assert.equal(result.ok, false);
    assert.match(result.message, /Timed out/);
    assert.ok(elapsedMs < 180, `expected absolute timeout under 180ms, got ${elapsedMs}ms`);
  } finally {
    for (const socket of sockets) {
      socket.destroy();
    }
    await new Promise((resolve) => server.close(resolve));
  }
});

test('startLaravel passes process options to spawn', () => {
  const recorded = {};
  const fakeChild = new EventEmitter();
  const env = { APP_ENV: 'testing' };

  const child = startLaravel({
    phpPath: 'C:\\php\\php.exe',
    port: 45123,
    repoRoot: 'C:\\repo',
    env
  }, (executable, args, options) => {
    recorded.executable = executable;
    recorded.args = args;
    recorded.cwd = options.cwd;
    recorded.env = options.env;
    recorded.stdio = options.stdio;
    recorded.windowsHide = options.windowsHide;
    recorded.detached = options.detached;
    return fakeChild;
  });

  assert.equal(child, fakeChild);
  assert.equal(recorded.executable, 'C:\\php\\php.exe');
  assert.deepEqual(recorded.args, createLaravelArgs(45123));
  assert.equal(recorded.cwd, 'C:\\repo');
  assert.equal(recorded.env, env);
  assert.equal(recorded.windowsHide, true);
  assert.deepEqual(recorded.stdio, ['ignore', 'pipe', 'pipe']);
  assert.equal(recorded.detached, undefined);
});

test('startLaravel starts detached on non-Windows platforms', () => {
  const recorded = {};
  const fakeChild = new EventEmitter();

  const child = startLaravel({
    phpPath: '/usr/bin/php',
    port: 45123,
    repoRoot: '/repo',
    env: { APP_ENV: 'testing' },
    platform: 'linux'
  }, (executable, args, options) => {
    recorded.executable = executable;
    recorded.args = args;
    recorded.options = options;
    return fakeChild;
  });

  assert.equal(child, fakeChild);
  assert.equal(recorded.executable, '/usr/bin/php');
  assert.deepEqual(recorded.args, createLaravelArgs(45123));
  assert.equal(recorded.options.detached, true);
});

test('startLaravel exposes a startup error promise', async () => {
  const fakeChild = new EventEmitter();
  const child = startLaravel({
    phpPath: 'missing-php',
    port: 45123,
    repoRoot: 'C:\\repo',
    env: { APP_ENV: 'testing' }
  }, () => fakeChild);
  const error = new Error('spawn missing-php ENOENT');

  fakeChild.emit('error', error);

  assert.equal(child, fakeChild);
  await assert.rejects(child.startErrorPromise, (actual) => {
    assert.equal(actual, error);
    assert.match(actual.message, /missing-php/);
    return true;
  });
  assert.equal(child.startError, error);
});

test('startLaravel rejects exitPromise when Laravel exits before startup completes', async () => {
  const fakeChild = new EventEmitter();
  const child = startLaravel({
    phpPath: 'C:\\php\\php.exe',
    port: 45123,
    repoRoot: 'C:\\repo',
    env: { APP_ENV: 'testing' }
  }, () => fakeChild);

  const rejection = assert.rejects(child.exitPromise, (actual) => {
    assert.equal(actual.message, 'Laravel process exited before startup completed');
    assert.equal(actual.phase, 'startup');
    assert.equal(actual.exitCode, 7);
    assert.equal(actual.signal, null);
    return true;
  });

  fakeChild.emit('exit', 7, null);
  fakeChild.emit('close', 7, null);

  await rejection;
});

test('startLaravel attaches captured stdout and stderr to startup exit errors', async () => {
  const fakeChild = new EventEmitter();
  fakeChild.stdout = new EventEmitter();
  fakeChild.stderr = new EventEmitter();
  const child = startLaravel({
    phpPath: 'C:\\php\\php.exe',
    port: 45123,
    repoRoot: 'C:\\repo',
    env: { APP_ENV: 'testing' }
  }, () => fakeChild);

  const rejection = assert.rejects(child.exitPromise, (actual) => {
    assert.equal(actual.message, 'Laravel process exited before startup completed');
    assert.match(actual.stdout, /Laravel development server started/);
    assert.match(actual.stderr, /Could not open input file/);
    return true;
  });

  fakeChild.stdout.emit('data', Buffer.from('Laravel development server started\n'));
  fakeChild.stderr.emit('data', 'Could not open input file: artisan\n');
  fakeChild.emit('exit', 1, null);
  fakeChild.emit('close', 1, null);

  await rejection;
});

test('startLaravel waits for close before building startup exit diagnostics', async () => {
  const fakeChild = new EventEmitter();
  fakeChild.stdout = new EventEmitter();
  fakeChild.stderr = new EventEmitter();
  const child = startLaravel({
    phpPath: 'C:\\php\\php.exe',
    port: 45123,
    repoRoot: 'C:\\repo',
    env: { APP_ENV: 'testing' }
  }, () => fakeChild);

  const rejection = assert.rejects(child.exitPromise, (actual) => {
    assert.equal(actual.exitCode, 1);
    assert.equal(actual.signal, null);
    assert.match(actual.stdout, /late stdout/);
    assert.match(actual.stderr, /late stderr/);
    return true;
  });

  fakeChild.emit('exit', 1, null);
  fakeChild.stdout.emit('data', Buffer.from('late stdout\n'));
  fakeChild.stderr.emit('data', Buffer.from('late stderr\n'));
  fakeChild.emit('close', 1, null);

  await rejection;
});

test('startLaravel keeps bounded stdout and stderr tails', async () => {
  const fakeChild = new EventEmitter();
  fakeChild.stdout = new EventEmitter();
  fakeChild.stderr = new EventEmitter();
  const child = startLaravel({
    phpPath: 'C:\\php\\php.exe',
    port: 45123,
    repoRoot: 'C:\\repo',
    env: { APP_ENV: 'testing' }
  }, () => fakeChild);

  const stdoutPrefix = 'stdout-prefix:';
  const stderrPrefix = 'stderr-prefix:';
  const stdoutTail = 'stdout-tail';
  const stderrTail = 'stderr-tail';

  const rejection = assert.rejects(child.exitPromise, (actual) => {
    assert.equal(actual.stdout.length, 4000);
    assert.equal(actual.stderr.length, 4000);
    assert.equal(actual.stdout.includes(stdoutPrefix), false);
    assert.equal(actual.stderr.includes(stderrPrefix), false);
    assert.equal(actual.stdout.endsWith(stdoutTail), true);
    assert.equal(actual.stderr.endsWith(stderrTail), true);
    return true;
  });

  fakeChild.stdout.emit('data', stdoutPrefix + 'x'.repeat(4100) + stdoutTail);
  fakeChild.stderr.emit('data', stderrPrefix + 'y'.repeat(4100) + stderrTail);
  fakeChild.emit('exit', 1, null);
  fakeChild.emit('close', 1, null);

  await rejection;
});

test('stopLaravel terminates the child process', async () => {
  const signals = [];
  const child = new EventEmitter();
  child.kill = (signal) => {
    signals.push(signal);
    setImmediate(() => child.emit('exit', 0, signal));
    return true;
  };

  await stopLaravel(child, { platform: 'linux', timeoutMs: 100 });

  assert.deepEqual(signals, ['SIGTERM']);
});

test('stopLaravel kills the child process after timeout', async () => {
  const signals = [];
  const child = new EventEmitter();
  child.kill = (signal) => {
    signals.push(signal);
    if (signal === 'SIGKILL') {
      setImmediate(() => child.emit('close', 0, signal));
    }
    return true;
  };

  await stopLaravel(child, { platform: 'linux', timeoutMs: 10 });

  assert.deepEqual(signals, ['SIGTERM', 'SIGKILL']);
});

test('stopLaravel waits for close after forced non-Windows kill', async () => {
  const events = [];
  const child = new EventEmitter();
  child.kill = (signal) => {
    events.push(`kill:${signal}`);
    if (signal === 'SIGKILL') {
      setTimeout(() => {
        events.push('close');
        child.emit('close', 0, signal);
      }, 20);
    }
    return true;
  };

  await stopLaravel(child, { platform: 'linux', timeoutMs: 10 });
  events.push('resolved');

  assert.deepEqual(events, ['kill:SIGTERM', 'kill:SIGKILL', 'close', 'resolved']);
});

test('stopLaravel signals detached non-Windows process groups', async () => {
  const calls = [];
  const child = new EventEmitter();
  child.pid = 4321;
  child.detached = true;
  child.kill = () => {
    throw new Error('stopLaravel should signal the process group');
  };

  await stopLaravel(child, {
    platform: 'linux',
    timeoutMs: 10,
    processKill: (pid, signal) => {
      calls.push({ pid, signal });
      if (signal === 'SIGKILL') {
        setImmediate(() => child.emit('close', null, signal));
      }
      return true;
    }
  });

  assert.deepEqual(calls, [
    { pid: -4321, signal: 'SIGTERM' },
    { pid: -4321, signal: 'SIGKILL' }
  ]);
});

test('stopLaravel does not trust child.killed as process exit', async () => {
  const signals = [];
  const child = new EventEmitter();
  child.killed = true;
  child.kill = (signal) => {
    signals.push(signal);
    setImmediate(() => child.emit('close', 0, signal));
    return true;
  };

  await stopLaravel(child, { platform: 'linux', timeoutMs: 100 });

  assert.deepEqual(signals, ['SIGTERM']);
});

test('stopLaravel resolves without signaling when the child already exited', async () => {
  const child = new EventEmitter();
  child.exitCode = 7;
  child.kill = () => {
    throw new Error('stopLaravel should not signal an exited child');
  };

  await stopLaravel(child, { platform: 'linux', timeoutMs: 10 });
});

test('stopLaravel terminates the Windows process tree with taskkill', async () => {
  const child = new EventEmitter();
  child.pid = 1234;
  child.kill = () => {
    throw new Error('stopLaravel should use taskkill on win32');
  };
  const calls = [];

  await stopLaravel(child, {
    platform: 'win32',
    spawnImpl: (executable, args, options) => {
      calls.push({ executable, args, options });
      const taskkill = new EventEmitter();
      setImmediate(() => taskkill.emit('close', 0));
      return taskkill;
    }
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].executable, 'taskkill');
  assert.deepEqual(calls[0].args, ['/PID', '1234', '/T', '/F']);
  assert.equal(calls[0].options.windowsHide, true);
  assert.equal(calls[0].options.stdio, 'ignore');
});

test('stopLaravel on win32 rejects when taskkill exits nonzero', async () => {
  const child = new EventEmitter();
  child.pid = 1234;

  await assert.rejects(stopLaravel(child, {
    platform: 'win32',
    spawnImpl: () => {
      const taskkill = new EventEmitter();
      setImmediate(() => {
        taskkill.emit('exit', 7);
        taskkill.emit('close', 0);
      });
      return taskkill;
    }
  }), /taskkill exit code 7/);
});

test('stopLaravel on win32 rejects when taskkill emits error', async () => {
  const child = new EventEmitter();
  child.pid = 1234;
  const error = new Error('taskkill unavailable');

  await assert.rejects(stopLaravel(child, {
    platform: 'win32',
    spawnImpl: () => {
      const taskkill = new EventEmitter();
      setImmediate(() => taskkill.emit('error', error));
      return taskkill;
    }
  }), (actual) => {
    assert.equal(actual, error);
    return true;
  });
});
