> Superseded on 2026-06-28 by the MoneyWiz read-only archive pivot. MoneyWiz Mode no longer writes to Firefly APIs or stores MoneyWiz archive data in Firefly tables. The current target is a read-only archive SQLite snapshot at `portable-data/archive/moneywiz-readonly.sqlite` plus layout preferences at `portable-data/archive/moneywiz-layout-preferences.json`.

# MoneyWiz Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a MoneyWiz-style daily workflow inside the portable Firefly III branch using Firefly's existing accounting backend wherever possible.

**Architecture:** Add thin account-object-group API plumbing, then add a dedicated v2 MoneyWiz Mode page backed by existing account, transaction, category, tag, currency, preference, recurrence, and delete/update APIs. The first version excludes payees, pending status, custom category icon/color storage, and custom scheduling semantics.

**Tech Stack:** Laravel 12-style controllers/requests/services, Firefly III v1 JSON API, Blade v2 layout, Alpine.js, Bootstrap 5, Vite workspace `resources/assets/v2`, PHPUnit integration tests.

---

## Scope And Branch

Work directly on branch `portable-firefly-iii`. Do not create a side branch for this feature.

First-version included behavior:

- MoneyWiz Mode page at `/moneywiz`.
- Account-first layout with grouped account sidebar.
- Account-scoped transaction register.
- Quick Expense, Income, Transfer modal.
- Duplicate, Edit, Delete row actions.
- Adjust Balance action links to Firefly account reconciliation for the selected account.
- Make Scheduled action opens Firefly recurrence creation flow using reusable Firefly recurrence support.
- Compact settings modal for categories, tags, currencies, general display preferences, and transaction layout preferences.
- Account create/update API accepts object group membership.
- Object group API can create groups and list accounts in a group.

First-version excluded behavior:

- Payee management.
- Set as Pending.
- Custom category icon/color storage.
- Custom currency system.
- True nested account folders.
- Custom scheduled transaction storage outside Firefly recurrences.

## File Map

Backend/API:

- Modify `routes/api.php` to add object-group store and account listing routes.
- Modify `app/Api/V1/Requests/Models/Account/StoreRequest.php` to accept `object_group_id` and `object_group_title`.
- Modify `app/Api/V1/Requests/Models/Account/UpdateRequest.php` to accept `object_group_id` and `object_group_title`.
- Modify `app/Factory/AccountFactory.php` to sync object group membership after account creation.
- Modify `app/Services/Internal/Update/AccountUpdateService.php` to sync/clear object group membership during account update.
- Modify `app/Repositories/ObjectGroup/ObjectGroupRepositoryInterface.php` to expose account-aware methods.
- Modify `app/Repositories/ObjectGroup/ObjectGroupRepository.php` to detach accounts on group delete and list accounts in groups.
- Create `app/Api/V1/Requests/Models/ObjectGroup/StoreRequest.php`.
- Create `app/Api/V1/Controllers/Models/ObjectGroup/StoreController.php`.
- Modify `app/Api/V1/Controllers/Models/ObjectGroup/ListController.php` to add `accounts()`.

Backend tests:

- Create `tests/integration/Api/Models/Account/ObjectGroupAssignmentTest.php`.
- Create `tests/integration/Api/Models/ObjectGroup/StoreControllerTest.php`.
- Create `tests/integration/Api/Models/ObjectGroup/ListControllerTest.php`.

MoneyWiz page:

- Modify `routes/web.php` to add authenticated `/moneywiz`.
- Create `app/Http/Controllers/MoneyWiz/IndexController.php`.
- Create `resources/views/v2/moneywiz/index.blade.php`.
- Create `resources/assets/v2/src/pages/moneywiz/index.js`.
- Create `resources/assets/v2/src/pages/moneywiz/moneywiz.scss`.

Frontend support:

- Create `resources/assets/v2/src/pages/moneywiz/api.js`.
- Create `resources/assets/v2/src/pages/moneywiz/state.js`.
- Create `resources/assets/v2/src/pages/moneywiz/transactions.js`.
- Create `resources/assets/v2/src/pages/moneywiz/preferences.js`.
- Create `resources/assets/v2/src/pages/moneywiz/calendar.js`.

Migration follow-up:

- Modify the existing MoneyWiz import code that currently flattens account names so it creates Firefly object groups and account group membership. Locate it with `rg -n "Group >|object_group|AccountGroups|moneywiz"`.

## Task 1: Account Object Group API Contract Tests

**Files:**

- Create: `tests/integration/Api/Models/Account/ObjectGroupAssignmentTest.php`
- Read: `tests/integration/Api/Models/Account/ShowControllerTest.php`
- Read: `tests/integration/Api/Models/Account/ListControllerTest.php`

- [ ] **Step 1: Write failing tests for account store/update group assignment**

Create `tests/integration/Api/Models/Account/ObjectGroupAssignmentTest.php`:

```php
<?php

declare(strict_types=1);

namespace Tests\integration\Api\Models\Account;

use FireflyIII\Enums\AccountTypeEnum;
use FireflyIII\Models\Account;
use FireflyIII\Models\ObjectGroup;
use FireflyIII\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Override;
use Tests\integration\TestCase;

final class ObjectGroupAssignmentTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    public function testStoreAccountAssignsObjectGroupById(): void
    {
        $this->actingAs($this->user);
        $group = ObjectGroup::create([
            'user_id' => $this->user->id,
            'user_group_id' => $this->user->user_group_id,
            'title' => 'Credit Card',
            'order' => 1,
        ]);

        $response = $this->postJson(route('api.v1.accounts.store'), [
            'name' => 'SC Ultimate 328k',
            'type' => 'asset',
            'account_role' => 'defaultAsset',
            'currency_code' => 'INR',
            'object_group_id' => $group->id,
        ]);

        $response->assertStatus(200);
        $account = Account::where('name', 'SC Ultimate 328k')->firstOrFail();
        $this->assertTrue($account->objectGroups()->whereKey($group->id)->exists());
    }

    public function testUpdateAccountMovesObjectGroupByTitle(): void
    {
        $this->actingAs($this->user);
        $account = Account::factory()->for($this->user)->withType(AccountTypeEnum::ASSET)->create(['name' => 'ICICI S']);

        $response = $this->putJson(route('api.v1.accounts.update', ['account' => $account->id]), [
            'object_group_title' => 'Current Accounts',
        ]);

        $response->assertOk();
        $account->refresh();
        $this->assertTrue($account->objectGroups()->where('title', 'Current Accounts')->exists());
    }

    public function testUpdateAccountClearsObjectGroupWithZeroId(): void
    {
        $this->actingAs($this->user);
        $account = Account::factory()->for($this->user)->withType(AccountTypeEnum::ASSET)->create(['name' => 'BOB Eterna 336k']);
        $group = ObjectGroup::create([
            'user_id' => $this->user->id,
            'user_group_id' => $this->user->user_group_id,
            'title' => 'Credit Card',
            'order' => 1,
        ]);
        $account->objectGroups()->sync([$group->id]);

        $response = $this->putJson(route('api.v1.accounts.update', ['account' => $account->id]), [
            'object_group_id' => 0,
        ]);

        $response->assertOk();
        $this->assertSame(0, $account->fresh()->objectGroups()->count());
    }

    #[Override]
    protected function setUp(): void
    {
        parent::setUp();

        $this->user = $this->createAuthenticatedUser();
        $this->actingAs($this->user);
    }
}
```

- [ ] **Step 2: Run account object-group tests and verify they fail**

Run:

```powershell
vendor/bin/phpunit tests/integration/Api/Models/Account/ObjectGroupAssignmentTest.php
```

Expected: FAIL because `object_group_id` and `object_group_title` are not accepted or synced by account store/update yet.

## Task 2: Account Object Group Backend Plumbing

**Files:**

- Modify: `app/Api/V1/Requests/Models/Account/StoreRequest.php`
- Modify: `app/Api/V1/Requests/Models/Account/UpdateRequest.php`
- Modify: `app/Factory/AccountFactory.php`
- Modify: `app/Services/Internal/Update/AccountUpdateService.php`

- [ ] **Step 1: Add account request fields**

In `StoreRequest::getAllAccountData()`, add these keys to `$data`:

```php
'object_group_id'    => $this->convertInteger('object_group_id'),
'object_group_title' => $this->convertString('object_group_title'),
```

In `StoreRequest::rules()`, add an ownership-aware validator. Do not use `BelongsUser` here because the current rule does not support `object_group_id`.

