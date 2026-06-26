<?php

declare(strict_types=1);

namespace FireflyIII\Http\Controllers\MoneyWiz;

use Carbon\Carbon;
use FireflyIII\Factory\AccountFactory;
use FireflyIII\Http\Controllers\Controller;
use FireflyIII\Models\Account;
use FireflyIII\Models\ObjectGroup;
use FireflyIII\Repositories\Account\AccountRepositoryInterface;
use FireflyIII\Support\Facades\Amount;
use FireflyIII\Support\JsonApi\Enrichments\AccountEnrichment;
use FireflyIII\Transformers\AccountTransformer;
use FireflyIII\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AccountDataController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json($this->accountPayload());
    }

    public function storeAccount(Request $request): JsonResponse
    {
        /** @var User $user */
        $user         = auth()->user();
        $name         = trim((string) $request->input('name', ''));
        $groupId      = (int) $request->input('object_group_id', 0);
        $opening      = trim((string) $request->input('opening_balance', ''));

        if ('' === $name) {
            return response()->json(['message' => 'Account name is required.'], 422);
        }

        $duplicate = $user->accounts()->where('name', $name)->exists();
        if ($duplicate) {
            return response()->json(['message' => sprintf('Account "%s" already exists.', $name)], 422);
        }

        if ($groupId > 0 && !$this->userOwnsObjectGroup($user, $groupId)) {
            return response()->json(['message' => 'Selected group was not found.'], 422);
        }

        $currency = Amount::getPrimaryCurrency();
        $data     = [
            'user_id'            => $user->id,
            'user_group_id'      => $user->user_group_id,
            'name'               => $name,
            'account_type_name'  => 'asset',
            'account_type_id'    => null,
            'active'             => true,
            'iban'               => null,
            'virtual_balance'    => trim((string) $request->input('virtual_balance', '0')),
            'currency_code'      => $currency->code,
            'account_role'       => 'defaultAsset',
            'include_net_worth'  => true,
            'object_group_id'    => $groupId,
            'object_group_title' => '',
        ];

        if ('' !== $opening) {
            if (!is_numeric($opening)) {
                return response()->json(['message' => 'Opening balance must be a number.'], 422);
            }
            $data['opening_balance']      = $opening;
            $data['opening_balance_date'] = Carbon::today();
        }

        /** @var AccountFactory $factory */
        $factory = app(AccountFactory::class);
        $factory->setUser($user);
        $account = $factory->create($data);

        $payload = $this->accountPayload();
        $payload['selected_account_id'] = $account->id;

        return response()->json($payload);
    }

    public function updateAccount(Request $request, Account $account): JsonResponse
    {
        /** @var User $user */
        $user    = auth()->user();
        $name    = trim((string) $request->input('name', $account->name));
        $groupId = (int) $request->input('object_group_id', 0);

        if ($account->user_id !== $user->id || false === (bool) $account->active) {
            return response()->json(['message' => 'Selected account was not found.'], 404);
        }
        if ('' === $name) {
            return response()->json(['message' => 'Account name is required.'], 422);
        }

        $duplicate = $user->accounts()->where('name', $name)->where('id', '!=', $account->id)->exists();
        if ($duplicate) {
            return response()->json(['message' => sprintf('Account "%s" already exists.', $name)], 422);
        }

        if ($groupId > 0 && !$this->userOwnsObjectGroup($user, $groupId)) {
            return response()->json(['message' => 'Selected group was not found.'], 422);
        }

        DB::transaction(static function () use ($account, $name, $groupId): void {
            $account->name = $name;
            $account->save();
            $account->objectGroups()->sync($groupId > 0 ? [$groupId] : []);
        });

        $payload = $this->accountPayload();
        $payload['selected_account_id'] = $account->id;

        return response()->json($payload);
    }

    public function destroyAccount(Account $account): JsonResponse
    {
        /** @var User $user */
        $user = auth()->user();

        if ($account->user_id !== $user->id || false === (bool) $account->active) {
            return response()->json(['message' => 'Selected account was not found.'], 404);
        }

        DB::transaction(static function () use ($account): void {
            $account->objectGroups()->sync([]);
            $account->active = false;
            $account->save();
        });

        return response()->json($this->accountPayload());
    }

    public function storeGroup(Request $request): JsonResponse
    {
        /** @var User $user */
        $user  = auth()->user();
        $title = trim((string) $request->input('title', ''));

        if ('' === $title) {
            return response()->json(['message' => 'Group name is required.'], 422);
        }

        $duplicate = $user->objectGroups()->where('title', $title)->exists();
        if ($duplicate) {
            return response()->json(['message' => sprintf('Group "%s" already exists.', $title)], 422);
        }

        $order = (int) $user->objectGroups()->max('order') + 1;
        ObjectGroup::create([
            'user_id'       => $user->id,
            'user_group_id' => $user->user_group_id,
            'title'         => $title,
            'order'         => $order,
        ]);

        return response()->json($this->accountPayload());
    }

    public function updateGroup(Request $request, ObjectGroup $objectGroup): JsonResponse
    {
        /** @var User $user */
        $user  = auth()->user();
        $title = trim((string) $request->input('title', ''));

        if ($objectGroup->user_id !== $user->id) {
            return response()->json(['message' => 'Selected group was not found.'], 404);
        }
        if ('' === $title) {
            return response()->json(['message' => 'Group name is required.'], 422);
        }

        $duplicate = $user->objectGroups()->where('title', $title)->where('id', '!=', $objectGroup->id)->exists();
        if ($duplicate) {
            return response()->json(['message' => sprintf('Group "%s" already exists.', $title)], 422);
        }

        $objectGroup->title = $title;
        $objectGroup->save();

        return response()->json($this->accountPayload());
    }

    public function destroyGroup(ObjectGroup $objectGroup): JsonResponse
    {
        /** @var User $user */
        $user = auth()->user();

        if ($objectGroup->user_id !== $user->id) {
            return response()->json(['message' => 'Selected group was not found.'], 404);
        }

        DB::transaction(static function () use ($objectGroup): void {
            DB::table('object_groupables')->where('object_group_id', $objectGroup->id)->delete();
            $objectGroup->delete();
        });

        return response()->json($this->accountPayload());
    }

    public function reorderAccounts(Request $request): JsonResponse
    {
        /** @var User $user */
        $user       = auth()->user();
        $accountIds = $this->normalizeIds($request->input('account_ids', []));
        $groupId    = (int) $request->input('object_group_id', 0);

        if ([] === $accountIds) {
            return response()->json(['message' => 'No accounts were supplied.'], 422);
        }

        if (!$this->accountsBelongToGroup($user, $accountIds, $groupId)) {
            return response()->json(['message' => 'One or more accounts no longer belong to this group.'], 422);
        }

        DB::transaction(static function () use ($accountIds, $user): void {
            foreach ($accountIds as $index => $accountId) {
                DB::table('accounts')
                    ->where('id', $accountId)
                    ->where('user_id', $user->id)
                    ->update(['order' => $index + 1, 'updated_at' => now()]);
            }
        });

        return response()->json($this->accountPayload());
    }

    public function reorderGroups(Request $request): JsonResponse
    {
        /** @var User $user */
        $user     = auth()->user();
        $groupIds = $this->normalizeIds($request->input('group_ids', []));

        if ([] === $groupIds) {
            return response()->json(['message' => 'No groups were supplied.'], 422);
        }

        $ownedCount = $user->objectGroups()->whereIn('id', $groupIds)->count();
        if ($ownedCount !== count($groupIds)) {
            return response()->json(['message' => 'One or more groups were not found.'], 422);
        }

        DB::transaction(static function () use ($groupIds, $user): void {
            foreach ($groupIds as $index => $groupId) {
                DB::table('object_groups')
                    ->where('id', $groupId)
                    ->where('user_id', $user->id)
                    ->update(['order' => $index + 1, 'updated_at' => now()]);
            }
        });

        return response()->json($this->accountPayload());
    }

    public function accountPayload(): array
    {
        /** @var User $user */
        $user       = auth()->user();
        $types      = array_values(array_unique(array_merge(
            config('firefly.accountTypeByIdentifier.asset', []),
            config('firefly.accountTypeByIdentifier.liabilities', []),
        )));

        /** @var AccountRepositoryInterface $repository */
        $repository = app(AccountRepositoryInterface::class);
        $repository->setUser($user);
        $accounts   = $repository->getAccountsByType($types)
            ->filter(static fn (Account $account): bool => true === (bool) $account->active)
            ->values();

        $enrichment = new AccountEnrichment();
        $enrichment->setDate(null);
        $enrichment->setUser($user);
        $accounts   = $enrichment->enrich($accounts);

        /** @var AccountTransformer $transformer */
        $transformer = app(AccountTransformer::class);

        return [
            'data' => $accounts
                ->map(static fn (Account $account): array => [
                    'id'         => (string) $account->id,
                    'type'       => 'accounts',
                    'attributes' => $transformer->transform($account),
                ])
                ->values()
                ->all(),
            'object_groups' => $user
                ->objectGroups()
                ->orderBy('order', 'ASC')
                ->orderBy('title', 'ASC')
                ->get(['id', 'title', 'order'])
                ->map(static fn (ObjectGroup $group): array => [
                    'id'    => $group->id,
                    'title' => $group->title,
                    'order' => $group->order,
                ])
                ->values()
                ->all(),
        ];
    }

    private function accountsBelongToGroup(User $user, array $accountIds, int $groupId): bool
    {
        $accounts = $user->accounts()->with('objectGroups')->whereIn('id', $accountIds)->get();
        if ($accounts->count() !== count($accountIds)) {
            return false;
        }

        foreach ($accounts as $account) {
            $currentGroup = $account->objectGroups->first();
            $currentId    = $currentGroup instanceof ObjectGroup ? $currentGroup->id : 0;
            if ($currentId !== $groupId) {
                return false;
            }
        }

        return true;
    }

    private function normalizeIds(mixed $ids): array
    {
        if (!is_array($ids)) {
            return [];
        }

        return array_values(array_unique(array_filter(array_map(static fn (mixed $id): int => (int) $id, $ids))));
    }

    private function userOwnsObjectGroup(User $user, int $groupId): bool
    {
        return $user->objectGroups()->whereKey($groupId)->exists();
    }
}
