const path = require('node:path');

function createPaths(options = {}) {
  const electronRoot = path.resolve(options.electronRoot || path.resolve(__dirname, '..'));
  const repoRoot = path.resolve(options.repoRoot || path.resolve(electronRoot, '..', '..'));
  const portableRoot = path.resolve(repoRoot, 'portable');
  const dataRoot = path.resolve(options.dataRoot || process.env.FIREFLY_PORTABLE_DATA || path.resolve(repoRoot, 'portable-data'));
  const storageRoot = path.resolve(dataRoot, 'storage');
  const bootstrapCacheDir = path.resolve(dataRoot, 'bootstrap-cache');

  return {
    electronRoot,
    repoRoot,
    portableRoot,
    dataRoot,
    storageRoot,
    bootstrapCacheDir,
    templateEnvPath: path.resolve(portableRoot, 'templates', 'env.portable.example'),
    envPath: path.resolve(dataRoot, '.env'),
    databaseDir: path.resolve(dataRoot, 'database'),
    sqlitePath: path.resolve(dataRoot, 'database', 'firefly.sqlite'),
    logsDir: path.resolve(storageRoot, 'logs'),
    appStorageDir: path.resolve(storageRoot, 'app'),
    publicStorageDir: path.resolve(storageRoot, 'app', 'public'),
    cacheDir: path.resolve(storageRoot, 'framework', 'cache', 'data'),
    sessionsDir: path.resolve(storageRoot, 'framework', 'sessions'),
    viewsDir: path.resolve(storageRoot, 'framework', 'views'),
    uploadsDir: path.resolve(storageRoot, 'upload'),
    exportsDir: path.resolve(storageRoot, 'export'),
    phpBundledPath: path.resolve(portableRoot, 'runtime', 'php', 'php.exe')
  };
}

module.exports = { createPaths };
