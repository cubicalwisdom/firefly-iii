# MoneyWiz To Firefly Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate the local MoneyWiz 3 database into Firefly III portable with a clean, verified, reversible process.

**Architecture:** Keep MoneyWiz source data read-only, import only into a copied/throwaway Firefly SQLite database first, and verify API compatibility plus financial totals before touching the real portable Firefly database. Adapt the old `hanshsieh/moneywiz-to-firefly` TypeScript converter only where evidence proves the installed MoneyWiz or Firefly API differs.

**Tech Stack:** Windows PowerShell, SQLite, Node.js/TypeScript converter, Firefly III portable PHP/Laravel app, Firefly III REST API v1.

---

## Current Evidence

- Firefly workspace: `H:\Opencode IDE\Firefly III`
- Firefly branch: `portable-firefly-iii`
- Firefly HEAD observed: `0559455ab2 Fix portable sidebar assets and logout flow`
- Firefly version observed from repo/tag/error output: `v6.6.3-50-g0559455ab2`; upstream tags include `v6.6.3`.
- Portable PHP: `H:\Opencode IDE\Firefly III\portable\runtime\php\php.exe`, PHP `8.5.7`.
- Portable DB: `H:\Opencode IDE\Firefly III\portable-data\database\firefly.sqlite`
- Portable DB counts before trial: `users=2`, `accounts=8`, `transaction_journals=1`, `categories=0`, `oauth_access_tokens=0`.
- Real portable DB verification after trial: `accounts=8`, `categories=0`, `transaction_journals=1`, `transactions=2`, `tags=0`, `oauth_access_tokens=0`; the real DB was not modified by the trial.
- Installed MoneyWiz: `MoneyWiz - 1`, version `3.7.2.835`, publisher `SilverWiz`.
- MoneyWiz source DB candidate: `C:\Users\rcgok\AppData\Local\SilverWiz\MoneyWiz\moneywiz-release.db`
- MoneyWiz source counts: `Accounts=140`, `Transactions=24537`, `Categories=135`, `Payees=93`, `Tags=27`, `CategoryAssigments=1689`, `TagAssignments=1366`.
- Old converter checkout: `C:\WINDOWS\TEMP\codex-moneywiz-to-firefly`, commit `dd86aca`.
- Old converter calls Firefly endpoints: `GET/DELETE/POST api/v1/accounts`, `POST/GET/DELETE api/v1/categories`, `GET/POST api/v1/currencies`, `POST api/v1/transactions`.
- Current Firefly API docs checkout: `C:\WINDOWS\TEMP\codex-firefly-api-docs`, commit `464edd8`.
- Current API spec checked: `dist/firefly-iii-v6.6.2-v1.yaml`; latest upstream Firefly tag observed is `v6.6.3`, while API docs latest packaged stable spec observed is `v6.6.2`.
- API compatibility result: the old converter's Firefly endpoints are still present in the current v1 API. Account create now explicitly supports `opening_balance` and `opening_balance_date`, plus `virtual_balance`; transaction create supports split transactions, `error_if_duplicate_hash`, `apply_rules`, `fire_webhooks`, notes, tags, category names, internal references, and foreign currency fields.
- Blocker found: the installed MoneyWiz DB schema uses plural/capitalized tables and different columns (`Accounts`, `Transactions`, `Categories`, `Payees`, `Tags`, `CategoryAssigments`, `TagAssignments`), while the old converter models expect names such as `Account`, `Category`, `Tag` and string transaction type names. The old converter cannot be run unchanged against this MoneyWiz DB.
- Trial workspace: `H:\Opencode IDE\Firefly III\portable-data\migration-trials\moneywiz-20260624-194847`.
- Trial-only converter test passed: `npx ts-node --transpile-only .\test\installed-moneywiz-schema.test.ts`.
- Trial-only converter build passed: `npm run build`.
- Dry-run transform passed: `dry-run-sample.json` with 10 category payloads, 10 account payloads, 25 transaction payloads, 0 skipped sample transactions.
- Trial-only Firefly token was generated against copied DB only; token value was not printed. The direct SQL batch importer does not require a token.
- Trial HTTP server auth had a local portable PHP limitation: the token validated inside Laravel, but the temporary PHP HTTP server returned 401. Root cause observed: portable PHP has `variables_order=GPCS`, which makes `$_ENV` empty for Laravel `artisan serve` relay. Trial import therefore used Firefly's Laravel HTTP kernel in-process, still hitting `/api/v1/*` routes/controllers/validation against the copied SQLite DB.
- Initial trial failure found and fixed: MoneyWiz account/category/transaction names contain non-breaking spaces; Firefly account matching requires normalized names. Trial converter now normalizes `\u00a0` and repeated whitespace to single regular spaces.
- Normalized bounded trial import passed through Firefly API routes: 92 categories created, 140 accounts created, 50 transactions created, 1 existing currency skipped, 0 failures. Report: `trial-import-report-normalized-50.json`.
- Trial DB counts after normalized bounded import: `accounts=150`, `categories=92`, `transaction_journals=51`, `transactions=102`, `tags=3`, `oauth_access_tokens=1`.
- Full normalized payload generated: 1 currency, 92 categories, 140 accounts, 16,622 importable transactions, and 7,915 skipped source rows. Skips are currently the converter boundary and must be reviewed before real import.
- Direct SQL batch trial passed against throwaway DB copy: 92 categories, 140 MoneyWiz accounts, 3 Firefly system counterpart accounts, 16,622 transaction journals, and 25 tags created with 0 failures. Report: `trial-direct-sql-report-full.json`.
- Direct SQL batch runtime: 14.77 seconds for the full importable transaction set; Firefly running-balance refresh took 146.85 seconds.
- Trial DB counts after full direct SQL import and balance refresh: `accounts=151`, `categories=92`, `transaction_groups=16623`, `transaction_journals=16623`, `transactions=33246`, `tags=25`, `journal_meta=16623`, `category_transaction_journal=1670`, `tag_transaction_journal=1205`.
- Full trial structural verification passed: `journals_without_two_legs=0`, `unbalanced=0`, `missing_accounts=0`, `missing_groups=0`, `missing_currency=0`, `dirty=0`.

