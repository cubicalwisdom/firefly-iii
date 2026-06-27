# MoneyWiz Read-Only Archive Pivot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the existing MoneyWiz Mode UI into a read-only archive browser backed by a separate SQLite snapshot under `portable-data`, leaving Firefly's database and APIs clean for normal Firefly use.

**Architecture:** Keep the current MoneyWiz page shell and visual layout, but replace Firefly account/transaction API reads with archive-only endpoints backed by `portable-data/archive/moneywiz-readonly.sqlite`. Disable all accounting writes in the MoneyWiz UI; persist only harmless layout state to `portable-data/archive/moneywiz-layout-preferences.json`. Future active Firefly input/view customization must be a separate page and is outside this plan.

**Tech Stack:** Laravel controllers/services, direct read-only PDO SQLite access, JSON file layout preferences under portable data, Blade v2 MoneyWiz page, Alpine.js, existing v2 Node tests, PHPUnit integration tests, portable Electron unchanged except for already-present Home menu work.

---

## Current State And Scope Boundary

Current branch: `portable-firefly-iii`.

Current working tree is dirty from the previous MoneyWiz feedback implementation. Do not revert it blindly. This plan assumes the implementer will work with those changes and remove or repurpose only the Firefly-writing pieces that conflict with the read-only pivot.

The user-approved pivot is:

- MoneyWiz Mode remains visually close to the current UI.
- MoneyWiz archive data lives in `portable-data/archive/moneywiz-readonly.sqlite`.
- MoneyWiz archive data must not be imported into Firefly's primary SQLite database.
- MoneyWiz Mode must not create, edit, delete, schedule, reconcile, reorder, or otherwise mutate Firefly accounts, transactions, object groups, categories, tags, recurrences, or preferences.
- MoneyWiz archive DB is immutable after import.
- Layout-only settings may be written to `portable-data/archive/moneywiz-layout-preferences.json`.
- UI-only rearrange is allowed by saving display order in the layout preferences file.
- Firefly remains the active finance app.
- A future active Firefly custom income/expense/transfer page is separate and not part of this plan.

## File Map

Archive backend:

- Create `app/Support/MoneyWizArchive/MoneyWizArchivePaths.php`
  - Resolves `portable-data/archive/moneywiz-readonly.sqlite` and `portable-data/archive/moneywiz-layout-preferences.json`.
- Create `app/Support/MoneyWizArchive/MoneyWizArchiveRepository.php`
  - Opens the archive SQLite file read-only.
  - Reads groups, accounts, transactions, categories, tags, currencies, and summary values.
  - Throws a clear archive-missing exception when the snapshot has not been imported yet.
- Create `app/Support/MoneyWizArchive/MoneyWizLayoutPreferences.php`
  - Reads and writes layout-only JSON preferences atomically.
  - Stores collapsed groups, selected account, group order, account order, date mode, date range, and display options.
- Create `app/Http/Controllers/MoneyWiz/ArchiveController.php`
  - Serves read-only archive payloads and layout preference updates.
- Modify `app/Http/Controllers/MoneyWiz/IndexController.php`
  - Preloads archive accounts instead of Firefly account payload.
- Modify `routes/web.php`
  - Remove or stop using Firefly-writing MoneyWiz routes.
  - Add read-only archive routes and layout-preference route.
- Keep `app/Http/Controllers/MoneyWiz/AccountDataController.php` only if other committed work still references it; otherwise remove it during execution after tests prove no route uses it.

Archive import:

- Create `app/Console/Commands/MoneyWiz/ImportArchiveCommand.php`
  - Converts a MoneyWiz source SQLite DB into `portable-data/archive/moneywiz-readonly.sqlite`.
- Modify `routes/console.php` or command registration if this Firefly version requires manual command discovery.
- Create `tests/fixtures/moneywiz/archive-source.sqlite` only if test setup cannot generate the source DB dynamically.

Frontend:

- Modify `resources/assets/v2/src/pages/moneywiz/api.js`
  - Remove Firefly `/api/v1/*` calls from MoneyWiz Mode.
  - Add archive read calls and layout preference calls.
- Modify `resources/assets/v2/src/pages/moneywiz/index.js`
  - Disable write actions.
  - Keep search, selection, date filtering, running balance, net worth/liabilities, expand/collapse, and UI rearrange.
  - Save rearrange to layout preferences, not Firefly.
- Modify `resources/assets/v2/src/pages/moneywiz/state.js`
  - Normalize archive payload shape.
  - Apply layout order preferences to immutable archive records.
- Modify `resources/assets/v2/src/pages/moneywiz/transactions.js`
  - Keep read-only row normalization and running balances.
  - Remove pending/schedule/edit/delete payload builders from MoneyWiz Mode.
- Modify `resources/views/v2/moneywiz/index.blade.php`
  - Hide or disable all write controls.
  - Keep read-only controls visible.
- Modify `resources/assets/v2/src/pages/moneywiz/moneywiz.scss`
  - Add disabled/read-only visual states.
- Modify `resources/assets/v2/test/moneywiz.test.js`
  - Assert no write buttons or Firefly write calls remain in MoneyWiz Mode.

Backend tests:

- Create `tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php`.
- Create `tests/unit/Support/MoneyWizArchive/MoneyWizArchiveRepositoryTest.php`.
- Create `tests/unit/Support/MoneyWizArchive/MoneyWizLayoutPreferencesTest.php`.
- Create `tests/unit/Console/MoneyWiz/ImportArchiveCommandTest.php` if command tests are practical in this repo; otherwise cover importer service directly.

Docs:

- Modify `docs/superpowers/specs/2026-06-25-moneywiz-mode-design.md`
  - Mark the old Firefly-backed MoneyWiz design superseded by the read-only archive pivot.
- Modify `docs/superpowers/plans/2026-06-25-moneywiz-mode-implementation.md`
  - Mark the old Firefly-backed implementation plan superseded.
- Modify `handover.md`
  - Add the final data boundary and verification commands after implementation.

## Archive SQLite Snapshot Schema

The converted archive database must be independent from Firefly. It should use stable MoneyWiz archive IDs, not Firefly IDs.

Use this target schema:

