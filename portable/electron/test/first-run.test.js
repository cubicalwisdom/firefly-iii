const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { runCommand } = require('../src/command');
const { buildPortableEnv, preparePortableData, renderEnvTemplate } = require('../src/first-run');

test('renderEnvTemplate replaces portable tokens and preserves quoted sqlite path', () => {
  const rendered = renderEnvTemplate('APP_URL={{APP_URL}}\nDB_DATABASE="{{SQLITE_PATH}}"\nAPP_KEY=\n', {
    appUrl: 'http://127.0.0.1:45000',
    sqlitePath: 'C:\\portable data\\firefly.sqlite'
  });

  assert.match(rendered, /APP_URL=http:\/\/127\.0\.0\.1:45000/);
  assert.match(rendered, /DB_DATABASE="C:\/portable data\/firefly\.sqlite"/);
});

test('preparePortableData creates portable env and runs artisan with sqlite env', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-data-'));
  const templateEnvPath = path.join(tmp, 'env.portable.example');
  const envPath = path.join(tmp, '.env');
  const sqlitePath = path.join(tmp, 'database', 'firefly.sqlite');
  fs.writeFileSync(templateEnvPath, 'APP_KEY=\nAPP_URL={{APP_URL}}\nDB_DATABASE="{{SQLITE_PATH}}"\n');

  const commands = [];
  const options = {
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
  };

  await preparePortableData(options);
  const firstEnv = fs.readFileSync(envPath, 'utf8');
  const appKey = firstEnv.match(/^APP_KEY=(.+)$/m)?.[1];

  assert.equal(fs.existsSync(path.join(tmp, 'database')), true);
  assert.equal(fs.existsSync(path.join(tmp, 'logs')), true);
  assert.equal(fs.existsSync(sqlitePath), true);
  assert.match(firstEnv, /APP_KEY=base64:[A-Za-z0-9+/]{43}=/);
  assert.match(appKey, /^base64:[A-Za-z0-9+/]{43}=$/);
  assert.match(firstEnv, /APP_URL=http:\/\/127\.0\.0\.1:45678/);
  assert.match(firstEnv, new RegExp(`DB_DATABASE="${sqlitePath.replace(/\\/g, '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
  assert.deepEqual(commands.map((command) => command.args.join(' ')), [
    'artisan migrate --seed --force --no-interaction',
    'artisan firefly-iii:upgrade-database',
    'artisan firefly-iii:laravel-passport-keys'
  ]);
  for (const command of commands) {
    assert.equal(command.env.DB_CONNECTION, 'sqlite');
    assert.equal(command.env.DB_DATABASE, sqlitePath);
    assert.equal(command.env.APP_URL, 'http://127.0.0.1:45678');
    assert.equal(command.env.APP_KEY, appKey);
  }
});

test('buildPortableEnv reads APP_KEY from portable env and includes chosen app url', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-portable-env-'));
  const envPath = path.join(tmp, '.env');
  const sqlitePath = path.join(tmp, 'database', 'firefly.sqlite');
  fs.writeFileSync(envPath, 'APP_KEY=base64:portable-key\r\n');

  const env = buildPortableEnv({
    paths: {
      envPath,
      sqlitePath
    },
    port: 45682
  });

  assert.equal(env.APP_ENV, 'production');
  assert.equal(env.APP_KEY, 'base64:portable-key');
  assert.equal(env.APP_URL, 'http://127.0.0.1:45682');
  assert.equal(env.DB_CONNECTION, 'sqlite');
  assert.equal(env.DB_DATABASE, sqlitePath);
  assert.equal(env.CACHE_DRIVER, 'file');
  assert.equal(env.SESSION_DRIVER, 'file');
  assert.equal(env.QUEUE_CONNECTION, 'sync');
  assert.equal(env.MAIL_MAILER, 'log');
});

test('preparePortableData preserves existing env without regenerating app key', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-existing-env-'));
  const envPath = path.join(tmp, '.env');
  const existingEnv = 'APP_KEY=base64:existing\nDB_DATABASE="existing.sqlite"\n';
  fs.writeFileSync(envPath, existingEnv);

  const commands = [];
  const options = {
    paths: {
      dataRoot: tmp,
      databaseDir: path.join(tmp, 'database'),
      logsDir: path.join(tmp, 'logs'),
      envPath,
      sqlitePath: path.join(tmp, 'database', 'firefly.sqlite'),
      templateEnvPath: path.join(tmp, 'missing-template.example'),
      repoRoot: tmp
    },
    phpPath: 'C:/php/php.exe',
    port: 45679,
    runCommand: async (command) => {
      commands.push(command);
      return { exitCode: 0, stdout: '', stderr: '' };
    }
  };

  await preparePortableData(options);
  await preparePortableData(options);
  assert.equal(fs.readFileSync(envPath, 'utf8'), existingEnv);
  assert.equal(commands.length, 6);
  for (const command of commands) {
    assert.equal(command.env.APP_KEY, 'base64:existing');
  }
});

test('preparePortableData rejects existing env without app key before running artisan', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-missing-app-key-'));
  const envPath = path.join(tmp, '.env');
  fs.writeFileSync(envPath, 'APP_URL=http://127.0.0.1:45681\nDB_DATABASE="existing.sqlite"\n');

  const commands = [];
  await assert.rejects(
    () => preparePortableData({
      paths: {
        dataRoot: tmp,
        databaseDir: path.join(tmp, 'database'),
        logsDir: path.join(tmp, 'logs'),
        envPath,
        sqlitePath: path.join(tmp, 'database', 'firefly.sqlite'),
        templateEnvPath: path.join(tmp, 'missing-template.example'),
        repoRoot: tmp
      },
      phpPath: 'C:/php/php.exe',
      port: 45681,
      runCommand: async (command) => {
        commands.push(command);
        return { exitCode: 0, stdout: '', stderr: '' };
      }
    }),
    (error) => {
      assert.equal(error.phase, 'first-run');
      assert.match(error.message, /APP_KEY/);
      return true;
    }
  );
  assert.equal(commands.length, 0);
});

test('runCommand resolves a failed result when executable is missing', async () => {
  const missingExecutable = path.join(os.tmpdir(), `missing-firefly-command-${Date.now()}.exe`);

  const result = await runCommand({
    executable: missingExecutable,
    args: [],
    cwd: os.tmpdir()
  });

  assert.notEqual(result.exitCode, 0);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /ENOENT|not found|no such file/i);
});

test('preparePortableData wraps failing artisan command with first-run phase and tailed output', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-failing-command-'));
  const templateEnvPath = path.join(tmp, 'env.portable.example');
  fs.writeFileSync(templateEnvPath, 'APP_KEY=\nAPP_URL={{APP_URL}}\nDB_DATABASE="{{SQLITE_PATH}}"\n');

  await assert.rejects(
    () => preparePortableData({
      paths: {
        dataRoot: tmp,
        databaseDir: path.join(tmp, 'database'),
        logsDir: path.join(tmp, 'logs'),
        envPath: path.join(tmp, '.env'),
        sqlitePath: path.join(tmp, 'database', 'firefly.sqlite'),
        templateEnvPath,
        repoRoot: tmp
      },
      phpPath: 'C:/php/php.exe',
      port: 45680,
      runCommand: async () => ({
        exitCode: 1,
        stdout: `${'x'.repeat(4100)}stdout-tail`,
        stderr: `${'y'.repeat(4100)}stderr-tail`
      })
    }),
    (error) => {
      assert.equal(error.phase, 'first-run');
      assert.equal(error.exitCode, 1);
      assert.match(error.message, /First-run artisan command failed/);
      assert.equal(error.stdout.length, 4000);
      assert.equal(error.stderr.length, 4000);
      assert.match(error.stdout, /stdout-tail$/);
      assert.match(error.stderr, /stderr-tail$/);
      return true;
    }
  );
});