```php
'object_group_id'    => [
    'numeric',
    'nullable',
    function (string $attribute, mixed $value, \Closure $fail): void {
        $objectGroupId = (int) $value;
        if ($objectGroupId > 0 && 0 === auth()->user()->objectGroups()->whereKey($objectGroupId)->count()) {
            $fail('validation.belongs_user')->translate();
        }
    },
],
'object_group_title' => ['min:1', 'max:1024', 'nullable'],
```

In `UpdateRequest::getUpdateData()`, add fields:

```php
'object_group_id'    => ['object_group_id', 'convertInteger'],
'object_group_title' => ['object_group_title', 'convertString'],
```

In `UpdateRequest::rules()`, add the same ownership-aware validator:

```php
'object_group_id'    => [
    'numeric',
    'nullable',
    function (string $attribute, mixed $value, \Closure $fail): void {
        $objectGroupId = (int) $value;
        if ($objectGroupId > 0 && 0 === auth()->user()->objectGroups()->whereKey($objectGroupId)->count()) {
            $fail('validation.belongs_user')->translate();
        }
    },
],
'object_group_title' => ['min:1', 'max:1024', 'nullable'],
```

- [ ] **Step 2: Add account group sync helper to AccountFactory**

In `app/Factory/AccountFactory.php`, import:

```php
use FireflyIII\Models\ObjectGroup;
use FireflyIII\Repositories\ObjectGroup\CreatesObjectGroups;
```

Add the trait:

```php
use CreatesObjectGroups;
```

Call the helper after `$this->storeOrder($account, $data);`:

```php
$this->syncObjectGroup($account, $data);
```

Add this method to `AccountFactory`:

```php
private function syncObjectGroup(Account $account, array $data): void
{
    if (array_key_exists('object_group_id', $data)) {
        $objectGroupId = (int) ($data['object_group_id'] ?? 0);
        if ($objectGroupId > 0) {
            $objectGroup = $this->findObjectGroupById($objectGroupId);
            if ($objectGroup instanceof ObjectGroup) {
                $account->objectGroups()->sync([$objectGroup->id]);
            }
            return;
        }
        $account->objectGroups()->sync([]);
        return;
    }

    if (array_key_exists('object_group_title', $data)) {
        $objectGroupTitle = trim((string) ($data['object_group_title'] ?? ''));
        if ('' !== $objectGroupTitle) {
            $objectGroup = $this->findOrCreateObjectGroup($objectGroupTitle);
            if ($objectGroup instanceof ObjectGroup) {
                $account->objectGroups()->sync([$objectGroup->id]);
            }
            return;
        }
        $account->objectGroups()->sync([]);
    }
}
```

- [ ] **Step 3: Add account group sync helper to AccountUpdateService**

In `app/Services/Internal/Update/AccountUpdateService.php`, import:

```php
use FireflyIII\Models\ObjectGroup;
use FireflyIII\Repositories\ObjectGroup\CreatesObjectGroups;
```

Add the trait:

```php
use CreatesObjectGroups;
```

Call after `$account = $this->updateAccountOrder($account, $data);`:

```php
$this->syncObjectGroup($account, $data);
```

Add this method:

```php
private function syncObjectGroup(Account $account, array $data): void
{
    if (array_key_exists('object_group_id', $data)) {
        $objectGroupId = (int) ($data['object_group_id'] ?? 0);
        if ($objectGroupId > 0) {
            $objectGroup = $this->findObjectGroupById($objectGroupId);
            if ($objectGroup instanceof ObjectGroup) {
                $account->objectGroups()->sync([$objectGroup->id]);
            }
            return;
        }
        $account->objectGroups()->sync([]);
        return;
    }

    if (array_key_exists('object_group_title', $data)) {
        $objectGroupTitle = trim((string) ($data['object_group_title'] ?? ''));
        if ('' !== $objectGroupTitle) {
            $objectGroup = $this->findOrCreateObjectGroup($objectGroupTitle);
            if ($objectGroup instanceof ObjectGroup) {
                $account->objectGroups()->sync([$objectGroup->id]);
            }
            return;
        }
        $account->objectGroups()->sync([]);
    }
}
```

- [ ] **Step 4: Run the account tests**

Run:

```powershell
vendor/bin/phpunit tests/integration/Api/Models/Account/ObjectGroupAssignmentTest.php
```

Expected: PASS.

- [ ] **Step 5: Commit backend account group plumbing**

Run:

```powershell
git add app/Api/V1/Requests/Models/Account/StoreRequest.php app/Api/V1/Requests/Models/Account/UpdateRequest.php app/Factory/AccountFactory.php app/Services/Internal/Update/AccountUpdateService.php tests/integration/Api/Models/Account/ObjectGroupAssignmentTest.php
git commit -m "Add account object group assignment" -m "Assisted-by: GPT-5 via Codex"
```

## Task 3: Object Group Create And Account Listing API

**Files:**

- Modify: `routes/api.php`
- Modify: `app/Repositories/ObjectGroup/ObjectGroupRepositoryInterface.php`
- Modify: `app/Repositories/ObjectGroup/ObjectGroupRepository.php`
- Modify: `app/Api/V1/Controllers/Models/ObjectGroup/ListController.php`
- Create: `app/Api/V1/Requests/Models/ObjectGroup/StoreRequest.php`
- Create: `app/Api/V1/Controllers/Models/ObjectGroup/StoreController.php`
- Create: `tests/integration/Api/Models/ObjectGroup/StoreControllerTest.php`
- Create: `tests/integration/Api/Models/ObjectGroup/ListControllerTest.php`

- [ ] **Step 1: Write failing object-group API tests**

Create `tests/integration/Api/Models/ObjectGroup/StoreControllerTest.php`:

```php
<?php

declare(strict_types=1);

namespace Tests\integration\Api\Models\ObjectGroup;

use FireflyIII\Models\ObjectGroup;
use FireflyIII\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Override;
use Tests\integration\TestCase;

final class StoreControllerTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    public function testStoreCreatesObjectGroup(): void
    {
        $this->actingAs($this->user);

        $response = $this->postJson(route('api.v1.object-groups.store'), [
            'title' => 'Loans',
            'order' => 2,
        ]);

        $response->assertOk();
        $response->assertJson(['data' => ['attributes' => ['title' => 'Loans', 'order' => 2]]]);
        $this->assertTrue(ObjectGroup::where('title', 'Loans')->where('user_id', $this->user->id)->exists());
    }

    #[Override]
    protected function setUp(): void
    {
        parent::setUp();

        $this->user = $this->createAuthenticatedUser();
        $this->actingAs($this->user);
    }
}
```

Create `tests/integration/Api/Models/ObjectGroup/ListControllerTest.php`:

```php
<?php

declare(strict_types=1);

namespace Tests\integration\Api\Models\ObjectGroup;

use FireflyIII\Enums\AccountTypeEnum;
use FireflyIII\Models\Account;
use FireflyIII\Models\ObjectGroup;
use FireflyIII\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Override;
use Tests\integration\TestCase;

final class ListControllerTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    public function testAccountsListsAccountsInObjectGroup(): void
    {
        $this->actingAs($this->user);
        $group = ObjectGroup::create([
            'user_id' => $this->user->id,
            'user_group_id' => $this->user->user_group_id,
            'title' => 'Credit Card',
            'order' => 1,
        ]);
        $account = Account::factory()->for($this->user)->withType(AccountTypeEnum::ASSET)->create(['name' => 'SC Ultimate 328k']);
        $account->objectGroups()->sync([$group->id]);

        $response = $this->getJson(route('api.v1.object-groups.accounts', ['objectGroup' => $group->id]));

        $response->assertOk();
        $response->assertJson(['data' => [['attributes' => ['name' => 'SC Ultimate 328k']]]]);
    }

    #[Override]
    protected function setUp(): void
    {
        parent::setUp();

        $this->user = $this->createAuthenticatedUser();
        $this->actingAs($this->user);
    }
}
```

- [ ] **Step 2: Run object-group tests and verify they fail**

Run:

```powershell
vendor/bin/phpunit tests/integration/Api/Models/ObjectGroup
```

Expected: FAIL because the object-group store route and accounts route do not exist yet.

- [ ] **Step 3: Add object group store request and controller**

Create `app/Api/V1/Requests/Models/ObjectGroup/StoreRequest.php`:

```php
<?php

declare(strict_types=1);

namespace FireflyIII\Api\V1\Requests\Models\ObjectGroup;

use FireflyIII\Support\Request\ChecksLogin;
use FireflyIII\Support\Request\ConvertsDataTypes;
use Illuminate\Foundation\Http\FormRequest;

class StoreRequest extends FormRequest
{
    use ChecksLogin;
    use ConvertsDataTypes;

    protected array $acceptedRoles = [];

    public function getStoreData(): array
    {
        return [
            'title' => $this->convertString('title'),
            'order' => $this->convertInteger('order'),
        ];
    }

    public function rules(): array
    {
        return [
            'title' => ['required', 'min:1', 'max:1024', 'uniqueObjectGroup'],
            'order' => ['numeric', 'nullable'],
        ];
    }
}
```

