# Firefly III Portable Handover

Last updated: 2026-06-24

## Repository State

- Local repo: `H:\Opencode IDE\Firefly III`
- Fork remote: `origin` -> `https://github.com/cubicalwisdom/firefly-iii.git`
- Upstream remote: `upstream` -> `https://github.com/firefly-iii/firefly-iii.git`
- Active branch: `portable-firefly-iii`
- Current HEAD: `dfa113bd590b Add clickable portable launcher`
- Current branch status before this handover edit: `portable-firefly-iii...origin/portable-firefly-iii [ahead 24]`
- The 24 portable commits are local ahead of `origin/portable-firefly-iii`; do not assume they have been pushed unless `git status --short --branch` says otherwise.
- Repo guidance: `AGENTS.md` requires AI commits to include this footer:

```text
Assisted-by: GPT-5 via Codex
```

## User Goal And Decisions

The user wanted the forked Firefly III repo turned into a portable Windows app. The agreed direction was:

- Keep Firefly III as the normal Laravel web app internally.
- Add an Electron wrapper instead of rewriting the app or requiring a browser workflow.
- No packaged `.exe` is required for this stage.
- SQLite is acceptable for the target prosumer/local portable use case.
- The app should still expose a local URL and the normal Firefly III REST API.
- Default bind address is `127.0.0.1`; LAN exposure is intentionally not enabled.
- Keep portable work on `portable-firefly-iii` so upstream Firefly III updates can be synced into `main` and then rebased/merged into the portable branch.
- The latest user request was for a single BAT file that sets everything up/checks the background requirements and opens the app.

## Design Summary

The implemented MVP has three layers:

- Electron shell in `portable/electron`
  - Opens a desktop window.
  - Resolves PHP.
  - Runs Firefly III through Laravel's built-in server.
  - Waits for a local HTTP response.
  - Shows a startup diagnostics page if setup, health check, or Laravel startup fails.
  - Restricts navigation to the selected local Firefly origin and blocks external windows.

- Portable Laravel runtime
  - Uses `php artisan serve --host=127.0.0.1 --port=<dynamic-port>`.
  - Uses SQLite and file-backed cache/session/queue settings.
  - Uses process environment overrides for the selected runtime port and portable paths.

- Portable data directory
  - Generated under `portable-data/`.
  - Holds `.env`, SQLite database, storage/log/cache/session/view paths, uploads/exports, Passport keys, Composer home, temp files, and launcher logs.
  - Ignored by git except `portable-data/.gitkeep`.

## Important Files Added Or Changed

- `Start Firefly III Portable.bat`
  - The user-facing entry point. Double-click this from the repo root.
  - Calls `portable/scripts/launch-portable.ps1` with `-ExecutionPolicy Bypass`.
  - Pauses on failure and normal close so the user can read the console.

- `portable/scripts/launch-portable.ps1`
  - One-click setup and launch helper.
  - Downloads/reuses portable PHP, Node.js, and Composer.
  - Validates PHP version and required PHP modules.
  - Runs Composer install if `vendor/autoload.php` is missing.
  - Runs npm install if Electron dependencies are missing.
  - Builds Firefly legacy v1 frontend assets if `public\v1\js\app.js` or `public\v1\js\app_vue.js` is missing.
  - Builds Firefly v2 frontend assets if `public\build\manifest.json` is missing.
  - Starts the Electron wrapper through `npm --workspace portable/electron run dev`.
  - Supports `-SetupOnly` and `-ForceRuntimeRefresh`.

- `portable/electron/src/main.js`
  - Electron lifecycle, boot flow, startup health check, diagnostics page, and shutdown cleanup.

- `portable/electron/src/first-run.js`
  - Creates portable directories and SQLite file.
  - Generates the portable `.env` on first run.
  - Runs migrations, database upgrade, and Passport key generation.
  - Builds process env with portable storage/cache paths and the selected app URL.

- `portable/electron/src/supervisor.js`
  - Starts Laravel.
  - Captures stdout/stderr tails for diagnostics.
  - Waits for HTTP readiness.
  - Stops the child process tree on Windows with `taskkill /T /F`.

- `portable/electron/src/navigation-policy.js`
  - Allows only same-origin navigation for the selected local Firefly URL.
  - Blocks external top-level redirects and new windows.

