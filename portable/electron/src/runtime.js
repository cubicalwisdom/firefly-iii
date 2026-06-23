const fs = require('node:fs');

function existingFile(value) {
  return Boolean(value && fs.existsSync(value) && fs.statSync(value).isFile());
}

function resolvePhpRuntime(options = {}) {
  const env = options.env || process.env;
  const paths = options.paths;

  if (existingFile(env.FIREFLY_PORTABLE_PHP)) {
    return {
      phpPath: env.FIREFLY_PORTABLE_PHP,
      source: 'env',
      message: null
    };
  }

  if (paths && existingFile(paths.phpBundledPath)) {
    return {
      phpPath: paths.phpBundledPath,
      source: 'bundled',
      message: null
    };
  }

  return {
    phpPath: null,
    source: 'missing',
    message: 'No PHP runtime found. Set FIREFLY_PORTABLE_PHP or place php.exe at portable/runtime/php/php.exe.'
  };
}

module.exports = { resolvePhpRuntime };