Create `app/Api/V1/Controllers/Models/ObjectGroup/StoreController.php`:

```php
<?php

declare(strict_types=1);

namespace FireflyIII\Api\V1\Controllers\Models\ObjectGroup;

use FireflyIII\Api\V1\Controllers\Controller;
use FireflyIII\Api\V1\Requests\Models\ObjectGroup\StoreRequest;
use FireflyIII\Models\ObjectGroup;
use FireflyIII\Transformers\ObjectGroupTransformer;
use FireflyIII\User;
use Illuminate\Http\JsonResponse;
use League\Fractal\Resource\Item;

final class StoreController extends Controller
{
    public function store(StoreRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = auth()->user();
        $data = $request->getStoreData();

        $objectGroup = ObjectGroup::create([
            'user_id' => $user->id,
            'user_group_id' => $user->user_group_id,
            'title' => $data['title'],
            'order' => (int) ($data['order'] ?? 0),
        ]);

        $manager = $this->getManager();
        $transformer = app(ObjectGroupTransformer::class);
        $resource = new Item($objectGroup, $transformer, 'object_groups');

        return response()->json($manager->createData($resource)->toArray())->header('Content-Type', self::CONTENT_TYPE);
    }
}
```

- [ ] **Step 4: Add routes**

In `routes/api.php`, in the `v1/object-groups` group, add:

```php
Route::post('', ['uses' => 'StoreController@store', 'as' => 'store']);
Route::get('{objectGroup}/accounts', ['uses' => 'ListController@accounts', 'as' => 'accounts']);
```

- [ ] **Step 5: Add account-aware object group repository methods**

In `app/Repositories/ObjectGroup/ObjectGroupRepositoryInterface.php`, add:

```php
public function getAccounts(ObjectGroup $objectGroup): Collection;
```

In `app/Repositories/ObjectGroup/ObjectGroupRepository.php`, update `destroy()`:

```php
$objectGroup->accounts()->sync([]);
$objectGroup->bills()->sync([]);
```

Add:

```php
public function getAccounts(ObjectGroup $objectGroup): Collection
{
    return $objectGroup->accounts()->orderBy('order', 'ASC')->orderBy('name', 'ASC')->get();
}
```

- [ ] **Step 6: Add object group accounts list controller action**

In `app/Api/V1/Controllers/Models/ObjectGroup/ListController.php`, import:

```php
use FireflyIII\Support\JsonApi\Enrichments\AccountEnrichment;
use FireflyIII\Transformers\AccountTransformer;
```

Add:

```php
public function accounts(ObjectGroup $objectGroup): JsonResponse
{
    $manager = $this->getManager();
    $pageSize = $this->parameters->get('limit');
    $collection = $this->repository->getAccounts($objectGroup);
    $count = $collection->count();
    $accounts = $collection->slice(($this->parameters->get('page') - 1) * $pageSize, $pageSize);

    /** @var User $admin */
    $admin = auth()->user();
    $enrichment = new AccountEnrichment();
    $enrichment->setUser($admin);
    $accounts = $enrichment->enrich($accounts);

    $paginator = new LengthAwarePaginator($accounts, $count, $pageSize, $this->parameters->get('page'));
    $paginator->setPath(route('api.v1.object-groups.accounts', [$objectGroup->id]).$this->buildParams());

    /** @var AccountTransformer $transformer */
    $transformer = app(AccountTransformer::class);
    $resource = new FractalCollection($accounts, $transformer, 'accounts');
    $resource->setPaginator(new IlluminatePaginatorAdapter($paginator));

    return response()->json($manager->createData($resource)->toArray())->header('Content-Type', self::CONTENT_TYPE);
}
```

- [ ] **Step 7: Run object-group tests**

Run:

```powershell
vendor/bin/phpunit tests/integration/Api/Models/ObjectGroup tests/integration/Api/Models/Account/ObjectGroupAssignmentTest.php
```

Expected: PASS.

- [ ] **Step 8: Commit object-group API**

Run:

```powershell
git add routes/api.php app/Api/V1/Requests/Models/ObjectGroup/StoreRequest.php app/Api/V1/Controllers/Models/ObjectGroup/StoreController.php app/Api/V1/Controllers/Models/ObjectGroup/ListController.php app/Repositories/ObjectGroup/ObjectGroupRepositoryInterface.php app/Repositories/ObjectGroup/ObjectGroupRepository.php tests/integration/Api/Models/ObjectGroup/StoreControllerTest.php tests/integration/Api/Models/ObjectGroup/ListControllerTest.php
git commit -m "Add object group account API" -m "Assisted-by: GPT-5 via Codex"
```

## Task 4: MoneyWiz Route And Static Page Shell

**Files:**

- Modify: `routes/web.php`
- Create: `app/Http/Controllers/MoneyWiz/IndexController.php`
- Create: `resources/views/v2/moneywiz/index.blade.php`
- Create: `resources/assets/v2/src/pages/moneywiz/index.js`
- Create: `resources/assets/v2/src/pages/moneywiz/moneywiz.scss`

- [ ] **Step 1: Add route and controller**

In `routes/web.php`, inside the authenticated `user-full-auth` controller group near the home route, add:

```php
Route::get('/moneywiz', ['uses' => 'MoneyWiz\IndexController@index', 'as' => 'moneywiz.index']);
```

Create `app/Http/Controllers/MoneyWiz/IndexController.php`:

```php
<?php

declare(strict_types=1);

namespace FireflyIII\Http\Controllers\MoneyWiz;

use FireflyIII\Http\Controllers\Controller;
use Illuminate\Contracts\View\Factory;
use Illuminate\Contracts\View\View;

class IndexController extends Controller
{
    public function index(): Factory|View
    {
        app('view')->share('title', 'MoneyWiz Mode');
        app('view')->share('mainTitleIcon', 'fa-bolt');

        return view('v2.moneywiz.index');
    }
}
```

- [ ] **Step 2: Add static Blade shell**

Create `resources/views/v2/moneywiz/index.blade.php`:

```blade
@extends('layout.v2')

@section('content')
    <div class="moneywiz-mode" x-data="moneywizMode">
        <x-messages></x-messages>
        <div class="mw-shell">
            <nav class="mw-rail" aria-label="MoneyWiz modules">
                <button type="button" class="mw-rail-button active" title="Accounts"><em class="fa-solid fa-building-columns"></em></button>
                <button type="button" class="mw-rail-button" title="Calendar"><em class="fa-solid fa-calendar-days"></em></button>
                <button type="button" class="mw-rail-button" title="Settings"><em class="fa-solid fa-gear"></em></button>
            </nav>
            <aside class="mw-sidebar">
                <div class="mw-sidebar-header">Accounts</div>
                <div class="mw-loading" x-show="loading.accounts">Loading accounts...</div>
                <template x-for="group in accountGroups" :key="group.key">
                    <section class="mw-account-group">
                        <button type="button" class="mw-group-header" @click="toggleGroup(group.key)">
                            <span x-text="group.title"></span>
                            <span x-text="formatGroupBalance(group)"></span>
                        </button>
                        <div x-show="!isCollapsed(group.key)">
                            <template x-for="account in group.accounts" :key="account.id">
                                <button type="button" class="mw-account-row" :class="{active: selectedAccountId === account.id}" @click="selectAccount(account.id)">
                                    <span x-text="account.name"></span>
                                    <span x-text="formatMoney(account.current_balance, account.currency_code)"></span>
                                </button>
                            </template>
                        </div>
                    </section>
                </template>
            </aside>
            <main class="mw-register">
                <header class="mw-register-header">
                    <h1 x-text="selectedAccountName"></h1>
                    <input type="search" class="form-control form-control-sm" placeholder="Search in selected account" x-model="transactionSearch" @input.debounce.300ms="loadTransactions">
                </header>
                <div class="mw-register-list">
                    <template x-for="month in transactionMonths" :key="month.key">
                        <section>
                            <h2 class="mw-month-heading" x-text="month.title"></h2>
                            <template x-for="transaction in month.transactions" :key="transaction.id">
                                <div class="mw-transaction-row">
                                    <button type="button" class="mw-transaction-main" @click="editTransaction(transaction)">
                                        <span class="mw-transaction-description" x-text="transaction.description"></span>
                                        <span class="mw-transaction-date" x-text="transaction.display_date"></span>
                                        <span class="mw-transaction-amount" x-text="transaction.display_amount"></span>
                                    </button>
                                    <button type="button" class="btn btn-sm btn-light" @click="duplicateTransaction(transaction)">Duplicate</button>
                                    <div class="dropdown">
                                        <button type="button" class="btn btn-sm btn-light dropdown-toggle" data-bs-toggle="dropdown">Options</button>
                                        <ul class="dropdown-menu">
                                            <li><button class="dropdown-item" type="button" @click="editTransaction(transaction)">Edit</button></li>
                                            <li><button class="dropdown-item" type="button" @click="deleteTransaction(transaction)">Delete</button></li>
                                            <li><button class="dropdown-item" type="button" @click="makeScheduled(transaction)">Make Scheduled</button></li>
                                        </ul>
                                    </div>
                                </div>
                            </template>
                        </section>
                    </template>
                </div>
                <footer class="mw-register-footer">
                    <span>Balance</span>
                    <span x-text="selectedAccountBalance"></span>
                    <button type="button" class="mw-add-button" @click="openQuickMenu">+</button>
                </footer>
            </main>
        </div>
    </div>
@endsection

@section('scripts')
    @vite(['src/pages/moneywiz/index.js'])
@endsection
```

