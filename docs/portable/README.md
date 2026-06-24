# Portable Firefly III

This branch adds an Electron shell that starts the existing Firefly III Laravel app on `127.0.0.1` and loads it in a desktop window.

## Current MVP Scope

- Electron desktop shell.
- Local Laravel process supervision.
- SQLite-oriented portable data directory.
- Local URL and REST API access on the selected localhost port.
- Startup diagnostics when PHP or Laravel setup fails.

## Runtime Requirement

The current Firefly III checkout requires PHP `>=8.5`. For development, set:

```powershell
$env:FIREFLY_PORTABLE_PHP = 'C:\path\to\php.exe'
```

The final bundled PHP target is:

```text
portable/runtime/php/php.exe
```

## Run Tests

```powershell
.\portable\scripts\verify-portable.ps1
```

## Start The Wrapper

Double-click this file from the repository root:

```text
Start Firefly III Portable.bat
```

The launcher installs or reuses portable PHP, Node.js, Composer, project dependencies, and frontend assets before opening the Electron wrapper.

For development, you can still run:

```powershell
.\portable\scripts\start-dev.ps1
```

## Data Location

Generated portable data lives under:

```text
portable-data/
```

This includes the generated `.env`, SQLite database, Laravel storage files, logs, uploads, exports, sessions, cache files, compiled views, Passport keys, and Laravel bootstrap cache files. Generated data is ignored by git.

## URL And API

The wrapper binds Firefly to `127.0.0.1`. The Electron window, a normal browser, and local applications can use the same base URL. LAN access is not enabled by default.
