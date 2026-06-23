# Portable Firefly III MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first Electron-based portable Windows MVP that supervises Firefly III as a local Laravel server with SQLite-oriented portable data.

**Architecture:** Keep Firefly III core intact and add an isolated `portable/electron` npm workspace. Electron owns process supervision, path resolution, first-run setup, health checks, and the desktop window while Laravel continues serving the existing app over `127.0.0.1`.

**Tech Stack:** Node.js CommonJS modules, Electron, Node built-in test runner, Laravel Artisan commands, SQLite configuration, PowerShell helper scripts.

---

## File Structure

- Modify: `package.json`
  - Add `portable/electron` to npm workspaces.
  - Add root scripts that delegate to the portable workspace.
- Modify: `.gitignore`
  - Ignore generated portable data and bundled runtime artifacts.
- Create: `portable/electron/package.json`
  - Owns Electron dependencies, scripts, and wrapper tests.
- Create: `portable/electron/src/paths.js`
  - Resolves repo root, portable data root, Electron source root, and runtime paths.
- Create: `portable/electron/src/ports.js`
  - Picks and checks localhost ports.
- Create: `portable/electron/src/runtime.js`
  - Resolves PHP runtime from `FIREFLY_PORTABLE_PHP` or bundled `portable/runtime/php/php.exe`.
- Create: `portable/electron/src/command.js`
  - Runs setup commands and captures useful output.
- Create: `portable/electron/src/first-run.js`
  - Creates portable data directories, `.env`, SQLite file, and runs required Artisan setup commands.
- Create: `portable/electron/src/supervisor.js`
  - Starts/stops Laravel and health-checks the local URL.
- Create: `portable/electron/src/main.js`
  - Electron app lifecycle and BrowserWindow/error handling.
- Create: `portable/electron/src/preload.js`
  - Minimal preload file with no Node exposure to Firefly pages.
- Create: `portable/electron/src/error-page.js`
  - Generates a local startup failure page.
- Create: `portable/electron/test/*.test.js`
  - Focused Node tests for path, port, runtime, command, first-run, and error-page behavior.
- Create: `portable/templates/env.portable.example`
  - Template for generated portable `.env`.
- Create: `portable/scripts/start-dev.ps1`
  - Developer entry point for the Electron wrapper.
- Create: `portable/scripts/verify-portable.ps1`
  - Runs portable wrapper tests.
- Create: `portable-data/.gitkeep`
  - Keeps the data directory discoverable without tracking generated data.
- Create: `docs/portable/README.md`
  - Documents local dev usage, PHP constraint, URL/API behavior, and data paths.

## Task 1: Workspace And Ignore Rules

**Files:**
- Modify: `package.json`
- Modify: `.gitignore`
- Create: `portable/electron/package.json`
- Create: `portable-data/.gitkeep`

- [ ] **Step 1: Update root npm workspace configuration**

In `package.json`, add `portable/electron` to `workspaces` and add root scripts:

```json
{
    "scripts": {
        "postinstall": "patch-package --error-on-fail",
        "portable:dev": "npm --workspace portable/electron run dev",
        "portable:test": "npm --workspace portable/electron test"
    },
    "workspaces": [
        "resources/assets/v1",
        "resources/assets/v2",
        "portable/electron"
    ],
    "devDependencies": {
        "postcss": "^8.5.14"
    },
    "dependencies": {
        "patch-package": "^8.0.1"
    }
}
```

- [ ] **Step 2: Add portable ignore rules**

Append this block to `.gitignore`:

```gitignore

# portable Firefly III generated runtime data
/portable-data/*
!/portable-data/.gitkeep
/portable/runtime/
/portable/electron/node_modules/
/portable/electron/npm-debug.log
```

- [ ] **Step 3: Create Electron package manifest**

Create `portable/electron/package.json`:

```json
{
  "name": "@firefly-iii/portable-electron",
  "private": true,
  "version": "0.1.0",
  "description": "Electron shell for portable Firefly III.",
  "main": "src/main.js",
  "type": "commonjs",
  "scripts": {
    "dev": "electron .",
    "test": "node --test test/*.test.js"
  },
  "devDependencies": {
    "electron": "^39.2.6"
  }
}
```