## Safety Rules

- Never run the old converter against the live portable Firefly DB.
- Never delete Firefly accounts/categories/transactions during trial except inside a throwaway Firefly DB copy.
- Never alter the MoneyWiz source DB; copy it before parser tests.
- Do not print or commit access tokens.
- Treat destructive Firefly API calls as blocked unless the target DB path is a verified trial copy.

## Test Plan

### Phase 1: Source Snapshot And Baseline

- [x] Copy MoneyWiz DB to an ignored trial folder.

```powershell
$trialRoot = "H:\Opencode IDE\Firefly III\portable-data\migration-trials\moneywiz-$(Get-Date -Format yyyyMMdd-HHmmss)"
New-Item -ItemType Directory -Force -Path $trialRoot | Out-Null
Copy-Item -LiteralPath "C:\Users\rcgok\AppData\Local\SilverWiz\MoneyWiz\moneywiz-release.db" -Destination "$trialRoot\moneywiz-release.db"
```

Expected: copied DB exists under `portable-data\migration-trials\...`; original MoneyWiz DB is unchanged.

- [x] Capture source counts and account/transaction type distribution.

```powershell
sqlite3 "$trialRoot\moneywiz-release.db" "select 'Accounts', count(*) from Accounts union all select 'Transactions', count(*) from Transactions union all select 'Categories', count(*) from Categories union all select 'Payees', count(*) from Payees union all select 'Tags', count(*) from Tags union all select 'CategoryAssigments', count(*) from CategoryAssigments union all select 'TagAssignments', count(*) from TagAssignments;"
sqlite3 "$trialRoot\moneywiz-release.db" "select AccountType, count(*) from Accounts group by AccountType order by count(*) desc;"
sqlite3 "$trialRoot\moneywiz-release.db" "select TransactionType, count(*) from Transactions group by TransactionType order by count(*) desc;"
```

