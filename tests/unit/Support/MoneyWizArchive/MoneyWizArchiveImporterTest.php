<?php

declare(strict_types=1);

namespace Tests\unit\Support\MoneyWizArchive;

use FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveImporter;
use FireflyIII\Support\MoneyWizArchive\MoneyWizArchivePaths;
use PDO;
use PHPUnit\Framework\TestCase;

final class MoneyWizArchiveImporterTest extends TestCase
{
    public function testImportsMoneyWizTablesIntoSeparateArchiveUsingOpeningBalancesAndTransactionSums(): void
    {
        $root       = $this->temporaryRoot();
        $sourcePath = $root.DIRECTORY_SEPARATOR.'source.sqlite';
        mkdir($root, 0775, true);
        $this->createMoneyWizSourceFixture($sourcePath);

        $importer = new MoneyWizArchiveImporter(new MoneyWizArchivePaths($root));
        $summary  = $importer->import($sourcePath);

        $archivePath = $root.DIRECTORY_SEPARATOR.'archive'.DIRECTORY_SEPARATOR.'moneywiz-readonly.sqlite';
        self::assertFileExists($archivePath);
        self::assertSame(2, $summary['accounts']);
        self::assertSame(3, $summary['transactions']);
        self::assertSame('320', $summary['net_worth']);
        self::assertSame('30', $summary['liabilities']);
        self::assertSame(0, $summary['balance_mismatches']);

        $archive = new PDO('sqlite:'.$archivePath, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

        self::assertSame('350', $archive->query("SELECT current_balance FROM accounts WHERE id = 1")->fetchColumn());
        self::assertSame('-30', $archive->query("SELECT current_balance FROM accounts WHERE id = 2")->fetchColumn());
        self::assertSame('1000', $archive->query("SELECT source_balance FROM accounts WHERE id = 1")->fetchColumn());
        self::assertSame('250', $archive->query("SELECT opening_balance FROM accounts WHERE id = 1")->fetchColumn());
        self::assertSame('400', $archive->query("SELECT running_balance FROM transactions WHERE id = 100")->fetchColumn());
        self::assertSame('350', $archive->query("SELECT running_balance FROM transactions WHERE id = 101")->fetchColumn());
        self::assertSame('0', $archive->query("SELECT value FROM archive_metadata WHERE key = 'balance_mismatches'")->fetchColumn());
    }

    private function temporaryRoot(): string
    {
        return sys_get_temp_dir().DIRECTORY_SEPARATOR.'moneywiz-import-'.bin2hex(random_bytes(4));
    }

    private function createMoneyWizSourceFixture(string $path): void
    {
        $db = new PDO('sqlite:'.$path, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $db->exec('CREATE TABLE AccountGroups (Id BIGINT NOT NULL, Name TEXT, DisplayOrder int, PRIMARY KEY(Id))');
        $db->exec('CREATE TABLE Accounts (Id BIGINT NOT NULL, Balance DECIMAL NOT NULL, CurrencyName TEXT, DisplayOrder int, Name TEXT, OpeningBalance DECIMAL NOT NULL, AccountType TEXT, GroupId BIGINT, IncludeInNetworth bit NOT NULL DEFAULT 1, PRIMARY KEY(Id))');
        $db->exec('CREATE TABLE Transactions (Id BIGINT NOT NULL, AccountId BIGINT NOT NULL, Amount DECIMAL, CurrencyExchangeRate DOUBLE NOT NULL, Date datetime, Fee DECIMAL, Notes TEXT, Reconciled bit NOT NULL, Status int, TransactionType int, PayeeId BIGINT, RecipientAccountId BIGINT, RecipientTransactionId BIGINT, SenderAccountId BIGINT, SenderTransactionId BIGINT, TransferTransactionType int, Description TEXT, Tags TEXT, PRIMARY KEY(Id))');
        $db->exec('CREATE TABLE Payees (Id BIGINT NOT NULL, Name TEXT, PRIMARY KEY(Id))');
        $db->exec('CREATE TABLE Categories (Id BIGINT NOT NULL, Name TEXT, ParentCategoryId BIGINT, PRIMARY KEY(Id))');
        $db->exec('CREATE TABLE CategoryAssigments (Id BIGINT NOT NULL, TransactionId BIGINT, CategoryId BIGINT, Amount DECIMAL, PRIMARY KEY(Id))');
        $db->exec('CREATE TABLE Tags (Id BIGINT NOT NULL, Name TEXT, PRIMARY KEY(Id))');
        $db->exec('CREATE TABLE TagAssignments (Id BIGINT NOT NULL, TransactionId BIGINT, TagId BIGINT, PRIMARY KEY(Id))');

        $db->exec("INSERT INTO AccountGroups (Id, Name, DisplayOrder) VALUES (10, 'Current Accounts', 1)");
        $db->exec("INSERT INTO Accounts (Id, Balance, CurrencyName, DisplayOrder, Name, OpeningBalance, AccountType, GroupId, IncludeInNetworth) VALUES (1, 1000, 'INR', 1, 'Checking', 250, 'Bank', 10, 1)");
        $db->exec("INSERT INTO Accounts (Id, Balance, CurrencyName, DisplayOrder, Name, OpeningBalance, AccountType, GroupId, IncludeInNetworth) VALUES (2, -999, 'INR', 2, 'Card', 0, 'CreditCard', 10, 1)");
        $db->exec("INSERT INTO Payees (Id, Name) VALUES (20, 'Employer')");
        $db->exec("INSERT INTO Categories (Id, Name, ParentCategoryId) VALUES (30, 'Salary', NULL)");
        $db->exec("INSERT INTO Tags (Id, Name) VALUES (40, 'Imported')");
        $db->exec("INSERT INTO Transactions (Id, AccountId, Amount, CurrencyExchangeRate, Date, Fee, Notes, Reconciled, Status, TransactionType, PayeeId, RecipientAccountId, RecipientTransactionId, SenderAccountId, SenderTransactionId, TransferTransactionType, Description, Tags) VALUES (100, 1, 150, 1, '2026-06-01 00:00:00', 0, 'note', 1, 0, 1, 20, NULL, NULL, NULL, NULL, NULL, 'Salary', NULL)");
        $db->exec("INSERT INTO Transactions (Id, AccountId, Amount, CurrencyExchangeRate, Date, Fee, Notes, Reconciled, Status, TransactionType, PayeeId, RecipientAccountId, RecipientTransactionId, SenderAccountId, SenderTransactionId, TransferTransactionType, Description, Tags) VALUES (101, 1, -50, 1, '2026-06-02 00:00:00', 0, NULL, 1, 0, 3, NULL, 2, 102, NULL, NULL, NULL, 'Pay card', NULL)");
        $db->exec("INSERT INTO Transactions (Id, AccountId, Amount, CurrencyExchangeRate, Date, Fee, Notes, Reconciled, Status, TransactionType, PayeeId, RecipientAccountId, RecipientTransactionId, SenderAccountId, SenderTransactionId, TransferTransactionType, Description, Tags) VALUES (102, 2, -30, 1, '2026-06-03 00:00:00', 0, NULL, 1, 0, 2, NULL, NULL, NULL, NULL, NULL, NULL, 'Purchase', NULL)");
        $db->exec('INSERT INTO CategoryAssigments (Id, TransactionId, CategoryId, Amount) VALUES (50, 100, 30, 150)');
        $db->exec('INSERT INTO TagAssignments (Id, TransactionId, TagId) VALUES (60, 100, 40)');
    }
}
