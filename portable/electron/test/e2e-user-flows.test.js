const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const requiredEnv = ['FIREFLY_E2E_BASE_URL', 'FIREFLY_E2E_EMAIL', 'FIREFLY_E2E_PASSWORD'];
const hasRequiredEnv = requiredEnv.every((name) => process.env[name]);

function findChromePath() {
  const candidates = [
    path.join(process.env.ProgramFiles || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env.ProgramFiles || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')
  ];

  return candidates.find((candidate) => candidate && fs.existsSync(candidate));
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
      });
      response.on('end', () => {
        if ((response.statusCode || 0) >= 400) {
          reject(new Error(`GET ${url} returned HTTP ${response.statusCode}: ${body}`));
          return;
        }
        resolve(JSON.parse(body));
      });
    }).on('error', reject);
  });
}

function pickPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class CdpClient {
  constructor(webSocketUrl) {
    this.nextId = 1;
    this.callbacks = new Map();
    this.eventWaiters = [];
    this.socket = new WebSocket(webSocketUrl);
  }

  async open() {
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });

    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.callbacks.has(message.id)) {
        const { resolve, reject } = this.callbacks.get(message.id);
        this.callbacks.delete(message.id);
        if (message.error) {
          reject(new Error(`${message.error.message}: ${message.error.data || ''}`));
        } else {
          resolve(message.result || {});
        }
        return;
      }

      for (const waiter of [...this.eventWaiters]) {
        if (waiter.method === message.method && (!waiter.sessionId || waiter.sessionId === message.sessionId)) {
          this.eventWaiters.splice(this.eventWaiters.indexOf(waiter), 1);
          waiter.resolve(message.params || {});
        }
      }
    });
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) {
      payload.sessionId = sessionId;
    }

    return new Promise((resolve, reject) => {
      this.callbacks.set(id, { resolve, reject });
      this.socket.send(JSON.stringify(payload));
    });
  }

  waitForEvent(method, sessionId, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const waiter = { method, sessionId, resolve, reject };
      const timeout = setTimeout(() => {
        this.eventWaiters = this.eventWaiters.filter((entry) => entry !== waiter);
        reject(new Error(`Timed out waiting for ${method}`));
      }, timeoutMs);
      waiter.resolve = (value) => {
        clearTimeout(timeout);
        resolve(value);
      };
      this.eventWaiters.push(waiter);
    });
  }

  close() {
    this.socket.close();
  }
}

async function launchChrome() {
  const chromePath = findChromePath();
  assert.ok(chromePath, 'Chrome or Edge must be installed for E2E click tests.');

  const remotePort = await pickPort();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-e2e-'));
  const chrome = childProcess.spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1366,900',
    `--remote-debugging-port=${remotePort}`,
    `--user-data-dir=${profileDir}`,
    'about:blank'
  ], {
    stdio: 'ignore',
    windowsHide: true
  });

  const deadline = Date.now() + 15000;
  let version = null;
  while (Date.now() < deadline) {
    try {
      version = await getJson(`http://127.0.0.1:${remotePort}/json/version`);
      break;
    } catch {
      await wait(250);
    }
  }
  assert.ok(version?.webSocketDebuggerUrl, 'Chrome DevTools endpoint did not become available.');

  const client = new CdpClient(version.webSocketDebuggerUrl);
  await client.open();
  const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
  await client.send('Page.enable', {}, sessionId);
  await client.send('Runtime.enable', {}, sessionId);

  return {
    client,
    sessionId,
    async cleanup() {
      try {
        await client.send('Browser.close');
      } catch {
        client.close();
      }
      await new Promise((resolve) => {
        const timeout = setTimeout(() => {
          if (!chrome.killed) {
            chrome.kill();
          }
          resolve();
        }, 5000);
        chrome.once('exit', () => {
          clearTimeout(timeout);
          resolve();
        });
      });

      for (let attempt = 0; attempt < 10; attempt += 1) {
        try {
          fs.rmSync(profileDir, { recursive: true, force: true });
          return;
        } catch (error) {
          if (attempt === 9) {
            throw error;
          }
          await wait(250);
        }
      }
    }
  };
}

async function evaluate(client, sessionId, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true
  }, sessionId);

  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'Runtime.evaluate failed');
  }

  return result.result?.value;
}

async function waitForExpression(client, sessionId, expression, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastValue = null;
  while (Date.now() < deadline) {
    lastValue = await evaluate(client, sessionId, expression);
    if (lastValue) {
      return lastValue;
    }
    await wait(250);
  }
  throw new Error(`Timed out waiting for expression: ${expression}. Last value: ${JSON.stringify(lastValue)}`);
}

async function navigate(client, sessionId, url) {
  const loaded = client.waitForEvent('Page.loadEventFired', sessionId, 20000).catch(() => null);
  await client.send('Page.navigate', { url }, sessionId);
  await loaded;
  await waitForExpression(client, sessionId, 'document.readyState === "complete"', 20000);
}

async function clickSelector(client, sessionId, selector) {
  const box = await waitForExpression(client, sessionId, `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    element.scrollIntoView({ block: 'center', inline: 'center' });
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const target = document.elementFromPoint(x, y);
    return {
      x,
      y,
      target: target?.tagName || null,
      targetId: target?.id || null,
      targetClass: target?.className || null,
      targetText: target?.textContent?.replace(/\\s+/g, ' ').trim().slice(0, 80) || null
    };
  })()`);

  await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y }, sessionId);
  await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 }, sessionId);
  await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 }, sessionId);
  return box;
}