- [ ] **Step 4: Keep portable data directory without generated data**

Create `portable-data/.gitkeep` as an empty file.

- [ ] **Step 5: Verify workspace metadata**

Run:

```powershell
npm install --package-lock-only
npm --workspace portable/electron run test
```

Expected:

- `package-lock.json` updates with the new workspace and Electron dependency metadata.
- The test command initially reports no tests or fails because no tests exist yet. If it fails with missing scripts or workspace resolution errors, fix the workspace setup before continuing.

- [ ] **Step 6: Commit workspace setup**

```powershell
git add package.json package-lock.json .gitignore portable/electron/package.json portable-data/.gitkeep
git commit -m "Add portable Electron workspace" -m "Assisted-by: GPT-5 via Codex"
```

## Task 2: Path Resolution

**Files:**
- Create: `portable/electron/src/paths.js`
- Create: `portable/electron/test/paths.test.js`

- [ ] **Step 1: Write failing path tests**

Create `portable/electron/test/paths.test.js`:

```js
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { createPaths } = require('../src/paths');

test('createPaths resolves default paths from the Electron directory', () => {
  const electronRoot = path.resolve(__dirname, '..');
  const paths = createPaths({ electronRoot });

  assert.equal(paths.electronRoot, electronRoot);
  assert.equal(paths.repoRoot, path.resolve(electronRoot, '..', '..'));
  assert.equal(paths.portableRoot, path.resolve(paths.repoRoot, 'portable'));
  assert.equal(paths.dataRoot, path.resolve(paths.repoRoot, 'portable-data'));
  assert.equal(paths.envPath, path.resolve(paths.dataRoot, '.env'));
  assert.equal(paths.sqlitePath, path.resolve(paths.dataRoot, 'database', 'firefly.sqlite'));
  assert.equal(paths.phpBundledPath, path.resolve(paths.repoRoot, 'portable', 'runtime', 'php', 'php.exe'));
});

test('createPaths accepts an explicit data root', () => {
  const electronRoot = path.resolve(__dirname, '..');
  const dataRoot = path.resolve(electronRoot, '..', '..', 'custom-data');
  const paths = createPaths({ electronRoot, dataRoot });

  assert.equal(paths.dataRoot, dataRoot);
  assert.equal(paths.envPath, path.resolve(dataRoot, '.env'));
  assert.equal(paths.sqlitePath, path.resolve(dataRoot, 'database', 'firefly.sqlite'));
});
```

- [ ] **Step 2: Run test to verify failure**

Run:

```powershell
npm --workspace portable/electron test -- paths.test.js
```

Expected: FAIL with module-not-found for `../src/paths`.

- [ ] **Step 3: Implement path resolution**

Create `portable/electron/src/paths.js`:

```js
const path = require('node:path');

function createPaths(options = {}) {
  const electronRoot = path.resolve(options.electronRoot || path.resolve(__dirname, '..'));
  const repoRoot = path.resolve(options.repoRoot || path.resolve(electronRoot, '..', '..'));
  const portableRoot = path.resolve(repoRoot, 'portable');
  const dataRoot = path.resolve(options.dataRoot || process.env.FIREFLY_PORTABLE_DATA || path.resolve(repoRoot, 'portable-data'));

  return {
    electronRoot,
    repoRoot,
    portableRoot,
    dataRoot,
    templateEnvPath: path.resolve(portableRoot, 'templates', 'env.portable.example'),
    envPath: path.resolve(dataRoot, '.env'),
    databaseDir: path.resolve(dataRoot, 'database'),
    sqlitePath: path.resolve(dataRoot, 'database', 'firefly.sqlite'),
    logsDir: path.resolve(dataRoot, 'logs'),
    phpBundledPath: path.resolve(portableRoot, 'runtime', 'php', 'php.exe')
  };
}

module.exports = {
  createPaths
};
```

- [ ] **Step 4: Run test to verify pass**

Run:

```powershell
npm --workspace portable/electron test -- paths.test.js
```