```sql
CREATE TABLE archive_metadata (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE account_groups (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    display_order INTEGER NOT NULL DEFAULT 999999
);

CREATE TABLE accounts (
    id INTEGER PRIMARY KEY,
    group_id INTEGER NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'asset',
    account_role TEXT NULL,
    currency_code TEXT NOT NULL DEFAULT 'INR',
    current_balance TEXT NOT NULL DEFAULT '0',
    include_net_worth INTEGER NOT NULL DEFAULT 1,
    display_order INTEGER NOT NULL DEFAULT 999999,
    FOREIGN KEY (group_id) REFERENCES account_groups(id)
);

CREATE TABLE transactions (
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL,
    transfer_account_id INTEGER NULL,
    type TEXT NOT NULL,
    date TEXT NOT NULL,
    description TEXT NOT NULL,
    amount TEXT NOT NULL,
    currency_code TEXT NOT NULL DEFAULT 'INR',
    source_name TEXT NULL,
    destination_name TEXT NULL,
    category_name TEXT NULL,
    payee_name TEXT NULL,
    notes TEXT NULL,
    tags_json TEXT NOT NULL DEFAULT '[]',
    running_balance TEXT NULL,
    FOREIGN KEY (account_id) REFERENCES accounts(id)
);

CREATE INDEX idx_moneywiz_archive_transactions_account_date
    ON transactions(account_id, date DESC, id DESC);

CREATE INDEX idx_moneywiz_archive_transactions_search
    ON transactions(description, category_name, payee_name);
```

The importer may add extra archive columns only when they are copied from MoneyWiz and are read-only. Do not add Firefly foreign keys.

## Layout Preferences JSON Shape

Save only display state:

```json
{
  "version": 1,
  "selectedAccountId": null,
  "collapsedGroups": {},
  "groupOrder": [],
  "accountOrder": {},
  "transactionDateMode": "range",
  "dateStart": null,
  "dateEnd": null,
  "showRunningBalance": true
}
```

Do not store balances, transaction amounts, account names, transaction descriptions, categories, or any accounting data in this JSON file.

## Task 1: Protect The Pivot With Read-Only Route Tests

**Files:**

- Create: `tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php`
- Modify: `routes/web.php`
- Read: `app/Http/Controllers/MoneyWiz/AccountDataController.php`

- [ ] **Step 1: Write failing route tests**

Create `tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php`:

```php
<?php

declare(strict_types=1);

namespace Tests\integration\Http\Controllers\MoneyWiz;

use FireflyIII\User;
use Tests\integration\TestCase;

final class ArchiveControllerTest extends TestCase
{
    public function testMoneyWizArchiveRoutesDoNotExposeFireflyWriteEndpoints(): void
    {
        $this->be($this->user());

        $this->post('/moneywiz/accounts', ['name' => 'Should not exist'])->assertStatus(405);
        $this->patch('/moneywiz/accounts/order', ['account_ids' => [1]])->assertStatus(405);
        $this->patch('/moneywiz/accounts/1', ['name' => 'Should not exist'])->assertStatus(405);
        $this->delete('/moneywiz/accounts/1')->assertStatus(405);
        $this->post('/moneywiz/groups', ['title' => 'Should not exist'])->assertStatus(405);
        $this->patch('/moneywiz/groups/order', ['group_ids' => [1]])->assertStatus(405);
        $this->patch('/moneywiz/groups/1', ['title' => 'Should not exist'])->assertStatus(405);
        $this->delete('/moneywiz/groups/1')->assertStatus(405);
    }

    public function testMoneyWizArchiveReadRoutesRequireAuthentication(): void
    {
        $this->get('/moneywiz/archive/accounts-data')->assertRedirect();
        $this->get('/moneywiz/archive/transactions?account_id=1')->assertRedirect();
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
vendor/bin/phpunit tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php
```

Expected: FAIL because the Firefly-writing MoneyWiz routes still exist or archive routes are missing.

- [ ] **Step 3: Replace MoneyWiz write routes with archive routes**

In `routes/web.php`, inside the authenticated home controller group, replace the current MoneyWiz route block with:

```php
Route::get('/moneywiz', ['uses' => 'MoneyWiz\IndexController@index', 'as' => 'moneywiz.index']);
Route::get('/moneywiz/archive/accounts-data', ['uses' => 'MoneyWiz\ArchiveController@accounts', 'as' => 'moneywiz.archive.accounts']);
Route::get('/moneywiz/archive/transactions', ['uses' => 'MoneyWiz\ArchiveController@transactions', 'as' => 'moneywiz.archive.transactions']);
Route::get('/moneywiz/archive/layout-preferences', ['uses' => 'MoneyWiz\ArchiveController@layoutPreferences', 'as' => 'moneywiz.archive.layout-preferences']);
Route::put('/moneywiz/archive/layout-preferences', ['uses' => 'MoneyWiz\ArchiveController@saveLayoutPreferences', 'as' => 'moneywiz.archive.layout-preferences.save']);
```

Do not add POST/PATCH/DELETE routes for archive accounts, archive groups, archive transactions, or Firefly objects.

- [ ] **Step 4: Run route test again**

Run:

```powershell
vendor/bin/phpunit tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php
```

Expected: route tests still fail because `ArchiveController` does not exist yet, but the old write route assertions should no longer hit the old controller.

- [ ] **Step 5: Commit route boundary**

After the controller from Task 3 exists and tests pass, commit this task with the related controller files:

```powershell
git add routes/web.php tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php
git commit -m "Pivot MoneyWiz routes to read-only archive" -m "Assisted-by: GPT-5 via Codex"
```

## Task 2: Add Archive Path And Layout Preference Stores

**Files:**

- Create: `app/Support/MoneyWizArchive/MoneyWizArchivePaths.php`
- Create: `app/Support/MoneyWizArchive/MoneyWizLayoutPreferences.php`
- Create: `tests/unit/Support/MoneyWizArchive/MoneyWizLayoutPreferencesTest.php`

- [ ] **Step 1: Write failing layout preference tests**

Create `tests/unit/Support/MoneyWizArchive/MoneyWizLayoutPreferencesTest.php`:

```php
<?php

declare(strict_types=1);

namespace Tests\unit\Support\MoneyWizArchive;

use FireflyIII\Support\MoneyWizArchive\MoneyWizArchivePaths;
use FireflyIII\Support\MoneyWizArchive\MoneyWizLayoutPreferences;
use PHPUnit\Framework\TestCase;

final class MoneyWizLayoutPreferencesTest extends TestCase
{
    public function testDefaultsAreReturnedWhenPreferenceFileDoesNotExist(): void
    {
        $root  = sys_get_temp_dir().DIRECTORY_SEPARATOR.'moneywiz-layout-'.bin2hex(random_bytes(4));
        $paths = new MoneyWizArchivePaths($root);
        $store = new MoneyWizLayoutPreferences($paths);

        self::assertSame([
            'version'             => 1,
            'selectedAccountId'   => null,
            'collapsedGroups'     => [],
            'groupOrder'          => [],
            'accountOrder'        => [],
            'transactionDateMode' => 'range',
            'dateStart'           => null,
            'dateEnd'             => null,
            'showRunningBalance'  => true,
        ], $store->read());
    }

    public function testOnlyLayoutKeysArePersisted(): void
    {
        $root  = sys_get_temp_dir().DIRECTORY_SEPARATOR.'moneywiz-layout-'.bin2hex(random_bytes(4));
        $paths = new MoneyWizArchivePaths($root);
        $store = new MoneyWizLayoutPreferences($paths);

        $store->write([
            'selectedAccountId' => 42,
            'collapsedGroups'   => ['7' => true],
            'groupOrder'        => [7, 8],
            'accountOrder'      => ['7' => [42, 43]],
            'accountName'       => 'Must not be saved',
            'balance'           => '999',
        ]);

        self::assertSame([
            'version'             => 1,
            'selectedAccountId'   => 42,
            'collapsedGroups'     => ['7' => true],
            'groupOrder'          => [7, 8],
            'accountOrder'        => ['7' => [42, 43]],
            'transactionDateMode' => 'range',
            'dateStart'           => null,
            'dateEnd'             => null,
            'showRunningBalance'  => true,
        ], $store->read());
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```powershell
vendor/bin/phpunit tests/unit/Support/MoneyWizArchive/MoneyWizLayoutPreferencesTest.php
```

Expected: FAIL because the two support classes do not exist.

- [ ] **Step 3: Create path resolver**

Create `app/Support/MoneyWizArchive/MoneyWizArchivePaths.php`:

```php
<?php

