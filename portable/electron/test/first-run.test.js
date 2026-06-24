const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { runCommand } = require('../src/command');
const { buildPortableEnv, getLaravelCachePathRoot, preparePortableData, renderEnvTemplate } = require('../src/first-run');

function createTestPaths(tmp, overrides = {}) {
  const storageRoot = path.join(tmp, 'storage');
  return {
    dataRoot: tmp,
    storageRoot,
    bootstrapCacheDir: path.join(tmp, 'bootstrap-cache'),
    databaseDir: path.join(tmp, 'database'),
    logsDir: path.join(storageRoot, 'logs'),
    appStorageDir: path.join(storageRoot, 'app'),
    publicStorageDir: path.join(storageRoot, 'app', 'public'),
    cacheDir: path.join(storageRoot, 'framework', 'cache', 'data'),
    sessionsDir: path.join(storageRoot, 'framework', 'sessions'),
    viewsDir: path.join(storageRoot, 'framework', 'views'),
    uploadsDir: path.join(storageRoot, 'upload'),
    exportsDir: path.join(storageRoot, 'export'),
    envPath: path.join(tmp, '.env'),
    sqlitePath: path.join(tmp, 'database', 'firefly.sqlite'),
    templateEnvPath: path.join(tmp, 'env.portable.example'),
    repoRoot: tmp,
    ...overrides
  };
}

test('renderEnvTemplate replaces portable tokens and preserves quoted sqlite path', () => {
  const rendered = renderEnvTemplate(
    'APP_URL={{APP_URL}}\nDB_DATABASE="{{SQLITE_PATH}}"\nLARAVEL_STORAGE_PATH="{{STORAGE_PATH}}"\nAPP_CONFIG_CACHE="{{BOOTSTRAP_CACHE_PATH}}/config.php"\nAPP_KEY=\n',
    {
      appUrl: 'http://127.0.0.1:45000',
      sqlitePath: 'C:\\portable data\\firefly.sqlite',
      storagePath: 'C:\\portable data\\storage',
      bootstrapCachePath: 'C:\\portable data\\bootstrap-cache'
    }
  );

  assert.match(rendered, /APP_URL=http:\/\/127\.0\.0\.1:45000/);
  assert.match(rendered, /DB_DATABASE="C:\/portable data\/firefly\.sqlite"/);
  assert.match(rendered, /LARAVEL_STORAGE_PATH="C:\/portable data\/storage"/);
  assert.match(rendered, /APP_CONFIG_CACHE="C:\/portable data\/bootstrap-cache\/config\.php"/);
});

test('getLaravelCachePathRoot returns a repo-relative path for Laravel cache env values', () => {
  const repoRoot = path.resolve('C:\\portable-firefly');
  const paths = {
    repoRoot,
    bootstrapCacheDir: path.join(repoRoot, 'portable-data', 'bootstrap-cache')
  };

  assert.equal(getLaravelCachePathRoot(paths), 'portable-data/bootstrap-cache');
});