- [ ] **Step 3: Add Alpine placeholder and styles**

Create `resources/assets/v2/src/pages/moneywiz/index.js`:

```js
import '../../boot/bootstrap.js';
import './moneywiz.scss';

function moneywizMode() {
    return {
        loading: {accounts: false, transactions: false},
        accountGroups: [],
        selectedAccountId: null,
        selectedAccountName: 'MoneyWiz Mode',
        selectedAccountBalance: '',
        transactionSearch: '',
        transactionMonths: [],
        init() {},
        toggleGroup() {},
        isCollapsed() { return false; },
        selectAccount() {},
        loadTransactions() {},
        formatGroupBalance() { return ''; },
        formatMoney(amount) { return amount ?? ''; },
        editTransaction() {},
        duplicateTransaction() {},
        deleteTransaction() {},
        makeScheduled() {},
        openQuickMenu() {},
    };
}

document.addEventListener('firefly-iii-bootstrapped', () => {
    Alpine.data('moneywizMode', moneywizMode);
    Alpine.start();
});

if (window.bootstrapped) {
    Alpine.data('moneywizMode', moneywizMode);
    Alpine.start();
}
```

Create `resources/assets/v2/src/pages/moneywiz/moneywiz.scss`:

```scss
.moneywiz-mode {
    --mw-border: #d9dee7;
    --mw-rail: #2f3a46;
    --mw-sidebar: #37424f;
    --mw-sidebar-text: #f8fafc;
    min-height: calc(100vh - 120px);
}

.mw-shell {
    display: grid;
    grid-template-columns: 48px minmax(260px, 340px) minmax(0, 1fr);
    min-height: calc(100vh - 140px);
    border: 1px solid var(--mw-border);
    background: #fff;
}

.mw-rail {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 4px;
    background: var(--mw-rail);
}

.mw-rail-button {
    width: 40px;
    height: 40px;
    border: 0;
    color: #dbe4ef;
    background: transparent;
}

.mw-rail-button.active {
    color: #fff;
    background: #4f95dc;
}

.mw-sidebar {
    overflow: auto;
    background: var(--mw-sidebar);
    color: var(--mw-sidebar-text);
}

.mw-sidebar-header,
.mw-group-header,
.mw-account-row {
    width: 100%;
    border: 0;
    text-align: left;
}

.mw-sidebar-header {
    padding: 10px 14px;
    font-weight: 600;
}

.mw-group-header,
.mw-account-row {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 12px;
    color: inherit;
    background: transparent;
}

.mw-account-row.active {
    background: #26313d;
}

.mw-register {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    min-width: 0;
}

.mw-register-header,
.mw-register-footer {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px;
    border-bottom: 1px solid var(--mw-border);
}

.mw-register-header h1 {
    flex: 1;
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    text-align: center;
}

.mw-register-list {
    overflow: auto;
}

.mw-month-heading {
    margin: 0;
    padding: 5px 8px;
    font-size: .9rem;
    font-weight: 600;
    background: #eef1f5;
}

.mw-transaction-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    border-bottom: 1px solid var(--mw-border);
}

.mw-transaction-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 120px 140px;
    gap: 12px;
    border: 0;
    padding: 8px;
    text-align: left;
    background: transparent;
}

.mw-transaction-description {
    font-weight: 600;
}

.mw-transaction-date {
    color: #697586;
}

.mw-transaction-amount {
    text-align: right;
}

.mw-register-footer {
    border-top: 1px solid var(--mw-border);
    border-bottom: 0;
}

.mw-add-button {
    margin-left: auto;
    width: 36px;
    height: 36px;
    border: 1px solid var(--mw-border);
    background: #fff;
    font-size: 1.4rem;
}
```

- [ ] **Step 4: Build v2 assets**

Run:

```powershell
npm --workspace resources/assets/v2 run build
```

Expected: Vite build completes and includes `src/pages/moneywiz/index.js`.

- [ ] **Step 5: Commit page shell**

Run:

```powershell
git add routes/web.php app/Http/Controllers/MoneyWiz/IndexController.php resources/views/v2/moneywiz/index.blade.php resources/assets/v2/src/pages/moneywiz/index.js resources/assets/v2/src/pages/moneywiz/moneywiz.scss
git commit -m "Add MoneyWiz mode page shell" -m "Assisted-by: GPT-5 via Codex"
```

## Task 5: Account Sidebar And Preferences

**Files:**

- Create: `resources/assets/v2/src/pages/moneywiz/api.js`
- Create: `resources/assets/v2/src/pages/moneywiz/preferences.js`
- Create: `resources/assets/v2/src/pages/moneywiz/state.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/index.js`

- [ ] **Step 1: Add MoneyWiz API helper**

Create `resources/assets/v2/src/pages/moneywiz/api.js`:

```js
import {api} from '../../boot/axios';

export function listAccounts(params = {}) {
    return api.get('/api/v1/accounts', {params}).then(response => response.data);
}

export function listAccountTransactions(accountId, params = {}) {
    return api.get(`/api/v1/accounts/${accountId}/transactions`, {params}).then(response => response.data);
}

export function createTransaction(payload) {
    return api.post('/api/v1/transactions', payload).then(response => response.data);
}

export function updateTransaction(groupId, payload) {
    return api.put(`/api/v1/transactions/${groupId}`, payload).then(response => response.data);
}

export function deleteTransactionGroup(groupId) {
    return api.delete(`/api/v1/transactions/${groupId}`).then(response => response.data);
}

export function listObjectGroups(params = {}) {
    return api.get('/api/v1/object-groups', {params}).then(response => response.data);
}

export function createObjectGroup(payload) {
    return api.post('/api/v1/object-groups', payload).then(response => response.data);
}
```

- [ ] **Step 2: Add preference helper**

Create `resources/assets/v2/src/pages/moneywiz/preferences.js`:

```js
import Preferences from '../../api/v1/preferences/index.js';

const api = new Preferences();
const preferenceName = 'moneywiz_mode';

export const defaultMoneyWizPreferences = {
    selectedAccountId: null,
    collapsedGroups: {},
    showRunningBalance: true,
    showPlusMinus: true,
    separateIncomeExpenseColumns: false,
    quickEntryLayout: {
        fields: ['account', 'amount', 'description', 'tags', 'category', 'date'],
        showTime: false,
        showNotes: false,
        showAttachments: false,
    },
};

export function loadMoneyWizPreferences() {
    return api.getByName(preferenceName)
        .then(response => ({...defaultMoneyWizPreferences, ...(response.data.data.attributes.data ?? {})}))
        .catch(() => defaultMoneyWizPreferences);
}

export function saveMoneyWizPreferences(value) {
    return api.postByName(preferenceName, value);
}
```

- [ ] **Step 3: Add state helpers**

Create `resources/assets/v2/src/pages/moneywiz/state.js`:

```js
export function groupAccounts(apiAccounts, collapsedGroups) {
    const groups = {};
    for (const item of apiAccounts) {
        const attrs = item.attributes;
        const groupId = attrs.object_group_id ?? '0';
        const key = String(groupId ?? '0');
        if (!groups[key]) {
            groups[key] = {
                key,
                id: key === '0' ? null : parseInt(key),
                title: attrs.object_group_title || 'Ungrouped',
                order: attrs.object_group_order ?? 999999,
                collapsed: Boolean(collapsedGroups[key]),
                accounts: [],
            };
        }
        groups[key].accounts.push({
            id: parseInt(item.id),
            name: attrs.name,
            type: attrs.type,
            current_balance: attrs.current_balance,
            currency_code: attrs.currency_code || attrs.primary_currency_code,
            primary_currency_code: attrs.primary_currency_code,
        });
    }
    return Object.values(groups).sort((left, right) => {
        if (left.order === right.order) {
            return left.title.localeCompare(right.title);
        }
        return left.order - right.order;
    });
}

export function findAccount(groups, accountId) {
    for (const group of groups) {
        const account = group.accounts.find(candidate => candidate.id === accountId);
        if (account) {
            return account;
        }
    }
    return null;
}
```

