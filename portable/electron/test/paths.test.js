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