Expected: PASS for both path tests.

- [ ] **Step 5: Commit path resolution**

```powershell
git add portable/electron/src/paths.js portable/electron/test/paths.test.js
git commit -m "Add portable path resolution" -m "Assisted-by: GPT-5 via Codex"
```

## Task 3: Port Selection

**Files:**
- Create: `portable/electron/src/ports.js`
- Create: `portable/electron/test/ports.test.js`

- [ ] **Step 1: Write failing port tests**

Create `portable/electron/test/ports.test.js`:

```js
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
```

- [ ] **Step 2: Run test to verify failure**

Run:

```powershell
npm --workspace portable/electron test -- ports.test.js
```

Expected: FAIL with module-not-found for `../src/ports`.

- [ ] **Step 3: Implement port utilities**

Create `portable/electron/src/ports.js`:

```js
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

module.exports = {
  isPortFree,
  pickPort
};
```

- [ ] **Step 4: Run test to verify pass**

Run:

```powershell
npm --workspace portable/electron test -- ports.test.js
```

Expected: PASS for both port tests.

- [ ] **Step 5: Commit port selection**

```powershell
git add portable/electron/src/ports.js portable/electron/test/ports.test.js
git commit -m "Add portable port selection" -m "Assisted-by: GPT-5 via Codex"
```

## Task 4: PHP Runtime Resolution

**Files:**
- Create: `portable/electron/src/runtime.js`
- Create: `portable/electron/test/runtime.test.js`

- [ ] **Step 1: Write failing runtime tests**

Create `portable/electron/test/runtime.test.js`:

```js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { resolvePhpRuntime } = require('../src/runtime');

test('resolvePhpRuntime uses FIREFLY_PORTABLE_PHP when it exists', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-php-'));
  const phpPath = path.join(tmp, 'php.exe');
  fs.writeFileSync(phpPath, '');

  const result = resolvePhpRuntime({
    env: { FIREFLY_PORTABLE_PHP: phpPath },
    paths: { phpBundledPath: path.join(tmp, 'missing-php.exe') }
  });

  assert.equal(result.phpPath, phpPath);
  assert.equal(result.source, 'env');
});

test('resolvePhpRuntime uses bundled php when env php is not set', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-bundled-'));
  const phpPath = path.join(tmp, 'php.exe');
  fs.writeFileSync(phpPath, '');

  const result = resolvePhpRuntime({
    env: {},
    paths: { phpBundledPath: phpPath }
  });

  assert.equal(result.phpPath, phpPath);
  assert.equal(result.source, 'bundled');
});

test('resolvePhpRuntime returns a diagnostic when no php exists', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-missing-'));
  const result = resolvePhpRuntime({
    env: {},
    paths: { phpBundledPath: path.join(tmp, 'php.exe') }
  });

  assert.equal(result.phpPath, null);
  assert.equal(result.source, 'missing');
  assert.match(result.message, /No PHP runtime found/);
});
```

- [ ] **Step 2: Run test to verify failure**

Run:

```powershell
npm --workspace portable/electron test -- runtime.test.js
```

Expected: FAIL with module-not-found for `../src/runtime`.

- [ ] **Step 3: Implement runtime resolution**

Create `portable/electron/src/runtime.js`:

```js
const fs = require('node:fs');

function existingFile(value) {
  return Boolean(value && fs.existsSync(value) && fs.statSync(value).isFile());
}

function resolvePhpRuntime(options = {}) {
  const env = options.env || process.env;
  const paths = options.paths;

  if (existingFile(env.FIREFLY_PORTABLE_PHP)) {
    return {
      phpPath: env.FIREFLY_PORTABLE_PHP,
      source: 'env',
      message: null
    };
  }

  if (paths && existingFile(paths.phpBundledPath)) {
    return {
      phpPath: paths.phpBundledPath,
      source: 'bundled',
      message: null
    };
  }

  return {
    phpPath: null,
    source: 'missing',
    message: 'No PHP runtime found. Set FIREFLY_PORTABLE_PHP or place php.exe at portable/runtime/php/php.exe.'
  };
}

module.exports = {
  resolvePhpRuntime
};
```

