const assert = require('node:assert/strict');
const net = require('node:net');
const test = require('node:test');

const { isPortFree, pickPort } = require('../src/ports');

test('pickPort returns the preferred port when it is free', async () => {
  const port = await pickPort({ preferredPort: 45871, host: '127.0.0.1' });
  assert.equal(port, 45871);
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