declare(strict_types=1);

namespace FireflyIII\Support\MoneyWizArchive;

final class MoneyWizArchivePaths
{
    public function __construct(private readonly ?string $dataRoot = null) {}

    public function archiveDirectory(): string
    {
        return $this->portableDataRoot().DIRECTORY_SEPARATOR.'archive';
    }

    public function archiveDatabase(): string
    {
        return $this->archiveDirectory().DIRECTORY_SEPARATOR.'moneywiz-readonly.sqlite';
    }

    public function layoutPreferences(): string
    {
        return $this->archiveDirectory().DIRECTORY_SEPARATOR.'moneywiz-layout-preferences.json';
    }

    private function portableDataRoot(): string
    {
        if (null !== $this->dataRoot) {
            return $this->dataRoot;
        }

        return base_path('portable-data');
    }
}
```

- [ ] **Step 4: Create layout preference store**

Create `app/Support/MoneyWizArchive/MoneyWizLayoutPreferences.php`:

```php
<?php

declare(strict_types=1);

namespace FireflyIII\Support\MoneyWizArchive;

final class MoneyWizLayoutPreferences
{
    private const DEFAULTS = [
        'version'             => 1,
        'selectedAccountId'   => null,
        'collapsedGroups'     => [],
        'groupOrder'          => [],
        'accountOrder'        => [],
        'transactionDateMode' => 'range',
        'dateStart'           => null,
        'dateEnd'             => null,
        'showRunningBalance'  => true,
    ];

    private const ALLOWED_KEYS = [
        'selectedAccountId',
        'collapsedGroups',
        'groupOrder',
        'accountOrder',
        'transactionDateMode',
        'dateStart',
        'dateEnd',
        'showRunningBalance',
    ];

    public function __construct(private readonly MoneyWizArchivePaths $paths) {}

    public function read(): array
    {
        $path = $this->paths->layoutPreferences();
        if (!is_file($path)) {
            return self::DEFAULTS;
        }

        $decoded = json_decode((string) file_get_contents($path), true);
        if (!is_array($decoded)) {
            return self::DEFAULTS;
        }

        return array_replace(self::DEFAULTS, $this->sanitize($decoded));
    }

    public function write(array $preferences): array
    {
        $next = array_replace(self::DEFAULTS, $this->sanitize($preferences));
        $dir  = $this->paths->archiveDirectory();
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }

        $tmp = $this->paths->layoutPreferences().'.tmp';
        file_put_contents($tmp, json_encode($next, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
        rename($tmp, $this->paths->layoutPreferences());

        return $next;
    }

    private function sanitize(array $preferences): array
    {
        return array_intersect_key($preferences, array_flip(self::ALLOWED_KEYS));
    }
}
```

- [ ] **Step 5: Run unit tests**

Run:

```powershell
vendor/bin/phpunit tests/unit/Support/MoneyWizArchive/MoneyWizLayoutPreferencesTest.php
```

Expected: PASS.

- [ ] **Step 6: Commit support stores**

```powershell
git add app/Support/MoneyWizArchive/MoneyWizArchivePaths.php app/Support/MoneyWizArchive/MoneyWizLayoutPreferences.php tests/unit/Support/MoneyWizArchive/MoneyWizLayoutPreferencesTest.php
git commit -m "Add MoneyWiz archive layout preferences" -m "Assisted-by: GPT-5 via Codex"
```

## Task 3: Add Read-Only SQLite Repository And Archive Controller

**Files:**

- Create: `app/Support/MoneyWizArchive/MoneyWizArchiveRepository.php`
- Create: `app/Http/Controllers/MoneyWiz/ArchiveController.php`
- Modify: `app/Http/Controllers/MoneyWiz/IndexController.php`
- Test: `tests/unit/Support/MoneyWizArchive/MoneyWizArchiveRepositoryTest.php`
- Test: `tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php`

- [ ] **Step 1: Write failing repository tests**

Create `tests/unit/Support/MoneyWizArchive/MoneyWizArchiveRepositoryTest.php`:

```php
<?php

declare(strict_types=1);

namespace Tests\unit\Support\MoneyWizArchive;

use FireflyIII\Support\MoneyWizArchive\MoneyWizArchivePaths;
use FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveRepository;
use PHPUnit\Framework\TestCase;
use PDO;

final class MoneyWizArchiveRepositoryTest extends TestCase
{
    public function testReadsAccountsAndGroupsFromArchiveDatabase(): void
    {
        $root = $this->createArchiveFixture();
        $repo = new MoneyWizArchiveRepository(new MoneyWizArchivePaths($root));

        $payload = $repo->accountsPayload([]);

        self::assertSame('Current Accounts', $payload['object_groups'][0]['title']);
        self::assertSame('ICICI S', $payload['data'][0]['attributes']['name']);
        self::assertSame('-13610.36', $payload['data'][0]['attributes']['current_balance']);
    }

    public function testReadsTransactionsForOneAccount(): void
    {
        $root = $this->createArchiveFixture();
        $repo = new MoneyWizArchiveRepository(new MoneyWizArchivePaths($root));

        $payload = $repo->transactionsPayload(124, '2026-06-01', '2026-06-30', '');

        self::assertSame('Transfer to Sun', $payload['data'][0]['attributes']['transactions'][0]['description']);
        self::assertSame('50000.00', $payload['data'][0]['attributes']['transactions'][0]['amount']);
    }

