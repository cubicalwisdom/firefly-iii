<?php

declare(strict_types=1);

namespace FireflyIII\Support\MoneyWizArchive;

final readonly class MoneyWizLayoutPreferences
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

    public function __construct(private MoneyWizArchivePaths $paths) {}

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