- [ ] **Step 4: Wire account loading in index.js**

Update `resources/assets/v2/src/pages/moneywiz/index.js` imports:

```js
import {listAccounts} from './api.js';
import {loadMoneyWizPreferences, saveMoneyWizPreferences} from './preferences.js';
import {findAccount, groupAccounts} from './state.js';
import formatMoney from '../../util/format-money.js';
```

Replace placeholder account state methods with:

```js
async init() {
    this.preferences = await loadMoneyWizPreferences();
    await this.loadAccounts();
},
async loadAccounts() {
    this.loading.accounts = true;
    const response = await listAccounts({type: 'asset', limit: 500, active: true});
    this.accountGroups = groupAccounts(response.data, this.preferences.collapsedGroups);
    const savedAccount = findAccount(this.accountGroups, parseInt(this.preferences.selectedAccountId));
    const firstAccount = this.accountGroups.flatMap(group => group.accounts)[0] ?? null;
    const nextAccount = savedAccount || firstAccount;
    if (nextAccount) {
        await this.selectAccount(nextAccount.id);
    }
    this.loading.accounts = false;
},
async selectAccount(accountId) {
    const account = findAccount(this.accountGroups, parseInt(accountId));
    if (!account) {
        return;
    }
    this.selectedAccountId = account.id;
    this.selectedAccountName = account.name;
    this.selectedAccountBalance = this.formatMoney(account.current_balance, account.currency_code);
    this.preferences.selectedAccountId = account.id;
    await saveMoneyWizPreferences(this.preferences);
    await this.loadTransactions();
},
toggleGroup(key) {
    this.preferences.collapsedGroups[key] = !this.preferences.collapsedGroups[key];
    saveMoneyWizPreferences(this.preferences);
},
isCollapsed(key) {
    return Boolean(this.preferences.collapsedGroups[key]);
},
formatMoney(amount, currencyCode) {
    return formatMoney(amount ?? '0', currencyCode ?? 'INR');
},
formatGroupBalance(group) {
    if (group.accounts.length === 0) {
        return '';
    }
    const currencyCode = group.accounts[0].currency_code ?? 'INR';
    const total = group.accounts.reduce((sum, account) => sum + parseFloat(account.current_balance ?? 0), 0);
    return this.formatMoney(String(total), currencyCode);
},
```

- [ ] **Step 5: Build and browser-check account sidebar**

Run:

```powershell
npm --workspace resources/assets/v2 run build
```

Expected: build succeeds.

Open `/moneywiz` in the portable Firefly server. Expected:

- account groups appear in the left sidebar;
- selecting an account updates the register header and bottom balance;
- collapse state persists after refresh.

- [ ] **Step 6: Commit sidebar and preferences**

Run:

```powershell
git add resources/assets/v2/src/pages/moneywiz/api.js resources/assets/v2/src/pages/moneywiz/preferences.js resources/assets/v2/src/pages/moneywiz/state.js resources/assets/v2/src/pages/moneywiz/index.js
git commit -m "Build MoneyWiz account sidebar" -m "Assisted-by: GPT-5 via Codex"
```

## Task 6: Account-Scoped Transaction Register

**Files:**

- Create: `resources/assets/v2/src/pages/moneywiz/transactions.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/index.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/moneywiz.scss`

- [ ] **Step 1: Add transaction normalization**

Create `resources/assets/v2/src/pages/moneywiz/transactions.js`:

```js
import {format, parseISO} from 'date-fns';

export function normalizeTransactionGroups(apiGroups, selectedAccountId, formatMoney) {
    const rows = [];
    for (const group of apiGroups) {
        const transaction = group.attributes.transactions[0];
        const isSource = parseInt(transaction.source_id) === selectedAccountId;
        const signedAmount = isSource ? `-${transaction.amount}` : transaction.amount;
        rows.push({
            id: parseInt(group.id),
            journalId: parseInt(transaction.transaction_journal_id),
            type: transaction.type,
            description: transaction.description,
            date: transaction.date,
            display_date: format(parseISO(transaction.date), 'dd MMM yyyy'),
            month_key: format(parseISO(transaction.date), 'yyyy-MM'),
            month_title: format(parseISO(transaction.date), 'MMMM, yyyy'),
            amount: signedAmount,
            display_amount: formatMoney(signedAmount, transaction.currency_code),
            source_id: transaction.source_id,
            source_name: transaction.source_name,
            destination_id: transaction.destination_id,
            destination_name: transaction.destination_name,
            category_name: transaction.category_name,
            tags: transaction.tags ?? [],
            raw: group,
        });
    }
    return rows;
}

export function groupTransactionsByMonth(rows) {
    const months = {};
    for (const row of rows) {
        if (!months[row.month_key]) {
            months[row.month_key] = {key: row.month_key, title: row.month_title, transactions: []};
        }
        months[row.month_key].transactions.push(row);
    }
    return Object.values(months);
}
```

- [ ] **Step 2: Load account transactions in index.js**

Import:

```js
import {listAccountTransactions} from './api.js';
import {groupTransactionsByMonth, normalizeTransactionGroups} from './transactions.js';
```

Replace `loadTransactions()` with:

```js
async loadTransactions() {
    if (!this.selectedAccountId) {
        this.transactionMonths = [];
        return;
    }
    this.loading.transactions = true;
    const response = await listAccountTransactions(this.selectedAccountId, {
        limit: 100,
        start: window.store.get('start'),
        end: window.store.get('end'),
    });
    let rows = normalizeTransactionGroups(response.data, this.selectedAccountId, this.formatMoney.bind(this));
    if (this.transactionSearch.trim() !== '') {
        const needle = this.transactionSearch.trim().toLowerCase();
        rows = rows.filter(row => row.description.toLowerCase().includes(needle));
    }
    this.transactionMonths = groupTransactionsByMonth(rows);
    this.loading.transactions = false;
},
```

- [ ] **Step 3: Add transaction color classes**

In `moneywiz.scss`, add:

```scss
.mw-transaction-row[data-type="withdrawal"] .mw-transaction-amount {
    color: #dc3545;
}

.mw-transaction-row[data-type="deposit"] .mw-transaction-amount {
    color: #198754;
}

.mw-transaction-row[data-type="transfer"] .mw-transaction-amount {
    color: #495057;
}
```

In the transaction row Blade `div`, add:

```blade
:data-type="transaction.type"
```

- [ ] **Step 4: Build and browser-check register**

Run:

```powershell
npm --workspace resources/assets/v2 run build
```

Expected: build succeeds.

Open `/moneywiz`. Expected:

- selecting an account loads only that account's transactions;
- transactions group by month;
- search filters the selected account's visible rows.

- [ ] **Step 5: Commit transaction register**

Run:

```powershell
git add resources/views/v2/moneywiz/index.blade.php resources/assets/v2/src/pages/moneywiz/index.js resources/assets/v2/src/pages/moneywiz/transactions.js resources/assets/v2/src/pages/moneywiz/moneywiz.scss
git commit -m "Add MoneyWiz transaction register" -m "Assisted-by: GPT-5 via Codex"
```

## Task 7: Quick Entry Modal For Expense, Income, And Transfer

**Files:**

- Modify: `resources/views/v2/moneywiz/index.blade.php`
- Modify: `resources/assets/v2/src/pages/moneywiz/index.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/api.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/moneywiz.scss`

- [ ] **Step 1: Add modal markup**

Append this modal inside `resources/views/v2/moneywiz/index.blade.php` before `@endsection`:

