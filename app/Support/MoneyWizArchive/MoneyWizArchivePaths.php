<?php

declare(strict_types=1);

namespace FireflyIII\Support\MoneyWizArchive;

final readonly class MoneyWizArchivePaths
{
    public function __construct(private ?string $dataRoot = null) {}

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
        return $this->dataRoot ?? base_path('portable-data');
    }
}
