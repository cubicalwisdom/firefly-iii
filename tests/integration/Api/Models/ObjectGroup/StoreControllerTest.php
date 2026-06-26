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
