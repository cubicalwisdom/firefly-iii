# Portable Firefly III Design

## Goal

Build a portable Windows-focused Firefly III distribution that runs the existing Laravel application inside an Electron desktop shell. The portable version must preserve Firefly III as a web app internally, keep user data in a movable local folder, and expose the normal Firefly III local URL and REST API to other local applications.

The first implementation target is a working developer MVP on the `portable-firefly-iii` branch. A branded installer or custom compiled executable is out of scope for the first slice.

## Non-Goals

- Do not rewrite Firefly III as a native or pure Electron application.
- Do not require MySQL, MariaDB, PostgreSQL, Redis, Docker, global Node, global Composer, or system PHP at user runtime.
- Do not expose Firefly III to the LAN by default.
- Do not modify Firefly core behavior unless a portable runtime requirement cannot be handled at the wrapper/configuration layer.
- Do not package secrets, user data, OAuth tokens, or generated application keys into source control.

## Architecture

The portable app has three layers:

1. Electron shell
   - Owns the desktop window, tray/settings later, process lifecycle, startup diagnostics, and shutdown.
   - Starts Firefly III as a child process on `127.0.0.1`.
   - Waits for a healthy HTTP response before showing the Firefly window.

2. Local Laravel runtime
   - Runs the existing Firefly III code through bundled PHP.
   - Serves the app with `php artisan serve --host=127.0.0.1 --port=<port>` for the MVP.
   - Uses production-oriented Laravel caches only after first-run setup succeeds.

3. Portable data directory
   - Stores mutable user state separately from application code.
   - Holds `.env`, SQLite database, logs, storage, cache/session files, backups, and generated Passport keys if required.
   - Can be backed up or moved as a single folder.

Proposed layout:

```text
portable/
  electron/
    package.json
    src/
      main.js
      preload.js
      supervisor.js
      first-run.js
      paths.js
  templates/
    env.portable.example
  scripts/
    start-dev.ps1
    verify-portable.ps1
portable-data/
  .gitkeep
```

The final distributable can later place bundled runtime files under `portable/runtime/php/`. For the first development slice, the supervisor should support an explicit `FIREFLY_PORTABLE_PHP` environment variable so development can continue before a bundled PHP runtime is committed or downloaded.

## Data And Configuration

SQLite is the only supported portable database for the first version:

```env
DB_CONNECTION=sqlite
DB_DATABASE=<portable-data>/database/firefly.sqlite
CACHE_DRIVER=file
SESSION_DRIVER=file
QUEUE_CONNECTION=sync
MAIL_MAILER=log
APP_URL=http://127.0.0.1:<port>
```

The portable wrapper generates `.env` on first run from `portable/templates/env.portable.example`. It must generate a new Laravel `APP_KEY` and must never commit the generated `.env`.

The database file is created under:

```text
portable-data/database/firefly.sqlite
```

Logs should stay under `portable-data/logs` where feasible. If Firefly expects some Laravel paths under `storage`, the first MVP may use the existing `storage` folder while documenting the remaining path redirection work. The target state is that all mutable runtime data is outside the tracked application tree.

## Startup Flow

Electron startup sequence:

1. Resolve application root and portable data root.
2. Resolve PHP binary:
   - `FIREFLY_PORTABLE_PHP` if set.
   - bundled `portable/runtime/php/php.exe` when present.
   - fail with a clear diagnostic if no PHP runtime is found.
3. Pick a port:
   - use configured port if available and free.
   - otherwise pick an available localhost port.
4. First-run setup if required:
   - create portable data directories.
   - create SQLite database file.
   - create `.env`.
   - run `php artisan key:generate --force`.
   - run `php artisan migrate --seed --force --no-interaction`.
   - run `php artisan firefly-iii:upgrade-database`.
   - run `php artisan firefly-iii:laravel-passport-keys`.
5. Start Laravel with `php artisan serve`.
6. Poll `http://127.0.0.1:<port>/` until healthy or timeout.
7. Open the Electron BrowserWindow at the local URL.

If any step fails, Electron shows a local error page with:

- failed command or phase
- exit code when available
- last stderr/stdout lines
- PHP path used
- data path used
- next safe action

## Shutdown Flow

When all Electron windows are closed or the user quits:

1. Stop accepting new restarts.
2. Terminate the Laravel child process.
3. Wait briefly for clean exit.
4. Kill the process only if it does not exit.

The supervisor must avoid orphaning `php.exe` processes after the Electron shell exits.

## URL And API Behavior

The default bind address is:

```text
127.0.0.1
```

This means:

- Electron can load Firefly.
- A normal browser on the same machine can open the same URL.
- Local applications can call the normal Firefly III REST API.
- Other devices on the network cannot access Firefly by default.

LAN mode is a later feature. If added, it must be explicit, off by default, and shown with a warning because Firefly contains personal finance data.

## Desktop Features

MVP features:

- Electron window for Firefly.
- local Laravel process supervision.
- first-run setup.
- local URL/API availability.
- clear startup error screen.

Later features:

- tray menu with open, restart, copy URL, open data folder, and quit.
- settings screen for port, data folder, and optional LAN mode.
- log viewer for wrapper and Laravel startup logs.
- backup and restore controls for `portable-data`.
- scheduled Firefly cron runner.
- update/sync workflow documentation for rebasing portable work on upstream Firefly III.

## Upstream Sync Strategy

Keep `main` close to upstream Firefly III and keep portable work on `portable-firefly-iii`.

Routine sync:

```powershell
git switch main
git fetch upstream
git merge --ff-only upstream/main
git push origin main

git switch portable-firefly-iii
git rebase main
```

Portable changes should stay in `portable/`, `docs/portable/`, and narrowly scoped wrapper configuration where possible. This reduces merge conflicts when upstream Firefly changes.

## Testing And Verification

MVP verification:

- `git status --short --branch` is clean before and after.
- Electron starts with a configured PHP path.
- first-run setup creates `.env` and SQLite database under `portable-data`.
- Laravel responds on `http://127.0.0.1:<port>/`.
- Electron window loads Firefly after the health check.
- REST API routes are reachable on the same base URL.
- closing Electron terminates the Laravel child process.

Automated checks should start with focused wrapper tests for path resolution, port selection, and process supervision. Full Firefly test runs require the PHP/Composer runtime and should be added once the local PHP toolchain is available.

## Open Runtime Constraint

The current checkout requires PHP `>=8.5`, and this machine did not have `php` or `composer` available on `PATH` during initial inspection. Implementation can start with runtime detection and clear diagnostics, but a fully running MVP requires either:

- installing a compatible PHP and Composer locally for development, or
- adding a bundled/downloaded portable PHP runtime flow.

The preferred user-runtime target remains bundled PHP so the final portable app does not depend on system PHP.