- `portable/templates/env.portable.example`
  - Template for generated portable `.env`.
  - Uses SQLite and portable storage/cache/session configuration.

- `docs/portable/README.md`
  - Documents current MVP scope, runtime, tests, one-click BAT, data location, and URL/API behavior.

- `docs/superpowers/specs/2026-06-24-portable-firefly-iii-design.md`
  - Original architecture/design notes.

- `docs/superpowers/plans/2026-06-24-portable-firefly-iii-mvp.md`
  - Original implementation plan.

- `.gitignore`
  - Ignores generated portable data/runtime artifacts:
    - `/portable-data/*` except `.gitkeep`
    - `/portable/runtime/`
    - `/portable/electron/node_modules/`
    - existing build/vendor ignores also cover `vendor/` and `public/build/`.

## Commit Timeline

Portable branch commits over `origin/portable-firefly-iii`:

```text
ef5179d6c9 Add portable Firefly III design
c808555fc7 Add portable Firefly III MVP plan
4b65d1cdb0 Add portable Electron workspace
523574de2e Add portable path resolution
2123ec95e8 Add portable port selection
2954724b20 Stabilize portable port tests
4244f6130f Add portable PHP runtime resolution
dbb409a872 Add portable first-run setup
78a5d3aef7 Fix portable first-run review findings
9fd0853878 Pass portable app key to first-run commands
9f51544c8a Add Laravel process supervisor
0285780fe1 Harden Laravel supervisor lifecycle
7e0ec638d7 Expose supervisor startup and shutdown failures
4a85381d61 Complete supervisor process-tree handling
3af1a89005 Finish supervisor shutdown edge cases
22ca61819f Add Electron startup shell
7e14fb61a6 Handle Laravel startup exit failures
6c66e68ef3 Capture Laravel startup diagnostics
be2028ea12 Wait for Laravel startup output before diagnostics
903b3d827e Document portable development workflow
77ac4ed74b Keep portable startup diagnostics during health failures
84164792a1 Contain portable data and lock Electron navigation
0939d1e5f5 Fix portable cache paths and redirects
dfa113bd59 Add clickable portable launcher
```

## Verification Already Run

The following checks were run successfully during this session:

```powershell
npm --workspace portable/electron test -- launcher.test.js
```