```blade
<div class="modal fade" id="moneywizQuickEntryModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-md">
        <form class="modal-content mw-entry-modal" @submit.prevent="saveQuickEntry">
            <div class="modal-header">
                <div class="btn-group w-100" role="group">
                    <button type="button" class="btn" :class="entry.type === 'withdrawal' ? 'btn-primary' : 'btn-secondary'" @click="setEntryType('withdrawal')">Expense</button>
                    <button type="button" class="btn" :class="entry.type === 'deposit' ? 'btn-primary' : 'btn-secondary'" @click="setEntryType('deposit')">Income</button>
                    <button type="button" class="btn" :class="entry.type === 'transfer' ? 'btn-primary' : 'btn-secondary'" @click="setEntryType('transfer')">Transfer</button>
                </div>
                <button type="button" class="btn-close ms-2" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div class="modal-body">
                <div class="mb-2" x-show="entry.type !== 'deposit'">
                    <label class="form-label">From Account</label>
                    <input class="form-control" x-model="entry.source_name">
                </div>
                <div class="mb-2" x-show="entry.type !== 'withdrawal'">
                    <label class="form-label">To Account</label>
                    <input class="form-control" x-model="entry.destination_name">
                </div>
                <div class="mb-2">
                    <label class="form-label">Amount</label>
                    <input class="form-control" id="moneywizEntryAmount" inputmode="decimal" x-model="entry.amount">
                </div>
                <div class="mb-2">
                    <label class="form-label">Description</label>
                    <input class="form-control" x-model="entry.description">
                </div>
                <div class="mb-2">
                    <label class="form-label">Tags</label>
                    <input class="form-control" x-model="entry.tagsText">
                </div>
                <div class="mb-2">
                    <label class="form-label">Category</label>
                    <input class="form-control" x-model="entry.category_name">
                </div>
                <div class="mb-2">
                    <label class="form-label">Date</label>
                    <input class="form-control" type="date" x-model="entry.date">
                </div>
            </div>
            <div class="modal-footer">
                <button type="submit" class="btn btn-primary">Save</button>
            </div>
        </form>
    </div>
</div>
```

- [ ] **Step 2: Add entry state and open/save methods**

In `index.js`, import:

```js
import {createTransaction, updateTransaction} from './api.js';
import {format} from 'date-fns';
```

Add state:

```js
entry: {
    mode: 'create',
    transactionGroupId: null,
    type: 'withdrawal',
    source_name: '',
    destination_name: '',
    amount: '',
    description: '',
    tagsText: '',
    category_name: '',
    date: format(new Date(), 'yyyy-MM-dd'),
},
```

Add methods:

```js
openQuickMenu() {
    this.openQuickEntry('withdrawal');
},
openQuickEntry(type, transaction = null) {
    const selected = findAccount(this.accountGroups, this.selectedAccountId);
    this.entry = {
        mode: transaction ? 'edit' : 'create',
        transactionGroupId: transaction ? transaction.id : null,
        type,
        source_name: type === 'deposit' ? '' : (transaction?.source_name ?? selected?.name ?? ''),
        destination_name: type === 'withdrawal' ? '' : (transaction?.destination_name ?? selected?.name ?? ''),
        amount: transaction ? String(Math.abs(parseFloat(transaction.amount))) : '',
        description: transaction?.description ?? '',
        tagsText: (transaction?.tags ?? []).join(','),
        category_name: transaction?.category_name ?? '',
        date: transaction ? transaction.date.slice(0, 10) : format(new Date(), 'yyyy-MM-dd'),
    };
    const modal = new window.bootstrap.Modal(document.getElementById('moneywizQuickEntryModal'));
    modal.show();
    window.setTimeout(() => document.getElementById('moneywizEntryAmount')?.focus(), 150);
},
setEntryType(type) {
    this.entry.type = type;
},
entryPayload() {
    const transaction = {
        type: this.entry.type,
        date: this.entry.date,
        amount: this.entry.amount,
        description: this.entry.description,
        source_name: this.entry.source_name,
        destination_name: this.entry.destination_name,
        category_name: this.entry.category_name,
        tags: this.entry.tagsText.split(',').map(tag => tag.trim()).filter(tag => tag !== ''),
    };
    return {transactions: [transaction]};
},
async saveQuickEntry() {
    if (this.entry.mode === 'edit') {
        await updateTransaction(this.entry.transactionGroupId, this.entryPayload());
    } else {
        await createTransaction(this.entryPayload());
    }
    window.bootstrap.Modal.getInstance(document.getElementById('moneywizQuickEntryModal')).hide();
    await this.loadTransactions();
    await this.loadAccounts();
},
editTransaction(transaction) {
    this.openQuickEntry(transaction.type, transaction);
},
duplicateTransaction(transaction) {
    this.openQuickEntry(transaction.type, {...transaction, id: null});
    this.entry.mode = 'create';
    this.entry.transactionGroupId = null;
},
```

- [ ] **Step 3: Add quick menu choices**

Replace `openQuickMenu()` if a single default is not enough:

```js
openQuickMenu() {
    this.quickMenuOpen = !this.quickMenuOpen;
},
quickAdd(type) {
    this.quickMenuOpen = false;
    this.openQuickEntry(type);
},
```

Add a small menu near the footer button in Blade:

```blade
<div class="mw-quick-menu" x-show="quickMenuOpen" @click.outside="quickMenuOpen = false">
    <button type="button" @click="quickAdd('withdrawal')">Expense</button>
    <button type="button" @click="quickAdd('deposit')">Income</button>
    <button type="button" @click="quickAdd('transfer')">Transfer</button>
    <button type="button" @click="adjustBalance">Adjust Balance</button>
</div>
```

Add state:

```js
quickMenuOpen: false,
```

Add:

```js
adjustBalance() {
    if (this.selectedAccountId) {
        window.location.href = `/accounts/reconcile/${this.selectedAccountId}/index`;
    }
},
```

- [ ] **Step 4: Build and manually verify quick entry**

Run:

```powershell
npm --workspace resources/assets/v2 run build
```

Expected: build succeeds.

Manual checks in trial Firefly:

- select account;
- create expense;
- create income;
- create transfer;
- duplicate existing transaction and save;
- edit transaction and save;
- confirm register reloads and account balances refresh.

- [ ] **Step 5: Commit quick entry**

Run:

```powershell
git add resources/views/v2/moneywiz/index.blade.php resources/assets/v2/src/pages/moneywiz/index.js resources/assets/v2/src/pages/moneywiz/api.js resources/assets/v2/src/pages/moneywiz/moneywiz.scss
git commit -m "Add MoneyWiz quick entry modal" -m "Assisted-by: GPT-5 via Codex"
```

## Task 8: Delete And Scheduled Row Actions

**Files:**

- Modify: `resources/assets/v2/src/pages/moneywiz/index.js`
- Modify: `resources/views/v2/moneywiz/index.blade.php`

- [ ] **Step 1: Wire delete**

In `index.js`, import:

```js
import {deleteTransactionGroup} from './api.js';
```

Replace `deleteTransaction()`:

```js
async deleteTransaction(transaction) {
    const confirmed = window.confirm(`Delete "${transaction.description}"?`);
    if (!confirmed) {
        return;
    }
    await deleteTransactionGroup(transaction.id);
    await this.loadTransactions();
    await this.loadAccounts();
},
```

- [ ] **Step 2: Wire Make Scheduled to Firefly recurrence create**

Replace `makeScheduled()`:

```js
makeScheduled(transaction) {
    const params = new URLSearchParams({
        description: transaction.description,
        amount: String(Math.abs(parseFloat(transaction.amount))),
        source_name: transaction.source_name,
        destination_name: transaction.destination_name,
        date: transaction.date.slice(0, 10),
    });
    window.location.href = `/recurring/create?${params.toString()}`;
},
```

This reuses Firefly's recurrence UI. If Firefly ignores the query parameters, the user still lands in the correct reusable scheduling flow.

- [ ] **Step 3: Build and verify actions**

Run:

```powershell
npm --workspace resources/assets/v2 run build
```

Expected: build succeeds.

Manual checks:

- Delete prompts once and removes the transaction.
- Make Scheduled opens `/recurring/create`.
- No Set as Pending option appears anywhere.

- [ ] **Step 4: Commit row actions**

Run:

```powershell
git add resources/assets/v2/src/pages/moneywiz/index.js resources/views/v2/moneywiz/index.blade.php
git commit -m "Add MoneyWiz row actions" -m "Assisted-by: GPT-5 via Codex"
```

## Task 9: Calendar And Compact Settings Screens

**Files:**

- Modify: `resources/views/v2/moneywiz/index.blade.php`
- Modify: `resources/assets/v2/src/pages/moneywiz/index.js`
- Create: `resources/assets/v2/src/pages/moneywiz/calendar.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/api.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/preferences.js`
- Modify: `resources/assets/v2/src/pages/moneywiz/moneywiz.scss`

- [ ] **Step 1: Add recurrence API helper**

In `api.js`, add:

```js
export function listRecurrences(params = {}) {
    return api.get('/api/v1/recurrences', {params}).then(response => response.data);
}

export function listCategories(params = {}) {
    return api.get('/api/v1/categories', {params}).then(response => response.data);
}

export function listTags(params = {}) {
    return api.get('/api/v1/tags', {params}).then(response => response.data);
}

export function listCurrencies(params = {}) {
    return api.get('/api/v1/currencies', {params}).then(response => response.data);
}
```

