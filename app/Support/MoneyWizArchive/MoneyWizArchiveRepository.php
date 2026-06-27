<?php

declare(strict_types=1);

namespace FireflyIII\Support\MoneyWizArchive;

use PDO;
use RuntimeException;

final readonly class MoneyWizArchiveRepository
{
    public function __construct(private MoneyWizArchivePaths $paths) {}

    public function exists(): bool
    {
        return is_file($this->paths->archiveDatabase());
    }

    public function accountsPayload(array $preferences = []): array
    {
        $db       = $this->connection();
        $groups   = $this->groups($db, $preferences);
        $accounts = $this->accounts($db, $preferences);

        return [
            'data'                 => $accounts,
            'object_groups'        => $groups,
            'selected_account_id'  => $preferences['selectedAccountId'] ?? null,
            'summary'              => $this->summary($db),
            'archive_imported_at'  => $this->metadataValue($db, 'imported_at'),
            'source_database_path' => $this->metadataValue($db, 'source_database_path'),
        ];
    }

    public function transactionsPayload(array $filters = []): array
    {
        $db     = $this->connection();
        $limit  = max(1, min(500, (int) ($filters['limit'] ?? 500)));
        $page   = max(1, (int) ($filters['page'] ?? 1));
        $offset = ($page - 1) * $limit;
        $where  = [];
        $params = [];

        if ((int) ($filters['account_id'] ?? 0) > 0) {
            $where[]               = 't.account_id = :account_id';
            $params[':account_id'] = (int) $filters['account_id'];
        }
        if ('' !== trim((string) ($filters['search'] ?? ''))) {
            $where[]           = '(t.description LIKE :search OR t.category_name LIKE :search OR t.payee_name LIKE :search OR t.source_name LIKE :search OR t.destination_name LIKE :search)';
            $params[':search'] = '%'.trim((string) $filters['search']).'%';
        }
        if ('' !== trim((string) ($filters['start'] ?? ''))) {
            $where[]          = 'date(t.date) >= date(:start)';
            $params[':start'] = trim((string) $filters['start']);
        }
        if ('' !== trim((string) ($filters['end'] ?? ''))) {
            $where[]        = 'date(t.date) <= date(:end)';
            $params[':end'] = trim((string) $filters['end']);
        }

        $whereSql = [] === $where ? '' : 'WHERE '.implode(' AND ', $where);
        $count    = $db->prepare("SELECT COUNT(*) FROM transactions t {$whereSql}");
        $count->execute($params);
        $total = (int) $count->fetchColumn();

        $query = $db->prepare(
            "SELECT t.*, a.name AS account_name
             FROM transactions t
             JOIN accounts a ON a.id = t.account_id
             {$whereSql}
             ORDER BY datetime(t.date) DESC, t.id DESC
             LIMIT :limit OFFSET :offset"
        );
        foreach ($params as $key => $value) {
            $query->bindValue($key, $value);
        }
        $query->bindValue(':limit', $limit, PDO::PARAM_INT);
        $query->bindValue(':offset', $offset, PDO::PARAM_INT);
        $query->execute();

        $data = array_map(fn (array $row): array => $this->transactionResource($row), $query->fetchAll(PDO::FETCH_ASSOC));

        return [
            'data' => $data,
            'meta' => [
                'pagination' => [
                    'total'        => $total,
                    'count'        => count($data),
                    'per_page'     => $limit,
                    'current_page' => $page,
                    'total_pages'  => max(1, (int) ceil($total / $limit)),
                ],
            ],
        ];
    }

    private function connection(): PDO
    {
        $path = $this->paths->archiveDatabase();
        if (!is_file($path)) {
            throw new RuntimeException(sprintf('MoneyWiz archive snapshot has not been imported: %s', $path));
        }

        return new PDO('sqlite:'.$path, null, null, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
    }

    private function groups(PDO $db, array $preferences): array
    {
        $rows = $db->query('SELECT id, title, display_order FROM account_groups ORDER BY display_order ASC, title ASC')->fetchAll();
        $order = array_flip(array_map('intval', $preferences['groupOrder'] ?? []));
        usort($rows, static function (array $left, array $right) use ($order): int {
            $leftOrder  = $order[(int) $left['id']] ?? null;
            $rightOrder = $order[(int) $right['id']] ?? null;
            if (null !== $leftOrder || null !== $rightOrder) {
                return ($leftOrder ?? PHP_INT_MAX) <=> ($rightOrder ?? PHP_INT_MAX);
            }

            return ((int) $left['display_order'] <=> (int) $right['display_order']) ?: strcmp((string) $left['title'], (string) $right['title']);
        });

        return array_map(static fn (array $row): array => [
            'id'    => (int) $row['id'],
            'title' => (string) $row['title'],
            'order' => (int) $row['display_order'],
        ], $rows);
    }

    private function accounts(PDO $db, array $preferences): array
    {
        $rows = $db->query(
            'SELECT a.*, g.title AS object_group_title, g.display_order AS object_group_order
             FROM accounts a
             LEFT JOIN account_groups g ON g.id = a.group_id
             ORDER BY COALESCE(g.display_order, 999999) ASC, a.display_order ASC, a.name ASC'
        )->fetchAll();
        $accountOrder = is_array($preferences['accountOrder'] ?? null) ? $preferences['accountOrder'] : [];
        usort($rows, static function (array $left, array $right) use ($accountOrder): int {
            $leftGroup  = (string) ($left['group_id'] ?? 0);
            $rightGroup = (string) ($right['group_id'] ?? 0);
            if ($leftGroup === $rightGroup && isset($accountOrder[$leftGroup]) && is_array($accountOrder[$leftGroup])) {
                $order      = array_flip(array_map('intval', $accountOrder[$leftGroup]));
                $leftOrder  = $order[(int) $left['id']] ?? null;
                $rightOrder = $order[(int) $right['id']] ?? null;
                if (null !== $leftOrder || null !== $rightOrder) {
                    return ($leftOrder ?? PHP_INT_MAX) <=> ($rightOrder ?? PHP_INT_MAX);
                }
            }

            return ((int) ($left['object_group_order'] ?? 999999) <=> (int) ($right['object_group_order'] ?? 999999))
                ?: ((int) $left['display_order'] <=> (int) $right['display_order'])
                ?: strcmp((string) $left['name'], (string) $right['name']);
        });

        return array_map(static fn (array $row): array => [
            'id'         => (string) $row['id'],
            'type'       => 'accounts',
            'attributes' => [
                'name'                 => (string) $row['name'],
                'type'                 => (string) $row['type'],
                'order'                => (int) $row['display_order'],
                'current_balance'      => (string) $row['current_balance'],
                'pc_current_balance'   => (string) $row['current_balance'],
                'currency_code'        => (string) $row['currency_code'],
                'primary_currency_code'=> (string) $row['currency_code'],
                'account_role'         => $row['account_role'],
                'include_net_worth'    => (bool) $row['include_net_worth'],
                'object_group_id'      => null === $row['group_id'] ? null : (int) $row['group_id'],
                'object_group_title'   => (string) ($row['object_group_title'] ?? ''),
                'object_group_order'   => (int) ($row['object_group_order'] ?? 999999),
            ],
        ], $rows);
    }

    private function summary(PDO $db): array
    {
        $row = $db->query(
            "SELECT
                COALESCE(SUM(CASE WHEN include_net_worth = 1 THEN CAST(current_balance AS REAL) ELSE 0 END), 0) AS net_worth,
                COALESCE(SUM(CASE WHEN include_net_worth = 1 AND CAST(current_balance AS REAL) < 0 THEN -CAST(current_balance AS REAL) ELSE 0 END), 0) AS liabilities
             FROM accounts"
        )->fetch();

        return [
            'net_worth'   => self::decimalString($row['net_worth'] ?? 0),
            'liabilities' => self::decimalString($row['liabilities'] ?? 0),
        ];
    }

    private function transactionResource(array $row): array
    {
        $amount = (float) $row['amount'];
        $type   = $amount < 0 ? 'withdrawal' : 'deposit';

        return [
            'id'         => (string) $row['id'],
            'type'       => 'transactions',
            'attributes' => [
                'group_title'  => (string) $row['description'],
                'transactions' => [[
                    'transaction_journal_id' => (string) $row['id'],
                    'type'                   => $type,
                    'description'            => (string) $row['description'],
                    'date'                   => (string) $row['date'],
                    'amount'                 => self::decimalString(abs($amount)),
                    'source_id'              => $amount < 0 ? (string) $row['account_id'] : (null === $row['transfer_account_id'] ? null : (string) $row['transfer_account_id']),
                    'source_name'            => $row['source_name'],
                    'destination_id'         => $amount < 0 ? (null === $row['transfer_account_id'] ? null : (string) $row['transfer_account_id']) : (string) $row['account_id'],
                    'destination_name'       => $row['destination_name'],
                    'currency_code'          => (string) $row['currency_code'],
                    'category_name'          => $row['category_name'],
                    'payee_name'             => $row['payee_name'],
                    'notes'                  => $row['notes'],
                    'tags'                   => json_decode((string) $row['tags_json'], true) ?: [],
                    'reconciled'             => (bool) $row['reconciled'],
                ]],
            ],
        ];
    }

    private function metadataValue(PDO $db, string $key): ?string
    {
        $query = $db->prepare('SELECT value FROM archive_metadata WHERE key = :key');
        $query->execute(['key' => $key]);
        $value = $query->fetchColumn();

        return false === $value ? null : (string) $value;
    }

    public static function decimalString(mixed $value): string
    {
        $formatted = number_format(round((float) $value, 2), 2, '.', '');

        return false === str_contains($formatted, '.') ? $formatted : rtrim(rtrim($formatted, '0'), '.');
    }
}