Result: 51 tests passed, 0 failed.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\portable\scripts\launch-portable.ps1 -SetupOnly
```

Result:

- Reused portable PHP at `portable\runtime\php\php.exe`.
- Reused portable Node.js at `portable\runtime\node\node.exe`.
- Reused Composer at `portable\runtime\composer\composer.phar`.
- Confirmed PHP and Node dependencies were installed.
- Built Firefly v2 frontend assets and created `public\build\manifest.json`.
- Completed setup-only mode.

```powershell
npm run portable:test
```

Result: 51 tests passed, 0 failed.

The BAT launch path was then started through `Start Firefly III Portable.bat`. The app responded successfully:

```text
URL: http://127.0.0.1:49995
HTTP status: 200
Laravel PID at verification time: 35316
```

The launcher stdout confirmed:

```text
Using portable PHP: H:\Opencode IDE\Firefly III\portable\runtime\php\php.exe
Using portable Node.js: H:\Opencode IDE\Firefly III\portable\runtime\node\node.exe
Using Composer: H:\Opencode IDE\Firefly III\portable\runtime\composer\composer.phar
PHP dependencies already installed.
Node/Electron dependencies already installed.
Frontend assets already built: H:\Opencode IDE\Firefly III\public\build\manifest.json
Starting Firefly III Portable through Electron.
Running: npm --workspace portable/electron run dev
```

## Current Runtime State On This Machine

At the time this handover was written, the app had been launched by the BAT and these generated artifacts existed locally:

- `portable/runtime/php/php.exe`
- `portable/runtime/node/node.exe`
- `portable/runtime/composer/composer.phar`
- `vendor/autoload.php`
- `public/build/manifest.json`
- `portable-data/.env`
- `portable-data/database/firefly.sqlite`
- `portable-data/storage/`
- `portable-data/bootstrap-cache/`
- `portable-data/launcher/launcher.log`
- `portable-data/tmp/`

These are ignored runtime artifacts and should not be committed.

The app process tree at verification time was:

- `cmd.exe` running `Start Firefly III Portable.bat`
- `powershell.exe` running `portable\scripts\launch-portable.ps1`
- portable Node/npm running `npm --workspace portable/electron run dev`
- Electron
- Laravel `php.exe artisan serve --host=127.0.0.1 --port=49995`
- PHP built-in server on `127.0.0.1:49995`

The port is dynamic. Do not hard-code `49995`; detect the current `artisan serve` command line or read the Electron startup output/logs.

## How To Start The App

For the user:

```text
H:\Opencode IDE\Firefly III\Start Firefly III Portable.bat
```

For an agent or terminal setup check:

```powershell
cd "H:\Opencode IDE\Firefly III"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\portable\scripts\launch-portable.ps1 -SetupOnly
```

For development:

```powershell
cd "H:\Opencode IDE\Firefly III"
npm run portable:dev
```

For tests:

```powershell
cd "H:\Opencode IDE\Firefly III"
npm run portable:test
```

For the opt-in browser click test against a running app:

```powershell
$env:FIREFLY_E2E_BASE_URL='http://127.0.0.1:<current-port>'
$env:FIREFLY_E2E_EMAIL='<test-user-email>'
$env:FIREFLY_E2E_PASSWORD='<test-user-password>'
npm run portable:e2e
```

or:

```powershell
.\portable\scripts\verify-portable.ps1
```

## 2026-06-24 Logout And Sidebar Fix

The user reported a `405 Method Not Allowed` page on logout and sidebar panels such as Transactions, Accounts, Classification, Automation, and Options not opening.

Root cause:

- The active portable UI was the legacy Twig/AdminLTE layout in `resources/views/layout/default.twig`.
- That layout requires `public\v1\js\app.js` and `public\v1\js\app_vue.js`.
- The portable launcher only checked `public\build\manifest.json`, so it skipped frontend setup when v2 assets existed even if v1 assets were missing.
- Missing v1 JavaScript broke AdminLTE sidebar tree behavior and the logout click handler in `public\v1\js\ff\firefly.js`; logout could then navigate to the POST-only `/logout` route as a GET request and return 405.

Fixes:

- `portable/scripts/launch-portable.ps1` now checks and builds both legacy v1 assets and v2 assets.
- `portable/electron/test/launcher.test.js` now asserts the launcher knows about v1 and v2 asset outputs.
- `portable/electron/test/e2e-user-flows.test.js` adds an opt-in Chrome/Edge CDP test for login, opening normal user sidebar menus, and logout without 405.
- The v2 layout now loads shared boot/interactions scripts, includes a POST logout form, and has `resources/assets/v2/src/layout/interactions.js` to submit logout via POST.
- `portable/electron/test/v2-layout.test.js` covers the v2 shared script and logout behavior.

Verification after the fix:

```powershell
portable\runtime\node\npm.cmd --workspace resources/assets/v1 run production
portable\runtime\node\npm.cmd --workspace resources/assets/v2 run build
npm run portable:test
powershell -NoProfile -ExecutionPolicy Bypass -File portable\scripts\launch-portable.ps1 -SetupOnly
```

The opt-in E2E click flow was also run against the live local app on `http://127.0.0.1:55932` using the temporary local SQLite user `portable.e2e@example.invalid`; it passed. That temporary user is in ignored local `portable-data` only and should not be treated as repo data.

## Known Caveats And Follow-Up Work

- The BAT starts Electron via npm dev mode. The user explicitly said an `.exe` is not needed, so this is acceptable for now. A future packaged portable build can be added later.
- `launch-portable.ps1` downloads current PHP 8.5 NTS x64 from `windows.php.net`, current Node LTS x64 from `nodejs.org`, and Composer latest stable from `getcomposer.org`. It does not yet verify checksums/signatures.
- `public/build/` and generated `public/v1/js` bundles are ignored. The launcher builds v2 frontend assets on demand if `public\build\manifest.json` is missing, and builds v1 assets on demand if `public\v1\js\app.js` or `public\v1\js\app_vue.js` is missing.
- The generated `portable-data\.env` stores the APP_URL from first creation time. The runtime process env overrides `APP_URL` to the current dynamic port, so the app runs, but a future improvement should update the `.env` APP_URL whenever a new dynamic port is selected or introduce a fixed configurable port.
- Setup currently runs Composer install with `--no-dev --prefer-dist --no-interaction --no-scripts --optimize-autoloader`.
- Laravel is served by `php artisan serve`, which is fine for MVP/dev portable use. A future production-grade portable runtime could use a more controlled embedded server approach.
- LAN mode is intentionally absent. If added later, make it explicit, off by default, and warn because Firefly III holds personal finance data.
- The Vite asset build emitted Sass deprecation warnings, an eval warning from a dependency, and a chunk-size warning. The build still completed successfully.
- Electron user data currently goes to Electron's default app data path, visible during runtime as `C:\Users\rcgok\AppData\Roaming\@firefly-iii/portable-electron`. If strict portability is required, set Electron's user data path under `portable-data` before `app.whenReady()`.
- No security hardening pass has been done beyond local bind and navigation restriction. Before broader use, review secrets, OAuth/Passport behavior, backup/restore, update flow, and local API exposure.

