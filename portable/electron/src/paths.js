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

module.exports = { createPaths };
