function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function diagnosticValue(error, key) {
  if (!error || error[key] === undefined || error[key] === null || error[key] === '') {
    return 'n/a';
  }

  return error[key];
}

function buildOutput(error) {
  if (!error) {
    return '';
  }

  if (error.output) {
    return error.output;
  }

  return [error.stdout, error.stderr].filter(Boolean).join('\n');
}

function renderRow(label, value) {
  return `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`;
}

function renderErrorPage(error) {
  const output = buildOutput(error);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Firefly III startup error</title>
  <style>
    :root { color-scheme: light dark; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; padding: 32px; background: #111827; color: #f9fafb; }
    main { max-width: 920px; margin: 0 auto; }
    h1 { margin: 0 0 12px; font-size: 28px; font-weight: 650; }
    p { margin: 0 0 24px; color: #d1d5db; line-height: 1.5; }
    dl { display: grid; grid-template-columns: minmax(120px, 180px) 1fr; gap: 12px 18px; margin: 0 0 24px; }
    dt { color: #9ca3af; font-weight: 650; }
    dd { margin: 0; overflow-wrap: anywhere; }
    pre { margin: 0; padding: 16px; overflow: auto; border: 1px solid #374151; border-radius: 6px; background: #030712; color: #e5e7eb; white-space: pre-wrap; }
  </style>
</head>
<body>
  <main>
    <h1>Firefly III could not start</h1>
    <p>The portable launcher failed before the local Firefly III web server became available.</p>
    <dl>
      ${renderRow('Phase', diagnosticValue(error, 'phase'))}
      ${renderRow('Message', error?.message || 'Unknown startup error')}
      ${renderRow('PHP path', diagnosticValue(error, 'phpPath'))}
      ${renderRow('Data root', diagnosticValue(error, 'dataRoot'))}
      ${renderRow('Exit code', diagnosticValue(error, 'exitCode'))}
    </dl>
    <pre>${escapeHtml(output || 'No process output was captured.')}</pre>
  </main>
</body>
</html>`;
}

module.exports = { renderErrorPage };