Expected: counts match or intentionally explain drift from the initial observation.

### Phase 2: Converter Compatibility Patch

- [x] Vendor or copy the old converter into an ignored/local migration workspace, not into production app code unless it is promoted later.

```powershell
git clone --depth 1 https://github.com/hanshsieh/moneywiz-to-firefly.git "$trialRoot\moneywiz-to-firefly"
```

Expected: checkout exists and `package-lock.json` is preserved.

- [x] Add tests around the installed MoneyWiz schema.

Test cases:
- `Accounts` table maps to Firefly asset accounts.
- `Categories` with `ParentCategoryId` map to hierarchical names.
- `Transactions.TransactionType` numeric values map to withdrawal/deposit/transfer/reconcile semantics.
- `CategoryAssigments` typo table is handled exactly as installed.
- `Tags` and `TagAssignments` are mapped without using the old singular `Tag` table.

Expected: tests fail before adapter changes and pass after adapter changes.

- [x] Patch the MoneyWiz adapter only, keeping the Firefly API client conservative.

Required adapter fixes:
- Table names: `Accounts`, `AccountGroups`, `Transactions`, `Categories`, `CategoryAssigments`, `Payees`, `Tags`, `TagAssignments`, `InvestmentHoldings`.
- Column names: capitalized installed schema such as `Id`, `Name`, `AccountType`, `OpeningBalance`, `CurrencyName`, `IncludeInNetworth`, `AccountId`, `RecipientAccountId`, `SenderAccountId`, `TransactionType`, `Description`, `Notes`, `OriginalSenderAmount`, `OriginalRecipientAmount`.
- Numeric transaction type handling: map only after inspecting source rows and Firefly output on a small sample.
- Preserve `ObjectGid`/`Id` in `internal_reference` or an importer-specific external reference to support dedupe and audit.
- Normalize account/category/tag/description whitespace, especially non-breaking spaces from MoneyWiz names.
- Send explicit `currency_code` on transaction splits.

Expected: source parsing completes without writing to Firefly.

### Phase 3: Firefly Trial Target

- [x] Create a throwaway Firefly DB copy.

```powershell
$fireflyTrialDb = "$trialRoot\firefly-trial.sqlite"
Copy-Item -LiteralPath "H:\Opencode IDE\Firefly III\portable-data\database\firefly.sqlite" -Destination $fireflyTrialDb
```

Expected: copied DB exists; live DB remains untouched.

- [x] Launch Firefly against the trial DB on a local-only dynamic port.

Use the portable launcher pattern, but with environment overrides for `DB_DATABASE=$fireflyTrialDb`, `APP_URL=http://127.0.0.1:<trial-port>`, and storage/cache folders inside `$trialRoot`.

Expected: `GET /api/v1/about` returns Firefly version and API version.

Observed: temporary server launched, but bearer auth over the PHP built-in server was not reliable in this portable PHP environment. The token and API guard validated in-process, so the write trial used Laravel's HTTP kernel directly.

- [x] Generate or provide a personal access token for the trial Firefly user.

Preferred path: create it in Firefly UI under profile OAuth/personal access tokens after the trial instance is running.

Expected: token is available only in the current shell/session and never written to tracked files.

### Phase 4: API Smoke Tests

- [x] Verify current endpoints.

```powershell
$headers = @{ Authorization = "Bearer $env:FIREFLY_TOKEN"; Accept = "application/vnd.api+json" }
Invoke-RestMethod -Headers $headers -Uri "$env:FIREFLY_URL/api/v1/about"
Invoke-RestMethod -Headers $headers -Uri "$env:FIREFLY_URL/api/v1/accounts?limit=1"
Invoke-RestMethod -Headers $headers -Uri "$env:FIREFLY_URL/api/v1/categories?limit=1"
Invoke-RestMethod -Headers $headers -Uri "$env:FIREFLY_URL/api/v1/currencies?limit=1"
Invoke-RestMethod -Headers $headers -Uri "$env:FIREFLY_URL/api/v1/transactions?limit=1"
```