async function fillSelector(client, sessionId, selector, value) {
  await evaluate(client, sessionId, `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error('Missing field: ${selector}');
    element.focus();
    element.value = ${JSON.stringify(value)};
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
}

async function clickSidebarMenu(client, sessionId, label) {
  const selector = await waitForExpression(client, sessionId, `(() => {
    const expected = ${JSON.stringify(label)}.toLowerCase();

    const v2Links = [...document.querySelectorAll('.sidebar-menu a.nav-link')];
    const v2Index = v2Links.findIndex((link) => {
      const text = link.textContent.replace(/\\s+/g, ' ').trim().toLowerCase();
      return text.includes(expected) && Boolean(link.closest('.nav-item')?.querySelector('.nav-treeview'));
    });
    if (v2Index >= 0) {
      v2Links[v2Index].dataset.e2eMenu = ${JSON.stringify(label)};
      return '.sidebar-menu a.nav-link[data-e2e-menu="${label}"]';
    }

    const legacyLinks = [...document.querySelectorAll('.sidebar-menu li.treeview > a')];
    const legacyIndex = legacyLinks.findIndex((link) => {
      const text = link.textContent.replace(/\\s+/g, ' ').trim().toLowerCase();
      return text.includes(expected) && Boolean(link.closest('li.treeview')?.querySelector('.treeview-menu'));
    });
    if (legacyIndex < 0) return null;
    legacyLinks[legacyIndex].dataset.e2eMenu = ${JSON.stringify(label)};
    return '.sidebar-menu li.treeview > a[data-e2e-menu="${label}"]';
  })()`);

  const clickBox = await clickSelector(client, sessionId, selector);
  try {
    await waitForExpression(client, sessionId, `(() => {
    const link = document.querySelector(${JSON.stringify(selector)});
    const v2Parent = link?.closest('.nav-item');
    if (v2Parent) {
      return Boolean(v2Parent.classList.contains('menu-open'));
    }

    const legacyParent = link?.closest('li.treeview');
    const legacyMenu = legacyParent?.querySelector('.treeview-menu');
    if (!legacyParent || !legacyMenu) {
      return false;
    }

    const menuStyle = getComputedStyle(legacyMenu);
    const isVisible = menuStyle.display !== 'none' && legacyMenu.getBoundingClientRect().height > 0;
    return legacyParent.classList.contains('active') || legacyParent.classList.contains('menu-open') || isVisible;
  })()`);
    await wait(650);
  } catch (error) {
    const state = await evaluate(client, sessionId, `(() => {
      const link = document.querySelector(${JSON.stringify(selector)});
      const parent = link?.closest('.nav-item') || link?.closest('li.treeview');
      const menu = parent?.querySelector('.nav-treeview, .treeview-menu');
      const rect = link?.getBoundingClientRect();
      return {
        label: ${JSON.stringify(label)},
        clickBox: ${JSON.stringify(clickBox)},
        bodyClass: document.body.className,
        href: link?.getAttribute('href') || null,
        parentClass: parent?.className || null,
        menuDisplay: menu ? getComputedStyle(menu).display : null,
        menuHeight: menu ? menu.getBoundingClientRect().height : null,
        linkRect: rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null,
        location: location.href,
        treeReady: Boolean(window.jQuery && window.jQuery('.sidebar-menu').data('lte.tree'))
      };
    })()`);
    error.message = `${error.message}\nSidebar state: ${JSON.stringify(state)}`;
    throw error;
  }
}

async function waitForSidebarReady(client, sessionId) {
  await waitForExpression(client, sessionId, `document.readyState === 'complete'`, 20000);
  await waitForExpression(client, sessionId, `(() => {
    const sidebar = document.querySelector('.sidebar-menu');
    if (!sidebar) {
      return false;
    }

    const legacyTree = sidebar.matches('[data-widget="tree"]');
    if (legacyTree) {
      return Boolean(window.jQuery && window.jQuery(sidebar).data('lte.tree'));
    }

    return Boolean(sidebar.querySelector('.nav-treeview'));
  })()`, 20000);
}

test('normal user can open sidebar menus and log out without a 405 page', { skip: !hasRequiredEnv }, async () => {
  const { client, sessionId, cleanup } = await launchChrome();

  try {
    const baseUrl = process.env.FIREFLY_E2E_BASE_URL.replace(/\/$/, '');
    await navigate(client, sessionId, `${baseUrl}/login`);
    await fillSelector(client, sessionId, 'input[name="email"]', process.env.FIREFLY_E2E_EMAIL);
    await fillSelector(client, sessionId, 'input[name="password"]', process.env.FIREFLY_E2E_PASSWORD);
    await clickSelector(client, sessionId, 'button[type="submit"]');
    await waitForExpression(client, sessionId, `Boolean(document.querySelector('.sidebar-menu'))`, 20000);
    await waitForSidebarReady(client, sessionId);

    for (const label of ['Transactions', 'Automation', 'Accounts', 'Classification', 'Options']) {
      await clickSidebarMenu(client, sessionId, label);
    }

    await clickSelector(client, sessionId, '.logout-link');
    await waitForExpression(client, sessionId, `location.pathname === '/login'`, 20000);
    const bodyText = await evaluate(client, sessionId, 'document.body.innerText');
    assert.doesNotMatch(bodyText, /405 Method Not Allowed/i);
  } finally {
    await cleanup();
  }
});
