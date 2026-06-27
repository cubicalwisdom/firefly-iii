<?php

declare(strict_types=1);

namespace FireflyIII\Support\MoneyWizArchive;

use InvalidArgumentException;
use PDO;

final readonly class MoneyWizArchiveImporter
{
    public function __construct(private MoneyWizArchivePaths $paths) {}

    public function import(string $sourcePath): array
    {
        if (!is_file($sourcePath)) {
            throw new InvalidArgumentException(sprintf('MoneyWiz source DB not found: %s', $sourcePath));
        }

        $dir = $this->paths->archiveDirectory();
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }

        $targetPath = $this->paths->archiveDatabase();
        $tmpPath    = $targetPath.'.tmp';
        if (is_file($tmpPath)) {
            unlink($tmpPath);
        }

        $source = $this->connect($sourcePath);
        $target = $this->connect($tmpPath);

        $this->createSchema($target);
        $summary = $this->copyMoneyWizTables($source, $target, $sourcePath);
        $target  = null;
        $source  = null;

        if (is_file($targetPath)) {
            unlink($targetPath);
        }
        rename($tmpPath, $targetPath);

        return $summary;
    }

    private function connect(string $path): PDO
    {
        return new PDO('sqlite:'.$path, null, null, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
    }

    private function createSchema(PDO $target): void
    {
        $target->exec('CREATE TABLE archive_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
        $target->exec('CREATE TABLE account_groups (id INTEGER PRIMARY KEY, title TEXT NOT NULL, display_order INTEGER NOT NULL DEFAULT 999999)');
        $target->exec("CREATE TABLE accounts (id INTEGER PRIMARY KEY, group_id INTEGER NULL, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'asset', account_role TEXT NULL, currency_code TEXT NOT NULL DEFAULT 'INR', current_balance TEXT NOT NULL DEFAULT '0', include_net_worth INTEGER NOT NULL DEFAULT 1, display_order INTEGER NOT NULL DEFAULT 999999, source_balance TEXT NULL, opening_balance TEXT NULL)");
        $target->exec("CREATE TABLE transactions (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, transfer_account_id INTEGER NULL, type TEXT NOT NULL, date TEXT NOT NULL, description TEXT NOT NULL, amount TEXT NOT NULL, currency_code TEXT NOT NULL DEFAULT 'INR', source_name TEXT NULL, destination_name TEXT NULL, category_name TEXT NULL, payee_name TEXT NULL, notes TEXT NULL, tags_json TEXT NOT NULL DEFAULT '[]', running_balance TEXT NULL, source_transaction_type INTEGER NULL, status INTEGER NULL, reconciled INTEGER NOT NULL DEFAULT 0)");
        $target->exec('CREATE INDEX idx_moneywiz_archive_transactions_account_date ON transactions(account_id, date DESC, id DESC)');
        $target->exec('CREATE INDEX idx_moneywiz_archive_transactions_search ON transactions(description, category_name, payee_name)');
    }

    private function copyMoneyWizTables(PDO $source, PDO $target, string $sourcePath): array
    {
        $target->beginTransaction();

        $this->insertMetadata($target, 'imported_at', date(DATE_ATOM));
        $this->insertMetadata($target, 'source_database_path', $sourcePath);

        foreach ($source->query('SELECT Id, Name, COALESCE(DisplayOrder, 999999) AS DisplayOrder FROM AccountGroups ORDER BY DisplayOrder, Name')->fetchAll() as $row) {
            $target->prepare('INSERT INTO account_groups (id, title, display_order) VALUES (:id, :title, :display_order)')
                ->execute([
                    'id'            => (int) $row['Id'],
                    'title'         => $this->cleanString($row['Name'] ?? ''),
                    'display_order' => (int) $row['DisplayOrder'],
                ]);
        }

        $payees     = $this->mapById($source, 'SELECT Id, Name FROM Payees');
        $categories = $this->transactionCategoryMap($source);
        $tags       = $this->transactionTagMap($source);
        $accounts   = $this->sourceAccounts($source);
        $names      = array_column($accounts, 'Name', 'Id');
        $balances   = $this->transactionSums($source);

        $accountInsert = $target->prepare(
            'INSERT INTO accounts (id, group_id, name, type, account_role, currency_code, current_balance, include_net_worth, display_order, source_balance, opening_balance)
             VALUES (:id, :group_id, :name, :type, :account_role, :currency_code, :current_balance, :include_net_worth, :display_order, :source_balance, :opening_balance)'
        );
        foreach ($accounts as $account) {
            $openingBalance     = (float) ($account['OpeningBalance'] ?? 0);
            $transactionBalance = (float) ($balances[(int) $account['Id']] ?? 0);
            $accountInsert->execute([
                'id'                => (int) $account['Id'],
                'group_id'          => null === $account['GroupId'] ? null : (int) $account['GroupId'],
                'name'              => $this->cleanString($account['Name'] ?? ''),
                'type'              => $this->accountType((string) ($account['AccountType'] ?? '')),
                'account_role'      => $this->cleanString($account['AccountType'] ?? ''),
                'currency_code'     => $this->currencyCode($account['CurrencyName'] ?? null),
                'current_balance'   => MoneyWizArchiveRepository::decimalString($openingBalance + $transactionBalance),
                'include_net_worth' => (int) $account['IncludeInNetworth'],
                'display_order'     => (int) ($account['DisplayOrder'] ?? 999999),
                'source_balance'    => MoneyWizArchiveRepository::decimalString($account['Balance'] ?? 0),
                'opening_balance'   => MoneyWizArchiveRepository::decimalString($openingBalance),
            ]);
        }

        $transactions = $source->query(
            'SELECT Id, AccountId, Amount, Date, Notes, Reconciled, Status, TransactionType, PayeeId,
                    RecipientAccountId, SenderAccountId, Description
             FROM Transactions
             ORDER BY AccountId ASC, datetime(Date) ASC, Id ASC'
        )->fetchAll();

        $running = [];
        $transactionInsert = $target->prepare(
            'INSERT INTO transactions (id, account_id, transfer_account_id, type, date, description, amount, currency_code, source_name, destination_name, category_name, payee_name, notes, tags_json, running_balance, source_transaction_type, status, reconciled)
             VALUES (:id, :account_id, :transfer_account_id, :type, :date, :description, :amount, :currency_code, :source_name, :destination_name, :category_name, :payee_name, :notes, :tags_json, :running_balance, :source_transaction_type, :status, :reconciled)'
        );
        foreach ($transactions as $transaction) {
            $accountId = (int) $transaction['AccountId'];
            $amount    = (float) ($transaction['Amount'] ?? 0);
            if (!array_key_exists($accountId, $running)) {
                $running[$accountId] = (float) ($accounts[$accountId]['OpeningBalance'] ?? 0);
            }
            $running[$accountId] += $amount;
            $type      = $this->transactionType((int) ($transaction['TransactionType'] ?? 0), $amount);
            $counterId = $this->counterAccountId($transaction);
            $payeeName = isset($payees[(int) ($transaction['PayeeId'] ?? 0)]) ? $payees[(int) $transaction['PayeeId']] : null;

            $transactionInsert->execute([
                'id'                      => (int) $transaction['Id'],
                'account_id'              => $accountId,
                'transfer_account_id'     => $counterId,
                'type'                    => $type,
                'date'                    => $this->isoDate($transaction['Date'] ?? null),
                'description'             => $this->cleanString($transaction['Description'] ?? '') ?: '(No description)',
                'amount'                  => MoneyWizArchiveRepository::decimalString($amount),
                'currency_code'           => $this->currencyCode($accounts[$accountId]['CurrencyName'] ?? null),
                'source_name'             => $amount < 0 ? ($names[$accountId] ?? null) : ($counterId ? ($names[$counterId] ?? null) : $payeeName),
                'destination_name'        => $amount < 0 ? ($counterId ? ($names[$counterId] ?? null) : $payeeName) : ($names[$accountId] ?? null),
                'category_name'           => $categories[(int) $transaction['Id']] ?? null,
                'payee_name'              => $payeeName,
                'notes'                   => $this->cleanString($transaction['Notes'] ?? null),
                'tags_json'               => json_encode($tags[(int) $transaction['Id']] ?? [], JSON_UNESCAPED_SLASHES),
                'running_balance'         => MoneyWizArchiveRepository::decimalString($running[$accountId]),
                'source_transaction_type' => (int) ($transaction['TransactionType'] ?? 0),
                'status'                  => null === $transaction['Status'] ? null : (int) $transaction['Status'],
                'reconciled'              => (int) ($transaction['Reconciled'] ?? 0),
            ]);
        }

        $summary = $this->archiveSummary($target);
        foreach ($summary as $key => $value) {
            $this->insertMetadata($target, (string) $key, (string) $value);
        }

        $target->commit();

        return $summary;
    }

    private function sourceAccounts(PDO $source): array
    {
        $rows = $source->query(
            'SELECT Id, Balance, CurrencyName, COALESCE(DisplayOrder, 999999) AS DisplayOrder, Name, OpeningBalance, AccountType, GroupId, IncludeInNetworth
             FROM Accounts
             ORDER BY COALESCE(DisplayOrder, 999999), Name'
        )->fetchAll();
        $accounts = [];
        foreach ($rows as $row) {
            $accounts[(int) $row['Id']] = $row;
        }

        return $accounts;
    }

    private function transactionSums(PDO $source): array
    {
        $rows = $source->query('SELECT AccountId, COALESCE(SUM(Amount), 0) AS Balance FROM Transactions GROUP BY AccountId')->fetchAll();
        $balances = [];
        foreach ($rows as $row) {
            $balances[(int) $row['AccountId']] = (float) $row['Balance'];
        }

        return $balances;
    }

    private function transactionCategoryMap(PDO $source): array
    {
        if (!$this->tableExists($source, 'CategoryAssigments')) {
            return [];
        }
        $rows = $source->query(
            'SELECT ca.TransactionId, GROUP_CONCAT(DISTINCT c.Name) AS Names
             FROM CategoryAssigments ca
             JOIN Categories c ON c.Id = ca.CategoryId
             GROUP BY ca.TransactionId'
        )->fetchAll();
        $map = [];
        foreach ($rows as $row) {
            $map[(int) $row['TransactionId']] = $this->cleanString($row['Names'] ?? '');
        }

        return $map;
    }

    private function transactionTagMap(PDO $source): array
    {
        if (!$this->tableExists($source, 'TagAssignments')) {
            return [];
        }
        $rows = $source->query(
            'SELECT ta.TransactionId, t.Name
             FROM TagAssignments ta
             JOIN Tags t ON t.Id = ta.TagId
             ORDER BY t.Name'
        )->fetchAll();
        $map = [];
        foreach ($rows as $row) {
            $map[(int) $row['TransactionId']][] = $this->cleanString($row['Name'] ?? '');
        }

        return $map;
    }

    private function mapById(PDO $source, string $sql): array
    {
        $map = [];
        foreach ($source->query($sql)->fetchAll() as $row) {
            $map[(int) $row['Id']] = $this->cleanString($row['Name'] ?? '');
        }

        return $map;
    }

    private function archiveSummary(PDO $target): array
    {
        $row = $target->query(
            "SELECT
                (SELECT COUNT(*) FROM accounts) AS accounts,
                (SELECT COUNT(*) FROM transactions) AS transactions,
                COALESCE(SUM(CASE WHEN include_net_worth = 1 THEN CAST(current_balance AS REAL) ELSE 0 END), 0) AS net_worth,
                COALESCE(SUM(CASE WHEN include_net_worth = 1 AND CAST(current_balance AS REAL) < 0 THEN -CAST(current_balance AS REAL) ELSE 0 END), 0) AS liabilities
             FROM accounts"
        )->fetch();
        $mismatch = $target->query(
            "SELECT COUNT(*) FROM (
                SELECT a.id
                FROM accounts a
                LEFT JOIN transactions t ON t.account_id = a.id
                GROUP BY a.id
                HAVING ROUND(CAST(a.current_balance AS REAL) - (CAST(COALESCE(a.opening_balance, '0') AS REAL) + COALESCE(SUM(CAST(t.amount AS REAL)), 0)), 2) != 0
             )"
        )->fetchColumn();

        return [
            'accounts'           => (int) $row['accounts'],
            'transactions'       => (int) $row['transactions'],
            'net_worth'          => MoneyWizArchiveRepository::decimalString($row['net_worth'] ?? 0),
            'liabilities'        => MoneyWizArchiveRepository::decimalString($row['liabilities'] ?? 0),
            'balance_mismatches' => (int) $mismatch,
        ];
    }

    private function insertMetadata(PDO $target, string $key, string $value): void
    {
        $target->prepare('INSERT OR REPLACE INTO archive_metadata (key, value) VALUES (:key, :value)')
            ->execute(['key' => $key, 'value' => $value]);
    }

    private function tableExists(PDO $db, string $table): bool
    {
        $query = $db->prepare("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = :table");
        $query->execute(['table' => $table]);

        return (int) $query->fetchColumn() > 0;
    }

    private function accountType(string $type): string
    {
        return false !== stripos($type, 'credit') || false !== stripos($type, 'loan') ? 'liability' : 'asset';
    }

    private function transactionType(int $sourceType, float $amount): string
    {
        return match ($sourceType) {
            3, 4    => 'transfer',
            5, 6    => 'adjustment',
            default => $amount < 0 ? 'withdrawal' : 'deposit',
        };
    }

    private function counterAccountId(array $transaction): ?int
    {
        $recipient = (int) ($transaction['RecipientAccountId'] ?? 0);
        $sender    = (int) ($transaction['SenderAccountId'] ?? 0);

        return $recipient > 0 ? $recipient : ($sender > 0 ? $sender : null);
    }

    private function isoDate(mixed $value): string
    {
        $timestamp = strtotime((string) $value);
        if (false === $timestamp) {
            $timestamp = 0;
        }

        return gmdate('Y-m-d\T00:00:00+00:00', $timestamp);
    }

    private function currencyCode(mixed $value): string
    {
        $code = strtoupper(trim((string) $value));

        return '' === $code ? 'INR' : $code;
    }

    private function cleanString(mixed $value): ?string
    {
        if (null === $value) {
            return null;
        }

        return trim(str_replace("\xc2\xa0", ' ', (string) $value));
    }
}