## Suggested Next Steps

1. Run `git status --short --branch` and decide whether to commit this `handover.md` change.
2. Push the 24 portable commits plus this handover only when the user explicitly asks.
3. Add a fixed-port or port-persistence option so the user can reliably bookmark the browser/API URL.
4. Move Electron `userData` into `portable-data` for stricter portability.
5. Add launcher checksum verification for PHP, Node.js, and Composer downloads.
6. Add a tray/menu or small diagnostics panel with open URL, copy API base URL, open data folder, open logs, restart, and quit.
7. Add a backup/restore helper for `portable-data`.
8. Document the upstream sync workflow in a short operational checklist:

```powershell
git switch main
git fetch upstream
git merge --ff-only upstream/main
git push origin main

git switch portable-firefly-iii
git rebase main
npm run portable:test
```

## Safe Stop Commands

Prefer closing the Electron window first. If an agent needs to stop the current hidden BAT-launched process tree, identify the root launcher PID and use PowerShell-native process handling. During verification, the root BAT `cmd.exe` PID was written to:

```text
portable-data\launcher\current-launcher.pid
```

If that file exists and points to the active launcher, this is the direct stop command:

```powershell
$pid = Get-Content -LiteralPath .\portable-data\launcher\current-launcher.pid
taskkill /PID $pid /T /F
```

Re-check for remaining `artisan serve` processes afterwards:

```powershell
Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -like '*artisan*serve*' -and $_.CommandLine -like '*Firefly III*' } |
  Select-Object ProcessId,CommandLine
```

## 2026-06-24 MoneyWiz Trial Migration

The local MoneyWiz 3 source DB was identified as:

```text
C:\Users\rcgok\AppData\Local\SilverWiz\MoneyWiz\moneywiz-release.db
```

Observed MoneyWiz install: `MoneyWiz - 1`, version `3.7.2.835`. Source counts were `Accounts=140`, `Transactions=24537`, `Categories=135`, `Payees=93`, `Tags=27`, `CategoryAssigments=1689`, `TagAssignments=1366`.

Trial workspace:

```text
H:\Opencode IDE\Firefly III\portable-data\migration-trials\moneywiz-20260624-194847
```

The old `hanshsieh/moneywiz-to-firefly` converter was patched only inside the ignored trial workspace to handle the installed MoneyWiz schema and normalize names. The old Firefly API endpoints used by that repo are still present in the local Firefly v1 API, but the fastest successful path was a trial-only direct SQL batch importer after generating normalized payloads.

Successful trial evidence:

- Full payload: `trial-payload-full.json`
- Full direct SQL report: `trial-direct-sql-report-full.json`
- Created in throwaway DB: 92 categories, 140 MoneyWiz accounts, 3 Firefly system counterpart accounts, 16,622 transaction journals, 25 tags.
- Runtime: 14.77 seconds for import; 146.85 seconds for Firefly running-balance refresh.
- Structural verification after refresh: `journals_without_two_legs=0`, `unbalanced=0`, `missing_accounts=0`, `missing_groups=0`, `missing_currency=0`, `dirty=0`.
- Real DB remained unchanged after trial: `accounts=8`, `categories=0`, `transaction_journals=1`, `transactions=2`, `tags=0`, `oauth_access_tokens=0`.

Remaining gate before real import:

- 7,915 MoneyWiz transaction rows are outside the current converter's importable subset and need review. These are mainly zero-amount rows, transfer counterpart rows, and unsupported investment-style rows.
- Per-account MoneyWiz-vs-Firefly balance comparison is still pending.

