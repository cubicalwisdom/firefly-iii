const fs = require('node:fs');

const { runCommand, tailText } = require('./command');

function normalizeEnvPath(value) {
  return value.replace(/\\/g, '/');
}

function renderEnvTemplate(template, values) {
  return template
    .replaceAll('{{APP_URL}}', values.appUrl)
    .replaceAll('{{SQLITE_PATH}}', normalizeEnvPath(values.sqlitePath));
}

async function runArtisan(options, args) {
  const result = await (options.runCommand || runCommand)({
    executable: options.phpPath,
    args: ['artisan', ...args],
    cwd: options.paths.repoRoot,
    env: { ...process.env, APP_ENV: 'production' }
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

async function preparePortableData(options) {
  fs.mkdirSync(options.paths.dataRoot, { recursive: true });
  fs.mkdirSync(options.paths.databaseDir, { recursive: true });
  fs.mkdirSync(options.paths.logsDir, { recursive: true });
  fs.closeSync(fs.openSync(options.paths.sqlitePath, 'a'));

  if (!fs.existsSync(options.paths.envPath)) {
    const template = fs.readFileSync(options.paths.templateEnvPath, 'utf8');
    const env = renderEnvTemplate(template, {
      appUrl: `http://127.0.0.1:${options.port}`,
      sqlitePath: options.paths.sqlitePath
    });
    fs.writeFileSync(options.paths.envPath, env);
  }

  await runArtisan(options, ['key:generate', '--force']);
  await runArtisan(options, ['migrate', '--seed', '--force', '--no-interaction']);
  await runArtisan(options, ['firefly-iii:upgrade-database']);
  await runArtisan(options, ['firefly-iii:laravel-passport-keys']);
}

module.exports = { preparePortableData, renderEnvTemplate };
