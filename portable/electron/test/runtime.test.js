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