- [ ] **Step 2: Add calendar normalization**

Create `calendar.js`:

```js
import {format, parseISO} from 'date-fns';

export function normalizeRecurrences(apiRecurrences) {
    return apiRecurrences.map(item => {
        const attrs = item.attributes;
        return {
            id: parseInt(item.id),
            title: attrs.title,
            date: attrs.first_date,
            display_date: attrs.first_date ? format(parseISO(attrs.first_date), 'dd MMM yyyy') : '',
            active: attrs.active,
            transactions: attrs.transactions ?? [],
        };
    });
}
```

- [ ] **Step 3: Add module switching state**

In `index.js`, add:

```js
activeModule: 'accounts',
settingsSection: 'categories',
recurrences: [],
categories: [],
tags: [],
currencies: [],
setModule(module) {
    this.activeModule = module;
    if (module === 'calendar') {
        this.loadCalendar();
    }
    if (module === 'settings') {
        this.loadSettingsData();
    }
},
async loadCalendar() {
    const response = await listRecurrences({limit: 100});
    this.recurrences = normalizeRecurrences(response.data);
},
async loadSettingsData() {
    const [categories, tags, currencies] = await Promise.all([
        listCategories({limit: 500}),
        listTags({limit: 500}),
        listCurrencies({limit: 500}),
    ]);
    this.categories = categories.data;
    this.tags = tags.data;
    this.currencies = currencies.data;
},
async saveGeneralPreference(key, value) {
    this.preferences[key] = value;
    await saveMoneyWizPreferences(this.preferences);
},
```

Import:

```js
import {listCategories, listCurrencies, listRecurrences, listTags} from './api.js';
import {normalizeRecurrences} from './calendar.js';
```

- [ ] **Step 4: Add calendar and settings markup**

In Blade:

- Rail buttons call `setModule('accounts')`, `setModule('calendar')`, and `setModule('settings')`.
- Wrap current account/register shell content in `x-show="activeModule === 'accounts'"`.
- Add a calendar panel with recurrence cards:

```blade
<section class="mw-panel" x-show="activeModule === 'calendar'">
    <header class="mw-panel-header">Calendar</header>
    <div class="mw-calendar-list">
        <template x-for="recurrence in recurrences" :key="recurrence.id">
            <article class="mw-scheduled-card">
                <strong x-text="recurrence.display_date"></strong>
                <span x-text="recurrence.title"></span>
            </article>
        </template>
    </div>
</section>
```

- Add settings panel with section buttons and reusable lists:

```blade
<section class="mw-panel" x-show="activeModule === 'settings'">
    <header class="mw-panel-header">Settings</header>
    <div class="mw-settings">
        <nav class="mw-settings-nav">
            <button type="button" @click="settingsSection = 'categories'">Categories</button>
            <button type="button" @click="settingsSection = 'tags'">Tags</button>
            <button type="button" @click="settingsSection = 'currencies'">Currencies</button>
            <button type="button" @click="settingsSection = 'general'">General</button>
            <button type="button" @click="settingsSection = 'layout'">Transaction Layout</button>
        </nav>
        <div class="mw-settings-content">
            <div x-show="settingsSection === 'categories'">
                <template x-for="category in categories" :key="category.id">
                    <div class="mw-settings-row" x-text="category.attributes.name"></div>
                </template>
            </div>
            <div x-show="settingsSection === 'tags'">
                <template x-for="tag in tags" :key="tag.id">
                    <div class="mw-settings-row" x-text="tag.attributes.tag"></div>
                </template>
            </div>
            <div x-show="settingsSection === 'currencies'">
                <template x-for="currency in currencies" :key="currency.id">
                    <div class="mw-settings-row"><span x-text="currency.attributes.name"></span> <span x-text="currency.attributes.code"></span></div>
                </template>
            </div>
            <div x-show="settingsSection === 'general'">
                <label><input type="checkbox" x-model="preferences.showRunningBalance" @change="saveMoneyWizPreferences(preferences)"> Show running balance</label>
                <label><input type="checkbox" x-model="preferences.showPlusMinus" @change="saveMoneyWizPreferences(preferences)"> Show plus/minus sign</label>
            </div>
            <div x-show="settingsSection === 'layout'">
                <label><input type="checkbox" x-model="preferences.quickEntryLayout.showNotes" @change="saveMoneyWizPreferences(preferences)"> Show notes</label>
                <label><input type="checkbox" x-model="preferences.quickEntryLayout.showAttachments" @change="saveMoneyWizPreferences(preferences)"> Show attachments</label>
                <label><input type="checkbox" x-model="preferences.quickEntryLayout.showTime" @change="saveMoneyWizPreferences(preferences)"> Show time</label>
            </div>
        </div>
    </div>
</section>
```

- [ ] **Step 5: Build and browser-check calendar/settings**

Run:

```powershell
npm --workspace resources/assets/v2 run build
```

Expected: build succeeds.

Manual checks:

- calendar module shows Firefly recurrences;
- settings module lists categories, tags, and currencies;
- no payee section appears;
- SYNBits, Proxy, Backup, License, and About sections do not appear.

- [ ] **Step 6: Commit calendar/settings**

Run:

```powershell
git add resources/views/v2/moneywiz/index.blade.php resources/assets/v2/src/pages/moneywiz/index.js resources/assets/v2/src/pages/moneywiz/calendar.js resources/assets/v2/src/pages/moneywiz/api.js resources/assets/v2/src/pages/moneywiz/preferences.js resources/assets/v2/src/pages/moneywiz/moneywiz.scss
git commit -m "Add MoneyWiz calendar and settings" -m "Assisted-by: GPT-5 via Codex"
```

## Task 10: MoneyWiz Import Account Group Update

**Files:**

- Locate with: `rg -n "AccountGroups|GroupId|Group >|moneywiz|firefly-trial" .`
- Modify the located MoneyWiz import script.
- Modify or create a matching import verification report/test script next to the located importer.

- [ ] **Step 1: Locate current importer**

Run:

```powershell
rg -n "AccountGroups|GroupId|Group >|moneywiz|firefly-trial" .
```

Expected: output identifies the script that creates Firefly trial data from the MoneyWiz SQLite database.

- [ ] **Step 2: Update account import mapping**

Change account import logic from flattened names to:

```php
$group = [
    'title' => $moneywizGroup['Name'],
    'order' => (int) $moneywizGroup['DisplayOrder'],
    'expanded' => (bool) $moneywizGroup['IsExpanded'],
];

$fireflyGroupId = upsertObjectGroup($fireflyDb, $userId, $userGroupId, $group['title'], $group['order']);
$fireflyAccountId = insertAccount($fireflyDb, [
    'name' => $moneywizAccount['Name'],
    'order' => (int) $moneywizAccount['DisplayOrder'],
]);
syncAccountObjectGroup($fireflyDb, $fireflyGroupId, $fireflyAccountId);
saveMoneyWizModeCollapsedState($fireflyDb, $userId, $fireflyGroupId, !$group['expanded']);
```

Use the actual language and helper style of the importer after locating it. Keep these invariants:

- Firefly account name is the clean MoneyWiz account name.
- MoneyWiz group name becomes `object_groups.title`.
- `object_groupables.object_groupable_type` for accounts uses `FireflyIII\Models\Account`.
- Collapsed state is stored in `preferences` under `moneywiz_mode`, not in accounting tables.

- [ ] **Step 3: Add import verification checks**

Add checks equivalent to:

```sql
select count(*) from object_groups;
select count(*) from object_groupables where object_groupable_type = 'FireflyIII\\Models\\Account';
select count(*) from accounts where name like '% > %';
```

Expected after trial import:

- `object_groups` count is at least the MoneyWiz group count.
- account groupable count matches grouped MoneyWiz accounts.
- flattened account-name count is `0` unless the literal MoneyWiz account name contains ` > `.

- [ ] **Step 4: Run trial import only against trial database**

Use the existing trial import command from `docs/superpowers/plans/2026-06-24-moneywiz-to-firefly-migration.md`.

Expected:

- real DB at `H:\Opencode IDE\Firefly III\portable-data\database\firefly.sqlite` is not modified;
- trial DB imports clean names and object group membership;
- structural checks pass.

- [ ] **Step 5: Commit importer update**

Run with the actual importer paths:

```powershell
git add <moneywiz-importer-path> <moneywiz-import-verification-path>
git commit -m "Import MoneyWiz account groups" -m "Assisted-by: GPT-5 via Codex"
```

