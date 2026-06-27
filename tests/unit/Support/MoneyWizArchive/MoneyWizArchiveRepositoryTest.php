<?php

declare(strict_types=1);

namespace Tests\unit\Support\MoneyWizArchive;

use FireflyIII\Support\MoneyWizArchive\MoneyWizArchivePaths;
use FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveRepository;
use PDO;
use PHPUnit\Framework\TestCase;

final class MoneyWizArchiveRepositoryTest extends TestCase
{
    public function testReadsAccountPayloadSummaryAndFilteredTransactionsFromArchive(): void
    {
        $root = $this->createArchiveFixture();
        $repo = new MoneyWizArchiveRepository(new MoneyWizArchivePaths($root));

        $payload = $repo->accountsPayload([]);

        self::assertSame('Current Accounts', $payload['object_groups'][0]['title']);
        self::assertSame('ICICI S', $payload['data'][0]['attributes']['name']);
        self::assertSame('-13610.36', $payload['data'][0]['attributes']['current_balance']);
        self::assertSame('-13610.36', $payload['summary']['net_worth']);
        self::assertSame('13610.36', $payload['summary']['liabilities']);

        $transactions = $repo->transactionsPayload(['account_id' => 1, 'search' => 'transfer']);

        self::assertCount(1, $transactions['data']);
        self::assertSame('Transfer to Sun', $transactions['data'][0]['attributes']['transactions'][0]['description']);
        self::assertSame('42', $transactions['data'][0]['attributes']['transactions'][0]['transaction_journal_id']);
    }

    private function createArchiveFixture(): string
    {
        $root = sys_get_temp_dir().DIRECTORY_SEPARATOR.'moneywiz-repo-'.bin2hex(random_bytes(4));
        $dir  = $root.DIRECTORY_SEPARATOR.'archive';
        mkdir($dir, 0775, true);
        $db   = new PDO('sqlite:'.$dir.DIRECTORY_SEPARATOR.'moneywiz-readonly.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

        $db->exec("CREATE TABLE archive_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
        $db->exec("CREATE TABLE account_groups (id INTEGER PRIMARY KEY, title TEXT NOT NULL, display_order INTEGER NOT NULL DEFAULT 999999)");
        $db->exec("CREATE TABLE accounts (id INTEGER PRIMARY KEY, group_id INTEGER NULL, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'asset', account_role TEXT NULL, currency_code TEXT NOT NULL DEFAULT 'INR', current_balance TEXT NOT NULL DEFAULT '0', include_net_worth INTEGER NOT NULL DEFAULT 1, display_order INTEGER NOT NULL DEFAULT 999999, source_balance TEXT NULL, opening_balance TEXT NULL)");
        $db->exec("CREATE TABLE transactions (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, transfer_account_id INTEGER NULL, type TEXT NOT NULL, date TEXT NOT NULL, description TEXT NOT NULL, amount TEXT NOT NULL, currency_code TEXT NOT NULL DEFAULT 'INR', source_name TEXT NULL, destination_name TEXT NULL, category_name TEXT NULL, payee_name TEXT NULL, notes TEXT NULL, tags_json TEXT NOT NULL DEFAULT '[]', running_balance TEXT NULL, source_transaction_type INTEGER NULL, status INTEGER NULL, reconciled INTEGER NOT NULL DEFAULT 0)");
        $db->exec("INSERT INTO account_groups (id, title, display_order) VALUES (7, 'Current Accounts', 1)");
        $db->exec("INSERT INTO accounts (id, group_id, name, type, account_role, currency_code, current_balance, include_net_worth, display_order, source_balance, opening_balance) VALUES (1, 7, 'ICICI S', 'asset', 'Bank', 'INR', '-13610.36', 1, 1, '-41536.8', '49075.56')");
        $db->exec("INSERT INTO transactions (id, account_id, transfer_account_id, type, date, description, amount, currency_code, source_name, destination_name, category_name, payee_name, notes, tags_json, running_balance, source_transaction_type, status, reconciled) VALUES (42, 1, 2, 'transfer', '2026-06-25T00:00:00+00:00', 'Transfer to Sun', '-50000', 'INR', 'ICICI S', 'Sun', NULL, NULL, NULL, '[]', '-13610.36', 3, 0, 1)");
        $db->exec("INSERT INTO transactions (id, account_id, transfer_account_id, type, date, description, amount, currency_code, source_name, destination_name, category_name, payee_name, notes, tags_json, running_balance, source_transaction_type, status, reconciled) VALUES (43, 1, NULL, 'withdrawal', '2026-06-20T00:00:00+00:00', 'Groceries', '-100', 'INR', 'ICICI S', 'Store', 'Food', NULL, NULL, '[]', '36389.64', 2, 0, 1)");

        return $root;
    }
}
