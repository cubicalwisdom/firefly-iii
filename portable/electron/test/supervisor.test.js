const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const http = require('node:http');
const net = require('node:net');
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

test('waitForHttp times out for an unused localhost port', async () => {
  const port = await findUnusedPort();

  const result = await waitForHttp(`http://127.0.0.1:${port}/`, { timeoutMs: 50, intervalMs: 10 });

  assert.equal(result.ok, false);
  assert.match(result.message, /Timed out/);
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
    recorded.windowsHide = options.windowsHide;
    return fakeChild;
  });

  assert.equal(child, fakeChild);
  assert.equal(recorded.executable, 'C:\\php\\php.exe');
  assert.deepEqual(recorded.args, createLaravelArgs(45123));
  assert.equal(recorded.cwd, 'C:\\repo');
  assert.equal(recorded.env, env);
  assert.equal(recorded.windowsHide, true);
});

test('stopLaravel terminates the child process', async () => {
  const signals = [];
  const child = new EventEmitter();
  child.kill = (signal) => {
    signals.push(signal);
    setImmediate(() => child.emit('exit', 0, signal));
    return true;
  };

  await stopLaravel(child, { timeoutMs: 100 });

  assert.deepEqual(signals, ['SIGTERM']);
});

test('stopLaravel kills the child process after timeout', async () => {
  const signals = [];
  const child = new EventEmitter();
  child.kill = (signal) => {
    signals.push(signal);
    return true;
  };

  await stopLaravel(child, { timeoutMs: 10 });

  assert.deepEqual(signals, ['SIGTERM', 'SIGKILL']);
});