    private function createArchiveFixture(): string
    {
        $root = sys_get_temp_dir().DIRECTORY_SEPARATOR.'moneywiz-archive-'.bin2hex(random_bytes(4));
        $dir = $root.DIRECTORY_SEPARATOR.'archive';
        mkdir($dir, 0775, true);
        $pdo = new PDO('sqlite:'.$dir.DIRECTORY_SEPARATOR.'moneywiz-readonly.sqlite');
        $pdo->exec('CREATE TABLE account_groups (id INTEGER PRIMARY KEY, title TEXT NOT NULL, display_order INTEGER NOT NULL)');
        $pdo->exec('CREATE TABLE accounts (id INTEGER PRIMARY KEY, group_id INTEGER, name TEXT NOT NULL, type TEXT NOT NULL, account_role TEXT, currency_code TEXT NOT NULL, current_balance TEXT NOT NULL, include_net_worth INTEGER NOT NULL, display_order INTEGER NOT NULL)');
        $pdo->exec('CREATE TABLE transactions (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, transfer_account_id INTEGER, type TEXT NOT NULL, date TEXT NOT NULL, description TEXT NOT NULL, amount TEXT NOT NULL, currency_code TEXT NOT NULL, source_name TEXT, destination_name TEXT, category_name TEXT, payee_name TEXT, notes TEXT, tags_json TEXT NOT NULL, running_balance TEXT)');
        $pdo->exec("INSERT INTO account_groups VALUES (4, 'Current Accounts', 1)");
        $pdo->exec("INSERT INTO accounts VALUES (124, 4, 'ICICI S', 'asset', 'defaultAsset', 'INR', '-13610.36', 1, 1)");
        $pdo->exec("INSERT INTO transactions VALUES (1000, 124, NULL, 'withdrawal', '2026-06-25T00:00:00+00:00', 'Transfer to Sun', '50000.00', 'INR', 'ICICI S', 'Sun', NULL, NULL, NULL, '[]', '-13610.36')");

        return $root;
    }
}
```

- [ ] **Step 2: Run repository tests to verify failure**

Run:

```powershell
vendor/bin/phpunit tests/unit/Support/MoneyWizArchive/MoneyWizArchiveRepositoryTest.php
```

Expected: FAIL because the repository does not exist.

- [ ] **Step 3: Implement repository with read-only PDO**

Create `app/Support/MoneyWizArchive/MoneyWizArchiveRepository.php` with:

```php
<?php

declare(strict_types=1);

namespace FireflyIII\Support\MoneyWizArchive;

use PDO;
use RuntimeException;

final class MoneyWizArchiveRepository
{
    public function __construct(private readonly MoneyWizArchivePaths $paths) {}

    public function accountsPayload(array $layout): array
    {
        $groups   = $this->groups($layout);
        $accounts = $this->accounts($layout);

        return [
            'data'          => array_map([$this, 'accountResource'], $accounts),
            'object_groups' => $groups,
            'layout'        => $layout,
        ];
    }

    public function transactionsPayload(?int $accountId, ?string $start, ?string $end, string $search): array
    {
        $params = [];
        $where  = [];

        if (null !== $accountId) {
            $where[] = 'account_id = :account_id';
            $params['account_id'] = $accountId;
        }
        if (null !== $start && '' !== $start) {
            $where[] = 'date >= :start';
            $params['start'] = $start;
        }
        if (null !== $end && '' !== $end) {
            $where[] = 'date <= :end';
            $params['end'] = $end.'T23:59:59';
        }
        if ('' !== trim($search)) {
            $where[] = '(description LIKE :search OR category_name LIKE :search OR payee_name LIKE :search OR source_name LIKE :search OR destination_name LIKE :search)';
            $params['search'] = '%'.trim($search).'%';
        }

        $sql = 'SELECT * FROM transactions';
        if ([] !== $where) {
            $sql .= ' WHERE '.implode(' AND ', $where);
        }
        $sql .= ' ORDER BY date DESC, id DESC LIMIT 1000';

        $statement = $this->pdo()->prepare($sql);
        $statement->execute($params);

        return [
            'data' => array_map([$this, 'transactionGroupResource'], $statement->fetchAll(PDO::FETCH_ASSOC)),
        ];
    }

    private function groups(array $layout): array
    {
        $rows = $this->pdo()->query('SELECT id, title, display_order FROM account_groups ORDER BY display_order ASC, title ASC')->fetchAll(PDO::FETCH_ASSOC);
        $order = array_map('intval', $layout['groupOrder'] ?? []);
        if ([] !== $order) {
            usort($rows, static fn (array $left, array $right): int => array_search((int) $left['id'], $order, true) <=> array_search((int) $right['id'], $order, true));
        }

        return array_map(static fn (array $row): array => [
            'id'    => (int) $row['id'],
            'title' => (string) $row['title'],
            'order' => (int) $row['display_order'],
        ], $rows);
    }

    private function accounts(array $layout): array
    {
        $rows = $this->pdo()->query('SELECT * FROM accounts ORDER BY display_order ASC, name ASC')->fetchAll(PDO::FETCH_ASSOC);
        $accountOrder = $layout['accountOrder'] ?? [];
        if ([] !== $accountOrder) {
            usort($rows, static function (array $left, array $right) use ($accountOrder): int {
                $leftGroup = (string) ($left['group_id'] ?? 0);
                $rightGroup = (string) ($right['group_id'] ?? 0);
                $leftOrder = $accountOrder[$leftGroup] ?? [];
                $rightOrder = $accountOrder[$rightGroup] ?? [];
                $leftIndex = array_search((int) $left['id'], $leftOrder, true);
                $rightIndex = array_search((int) $right['id'], $rightOrder, true);

                return ($leftIndex === false ? PHP_INT_MAX : $leftIndex) <=> ($rightIndex === false ? PHP_INT_MAX : $rightIndex);
            });
        }

        return $rows;
    }

    private function accountResource(array $row): array
    {
        return [
            'id'         => (string) $row['id'],
            'type'       => 'accounts',
            'attributes' => [
                'id'                    => (string) $row['id'],
                'name'                  => (string) $row['name'],
                'type'                  => (string) $row['type'],
                'account_role'          => $row['account_role'],
                'object_group_id'       => null === $row['group_id'] ? null : (string) $row['group_id'],
                'object_group_title'    => '',
                'object_group_order'    => 999999,
                'currency_code'         => (string) $row['currency_code'],
                'primary_currency_code' => (string) $row['currency_code'],
                'current_balance'       => (string) $row['current_balance'],
                'pc_current_balance'    => null,
                'include_net_worth'     => 1 === (int) $row['include_net_worth'],
                'order'                 => (int) $row['display_order'],
            ],
        ];
    }