test('preparePortableData creates portable env and runs artisan with sqlite env', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-data-'));
  const paths = createTestPaths(tmp);
  const templateEnvPath = paths.templateEnvPath;
  const envPath = paths.envPath;
  const sqlitePath = paths.sqlitePath;
  fs.writeFileSync(templateEnvPath, 'APP_KEY=\nAPP_URL={{APP_URL}}\nLARAVEL_STORAGE_PATH="{{STORAGE_PATH}}"\nAPP_CONFIG_CACHE="{{BOOTSTRAP_CACHE_PATH}}/config.php"\nDB_DATABASE="{{SQLITE_PATH}}"\n');

  const commands = [];
  const options = {
    paths,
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
  assert.equal(fs.existsSync(paths.storageRoot), true);
  assert.equal(fs.existsSync(paths.bootstrapCacheDir), true);
  assert.equal(fs.existsSync(paths.logsDir), true);
  assert.equal(fs.existsSync(paths.cacheDir), true);
  assert.equal(fs.existsSync(paths.sessionsDir), true);
  assert.equal(fs.existsSync(paths.viewsDir), true);
  assert.equal(fs.existsSync(paths.uploadsDir), true);
  assert.equal(fs.existsSync(paths.exportsDir), true);
  assert.equal(fs.existsSync(sqlitePath), true);
  assert.match(firstEnv, /APP_KEY=base64:[A-Za-z0-9+/]{43}=/);
  assert.match(appKey, /^base64:[A-Za-z0-9+/]{43}=$/);
  assert.match(firstEnv, /APP_URL=http:\/\/127\.0\.0\.1:45678/);
  assert.match(firstEnv, new RegExp(`LARAVEL_STORAGE_PATH="${paths.storageRoot.replace(/\\/g, '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
  assert.match(firstEnv, /APP_CONFIG_CACHE="bootstrap-cache\/config\.php"/);
  assert.match(firstEnv, new RegExp(`DB_DATABASE="${sqlitePath.replace(/\\/g, '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
  assert.deepEqual(commands.map((command) => command.args.join(' ')), [
    'artisan migrate --seed --force --no-interaction',
    'artisan firefly-iii:upgrade-database',
    'artisan firefly-iii:laravel-passport-keys'
  ]);
  for (const command of commands) {
    assert.equal(command.env.DB_CONNECTION, 'sqlite');
    assert.equal(command.env.DB_DATABASE, sqlitePath);
    assert.equal(command.env.LARAVEL_STORAGE_PATH, paths.storageRoot);
    assert.equal(command.env.APP_CONFIG_CACHE, path.join('bootstrap-cache', 'config.php'));
    assert.equal(command.env.APP_ROUTES_CACHE, path.join('bootstrap-cache', 'routes.php'));
    assert.equal(command.env.APP_URL, 'http://127.0.0.1:45678');
    assert.equal(command.env.APP_KEY, appKey);
  }
});

test('buildPortableEnv reads APP_KEY from portable env and includes chosen app url', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-portable-env-'));
  const paths = createTestPaths(tmp);
  const envPath = paths.envPath;
  const sqlitePath = paths.sqlitePath;
  fs.writeFileSync(envPath, 'APP_KEY=base64:portable-key\r\n');

  const env = buildPortableEnv({
    paths,
    port: 45682
  });

  assert.equal(env.APP_ENV, 'production');
  assert.equal(env.APP_KEY, 'base64:portable-key');
  assert.equal(env.APP_URL, 'http://127.0.0.1:45682');
  assert.equal(env.LARAVEL_STORAGE_PATH, paths.storageRoot);
  assert.equal(env.APP_SERVICES_CACHE, path.join('bootstrap-cache', 'services.php'));
  assert.equal(env.APP_PACKAGES_CACHE, path.join('bootstrap-cache', 'packages.php'));
  assert.equal(env.APP_CONFIG_CACHE, path.join('bootstrap-cache', 'config.php'));
  assert.equal(env.APP_ROUTES_CACHE, path.join('bootstrap-cache', 'routes.php'));
  assert.equal(env.APP_EVENTS_CACHE, path.join('bootstrap-cache', 'events.php'));
  assert.equal(env.DB_CONNECTION, 'sqlite');
  assert.equal(env.DB_DATABASE, sqlitePath);
  assert.equal(env.CACHE_DRIVER, 'file');
  assert.equal(env.SESSION_DRIVER, 'file');
  assert.equal(env.QUEUE_CONNECTION, 'sync');
  assert.equal(env.MAIL_MAILER, 'log');
});

test('preparePortableData preserves existing env without regenerating app key', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'firefly-existing-env-'));
  const paths = createTestPaths(tmp);
  const envPath = paths.envPath;
  const existingEnv = 'APP_KEY=base64:existing\nDB_DATABASE="existing.sqlite"\n';
  fs.writeFileSync(envPath, existingEnv);

  const commands = [];
  const options = {
    paths: {
      ...paths,
      templateEnvPath: path.join(tmp, 'missing-template.example')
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
  const paths = createTestPaths(tmp);
  const envPath = paths.envPath;
  fs.writeFileSync(envPath, 'APP_URL=http://127.0.0.1:45681\nDB_DATABASE="existing.sqlite"\n');

  const commands = [];
  await assert.rejects(
    () => preparePortableData({
      paths: {
        ...paths,
        envPath,
        templateEnvPath: path.join(tmp, 'missing-template.example'),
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
  const paths = createTestPaths(tmp);
  const templateEnvPath = paths.templateEnvPath;
  fs.writeFileSync(templateEnvPath, 'APP_KEY=\nAPP_URL={{APP_URL}}\nDB_DATABASE="{{SQLITE_PATH}}"\n');

  await assert.rejects(
    () => preparePortableData({
      paths: {
        ...paths,
        templateEnvPath,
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
