const net = require('node:net');

function isPortFree(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const server = net.createServer();

    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

function reserveEphemeralPort(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = net.createServer();

    server.once('error', reject);
    server.once('listening', () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
    server.listen(0, host);
  });
}

async function pickPort(options = {}) {
  const host = options.host || '127.0.0.1';
  const preferredPort = Number(options.preferredPort || process.env.FIREFLY_PORTABLE_PORT || 0);

  if (preferredPort > 0 && await isPortFree(preferredPort, host)) {
    return preferredPort;
  }

  return reserveEphemeralPort(host);
}

module.exports = { isPortFree, pickPort };