- [ ] **Step 4: Run test to verify pass**

Run:

```powershell
npm --workspace portable/electron test -- runtime.test.js
```

Expected: PASS for all runtime tests.

- [ ] **Step 5: Commit runtime resolution**

```powershell
git add portable/electron/src/runtime.js portable/electron/test/runtime.test.js
git commit -m "Add portable PHP runtime resolution" -m "Assisted-by: GPT-5 via Codex"
```

## Task 5: First-Run Setup

**Files:**
- Create: `portable/electron/src/command.js`
- Create: `portable/electron/src/first-run.js`
- Create: `portable/electron/test/first-run.test.js`
- Create: `portable/templates/env.portable.example`

- [ ] **Step 1: Write failing first-run tests**

Create `portable/electron/test/first-run.test.js`:

```js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { preparePortableData, renderEnvTemplate } = require('../src/first-run');

test('renderEnvTemplate replaces portable tokens', () => {
  const rendered = renderEnvTemplate('APP_URL={{APP_URL}}\nDB_DATABASE={{SQLITE_PATH}}\nAPP_KEY=\n', {
    appUrl: 'http://127.0.0.1:45000',
    sqlitePath: 'C:/portable/firefly.sqlite'
  });

  assert.match(rendered, /APP_URL=http:\/\/127\.0\.0\.1:45000/);
  assert.match(rendered, /DB_DATABASE=C:\/portable\/firefly\.sqlite/);
});

test('preparePortableData creates directories, sqlite file, and env file', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-data-'));
  const templateEnvPath = path.join(tmp, 'env.portable.example');
  const envPath = path.join(tmp, '.env');
  const sqlitePath = path.join(tmp, 'database', 'firefly.sqlite');
  fs.writeFileSync(templateEnvPath, 'APP_URL={{APP_URL}}\nDB_DATABASE={{SQLITE_PATH}}\n');

  const commands = [];
  await preparePortableData({
    paths: {
      dataRoot: tmp,
      databaseDir: path.join(tmp, 'database'),
      logsDir: path.join(tmp, 'logs'),
      envPath,
      sqlitePath,
      templateEnvPath,
      repoRoot: tmp
    },
    phpPath: 'C:/php/php.exe',
    port: 45678,
    runCommand: async (command) => {
      commands.push(command);
      return { exitCode: 0, stdout: '', stderr: '' };
    }
  });

  assert.equal(fs.existsSync(path.join(tmp, 'database')), true);
  assert.equal(fs.existsSync(path.join(tmp, 'logs')), true);
  assert.equal(fs.existsSync(sqlitePath), true);
  assert.match(fs.readFileSync(envPath, 'utf8'), /APP_URL=http:\/\/127\.0\.0\.1:45678/);
  assert.deepEqual(commands.map((command) => command.args.join(' ')), [
    'artisan key:generate --force',
    'artisan migrate --seed --force --no-interaction',
    'artisan firefly-iii:upgrade-database',
    'artisan firefly-iii:laravel-passport-keys'
  ]);
});
```

- [ ] **Step 2: Run test to verify failure**

Run:

```powershell
npm --workspace portable/electron test -- first-run.test.js
```

Expected: FAIL with module-not-found for `../src/first-run`.

- [ ] **Step 3: Add portable env template**

Create `portable/templates/env.portable.example`:

```env
APP_ENV=production
APP_DEBUG=false
APP_KEY=
APP_URL={{APP_URL}}

DB_CONNECTION=sqlite
DB_DATABASE={{SQLITE_PATH}}

CACHE_DRIVER=file
SESSION_DRIVER=file
QUEUE_CONNECTION=sync
MAIL_MAILER=log

TRUSTED_PROXIES=
```

- [ ] **Step 4: Implement command runner**

Create `portable/electron/src/command.js`:

```js
const { spawn } = require('node:child_process');

function runCommand(command) {
  return new Promise((resolve) => {
    const child = spawn(command.executable, command.args, {
      cwd: command.cwd,
      env: command.env || process.env,
      windowsHide: true
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('close', (exitCode) => {
      resolve({ exitCode, stdout, stderr });
    });
  });
}

function tailText(value, maxLength = 4000) {
  if (!value) {
    return '';
  }
  return value.length > maxLength ? value.slice(value.length - maxLength) : value;
}

module.exports = {
  runCommand,
  tailText
};
```

- [ ] **Step 5: Implement first-run setup**

Create `portable/electron/src/first-run.js`:

```js
const fs = require('node:fs');

const { runCommand: defaultRunCommand, tailText } = require('./command');

function normalizeEnvPath(value) {
  return value.replace(/\\/g, '/');
}

function renderEnvTemplate(template, values) {
  return template
    .replaceAll('{{APP_URL}}', values.appUrl)
    .replaceAll('{{SQLITE_PATH}}', normalizeEnvPath(values.sqlitePath));
}

async function runArtisan(options, args) {
  const result = await options.runCommand({
    executable: options.phpPath,
    args: ['artisan', ...args],
    cwd: options.paths.repoRoot,
    env: {
      ...process.env,
      APP_ENV: 'production'
    }
  });

  if (result.exitCode !== 0) {
    const error = new Error(`Artisan command failed: artisan ${args.join(' ')}`);
    error.phase = 'first-run';
    error.exitCode = result.exitCode;
    error.stdout = tailText(result.stdout);
    error.stderr = tailText(result.stderr);
    throw error;
  }
}

async function preparePortableData(options) {
  const paths = options.paths;
  const appUrl = `http://127.0.0.1:${options.port}`;
  const runCommand = options.runCommand || defaultRunCommand;

  fs.mkdirSync(paths.dataRoot, { recursive: true });
  fs.mkdirSync(paths.databaseDir, { recursive: true });
  fs.mkdirSync(paths.logsDir, { recursive: true });

  if (!fs.existsSync(paths.sqlitePath)) {
    fs.closeSync(fs.openSync(paths.sqlitePath, 'a'));
  }

  if (!fs.existsSync(paths.envPath)) {
    const template = fs.readFileSync(paths.templateEnvPath, 'utf8');
    const rendered = renderEnvTemplate(template, {
      appUrl,
      sqlitePath: paths.sqlitePath
    });
    fs.writeFileSync(paths.envPath, rendered);
  }

  const commandOptions = {
    paths,
    phpPath: options.phpPath,
    runCommand
  };

  await runArtisan(commandOptions, ['key:generate', '--force']);
  await runArtisan(commandOptions, ['migrate', '--seed', '--force', '--no-interaction']);
  await runArtisan(commandOptions, ['firefly-iii:upgrade-database']);
  await runArtisan(commandOptions, ['firefly-iii:laravel-passport-keys']);
}

module.exports = {
  preparePortableData,
  renderEnvTemplate
};
```

- [ ] **Step 6: Run test to verify pass**

Run:

```powershell
npm --workspace portable/electron test -- first-run.test.js
```

Expected: PASS for both first-run tests.

- [ ] **Step 7: Commit first-run setup**

```powershell
git add portable/electron/src/command.js portable/electron/src/first-run.js portable/electron/test/first-run.test.js portable/templates/env.portable.example
git commit -m "Add portable first-run setup" -m "Assisted-by: GPT-5 via Codex"
```

## Task 6: Laravel Supervisor

**Files:**
- Create: `portable/electron/src/supervisor.js`
- Create: `portable/electron/test/supervisor.test.js`

- [ ] **Step 1: Write failing supervisor tests**

Create `portable/electron/test/supervisor.test.js`:

```js
const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

const { waitForHttp, createLaravelArgs } = require('../src/supervisor');