## 2026-06-28 MoneyWiz Read-Only Archive Pivot

- MoneyWiz Mode is now a read-only archive browser backed by `portable-data/archive/moneywiz-readonly.sqlite`.
- Layout-only state is stored at `portable-data/archive/moneywiz-layout-preferences.json`.
- Firefly's main SQLite database remains the active finance database and must not receive MoneyWiz archive accounts, groups, transactions, categories, tags, or recurrences.
- MoneyWiz UI keeps read-only account browsing, date range, search, running balance, net worth/liabilities, expand/collapse, and layout-only rearrange.
- MoneyWiz UI disables accounting writes: account/group create/edit/delete, transaction create/edit/delete/duplicate, set pending, make scheduled, adjust balance, and recurrence actions.
- Fresh archive import on 2026-06-28 from `C:\Users\rcgok\AppData\Local\SilverWiz\MoneyWiz\moneywiz-release.db`: `accounts=140`, `transactions=24539`, `net_worth=-2868519.82`, `liabilities=10574284.8`, `balance_mismatches=0`.
- Verification commands: `portable/runtime/php/php.exe vendor/bin/phpunit --no-coverage tests/unit/Support/MoneyWizArchive/MoneyWizLayoutPreferencesTest.php tests/unit/Support/MoneyWizArchive/MoneyWizArchiveImporterTest.php tests/unit/Support/MoneyWizArchive/MoneyWizArchiveRepositoryTest.php tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php`, `npm --workspace resources/assets/v2 test`, `npm --workspace resources/assets/v2 run build`.

## 2026-06-28 Firefly Reset And Fresh MoneyWiz Archive Import

- Backed up the pre-reset active files to `portable-data/backups/reset-20260628-014020/`.
- Replaced `portable-data/database/firefly.sqlite` with a brand-new initialized SQLite database using `firefly-iii:create-database`, `migrate --seed --force --no-interaction`, `firefly-iii:laravel-passport-keys`, and `firefly-iii:upgrade-database`.
- Confirmed Firefly user/finance tables are empty after reset: `users=0`, `accounts=0`, `object_groups=0`, `transaction_journals=0`, `transactions=0`, `categories=0`, `tags=0`.
- Removed the previous active MoneyWiz archive DB and layout preferences, then re-imported from current MoneyWiz source `C:\Users\rcgok\AppData\Local\SilverWiz\MoneyWiz\moneywiz-release.db`.
- Fresh archive result after the opening-balance correction: `accounts=140`, `transactions=24539`, `net_worth=-2868519.82`, `liabilities=10574284.8`, `balance_mismatches=0`, `missing_account_transactions=0`.
- Do not write to `portable-data\database\firefly.sqlite` until the user confirms target DB/profile and replacement strategy.

## 2026-06-28 MoneyWiz Opening Balance Correction

- Root cause for visible account-balance deltas: the archive importer stored `current_balance` as `SUM(Transactions.Amount)` and ignored `Accounts.OpeningBalance`.
- Correct archive formula is now `current_balance = Accounts.OpeningBalance + SUM(Transactions.Amount)`.
- Transaction running balances now start from each account's `OpeningBalance`.
- The archive `balance_mismatches` audit now compares `current_balance` against `opening_balance + transaction sum`, not transaction sum alone.
- Backed up the pre-correction archive to `portable-data/backups/moneywiz-archive-opening-balance-20260628-035934/`.
- Re-imported from current MoneyWiz source `C:\Users\rcgok\AppData\Local\SilverWiz\MoneyWiz\moneywiz-release.db`.
- Verification result: `source_accounts=140`, `archive_accounts=140`, `archive_transactions=24539`, `formula_mismatches=0`, `networth_archive=-2868519.82`, `current_accounts_total=4108308.54`.
- Firefly main DB remained unchanged by the archive re-import: `portable-data/database/firefly.sqlite` last write stayed `28-06-2026 03:49:16`.

Launcher change in the same session:

- `Start Firefly III Portable.bat` now starts the PowerShell launcher hidden and exits immediately instead of keeping a visible command window open.
- `Start Firefly III Portable.vbs` was added for a true no-console double-click launch. A `.bat` can still flash briefly because Windows launches batch files via `cmd.exe`.
