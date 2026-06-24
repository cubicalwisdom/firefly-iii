const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const test = require('node:test');

const { getOrigin, installNavigationPolicy, isSameOrigin } = require('../src/navigation-policy');

function createFakeWindow() {
  const webContents = new EventEmitter();
  webContents.setWindowOpenHandler = (handler) => {
    webContents.windowOpenHandler = handler;
  };

  return { webContents };
}

test('getOrigin returns the URL origin or null for invalid URLs', () => {
  assert.equal(getOrigin('http://127.0.0.1:45678/settings'), 'http://127.0.0.1:45678');
  assert.equal(getOrigin('not a url'), null);
});

test('isSameOrigin allows only the selected local Firefly origin', () => {
  const allowedOrigin = 'http://127.0.0.1:45678';

  assert.equal(isSameOrigin('http://127.0.0.1:45678/profile', allowedOrigin), true);
  assert.equal(isSameOrigin('http://127.0.0.1:45679/profile', allowedOrigin), false);
  assert.equal(isSameOrigin('https://example.com', allowedOrigin), false);
});

test('installNavigationPolicy prevents external top-level navigation', () => {
  const win = createFakeWindow();
  const opened = [];
  installNavigationPolicy(win, 'http://127.0.0.1:45678', {
    openExternal: async (url) => opened.push(url)
  });

  let prevented = false;
  win.webContents.emit('will-navigate', {
    preventDefault: () => {
      prevented = true;
    }
  }, 'https://example.com');

  assert.equal(prevented, true);
  assert.deepEqual(opened, ['https://example.com']);
});

test('installNavigationPolicy allows same-origin top-level navigation', () => {
  const win = createFakeWindow();
  installNavigationPolicy(win, 'http://127.0.0.1:45678', {
    openExternal: async () => {
      throw new Error('external open should not run');
    }
  });

  let prevented = false;
  win.webContents.emit('will-navigate', {
    preventDefault: () => {
      prevented = true;
    }
  }, 'http://127.0.0.1:45678/accounts');

  assert.equal(prevented, false);
});

test('installNavigationPolicy prevents external server-side redirects', () => {
  const win = createFakeWindow();
  const opened = [];
  installNavigationPolicy(win, 'http://127.0.0.1:45678', {
    openExternal: async (url) => opened.push(url)
  });

  let prevented = false;
  win.webContents.emit('will-redirect', {
    preventDefault: () => {
      prevented = true;
    }
  }, 'https://example.com/redirected');

  assert.equal(prevented, true);
  assert.deepEqual(opened, ['https://example.com/redirected']);
});

test('installNavigationPolicy denies new windows', async () => {
  const win = createFakeWindow();
  const opened = [];
  installNavigationPolicy(win, 'http://127.0.0.1:45678', {
    openExternal: async (url) => opened.push(url)
  });

  assert.deepEqual(win.webContents.windowOpenHandler({ url: 'http://127.0.0.1:45678/reports' }), { action: 'deny' });
  assert.deepEqual(win.webContents.windowOpenHandler({ url: 'https://example.com' }), { action: 'deny' });

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(opened, ['https://example.com']);
});
