import {format, parseISO} from 'date-fns';

export function normalizeTransactionGroups(apiGroups, selectedAccountId, formatMoney) {
    const rows = [];
    for (const group of apiGroups) {
        const transaction = group.attributes.transactions[0];
        const transactions = group.attributes.transactions ?? [];
        const selectedId = selectedAccountId ? parseInt(selectedAccountId) : null;
        const isSource = selectedId ? parseInt(transaction.source_id) === selectedId : transaction.type === 'withdrawal';
        const signedAmount = isSource ? `-${transaction.amount}` : transaction.amount;
        rows.push({
            id: parseInt(group.id),
            journalId: parseInt(transaction.transaction_journal_id),
            group_title: group.attributes.group_title ?? '',
            type: transaction.type,
            description: transaction.description,
            date: transaction.date,
            display_date: format(parseISO(transaction.date), 'dd MMM yyyy'),
            month_key: format(parseISO(transaction.date), 'yyyy-MM'),
            month_title: format(parseISO(transaction.date), 'MMMM, yyyy'),
            amount: signedAmount,
            display_amount: formatMoney(signedAmount, transaction.currency_code),
            source_id: transaction.source_id,
            source_name: transaction.source_name,
            destination_id: transaction.destination_id,
            destination_name: transaction.destination_name,
            category_name: transaction.category_name,
            tags: transaction.tags ?? [],
            account_line: selectedId ? '' : [transaction.source_name, transaction.destination_name].filter(Boolean).join(' -> '),
            transactions,
            raw: group,
        });
    }
    return rows;
}

export function groupTransactionsByMonth(rows) {
    const months = {};
    for (const row of rows) {
        if (!months[row.month_key]) {
            months[row.month_key] = {key: row.month_key, title: row.month_title, transactions: []};
        }
        months[row.month_key].transactions.push(row);
    }
    return Object.values(months);
}

function cleanTags(value) {
    if (Array.isArray(value)) {
        return value;
    }

    return String(value ?? '')
        .split(',')
        .map(tag => tag.trim())
        .filter(tag => tag !== '');
}

function copyTransactionPayload(transaction) {
    const fields = [
        'transaction_journal_id',
        'type',
        'date',
        'amount',
        'foreign_amount',
        'currency_id',
        'currency_code',
        'foreign_currency_id',
        'foreign_currency_code',
        'description',
        'source_id',
        'source_name',
        'destination_id',
        'destination_name',
        'budget_id',
        'budget_name',
        'category_id',
        'category_name',
        'bill_id',
        'bill_name',
        'reconciled',
        'notes',
        'tags',
        'internal_reference',
        'external_id',
        'bunq_payment_id',
        'sepa_cc',
        'sepa_ct_op',
        'sepa_ct_id',
        'sepa_db',
        'sepa_country',
        'sepa_ep',
        'sepa_ci',
        'sepa_batch_id',
        'external_url',
        'interest_date',
        'book_date',
        'process_date',
        'due_date',
        'payment_date',
        'invoice_date',
    ];
    const payload = {};

    for (const field of fields) {
        if (transaction[field] !== undefined && transaction[field] !== null) {
            payload[field] = transaction[field];
        }
    }

    return payload;
}

function applyEntryToTransaction(transaction, entry) {
    return {
        ...transaction,
        type: entry.type,
        date: entry.date,
        amount: entry.amount,
        description: entry.description,
        source_name: entry.source_name,
        destination_name: entry.destination_name,
        category_name: entry.category_name,
        tags: cleanTags(entry.tagsText),
    };
}

export function buildEntryPayload(entry) {
    const originalTransactions = Array.isArray(entry.originalTransactions) ? entry.originalTransactions : [];

    if (entry.mode === 'edit' && originalTransactions.length > 0) {
        const targetJournalId = String(entry.transactionJournalId ?? '');
        const transactions = originalTransactions.map(transaction => {
            const payload = copyTransactionPayload(transaction);

            if (String(transaction.transaction_journal_id ?? '') !== targetJournalId) {
                return payload;
            }

            return applyEntryToTransaction(payload, entry);
        });
        const payload = {transactions};

        if (transactions.length > 1) {
            payload.group_title = entry.group_title || entry.description || transactions[0]?.description || '';
        }

        return payload;
    }

    return {
        transactions: [
            {
                type: entry.type,
                date: entry.date,
                amount: entry.amount,
                description: entry.description,
                source_name: entry.source_name,
                destination_name: entry.destination_name,
                category_name: entry.category_name,
                tags: cleanTags(entry.tagsText),
            },
        ],
    };
}
