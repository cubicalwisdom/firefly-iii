import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {fetchAllPages} from '../src/pages/moneywiz/pagination.js';
import {findAccount, groupAccounts, sumPrimaryBalances} from '../src/pages/moneywiz/state.js';
import {buildEntryPayload, normalizeTransactionGroups} from '../src/pages/moneywiz/transactions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..', '..');

test('normalizeTransactionGroups keeps all split lines on the editable row', () => {
    const rows = normalizeTransactionGroups([
        {
            id: '42',
            attributes: {
                group_title: 'Groceries split',
                transactions: [
                    {
                        transaction_journal_id: '100',
                        type: 'withdrawal',
                        description: 'Groceries',
                        date: '2026-06-25T00:00:00+00:00',
                        amount: '10.00',
                        source_id: '1',
                        source_name: 'Checking',
                        destination_name: 'Store',
                        currency_code: 'USD',
                    },
                    {
                        transaction_journal_id: '101',
                        type: 'withdrawal',
                        description: 'Supplies',
                        date: '2026-06-25T00:00:00+00:00',
                        amount: '5.00',
                        source_id: '1',
                        source_name: 'Checking',
                        destination_name: 'Store',
                        currency_code: 'USD',
                    },
                ],
            },
        },
    ], 1, (amount, currencyCode) => `${currencyCode} ${amount}`);

    assert.equal(rows.length, 1);
    assert.equal(rows[0].transactions.length, 2);
    assert.equal(rows[0].group_title, 'Groceries split');
});

test('buildEntryPayload preserves untouched split lines when editing one journal', () => {
    const payload = buildEntryPayload({
        mode: 'edit',
        transactionJournalId: 100,
        type: 'withdrawal',
        source_name: 'Checking',
        destination_name: 'Store',
        amount: '12.34',
        description: 'Updated groceries',
        tagsText: 'food,home',
        category_name: 'Household',
        date: '2026-06-26',
        originalTransactions: [
            {
                transaction_journal_id: '100',
                type: 'withdrawal',
                date: '2026-06-25T00:00:00+00:00',
                amount: '10.00',
                source_name: 'Checking',
                destination_name: 'Store',
                description: 'Groceries',
                category_name: 'Food',
                tags: ['old'],
            },
            {
                transaction_journal_id: '101',
                type: 'withdrawal',
                date: '2026-06-25T00:00:00+00:00',
                amount: '5.00',
                source_name: 'Checking',
                destination_name: 'Store',
                description: 'Supplies',
                category_name: 'Supplies',
                tags: ['keep'],
            },
        ],
    });

    assert.equal(payload.transactions.length, 2);
    assert.deepEqual(payload.transactions.map(transaction => transaction.transaction_journal_id), ['100', '101']);
    assert.equal(payload.transactions[0].amount, '12.34');
    assert.equal(payload.transactions[0].description, 'Updated groceries');
    assert.deepEqual(payload.transactions[0].tags, ['food', 'home']);
    assert.equal(payload.transactions[1].amount, '5.00');
    assert.equal(payload.transactions[1].description, 'Supplies');
});

test('groupAccounts carries primary balances for mixed-currency totals', () => {
    const groups = groupAccounts([
        {
            id: '1',
            attributes: {
                name: 'USD account',
                type: 'asset',
                order: 1,
                current_balance: '10.00',
                currency_code: 'USD',
                pc_current_balance: '830.00',
                primary_currency_code: 'INR',
            },
        },
        {
            id: '2',
            attributes: {
                name: 'INR account',
                type: 'asset',
                order: 2,
                current_balance: '100.00',
                currency_code: 'INR',
                pc_current_balance: '100.00',
                primary_currency_code: 'INR',
            },
        },
    ], {}, []);

    assert.equal(findAccount(groups, 1).pc_current_balance, '830.00');
    assert.deepEqual(sumPrimaryBalances(groups), {amount: '930', currencyCode: 'INR'});
});

test('fetchAllPages reads every available page by default', async () => {
    const seenPages = [];
    const response = await fetchAllPages(async params => {
        seenPages.push(params.page);

        return {
            data: [`page-${params.page}`],
            meta: {pagination: {total_pages: 45}},
        };
    }, {limit: 500});

    assert.equal(response.data.length, 45);
    assert.equal(seenPages.at(-1), 45);
});

test('MoneyWiz new group button calls openGroupModal without passing the click event', () => {
    const blade = fs.readFileSync(path.join(repoRoot, 'resources/views/v2/moneywiz/index.blade.php'), 'utf8');

    assert.match(blade, /@click\.stop="openGroupModal\(\)"/);
});
