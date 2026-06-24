const assert = require('node:assert/strict');
const test = require('node:test');

const { createHealthCheckError, createPhaseError } = require('../src/boot-diagnostics');

test('createPhaseError attaches diagnostics without overwriting existing fields', () => {
  const error = createPhaseError('runtime', 'No PHP runtime found.', {
    phpPath: null,
    dataRoot: 'C:\\portable-data'
  });

  assert.equal(error.message, 'No PHP runtime found.');
  assert.equal(error.phase, 'runtime');
  assert.equal(error.phpPath, null);
  assert.equal(error.dataRoot, 'C:\\portable-data');
});

test('createHealthCheckError includes Laravel output tails for failed health checks', () => {
  const error = createHealthCheckError({
    health: {
      ok: false,
      message: 'HTTP 500 while waiting for Firefly III.',
      statusCode: 500
    },
    appUrl: 'http://127.0.0.1:45123',
    phpPath: 'C:\\php\\php.exe',
    dataRoot: 'C:\\portable-data',
    laravelProcess: {
      stdoutTail: 'Laravel stdout details',
      stderrTail: 'Laravel stderr details'
    }
  });

  assert.equal(error.phase, 'health-check');
  assert.equal(error.message, 'HTTP 500 while waiting for Firefly III.');
  assert.equal(error.statusCode, 500);
  assert.equal(error.stdout, 'Laravel stdout details');
  assert.equal(error.stderr, 'Laravel stderr details');
});

test('createHealthCheckError uses a default timeout message with Laravel output tails', () => {
  const error = createHealthCheckError({
    health: { ok: false },
    appUrl: 'http://127.0.0.1:45123',
    phpPath: 'C:\\php\\php.exe',
    dataRoot: 'C:\\portable-data',
    laravelProcess: {
      stdoutTail: 'startup route dump',
      stderrTail: 'framework warning'
    }
  });

  assert.match(error.message, /Firefly III did not become available at http:\/\/127\.0\.0\.1:45123/);
  assert.equal(error.stdout, 'startup route dump');
  assert.equal(error.stderr, 'framework warning');
});
