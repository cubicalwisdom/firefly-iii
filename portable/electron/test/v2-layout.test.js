const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..', '..', '..');

test('v2 layout loads shared boot and interaction scripts on every page', () => {
  const scripts = fs.readFileSync(
    path.join(repoRoot, 'resources', 'views', 'v2', 'partials', 'layout', 'scripts.blade.php'),
    'utf8'
  );
  const viteConfig = fs.readFileSync(path.join(repoRoot, 'resources', 'assets', 'v2', 'vite.config.js'), 'utf8');

  assert.match(scripts, /src\/boot\/bootstrap\.js/);
  assert.match(scripts, /src\/layout\/interactions\.js/);
  assert.match(scripts, /@yield\('scripts'\)/);
  assert.match(viteConfig, /src\/boot\/bootstrap\.js/);
  assert.match(viteConfig, /src\/layout\/interactions\.js/);
});

test('v2 layout has a POST logout form for logout links', () => {
  const layout = fs.readFileSync(path.join(repoRoot, 'resources', 'views', 'v2', 'layout', 'v2.blade.php'), 'utf8');

  assert.match(layout, /<form[^>]+id="logout-form"[^>]+method="POST"/);
  assert.match(layout, /action="\{\{\s*route\('logout'\)\s*\}\}"/);
  assert.match(layout, /@csrf/);
});

test('v2 logout handler submits the POST form instead of following the GET link', async () => {
  const { installLogoutFormHandler } = await import(
    pathToFileURL(
      path.join(repoRoot, 'resources', 'assets', 'v2', 'src', 'layout', 'interactions.js')
    ).href
  );
  let prevented = false;
  let submitted = false;
  let registeredHandler = null;

  const logoutLink = {
    addEventListener(eventName, handler) {
      assert.equal(eventName, 'click');
      registeredHandler = handler;
    }
  };
  const logoutForm = {
    submit() {
      submitted = true;
    }
  };
  const fakeDocument = {
    querySelectorAll(selector) {
      assert.equal(selector, '.logout-link');
      return [logoutLink];
    },
    getElementById(id) {
      assert.equal(id, 'logout-form');
      return logoutForm;
    }
  };

  installLogoutFormHandler(fakeDocument);

  assert.equal(typeof registeredHandler, 'function');
  registeredHandler({
    preventDefault() {
      prevented = true;
    }
  });

  assert.equal(prevented, true);
  assert.equal(submitted, true);
});
