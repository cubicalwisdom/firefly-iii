const assert = require('node:assert/strict');
const net = require('node:net');
const test = require('node:test');

const { isPortFree, pickPort } = require('../src/ports');

async function findFreePort(host = '127.0.0.1') {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, host, resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test('pickPort returns the preferred port when it is free', async () => {
  const preferredPort = await findFreePort();
  const port = await pickPort({ preferredPort, host: '127.0.0.1' });
  assert.equal(port, preferredPort);
});

test('pickPort skips an occupied preferred port', async () => {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const occupiedPort = server.address().port;

  try {
    const picked = await pickPort({ preferredPort: occupiedPort, host: '127.0.0.1' });
    assert.notEqual(picked, occupiedPort);
    assert.equal(await isPortFree(picked, '127.0.0.1'), true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