    private function transactionGroupResource(array $row): array
    {
        return [
            'id'         => (string) $row['id'],
            'type'       => 'transactions',
            'attributes' => [
                'group_title'  => (string) $row['description'],
                'transactions' => [[
                    'transaction_journal_id' => (string) $row['id'],
                    'type'                   => (string) $row['type'],
                    'date'                   => (string) $row['date'],
                    'description'            => (string) $row['description'],
                    'amount'                 => (string) $row['amount'],
                    'currency_code'          => (string) $row['currency_code'],
                    'source_id'              => null,
                    'source_name'            => $row['source_name'],
                    'destination_id'         => null,
                    'destination_name'       => $row['destination_name'],
                    'category_name'          => $row['category_name'],
                    'tags'                   => json_decode((string) $row['tags_json'], true) ?: [],
                    'running_balance'        => $row['running_balance'],
                ]],
            ],
        ];
    }

    private function pdo(): PDO
    {
        $path = $this->paths->archiveDatabase();
        if (!is_file($path)) {
            throw new RuntimeException('MoneyWiz archive has not been imported yet.');
        }

        $pdo = new PDO('sqlite:'.$path, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        $pdo->exec('PRAGMA query_only = ON');

        return $pdo;
    }
}
```

- [ ] **Step 4: Create archive controller**

Create `app/Http/Controllers/MoneyWiz/ArchiveController.php`:

```php
<?php

declare(strict_types=1);

namespace FireflyIII\Http\Controllers\MoneyWiz;

use FireflyIII\Http\Controllers\Controller;
use FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveRepository;
use FireflyIII\Support\MoneyWizArchive\MoneyWizLayoutPreferences;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

final class ArchiveController extends Controller
{
    public function accounts(MoneyWizArchiveRepository $archive, MoneyWizLayoutPreferences $preferences): JsonResponse
    {
        return $this->archiveResponse(fn (): array => $archive->accountsPayload($preferences->read()));
    }

    public function transactions(Request $request, MoneyWizArchiveRepository $archive): JsonResponse
    {
        return $this->archiveResponse(fn (): array => $archive->transactionsPayload(
            null === $request->query('account_id') ? null : (int) $request->query('account_id'),
            $request->query('start'),
            $request->query('end'),
            (string) $request->query('search', '')
        ));
    }

    public function layoutPreferences(MoneyWizLayoutPreferences $preferences): JsonResponse
    {
        return response()->json(['data' => $preferences->read()]);
    }

    public function saveLayoutPreferences(Request $request, MoneyWizLayoutPreferences $preferences): JsonResponse
    {
        return response()->json(['data' => $preferences->write($request->all())]);
    }

    private function archiveResponse(callable $callback): JsonResponse
    {
        try {
            return response()->json($callback());
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage(), 'data' => [], 'object_groups' => []], 404);
        }
    }
}
```

- [ ] **Step 5: Update IndexController preload**

In `app/Http/Controllers/MoneyWiz/IndexController.php`, replace the `AccountDataController` preload with:

```php
/** @var \FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveRepository $archive */
$archive = app(\FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveRepository::class);
/** @var \FireflyIII\Support\MoneyWizArchive\MoneyWizLayoutPreferences $preferences */
$preferences = app(\FireflyIII\Support\MoneyWizArchive\MoneyWizLayoutPreferences::class);

try {
    $preload = ['accounts' => $archive->accountsPayload($preferences->read())];
} catch (\RuntimeException) {
    $preload = ['accounts' => ['data' => [], 'object_groups' => [], 'layout' => $preferences->read()]];
}

return view('moneywiz.index', ['moneyWizPreload' => $preload]);
```

- [ ] **Step 6: Run backend tests**

Run:

```powershell
vendor/bin/phpunit tests/unit/Support/MoneyWizArchive/MoneyWizArchiveRepositoryTest.php tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php
```

Expected: PASS after route assertions are aligned with the new controller.

- [ ] **Step 7: Commit archive backend**

```powershell
git add app/Support/MoneyWizArchive/MoneyWizArchiveRepository.php app/Http/Controllers/MoneyWiz/ArchiveController.php app/Http/Controllers/MoneyWiz/IndexController.php tests/unit/Support/MoneyWizArchive/MoneyWizArchiveRepositoryTest.php tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php
git commit -m "Read MoneyWiz archive from separate SQLite snapshot" -m "Assisted-by: GPT-5 via Codex"
```

## Task 4: Add MoneyWiz Snapshot Import Command

**Files:**

- Create: `app/Console/Commands/MoneyWiz/ImportArchiveCommand.php`
- Create: `app/Support/MoneyWizArchive/MoneyWizArchiveImporter.php`
- Test: `tests/unit/Support/MoneyWizArchive/MoneyWizArchiveImporterTest.php`

- [ ] **Step 1: Write importer test**

Create `tests/unit/Support/MoneyWizArchive/MoneyWizArchiveImporterTest.php`:

```php
<?php

declare(strict_types=1);

namespace Tests\unit\Support\MoneyWizArchive;

use FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveImporter;
use FireflyIII\Support\MoneyWizArchive\MoneyWizArchivePaths;
use PDO;
use PHPUnit\Framework\TestCase;

final class MoneyWizArchiveImporterTest extends TestCase
{
    public function testImporterCreatesSeparateArchiveDatabase(): void
    {
        $root = sys_get_temp_dir().DIRECTORY_SEPARATOR.'moneywiz-import-'.bin2hex(random_bytes(4));
        $source = $root.DIRECTORY_SEPARATOR.'source.sqlite';
        mkdir($root, 0775, true);

        $pdo = new PDO('sqlite:'.$source);
        $pdo->exec('CREATE TABLE mz_groups (id INTEGER PRIMARY KEY, title TEXT NOT NULL, display_order INTEGER NOT NULL)');
        $pdo->exec('CREATE TABLE mz_accounts (id INTEGER PRIMARY KEY, group_id INTEGER, name TEXT NOT NULL, current_balance TEXT NOT NULL, display_order INTEGER NOT NULL)');
        $pdo->exec('CREATE TABLE mz_transactions (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, date TEXT NOT NULL, description TEXT NOT NULL, amount TEXT NOT NULL)');
        $pdo->exec("INSERT INTO mz_groups VALUES (1, 'Current Accounts', 1)");
        $pdo->exec("INSERT INTO mz_accounts VALUES (10, 1, 'Wallet', '100.00', 1)");
        $pdo->exec("INSERT INTO mz_transactions VALUES (100, 10, '2026-06-25T00:00:00+00:00', 'Opening', '100.00')");

        $importer = new MoneyWizArchiveImporter(new MoneyWizArchivePaths($root));
        $importer->import($source);

        self::assertFileExists($root.DIRECTORY_SEPARATOR.'archive'.DIRECTORY_SEPARATOR.'moneywiz-readonly.sqlite');
    }
}
```

This fixture uses normalized `mz_*` source tables to lock the target behavior. During execution, inspect the real MoneyWiz source schema and extend the importer to map the actual tables. Do not guess source column names.

- [ ] **Step 2: Run importer test to verify failure**

Run:

```powershell
vendor/bin/phpunit tests/unit/Support/MoneyWizArchive/MoneyWizArchiveImporterTest.php
```

Expected: FAIL because importer does not exist.

- [ ] **Step 3: Implement importer service**

Create `app/Support/MoneyWizArchive/MoneyWizArchiveImporter.php`:

```php
<?php

