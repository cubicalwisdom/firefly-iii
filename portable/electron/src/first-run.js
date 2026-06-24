const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');

const { runCommand, tailText } = require('./command');

function normalizeEnvPath(value) {
  return value.replace(/\\/g, '/');
}

function normalizeRelativeEnvPath(value) {
  return normalizeEnvPath(value).replace(/^\.\//, '');
}

function renderEnvTemplate(template, values) {
  return template
    .replaceAll('{{APP_URL}}', values.appUrl)
    .replaceAll('{{SQLITE_PATH}}', normalizeEnvPath(values.sqlitePath))
    .replaceAll('{{STORAGE_PATH}}', normalizeEnvPath(values.storagePath))
    .replaceAll('{{BOOTSTRAP_CACHE_PATH}}', normalizeRelativeEnvPath(values.bootstrapCachePath));
}

function createAppKey() {
  return `base64:${crypto.randomBytes(32).toString('base64')}`;
}

function injectAppKey(envContent, appKey) {
  if (/^APP_KEY=/m.test(envContent)) {
    return envContent.replace(/^APP_KEY=.*$/m, `APP_KEY=${appKey}`);
  }

  return `APP_KEY=${appKey}\n${envContent}`;
}

function readAppKeyFromEnvContent(envContent) {
  const match = envContent.match(/^APP_KEY=(.*)$/m);
  if (!match) {
    return null;
  }

  return match[1].replace(/\r$/, '') || null;
}

function readAppKeyFromEnvPath(envPath) {
  return readAppKeyFromEnvContent(fs.readFileSync(envPath, 'utf8'));
}

function buildPortableEnv(options) {
  const appKey = options.appKey || readAppKeyFromEnvPath(options.paths.envPath);
  const bootstrapCachePath = getLaravelCachePathRoot(options.paths);

  return {
    ...process.env,
    APP_ENV: 'production',
    APP_KEY: appKey,
    APP_URL: `http://127.0.0.1:${options.port}`,
    LARAVEL_STORAGE_PATH: options.paths.storageRoot,
    APP_SERVICES_CACHE: pathJoin(bootstrapCachePath, 'services.php'),
    APP_PACKAGES_CACHE: pathJoin(bootstrapCachePath, 'packages.php'),
    APP_CONFIG_CACHE: pathJoin(bootstrapCachePath, 'config.php'),
    APP_ROUTES_CACHE: pathJoin(bootstrapCachePath, 'routes.php'),
    APP_EVENTS_CACHE: pathJoin(bootstrapCachePath, 'events.php'),
    DB_CONNECTION: 'sqlite',
    DB_DATABASE: options.paths.sqlitePath,
    CACHE_DRIVER: 'file',
    SESSION_DRIVER: 'file',
    QUEUE_CONNECTION: 'sync',
    MAIL_MAILER: 'log'
  };
}

async function runArtisan(options, args) {
  const result = await (options.runCommand || runCommand)({
    executable: options.phpPath,
    args: ['artisan', ...args],
    cwd: options.paths.repoRoot,
    env: buildPortableEnv(options)
  });

  if (result.exitCode !== 0) {
    const error = new Error(`First-run artisan command failed: ${args.join(' ')}`);
    error.phase = 'first-run';
    error.exitCode = result.exitCode;
    error.stdout = tailText(result.stdout);
    error.stderr = tailText(result.stderr);
    throw error;
  }
}

function pathJoin(root, fileName) {
  return path.join(root, fileName);
}

function getLaravelCachePathRoot(paths) {
  const relativePath = path.relative(paths.repoRoot, paths.bootstrapCacheDir);

  if (relativePath && !path.isAbsolute(relativePath)) {
    return normalizeRelativeEnvPath(relativePath);
  }

  return normalizeEnvPath(path.toNamespacedPath(paths.bootstrapCacheDir));
}

async function preparePortableData(options) {
  fs.mkdirSync(options.paths.dataRoot, { recursive: true });
  fs.mkdirSync(options.paths.databaseDir, { recursive: true });
  fs.mkdirSync(options.paths.storageRoot, { recursive: true });
  fs.mkdirSync(options.paths.bootstrapCacheDir, { recursive: true });
  fs.mkdirSync(options.paths.appStorageDir, { recursive: true });
  fs.mkdirSync(options.paths.publicStorageDir, { recursive: true });
  fs.mkdirSync(options.paths.cacheDir, { recursive: true });
  fs.mkdirSync(options.paths.sessionsDir, { recursive: true });
  fs.mkdirSync(options.paths.viewsDir, { recursive: true });
  fs.mkdirSync(options.paths.logsDir, { recursive: true });
  fs.mkdirSync(options.paths.uploadsDir, { recursive: true });
  fs.mkdirSync(options.paths.exportsDir, { recursive: true });
  fs.closeSync(fs.openSync(options.paths.sqlitePath, 'a'));

  if (!fs.existsSync(options.paths.envPath)) {
    const template = fs.readFileSync(options.paths.templateEnvPath, 'utf8');
    const env = injectAppKey(renderEnvTemplate(template, {
      appUrl: `http://127.0.0.1:${options.port}`,
      sqlitePath: options.paths.sqlitePath,
      storagePath: options.paths.storageRoot,
      bootstrapCachePath: getLaravelCachePathRoot(options.paths)
    }), createAppKey());
    fs.writeFileSync(options.paths.envPath, env);
  }

  const appKey = readAppKeyFromEnvPath(options.paths.envPath);
  if (!appKey) {
    const error = new Error('Portable env is missing APP_KEY');
    error.phase = 'first-run';
    throw error;
  }

  const artisanOptions = { ...options, appKey };
  await runArtisan(artisanOptions, ['migrate', '--seed', '--force', '--no-interaction']);
  await runArtisan(artisanOptions, ['firefly-iii:upgrade-database']);
  await runArtisan(artisanOptions, ['firefly-iii:laravel-passport-keys']);
}

module.exports = { buildPortableEnv, getLaravelCachePathRoot, preparePortableData, renderEnvTemplate };
