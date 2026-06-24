function createPhaseError(phase, message, diagnostics = {}) {
  const error = new Error(message);
  error.phase = phase;

  for (const [key, value] of Object.entries(diagnostics)) {
    if (value !== undefined && error[key] === undefined) {
      error[key] = value;
    }
  }

  return error;
}

function createHealthCheckError({ health, appUrl, phpPath, dataRoot, laravelProcess }) {
  return createPhaseError('health-check', health?.message || `Firefly III did not become available at ${appUrl}.`, {
    phpPath,
    dataRoot,
    statusCode: health?.statusCode,
    stdout: laravelProcess?.stdoutTail,
    stderr: laravelProcess?.stderrTail
  });
}

module.exports = {
  createHealthCheckError,
  createPhaseError
};