Expected: all return JSON without 401/404/500.

Observed through in-process API route calls: `/api/v1/about`, `/api/v1/accounts`, `/api/v1/categories`, `/api/v1/currencies`, and `/api/v1/transactions` all returned status 200 in the trial runner smoke phase.

- [ ] Probe one non-destructive validation request.

Send a deliberately invalid transaction to `/api/v1/transactions` and verify Firefly returns a validation error, proving auth and route are active without creating data.

Expected: HTTP 422-style validation response; no transaction created.

### Phase 5: Import Trial

- [x] Run a sample dry-run transform for 10 accounts, 10 categories, and 25 transactions.

Expected: generated JSON payloads pass schema sanity checks and include source references.

- [x] Import into throwaway Firefly DB only.

Order:
1. currencies
2. categories
3. asset accounts
4. transactions

Expected: no unhandled API errors; rejected rows are captured with source IDs and reasons.

Observed: normalized bounded import created 92 categories, 140 accounts, and 50 transactions with zero failures.

- [x] Run full trial import into throwaway Firefly DB.

Expected: importer completes or stops with a resumable failure report.

Observed: direct SQL batch import completed against `H:\Opencode IDE\Firefly III\portable-data\migration-trials\moneywiz-20260624-194847\firefly-trial.sqlite` with 0 failures. It imported the converter's current importable subset of 16,622 transaction journals in 14.77 seconds.

### Phase 6: Verification

- [x] Verify counts.

Compare MoneyWiz source counts to Firefly imported object counts:
- accounts created vs mapped/importable MoneyWiz accounts
- categories created vs unique mapped categories
- transactions created vs importable source transactions, excluding unsupported investment buy/sell/exchange rows if explicitly confirmed
- tags present on imported transactions

Observed after full trial: 140 MoneyWiz accounts plus 3 Firefly system counterpart accounts, 92 categories, 16,622 imported transaction journals, 33,244 imported transaction legs plus the original 2 legs, and 25 tags.

- [ ] Verify balances against MoneyWiz account totals.

For each imported asset account:
- compare MoneyWiz final balance to Firefly balance on latest transaction date
- record exact difference
- investigate any non-zero material difference

Observed so far: Firefly running-balance recalculation completed and cleared all dirty flags. Per-account balance comparison to MoneyWiz final balances is still pending.

- [ ] Verify representative samples.

Sample at least:
- 5 withdrawals
- 5 deposits
- 5 transfers
- all reconciliation rows
- all transaction types with count below 10
- 5 split/category-assigned transactions
- 5 tagged transactions
- the investment account

Expected: source date, amount, account, payee, notes, tags, and category mapping are explainable in Firefly.

### Phase 7: Real Import Gate

- [ ] Stop before real import and report:
- trial DB path
- converter commit/path
- source counts
- import counts
- skipped rows with reasons
- account balance diff table
- sample verification results
- exact command used for import

Real import proceeds only after the user confirms:
- target Firefly DB
- whether existing Firefly data may be replaced or a new clean profile/DB should be used
- how unsupported investment and loan-like records should be handled
- which Firefly user/admin account owns the imported data

## Immediate Blockers

1. Full trial has run for the current converter's importable subset: 16,622 imported and 7,915 skipped. The skipped rows still need semantic review before real import.
2. Need a user decision before any real Firefly write: clean copied DB/profile import is safer than deleting existing accounts in the current portable DB.
3. Need an explicit decision for unsupported/low-frequency MoneyWiz transaction types before full import: the old converter skips transfer-deposit counterpart rows and investment buy/sell/exchange rows by design.

## Recommended Next Action

Review skipped rows and run the per-account MoneyWiz-vs-Firefly balance comparison on the full trial DB. Do not import into the real portable Firefly DB until the user explicitly confirms the target DB/profile and replacement strategy.
