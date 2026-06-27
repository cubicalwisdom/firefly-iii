const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const launcherBat = path.join(repoRoot, 'Start Firefly III Portable.bat');
const launcherScript = path.join(repoRoot, 'portable', 'scripts', 'launch-portable.ps1');
const electronMain = path.join(repoRoot, 'portable', 'electron', 'src', 'main.js');

test('clickable launcher bat delegates to the portable PowerShell launcher', () => {
  const content = fs.readFileSync(launcherBat, 'utf8');

  assert.match(content, /Start Firefly III Portable\.vbs/);
  assert.match(content, /portable\\scripts\\launch-portable\.ps1/);
  assert.match(content, /-ExecutionPolicy Bypass/);
  assert.match(content, /-WindowStyle Hidden/);
  assert.doesNotMatch(content, /pause/);
});

test('PowerShell launcher installs runtimes and starts the Electron wrapper', () => {
  const content = fs.readFileSync(launcherScript, 'utf8');

  assert.match(content, /function Install-PortablePhp/);
  assert.match(content, /function Initialize-PhpIni/);
  assert.match(content, /function New-MinimalPhpIni/);
  assert.match(content, /function Install-PortableNode/);
  assert.match(content, /function Install-Composer/);
  assert.match(content, /function Install-ProjectDependencies/);
  assert.match(content, /function Build-FrontendAssets/);
  assert.match(content, /function Start-PortableFirefly/);
  assert.match(content, /FIREFLY_PORTABLE_PHP/);
  assert.match(content, /composer\.phar/);
  assert.match(content, /npm --workspace portable\/electron run dev/);
  assert.match(content, /resources\/assets\/v1/);
  assert.match(content, /resources\/assets\/v2/);
  assert.match(content, /public\\v1\\js\\app\.js/);
  assert.match(content, /public\\v1\\js\\app_vue\.js/);
  assert.match(content, /public\\build\\manifest\.json/);
});

test('PowerShell launcher rebuilds v2 assets when required manifest entries are missing', () => {
  const content = fs.readFileSync(launcherScript, 'utf8');

  assert.match(content, /function Test-ViteManifestEntries/);
  assert.match(content, /src\/boot\/bootstrap\.js/);
  assert.match(content, /src\/layout\/interactions\.js/);
  assert.match(content, /src\/pages\/moneywiz\/index\.js/);
  assert.match(content, /Vite manifest is missing required entries/);
});

test('PowerShell launcher expands extracted runtime files with wildcard Path copy', () => {
  const content = fs.readFileSync(launcherScript, 'utf8');

  assert.match(content, /Copy-Item -Path \(Join-Path \$extractedPhp\.DirectoryName '\*'\)/);
  assert.match(content, /Copy-Item -Path \(Join-Path \$extractedNode\.DirectoryName '\*'\)/);
});

test('Electron main window uses bundled app icon assets', () => {
  const content = fs.readFileSync(electronMain, 'utf8');

  assert.match(content, /icon: path\.join\(__dirname, '\.\.', 'assets'/);
  assert.match(content, /process\.platform === 'win32' \? 'icon\.ico' : 'icon\.png'/);
});
