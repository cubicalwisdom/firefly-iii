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
            'user_id'       => $this->user->id,
            'user_group_id' => $this->user->user_group_id,
            'title'         => 'Credit Card',
            'order'         => 1,
        ]);

        $response = $this->postJson(route('api.v1.accounts.store'), [
            'name'            => 'SC Ultimate 328k',
            'type'            => 'asset',
            'account_role'    => 'defaultAsset',
            'currency_code'   => 'INR',
            'object_group_id' => $group->id,
        ]);

        $response->assertStatus(200);
        $account = Account::where('name', 'SC Ultimate 328k')->firstOrFail();
        $this->assertTrue($account->objectGroups()->whereKey($group->id)->exists());
    }

    public function testStoreAccountRejectsObjectGroupFromDifferentUser(): void
    {
        $otherUser = $this->createAuthenticatedUser('other@example.com');
        $group     = ObjectGroup::create([
            'user_id'       => $otherUser->id,
            'user_group_id' => $otherUser->user_group_id,
            'title'         => 'Other User Group',
            'order'         => 1,
        ]);

        $this->actingAs($this->user);
        $response = $this->postJson(route('api.v1.accounts.store'), [
            'name'            => 'Invalid Group Account',
            'type'            => 'asset',
            'account_role'    => 'defaultAsset',
            'currency_code'   => 'INR',
            'object_group_id' => $group->id,
        ]);

        $response->assertUnprocessable();
        $response->assertJsonValidationErrors(['object_group_id']);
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
        $group   = ObjectGroup::create([
            'user_id'       => $this->user->id,
            'user_group_id' => $this->user->user_group_id,
            'title'         => 'Credit Card',
            'order'         => 1,
        ]);
        $account->objectGroups()->sync([$group->id]);

        $response = $this->putJson(route('api.v1.accounts.update', ['account' => $account->id]), [
            'object_group_id' => 0,
        ]);

        $response->assertOk();
        $this->assertSame(0, $account->fresh()->objectGroups()->count());
    }

    public function testUpdateAccountObjectGroupIdWinsOverTitle(): void
    {
        $this->actingAs($this->user);
        $account = Account::factory()->for($this->user)->withType(AccountTypeEnum::ASSET)->create(['name' => 'IDFC 330k']);
        $group   = ObjectGroup::create([
            'user_id'       => $this->user->id,
            'user_group_id' => $this->user->user_group_id,
            'title'         => 'Credit Card',
            'order'         => 1,
        ]);
        $account->objectGroups()->sync([$group->id]);

        $response = $this->putJson(route('api.v1.accounts.update', ['account' => $account->id]), [
            'object_group_id'    => 0,
            'object_group_title' => 'Should Not Be Created',
        ]);

        $response->assertOk();
        $this->assertSame(0, $account->fresh()->objectGroups()->count());
        $this->assertFalse(ObjectGroup::where('title', 'Should Not Be Created')->exists());
    }

    #[Override]
    protected function setUp(): void
    {
        parent::setUp();

        $this->user = $this->createAuthenticatedUser();
        $this->actingAs($this->user);
    }
}
