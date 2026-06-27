<?php

declare(strict_types=1);

namespace Tests\integration\Http\Controllers\MoneyWiz;

use Tests\integration\TestCase;

final class ArchiveControllerTest extends TestCase
{
    public function testMoneyWizArchiveRoutesDoNotExposeFireflyWriteEndpoints(): void
    {
        $this->actingAs($this->createAuthenticatedUser());

        $this->post('/moneywiz/accounts', ['name' => 'Should not exist'])->assertStatus(404);
        $this->patch('/moneywiz/accounts/order', ['account_ids' => [1]])->assertStatus(404);
        $this->patch('/moneywiz/accounts/1', ['name' => 'Should not exist'])->assertStatus(404);
        $this->delete('/moneywiz/accounts/1')->assertStatus(404);
        $this->post('/moneywiz/groups', ['title' => 'Should not exist'])->assertStatus(404);
        $this->patch('/moneywiz/groups/order', ['group_ids' => [1]])->assertStatus(404);
        $this->patch('/moneywiz/groups/1', ['title' => 'Should not exist'])->assertStatus(404);
        $this->delete('/moneywiz/groups/1')->assertStatus(404);
    }

    public function testMoneyWizArchiveReadRoutesRequireAuthentication(): void
    {
        $this->get('/moneywiz/archive/accounts-data')->assertRedirect();
        $this->get('/moneywiz/archive/transactions?account_id=1')->assertRedirect();
        $this->get('/moneywiz/archive/layout-preferences')->assertRedirect();
    }
}