test('createLaravelArgs builds artisan serve arguments', () => {
  assert.deepEqual(createLaravelArgs(45123), [
    'artisan',
    'serve',
    '--host=127.0.0.1',
    '--port=45123'
  ]);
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
```

- [ ] **Step 2: Run test to verify failure**

Run:

```powershell
npm --workspace portable/electron test -- supervisor.test.js
```

Expected: FAIL with module-not-found for `../src/supervisor`.

- [ ] **Step 3: Implement supervisor**

Create `portable/electron/src/supervisor.js`:

```js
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

function requestOnce(url) {
  return new Promise((resolve) => {
    const request = http.get(url, (response) => {
      response.resume();
      resolve(response.statusCode >= 200 && response.statusCode < 500);
    });

    request.on('error', () => resolve(false));
    request.setTimeout(1000, () => {
      request.destroy();
      resolve(false);
    });
  });
}

async function waitForHttp(url, options = {}) {
  const timeoutMs = options.timeoutMs || 30000;
  const intervalMs = options.intervalMs || 250;
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (await requestOnce(url)) {
      return { ok: true };
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  return { ok: false, message: `Timed out waiting for ${url}` };
}

function startLaravel(options) {
  const child = spawn(options.phpPath, createLaravelArgs(options.port), {
    cwd: options.repoRoot,
    env: options.env || process.env,
    windowsHide: true
  });

  return child;
}

function stopLaravel(child) {
  return new Promise((resolve) => {
    if (!child || child.killed) {
      resolve();
      return;
    }

    const timeout = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
      }
      resolve();
    }, 3000);

    child.once('exit', () => {
      clearTimeout(timeout);
      resolve();
    });

    child.kill();
  });
}

module.exports = {
  createLaravelArgs,
  startLaravel,
  stopLaravel,
  waitForHttp
};
```

- [ ] **Step 4: Run test to verify pass**

Run:

```powershell
npm --workspace portable/electron test -- supervisor.test.js
```

Expected: PASS for both supervisor tests.

- [ ] **Step 5: Commit supervisor**

```powershell
git add portable/electron/src/supervisor.js portable/electron/test/supervisor.test.js
git commit -m "Add Laravel process supervisor" -m "Assisted-by: GPT-5 via Codex"
```

## Task 7: Electron Main Process And Error Page

**Files:**
- Create: `portable/electron/src/main.js`
- Create: `portable/electron/src/preload.js`
- Create: `portable/electron/src/error-page.js`
- Create: `portable/electron/test/error-page.test.js`

- [ ] **Step 1: Write failing error-page test**

Create `portable/electron/test/error-page.test.js`:

```js
const assert = require('node:assert/strict');
const test = require('node:test');

const { renderErrorPage } = require('../src/error-page');

