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
        $root  = $this->temporaryRoot();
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
        $root  = $this->temporaryRoot();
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

        self::assertStringNotContainsString('Must not be saved', (string) file_get_contents($paths->layoutPreferences()));
        self::assertStringNotContainsString('999', (string) file_get_contents($paths->layoutPreferences()));
    }

    private function temporaryRoot(): string
    {
        return sys_get_temp_dir().DIRECTORY_SEPARATOR.'moneywiz-layout-'.bin2hex(random_bytes(4));
    }
}
