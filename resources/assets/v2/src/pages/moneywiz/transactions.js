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
            currency_code: transaction.currency_code,
            running_balance: '',
            display_running_balance: '',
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

export function applyRunningBalances(rows, currentBalance, currencyCode, formatMoney) {
    let balance = parseFloat(currentBalance ?? 0);

    return rows.map(row => {
        const runningBalance = String(balance);
        const nextRow = {
            ...row,
            running_balance: runningBalance,
            display_running_balance: formatMoney(runningBalance, row.currency_code || currencyCode),
        };
        balance -= parseFloat(row.amount ?? 0);

        return nextRow;
    });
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
