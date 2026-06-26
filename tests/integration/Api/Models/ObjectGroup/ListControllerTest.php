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
            'user_id'       => $this->user->id,
            'user_group_id' => $this->user->user_group_id,
            'title'         => 'Credit Card',
            'order'         => 1,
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
