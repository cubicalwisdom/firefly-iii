<?php

/**
 * console.php
 * Copyright (c) 2019 james@firefly-iii.org.
 *
 * This file is part of Firefly III (https://github.com/firefly-iii).
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as
 * published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

declare(strict_types=1);

use FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveImporter;
use Illuminate\Support\Facades\Artisan;

Artisan::command('moneywiz:import-archive {source : Path to the MoneyWiz SQLite database}', function (MoneyWizArchiveImporter $importer, string $source): int {
    $summary = $importer->import($source);

    $this->info('MoneyWiz archive imported to portable-data/archive/moneywiz-readonly.sqlite');
    $this->line(sprintf('Accounts: %s', $summary['accounts']));
    $this->line(sprintf('Transactions: %s', $summary['transactions']));
    $this->line(sprintf('Net worth: %s', $summary['net_worth']));
    $this->line(sprintf('Liabilities: %s', $summary['liabilities']));
    $this->line(sprintf('Balance mismatches: %s', $summary['balance_mismatches']));

    return 0;
})->purpose('Import a MoneyWiz SQLite database into the separate read-only MoneyWiz archive snapshot.');