## Task 11: End-To-End Verification On Portable Firefly

**Files:**

- Modify: `handover.md`
- Read: `docs/superpowers/specs/2026-06-25-moneywiz-mode-design.md`
- Read: `docs/superpowers/plans/2026-06-25-moneywiz-mode-implementation.md`

- [ ] **Step 1: Run backend tests**

Run:

```powershell
vendor/bin/phpunit tests/integration/Api/Models/Account/ObjectGroupAssignmentTest.php tests/integration/Api/Models/ObjectGroup
```

Expected: PASS.

- [ ] **Step 2: Build v2 assets**

Run:

```powershell
npm --workspace resources/assets/v2 run build
```

Expected: PASS.

- [ ] **Step 3: Start portable Firefly**

Run the repo's portable start script or the existing dev command already used in this workspace.

Expected:

- Firefly opens locally;
- `/moneywiz` is available after login;
- no new console window remains open if using `Start Firefly III Portable.vbs`.

- [ ] **Step 4: Browser smoke test**

In the browser:

- open `/moneywiz`;
- verify grouped accounts appear;
- select an account;
- create expense;
- create income;
- create transfer;
- duplicate a transaction;
- edit a transaction;
- delete a test transaction;
- open Adjust Balance and confirm it routes to account reconciliation;
- open Make Scheduled and confirm it routes to recurrence creation;
- open Calendar and confirm recurrences render;
- open Settings and confirm categories/tags/currencies/general/layout sections render;
- confirm no Payees and no Set as Pending appear.

- [ ] **Step 5: Trial import visual check**

Run the updated trial import into the existing trial DB only.

Open trial Firefly and verify:

- account names are clean;
- account groups match MoneyWiz groups;
- collapsed/expanded state loads in MoneyWiz Mode;
- selected account register shows imported transactions.

- [ ] **Step 6: Update handover**

Append to `handover.md`:

```markdown
## 2026-06-25 MoneyWiz Mode

- Branch: portable-firefly-iii
- Design spec: docs/superpowers/specs/2026-06-25-moneywiz-mode-design.md
- Implementation plan: docs/superpowers/plans/2026-06-25-moneywiz-mode-implementation.md
- New route: /moneywiz
- Reused Firefly objects: accounts, object groups, transactions, categories, tags, currencies, recurrences, preferences
- Excluded first-version items: payees, pending status, custom category icons/colors, custom currency system
- Required verification:
  - vendor/bin/phpunit tests/integration/Api/Models/Account/ObjectGroupAssignmentTest.php tests/integration/Api/Models/ObjectGroup
  - npm --workspace resources/assets/v2 run build
  - browser smoke test on /moneywiz
  - MoneyWiz trial import before touching real DB
```

- [ ] **Step 7: Final commit**

Run:

```powershell
git add handover.md
git commit -m "Document MoneyWiz mode verification" -m "Assisted-by: GPT-5 via Codex"
```

## 2026-06-27 User Feedback Backlog

Do not implement these items until the user confirms the full batch is ready to fix. These are follow-up requirements from MoneyWiz visual comparison screenshots and the pasted Firefly account API payload.

Implementation status: fixed in the current working tree after the user confirmed with "fix it". `Set as Pending` is mapped to Firefly's native unreconciled state by setting all split lines to `reconciled: false`; Firefly does not have a separate first-class pending transaction state in this code path.

### Feedback Item 1: Sidebar Net Worth And Liabilities Footer

**Observed:** The bottom-left sidebar area is empty in MoneyWiz Mode, while MoneyWiz shows a compact footer with Net Worth and Liabilities totals.

**Known data points:**

- The pasted account payload exposes `current_balance`, `currency_code`, `account_role`, `object_group_title`, and `include_net_worth`.
- The sample payload groups currently sum to:
  - Current Accounts: `3992760.01`
  - Loans: `-6889312.75`
  - Credit Card: `-110780.44`
  - Track: `2276585.47`
  - Archive: `168807.60`
  - R CC: `0.00`
  - Ara CC: `2702.23`
- The attachment snapshot does not exactly match the screenshot totals, so implementation must derive the formula from live Firefly data and confirm whether MoneyWiz treats loan, credit-card, track, archive, and `include_net_worth=false` accounts differently.

- [ ] Add a bottom sidebar footer below the account groups.
- [ ] Display Net Worth and Liabilities in the same compact two-row style as MoneyWiz.
- [ ] Use Firefly account data and `include_net_worth` consistently.
- [ ] Confirm the Liabilities definition before coding: absolute value of negative included balances, loan/credit-card group total, or another MoneyWiz-specific rule.
- [ ] Add tests for the net-worth/liability calculation helper before wiring it to the UI.
- [ ] Verify desktop and mobile sidebar layout so the footer does not cover account rows.

### Feedback Item 2: Transaction Register Running Balance Column

**Observed:** The current MoneyWiz Mode register shows transaction details and transaction amount, but it does not show the per-row balance column MoneyWiz has on the right.

- [ ] Add a right-side running balance column to the account transaction register.
- [ ] Preserve the existing transaction amount column separately from the running balance column.
- [ ] Calculate balances in account order for the selected date range, including older transactions needed to compute the opening balance for the visible range.
- [ ] Define behavior for filtered/search results: either show the real account running balance at each transaction date or clearly keep the full-account running balance while filtering rows.
- [ ] Add tests for debit, credit, transfer, and same-day ordering cases.
- [ ] Verify the bottom selected-account balance still matches the account current balance.

### Feedback Item 3: Options Menu Parity

**Observed:** MoneyWiz row Options includes `Edit`, `Delete`, `Set as Pending`, and `Make Scheduled`. MoneyWiz Mode currently lacks `Set as Pending`, and `Make Scheduled` only routes to the Firefly recurring transaction page.

- [ ] Add `Set as Pending` to the row Options menu if Firefly has a safe status field or tag-based equivalent.
- [ ] If Firefly has no native pending status, document the proposed mapping before implementation and get user confirmation.
- [ ] Keep `Edit` and `Delete` behavior unchanged.
- [ ] Rework `Make Scheduled` so it pre-fills or safely transforms the selected transaction into a recurring transaction workflow instead of only navigating to a generic page.
- [ ] Add browser smoke coverage for the full Options menu.

### Feedback Item 4: Recurring Transaction Submit Error

**Observed:** Choosing recurring transaction opens Firefly's recurring transaction page, but submitting shows a raw JSON/error page instead of a successful result or recoverable validation message.

**Initial evidence:**

- Screenshot title: `Create new recurring transaction >> Recurring transaction`.
- Screenshot body shows raw JSON-like account fields such as `primary_currency_code`, `current_balance_date`, and `updated_at`.
- The pasted attachment contains a large account API payload, not the full recurring submit exception trace.

- [ ] Reproduce the recurring submit from MoneyWiz Mode with the same selected transaction.
- [ ] Capture the request URL, method, form payload, response status, and server log entry.
- [ ] Determine whether the issue is bad query-string prefill, missing recurrence form fields, Firefly validation, or an exception page rendering raw JSON.
- [ ] Fix the recurring transaction entry path only after the root cause is known.
- [ ] Add a Home/Dashboard recovery path so users are not trapped on raw error pages.

### Feedback Item 5: Desktop Menu Home/Dashboard Recovery

**Observed:** The Electron menu has File, Edit, View, Window, Help, but no Home/Dashboard action. The user wants a way to return to the dashboard even from an error page.

- [ ] Add a Home or Dashboard item to the desktop app menu.
- [ ] Place it under File and/or View after checking the current Electron menu conventions.
- [ ] Route it to the Firefly dashboard/home URL without relying on the current page state.
- [ ] Add or update portable/Electron menu tests if the desktop wrapper has test coverage.
- [ ] Verify the action works from `/moneywiz`, Firefly recurring pages, and a raw error page.

### Feedback Batch Verification

- [ ] Run the focused backend tests for any new calculation/API helpers.
- [ ] Run the v2 frontend test/build command used for MoneyWiz Mode.
- [ ] Run the portable desktop test command if Electron menu code changes.
- [ ] Browser-test MoneyWiz Mode on desktop dimensions matching the provided screenshots.
- [ ] Verify no real database import or destructive transaction action runs without explicit user approval.

## Completion Criteria

MoneyWiz Mode is ready for the user's visual review when:

- backend tests pass;
- v2 asset build passes;
- `/moneywiz` loads in portable Firefly;
- account groups and accounts render in the sidebar;
- account-scoped transaction register works;
- quick create/edit/duplicate/delete works in a trial context;
- calendar/settings screens render with reused Firefly data;
- import trial creates object groups and clean account names;
- no real Firefly database import has been performed without user approval.