test('renderErrorPage escapes diagnostic text', () => {
  const html = renderErrorPage({
    phase: 'startup',
    message: '<missing php>',
    phpPath: 'C:/php/php.exe',
    dataRoot: 'C:/data',
    stderr: '<bad>'
  });

  assert.match(html, /&lt;missing php&gt;/);
  assert.match(html, /C:\/php\/php\.exe/);
  assert.match(html, /&lt;bad&gt;/);
});
```

- [ ] **Step 2: Run test to verify failure**

Run:

```powershell
npm --workspace portable/electron test -- error-page.test.js
```

Expected: FAIL with module-not-found for `../src/error-page`.

- [ ] **Step 3: Implement error page**

Create `portable/electron/src/error-page.js`:

```js
function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderErrorPage(error) {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Firefly III Portable Startup Error</title>
  <style>
    body { font-family: Segoe UI, Arial, sans-serif; margin: 32px; color: #1f2933; }
    main { max-width: 920px; }
    h1 { font-size: 24px; margin-bottom: 8px; }
    pre { background: #f3f4f6; border: 1px solid #d1d5db; padding: 12px; overflow: auto; }
    dl { display: grid; grid-template-columns: 160px 1fr; gap: 8px 16px; }
    dt { font-weight: 600; }
    dd { margin: 0; }
  </style>
</head>
<body>
  <main>
    <h1>Firefly III could not start</h1>
    <p>The portable wrapper stopped before opening Firefly.</p>
    <dl>
      <dt>Phase</dt><dd>${escapeHtml(error.phase || 'startup')}</dd>
      <dt>Message</dt><dd>${escapeHtml(error.message)}</dd>
      <dt>PHP path</dt><dd>${escapeHtml(error.phpPath || 'not resolved')}</dd>
      <dt>Data path</dt><dd>${escapeHtml(error.dataRoot || 'not resolved')}</dd>
      <dt>Exit code</dt><dd>${escapeHtml(error.exitCode ?? 'not available')}</dd>
    </dl>
    <h2>Output</h2>
    <pre>${escapeHtml(error.stderr || error.stdout || 'No command output was captured.')}</pre>
  </main>
</body>
</html>`;
}

module.exports = {
  renderErrorPage
};
```

- [ ] **Step 4: Implement preload**

Create `portable/electron/src/preload.js`:

```js
// Keep the renderer isolated. Firefly pages do not need Node access.
```

- [ ] **Step 5: Implement Electron main process**

Create `portable/electron/src/main.js`:

```js
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { app, BrowserWindow } = require('electron');

const { preparePortableData } = require('./first-run');
const { renderErrorPage } = require('./error-page');
const { pickPort } = require('./ports');
const { createPaths } = require('./paths');
const { resolvePhpRuntime } = require('./runtime');
const { startLaravel, stopLaravel, waitForHttp } = require('./supervisor');

let mainWindow = null;
let laravelProcess = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 900,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  return mainWindow;
}

async function showError(window, error, paths, runtime) {
  const html = renderErrorPage({
    ...error,
    phpPath: runtime && runtime.phpPath,
    dataRoot: paths && paths.dataRoot
  });
  const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  await window.loadURL(dataUrl);
  window.show();
}

async function boot() {
  const window = createWindow();
  const paths = createPaths();
  const runtime = resolvePhpRuntime({ paths });

  if (!runtime.phpPath) {
    await showError(window, { phase: 'runtime', message: runtime.message }, paths, runtime);
    return;
  }

  try {
    const port = await pickPort({ preferredPort: process.env.FIREFLY_PORTABLE_PORT });
    await preparePortableData({ paths, phpPath: runtime.phpPath, port });

    laravelProcess = startLaravel({
      phpPath: runtime.phpPath,
      port,
      repoRoot: paths.repoRoot,
      env: {
        ...process.env,
        APP_ENV: 'production'
      }
    });

    const appUrl = `http://127.0.0.1:${port}/`;
    const health = await waitForHttp(appUrl, { timeoutMs: 30000, intervalMs: 250 });

    if (!health.ok) {
      throw Object.assign(new Error(health.message), { phase: 'health-check' });
    }

    await window.loadURL(appUrl);
    window.show();
  } catch (error) {
    await showError(window, error, paths, runtime);
  }
}

app.whenReady().then(boot);

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', async (event) => {
  if (laravelProcess) {
    event.preventDefault();
    const child = laravelProcess;
    laravelProcess = null;
    await stopLaravel(child);
    app.quit();
  }
});
```

- [ ] **Step 6: Run error-page test**

Run:

```powershell
npm --workspace portable/electron test -- error-page.test.js
```

Expected: PASS for the error page test.

- [ ] **Step 7: Run all portable tests**

Run:

```powershell
npm --workspace portable/electron test
```

Expected: PASS for all portable wrapper tests.

- [ ] **Step 8: Commit Electron main process**

```powershell
git add portable/electron/src/main.js portable/electron/src/preload.js portable/electron/src/error-page.js portable/electron/test/error-page.test.js
git commit -m "Add Electron startup shell" -m "Assisted-by: GPT-5 via Codex"
```

## Task 8: Developer Scripts And Docs

**Files:**
- Create: `portable/scripts/start-dev.ps1`
- Create: `portable/scripts/verify-portable.ps1`
- Create: `docs/portable/README.md`

- [ ] **Step 1: Create development start script**

Create `portable/scripts/start-dev.ps1`:

```powershell
$ErrorActionPreference = 'Stop'

$repoRoot = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')
Set-Location -LiteralPath $repoRoot

if (-not $env:FIREFLY_PORTABLE_PHP) {
    Write-Host 'FIREFLY_PORTABLE_PHP is not set. The wrapper will look for portable\runtime\php\php.exe.'
}

npm --workspace portable/electron run dev
```

- [ ] **Step 2: Create verification script**

Create `portable/scripts/verify-portable.ps1`:

```powershell
$ErrorActionPreference = 'Stop'

