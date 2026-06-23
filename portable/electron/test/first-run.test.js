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