declare(strict_types=1);

namespace FireflyIII\Support\MoneyWizArchive;

use PDO;

final class MoneyWizArchiveImporter
{
    public function __construct(private readonly MoneyWizArchivePaths $paths) {}

    public function import(string $sourcePath): void
    {
        if (!is_file($sourcePath)) {
            throw new \InvalidArgumentException(sprintf('MoneyWiz source DB not found: %s', $sourcePath));
        }

        $dir = $this->paths->archiveDirectory();
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }

        $targetPath = $this->paths->archiveDatabase();
        $tmpPath = $targetPath.'.tmp';
        if (is_file($tmpPath)) {
            unlink($tmpPath);
        }

        $source = new PDO('sqlite:'.$sourcePath, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $target = new PDO('sqlite:'.$tmpPath, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

        $this->createSchema($target);
        $this->copyNormalizedFixtureTables($source, $target);

        if (is_file($targetPath)) {
            unlink($targetPath);
        }
        rename($tmpPath, $targetPath);
    }

    private function createSchema(PDO $target): void
    {
        $target->exec("CREATE TABLE archive_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
        $target->exec("CREATE TABLE account_groups (id INTEGER PRIMARY KEY, title TEXT NOT NULL, display_order INTEGER NOT NULL DEFAULT 999999)");
        $target->exec("CREATE TABLE accounts (id INTEGER PRIMARY KEY, group_id INTEGER NULL, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'asset', account_role TEXT NULL, currency_code TEXT NOT NULL DEFAULT 'INR', current_balance TEXT NOT NULL DEFAULT '0', include_net_worth INTEGER NOT NULL DEFAULT 1, display_order INTEGER NOT NULL DEFAULT 999999)");
        $target->exec("CREATE TABLE transactions (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, transfer_account_id INTEGER NULL, type TEXT NOT NULL, date TEXT NOT NULL, description TEXT NOT NULL, amount TEXT NOT NULL, currency_code TEXT NOT NULL DEFAULT 'INR', source_name TEXT NULL, destination_name TEXT NULL, category_name TEXT NULL, payee_name TEXT NULL, notes TEXT NULL, tags_json TEXT NOT NULL DEFAULT '[]', running_balance TEXT NULL)");
        $target->exec("CREATE INDEX idx_moneywiz_archive_transactions_account_date ON transactions(account_id, date DESC, id DESC)");
        $target->exec("CREATE INDEX idx_moneywiz_archive_transactions_search ON transactions(description, category_name, payee_name)");
        $target->prepare("INSERT INTO archive_metadata (key, value) VALUES ('created_at', :created_at)")->execute(['created_at' => now()->toIso8601String()]);
    }

    private function copyNormalizedFixtureTables(PDO $source, PDO $target): void
    {
        foreach ($source->query('SELECT id, title, display_order FROM mz_groups')->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $target->prepare('INSERT INTO account_groups (id, title, display_order) VALUES (:id, :title, :display_order)')->execute($row);
        }
        foreach ($source->query('SELECT id, group_id, name, current_balance, display_order FROM mz_accounts')->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $target->prepare("INSERT INTO accounts (id, group_id, name, type, account_role, currency_code, current_balance, include_net_worth, display_order) VALUES (:id, :group_id, :name, 'asset', 'defaultAsset', 'INR', :current_balance, 1, :display_order)")->execute($row);
        }
        foreach ($source->query('SELECT id, account_id, date, description, amount FROM mz_transactions')->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $target->prepare("INSERT INTO transactions (id, account_id, type, date, description, amount, currency_code, tags_json) VALUES (:id, :account_id, 'deposit', :date, :description, :amount, 'INR', '[]')")->execute($row);
        }
    }
}
```

- [ ] **Step 4: Inspect real MoneyWiz source schema before finalizing importer**

Run against the user's real MoneyWiz DB path:

```powershell
sqlite3 "C:\Users\rcgok\AppData\Local\SilverWiz\MoneyWiz\moneywiz-release.db" ".tables"
sqlite3 "C:\Users\rcgok\AppData\Local\SilverWiz\MoneyWiz\moneywiz-release.db" ".schema Accounts"
sqlite3 "C:\Users\rcgok\AppData\Local\SilverWiz\MoneyWiz\moneywiz-release.db" ".schema Transactions"
```

Expected: exact source schema evidence. Replace `copyNormalizedFixtureTables()` with source-specific mapping only after this evidence is captured. If `sqlite3` is unavailable, use PHP PDO or bundled runtime to list `sqlite_master`.

- [ ] **Step 5: Add Artisan command**

Create `app/Console/Commands/MoneyWiz/ImportArchiveCommand.php`:

```php
<?php

declare(strict_types=1);

namespace FireflyIII\Console\Commands\MoneyWiz;

use FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveImporter;
use Illuminate\Console\Command;

final class ImportArchiveCommand extends Command
{
    protected $signature = 'moneywiz:import-archive {source : Path to the MoneyWiz SQLite database}';
    protected $description = 'Import a MoneyWiz SQLite database into the separate read-only MoneyWiz archive snapshot.';

    public function handle(MoneyWizArchiveImporter $importer): int
    {
        $importer->import((string) $this->argument('source'));
        $this->info('MoneyWiz archive imported to portable-data/archive/moneywiz-readonly.sqlite');

        return self::SUCCESS;
    }
}
```

- [ ] **Step 6: Run importer tests**

Run:

```powershell
vendor/bin/phpunit tests/unit/Support/MoneyWizArchive/MoneyWizArchiveImporterTest.php
```

Expected: PASS for the normalized fixture. Real MoneyWiz schema support must be verified with a trial import before final completion.

- [ ] **Step 7: Run trial import**

Run:

```powershell
php artisan moneywiz:import-archive "C:\Users\rcgok\AppData\Local\SilverWiz\MoneyWiz\moneywiz-release.db"
```

Expected:

- `portable-data/archive/moneywiz-readonly.sqlite` exists.
- Firefly's `portable-data/database/firefly.sqlite` modified time is unchanged by the import command.
- Archive DB has account and transaction row counts matching the accepted MoneyWiz import subset.

- [ ] **Step 8: Commit importer**

```powershell
git add app/Console/Commands/MoneyWiz/ImportArchiveCommand.php app/Support/MoneyWizArchive/MoneyWizArchiveImporter.php tests/unit/Support/MoneyWizArchive/MoneyWizArchiveImporterTest.php
git commit -m "Import MoneyWiz data into a separate archive snapshot" -m "Assisted-by: GPT-5 via Codex"
```

## Task 5: Disconnect Frontend From Firefly Write APIs

**Files:**

- Modify: `resources/assets/v2/src/pages/moneywiz/api.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/index.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/transactions.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/state.js`
- Test: `resources/assets/v2/test/moneywiz.test.js`

- [ ] **Step 1: Write failing frontend API boundary tests**

In `resources/assets/v2/test/moneywiz.test.js`, add:

```js
test('MoneyWiz API helper does not call Firefly write endpoints', () => {
    const api = fs.readFileSync(path.join(repoRoot, 'resources/assets/v2/src/pages/moneywiz/api.js'), 'utf8');

    assert.doesNotMatch(api, /api\.post\('\/api\/v1\/transactions'/);
    assert.doesNotMatch(api, /api\.put\(`\/api\/v1\/transactions/);
    assert.doesNotMatch(api, /api\.delete\(`\/api\/v1\/transactions/);
    assert.doesNotMatch(api, /moneyWizPost\('/);
    assert.doesNotMatch(api, /moneyWizPatch\('/);
    assert.match(api, /\/moneywiz\/archive\/accounts-data/);
    assert.match(api, /\/moneywiz\/archive\/transactions/);
    assert.match(api, /\/moneywiz\/archive\/layout-preferences/);
});

test('MoneyWiz UI keeps write actions disabled in archive mode', () => {
    const blade = fs.readFileSync(path.join(repoRoot, 'resources/views/v2/moneywiz/index.blade.php'), 'utf8');

    assert.doesNotMatch(blade, /openGroupModal/);
    assert.doesNotMatch(blade, /openAccountModal/);
    assert.doesNotMatch(blade, /duplicateTransaction/);
    assert.doesNotMatch(blade, /deleteTransaction/);
    assert.doesNotMatch(blade, /setTransactionPending/);
    assert.doesNotMatch(blade, /makeScheduled/);
    assert.match(blade, /Read-only archive/);
});
```

- [ ] **Step 2: Run frontend tests to verify failure**

Run:

```powershell
npm --workspace resources/assets/v2 test
```

Expected: FAIL because current MoneyWiz frontend still has Firefly write endpoints and write buttons.

- [ ] **Step 3: Replace MoneyWiz API helper**

Replace `resources/assets/v2/src/pages/moneywiz/api.js` with read-only archive calls:

```js
import {api} from '../../boot/axios.js';

function csrfHeaders() {
    const token = document.head.querySelector('meta[name="csrf-token"]')?.content;

    return token ? {'X-CSRF-TOKEN': token} : {};
}

export function listMoneyWizAccounts() {
    return api.get('/moneywiz/archive/accounts-data').then(response => response.data);
}

export function listArchiveTransactions(params = {}) {
    return api.get('/moneywiz/archive/transactions', {params}).then(response => response.data);
}

export function loadArchiveLayoutPreferences() {
    return api.get('/moneywiz/archive/layout-preferences').then(response => response.data.data);
}

export function saveArchiveLayoutPreferences(payload) {
    return api.put('/moneywiz/archive/layout-preferences', payload, {headers: csrfHeaders()}).then(response => response.data.data);
}
```

- [ ] **Step 4: Update `index.js` imports and write actions**

In `resources/assets/v2/src/pages/moneywiz/index.js`:

- Import only `listMoneyWizAccounts`, `listArchiveTransactions`, `loadArchiveLayoutPreferences`, and `saveArchiveLayoutPreferences`.
- Remove imports for transaction create/update/delete, recurrence, account create/update/delete, group create/update/delete, categories, tags, and currencies from MoneyWiz Mode.
- Keep `loadTransactions()` but use:

```js
const response = await fetchAllPages(
    nextParams => listArchiveTransactions({
        ...nextParams,
        account_id: this.selectedAccountId,
        search: this.transactionSearch.trim(),
    }),
    params
);
```

- Replace account/group drag persistence with layout preference persistence:

```js
async saveLayoutOrder() {
    this.preferences.groupOrder = this.accountGroups.map(group => group.id).filter(id => id !== null);
    this.preferences.accountOrder = Object.fromEntries(
        this.accountGroups.map(group => [String(group.id ?? 0), group.accounts.map(account => account.id)])
    );
    await saveArchiveLayoutPreferences(this.preferences);
}
```

- Change `dropGroup()` and `moveDraggedAccount()` to mutate only local `accountGroups`, then call `saveLayoutOrder()`.
- Replace write actions with inert methods:

```js
archiveWriteDisabled() {
    return false;
}
```

Do not leave methods that call Firefly write APIs.

- [ ] **Step 5: Update view to remove write controls**

In `resources/views/v2/moneywiz/index.blade.php`:

- Replace sidebar add buttons with a small read-only label:

```html
<span class="mw-readonly-badge">Read-only archive</span>
```

- Remove row buttons for Duplicate and Options.
- Remove quick add button and quick menu from the register footer.
- Keep account selection, group collapse/expand, date controls, search, register rows, sidebar totals, and running balance.

- [ ] **Step 6: Keep disabled styles**

In `resources/assets/v2/src/pages/moneywiz/moneywiz.scss`, add:

```scss
.mw-readonly-badge {
    flex: 0 0 auto;
    padding: 3px 6px;
    border: 1px solid rgb(255 255 255 / 18%);
    color: #dbe4ef;
    font-size: .72rem;
    font-weight: 700;
}
```

- [ ] **Step 7: Run frontend tests**

Run:

```powershell
npm --workspace resources/assets/v2 test
```

Expected: PASS.

- [ ] **Step 8: Commit frontend read-only pivot**

```powershell
git add resources/assets/v2/src/pages/moneywiz/api.js resources/assets/v2/src/pages/moneywiz/index.js resources/assets/v2/src/pages/moneywiz/transactions.js resources/assets/v2/src/pages/moneywiz/state.js resources/views/v2/moneywiz/index.blade.php resources/assets/v2/src/pages/moneywiz/moneywiz.scss resources/assets/v2/test/moneywiz.test.js
git commit -m "Make MoneyWiz mode a read-only archive UI" -m "Assisted-by: GPT-5 via Codex"
```

## Task 6: Remove Firefly Data Coupling And Mark Old Design Superseded

**Files:**

- Modify or delete: `app/Http/Controllers/MoneyWiz/AccountDataController.php`
- Modify: `docs/superpowers/specs/2026-06-25-moneywiz-mode-design.md`
- Modify: `docs/superpowers/plans/2026-06-25-moneywiz-mode-implementation.md`
- Modify: `handover.md`

- [ ] **Step 1: Search for remaining Firefly-coupled MoneyWiz references**

Run:

```powershell
rg -n "MoneyWiz\\\\AccountDataController|/moneywiz/accounts|/moneywiz/groups|createMoneyWiz|updateMoneyWiz|deleteMoneyWiz|reorderMoneyWiz|createTransaction|updateTransaction|deleteTransactionGroup|/api/v1/transactions|/api/v1/accounts|/api/v1/recurrences|recurring/create" app routes resources tests docs -S
```

Expected: only old superseded docs and unrelated global Firefly code remain. No active MoneyWiz route or frontend code should call those write paths.

- [ ] **Step 2: Remove unused AccountDataController if safe**

If `rg` shows no active references outside superseded docs, delete `app/Http/Controllers/MoneyWiz/AccountDataController.php`.

If there are active references, change them to `ArchiveController` and rerun the search.

- [ ] **Step 3: Mark old spec superseded**

At the top of `docs/superpowers/specs/2026-06-25-moneywiz-mode-design.md`, add:

```markdown
> Superseded on 2026-06-28 by the MoneyWiz read-only archive pivot. MoneyWiz Mode no longer writes to Firefly APIs or stores MoneyWiz archive data in Firefly tables. The current target is a read-only archive SQLite snapshot at `portable-data/archive/moneywiz-readonly.sqlite` plus layout preferences at `portable-data/archive/moneywiz-layout-preferences.json`.
```

- [ ] **Step 4: Mark old implementation plan superseded**

At the top of `docs/superpowers/plans/2026-06-25-moneywiz-mode-implementation.md`, add the same superseded note.

- [ ] **Step 5: Update handover**

Append to `handover.md`:

```markdown
## 2026-06-28 MoneyWiz Read-Only Archive Pivot

- MoneyWiz Mode is now a read-only archive browser.
- Archive DB path: `portable-data/archive/moneywiz-readonly.sqlite`.
- Layout preferences path: `portable-data/archive/moneywiz-layout-preferences.json`.
- Firefly DB remains the active finance database and must not receive MoneyWiz archive accounts, groups, transactions, categories, tags, or recurrences.
- MoneyWiz UI keeps read-only account browsing, date range, search, running balance, net worth/liabilities, expand/collapse, and layout-only rearrange.
- MoneyWiz UI disables accounting writes: account/group create/edit/delete, transaction create/edit/delete/duplicate, set pending, make scheduled, adjust balance, recurrence actions.
- Verification:
  - `vendor/bin/phpunit tests/unit/Support/MoneyWizArchive tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php`
  - `npm --workspace resources/assets/v2 test`
  - `npm --workspace resources/assets/v2 run build`
```

- [ ] **Step 6: Commit cleanup docs**

```powershell
git add app/Http/Controllers/MoneyWiz/AccountDataController.php docs/superpowers/specs/2026-06-25-moneywiz-mode-design.md docs/superpowers/plans/2026-06-25-moneywiz-mode-implementation.md handover.md
git commit -m "Document MoneyWiz read-only archive boundary" -m "Assisted-by: GPT-5 via Codex"
```

If `AccountDataController.php` was deleted, `git add -A app/Http/Controllers/MoneyWiz/AccountDataController.php` instead of the plain `git add` path.

## Task 7: End-To-End Verification

**Files:**

- Read: `routes/web.php`
- Read: `resources/assets/v2/src/pages/moneywiz/api.js`
- Read: `portable-data/archive/moneywiz-readonly.sqlite`
- Read: `portable-data/archive/moneywiz-layout-preferences.json`
- Modify: `handover.md` only if verification evidence needs final notes.

- [ ] **Step 1: Run backend tests**

Run:

```powershell
vendor/bin/phpunit tests/unit/Support/MoneyWizArchive tests/integration/Http/Controllers/MoneyWiz/ArchiveControllerTest.php
```

Expected: PASS.

- [ ] **Step 2: Run frontend tests**

Run:

```powershell
npm --workspace resources/assets/v2 test
```

Expected: PASS.

- [ ] **Step 3: Build v2 assets**

Run:

```powershell
npm --workspace resources/assets/v2 run build
```

Expected: PASS. Existing Sass/vendor warnings are acceptable if unchanged from prior runs.

- [ ] **Step 4: Verify Firefly DB remains unpolluted**

Before and after archive import, record the Firefly DB modified time and MoneyWiz archive DB location:

```powershell
Get-Item -LiteralPath 'portable-data\database\firefly.sqlite' | Select-Object FullName, LastWriteTime, Length
Get-Item -LiteralPath 'portable-data\archive\moneywiz-readonly.sqlite' | Select-Object FullName, LastWriteTime, Length
```

Expected: MoneyWiz import creates or updates only `portable-data/archive/moneywiz-readonly.sqlite`. Firefly DB must not be modified by the archive import command.

- [ ] **Step 5: Verify no active MoneyWiz Firefly writes remain**

Run:

```powershell
rg -n "createMoneyWiz|updateMoneyWiz|deleteMoneyWiz|reorderMoneyWiz|createTransaction|updateTransaction|deleteTransactionGroup|setTransactionPending|makeScheduled|/api/v1/transactions|/api/v1/accounts|/api/v1/recurrences|/moneywiz/accounts|/moneywiz/groups" resources/assets/v2/src/pages/moneywiz resources/views/v2/moneywiz routes/web.php app/Http/Controllers/MoneyWiz -S
```

Expected: no matches except harmless read-only text if intentionally retained in a disabled label. Active code must not call write routes.

- [ ] **Step 6: Browser smoke test**

Start portable Firefly using the existing launcher or dev command.

Open `/moneywiz` and verify:

- archive account groups render from `moneywiz-readonly.sqlite`;
- account selection loads archive transactions;
- search filters archive transactions;
- range and show-all work;
- running balance column displays;
- net worth and liabilities display;
- expand/collapse persists to `moneywiz-layout-preferences.json`;
- drag/rearrange persists only to `moneywiz-layout-preferences.json`;
- no add/edit/delete/duplicate/pending/schedule/adjust-balance actions are clickable;
- standard Firefly dashboard still works at `/`.

- [ ] **Step 7: Commit final verification notes**

If handover was updated with fresh evidence:

```powershell
git add handover.md
git commit -m "Record MoneyWiz archive verification" -m "Assisted-by: GPT-5 via Codex"
```

## Completion Criteria

MoneyWiz read-only archive pivot is complete when:

- MoneyWiz archive data is stored only in `portable-data/archive/moneywiz-readonly.sqlite`.
- Layout-only state is stored only in `portable-data/archive/moneywiz-layout-preferences.json`.
- Firefly's main DB is not modified by MoneyWiz archive import.
- `/moneywiz` renders from archive SQLite data.
- MoneyWiz Mode has no active Firefly write routes or frontend write calls.
- Search, date filtering, account selection, expand/collapse, net worth/liabilities, running balance, and layout-only rearrange work.
- Backend archive tests pass.
- Frontend MoneyWiz tests pass.
- v2 asset build passes.
- Old Firefly-backed MoneyWiz design and plan are marked superseded.