$repoRoot = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')
Set-Location -LiteralPath $repoRoot

npm --workspace portable/electron test
```

- [ ] **Step 3: Create portable README**

Create `docs/portable/README.md`:

```markdown
# Portable Firefly III

This branch adds an Electron shell that starts the existing Firefly III Laravel app on `127.0.0.1` and loads it in a desktop window.

## Current MVP Scope

- Electron desktop shell.
- Local Laravel process supervision.
- SQLite-oriented portable data directory.
- Local URL and REST API access on the selected localhost port.
- Startup diagnostics when PHP or Laravel setup fails.

## Runtime Requirement

The current Firefly III checkout requires PHP `>=8.5`. For development, set:

```powershell
$env:FIREFLY_PORTABLE_PHP = 'C:\path\to\php.exe'
```

The final portable runtime target is:

```text
portable/runtime/php/php.exe
```

## Run Tests

```powershell
.\portable\scripts\verify-portable.ps1
```

## Start The Wrapper

```powershell
.\portable\scripts\start-dev.ps1
```

## Data Location

Generated portable data lives under:

```text
portable-data/
```

This includes the generated `.env`, SQLite database, and wrapper logs. Generated data is ignored by git.

## URL And API

The wrapper binds Firefly to `127.0.0.1`. The Electron window, a normal browser, and local applications can use the same base URL. LAN access is not enabled by default.
```

- [ ] **Step 4: Run verification script**

Run:

```powershell
.\portable\scripts\verify-portable.ps1
```

Expected: PASS for all portable wrapper tests.

- [ ] **Step 5: Commit scripts and docs**

```powershell
git add portable/scripts/start-dev.ps1 portable/scripts/verify-portable.ps1 docs/portable/README.md
git commit -m "Document portable development workflow" -m "Assisted-by: GPT-5 via Codex"
```

## Task 9: Manual MVP Smoke Check

**Files:**
- No source changes expected unless smoke check exposes a defect.

- [ ] **Step 1: Verify clean branch state**

Run:

```powershell
git status --short --branch
```

Expected: clean working tree on `portable-firefly-iii`.

- [ ] **Step 2: Install portable workspace dependencies**

Run:

```powershell
npm install
```

Expected: dependencies installed without workspace errors.

- [ ] **Step 3: Run portable tests**

Run:

```powershell
npm run portable:test
```

Expected: all Node tests pass.

- [ ] **Step 4: Start without PHP to verify diagnostic path**

Run with no `FIREFLY_PORTABLE_PHP` and no bundled runtime:

```powershell
Remove-Item Env:\FIREFLY_PORTABLE_PHP -ErrorAction SilentlyContinue
npm run portable:dev
```

Expected: Electron opens a startup error page that says no PHP runtime was found.

- [ ] **Step 5: Start with PHP when available**

When a compatible PHP `>=8.5` binary is available:

```powershell
$env:FIREFLY_PORTABLE_PHP = 'C:\path\to\php.exe'
npm run portable:dev
```

Expected:

- first-run setup creates `portable-data/.env`.
- first-run setup creates `portable-data/database/firefly.sqlite`.
- Laravel responds at `http://127.0.0.1:<port>/`.
- Electron loads Firefly.
- closing Electron stops the Laravel child process.

- [ ] **Step 6: Commit any smoke-fix changes**

If the smoke check requires source fixes:

```powershell
git add <changed-files>
git commit -m "Fix portable MVP smoke issues" -m "Assisted-by: GPT-5 via Codex"
```

If no fixes are required, do not create an empty commit.

## Self-Review Notes

- Spec coverage: Tasks cover workspace isolation, runtime detection, SQLite data setup, Electron supervision, health checks, local URL/API behavior, shutdown, scripts, and docs.
- Deferred by design: bundled PHP download/build, tray menu, backup UI, settings UI, LAN mode, and packaged distribution.
- Known blocker: full Laravel startup requires PHP `>=8.5` and Composer-built vendor files. The MVP still provides tests and a clear diagnostic path when PHP is absent.
