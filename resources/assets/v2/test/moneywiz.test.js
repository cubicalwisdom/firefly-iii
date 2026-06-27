import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

import {fetchAllPages} from '../src/pages/moneywiz/pagination.js';
import {findAccount, groupAccounts, summarizePortfolio, sumPrimaryBalances} from '../src/pages/moneywiz/state.js';
import {
    applyRunningBalances,
    normalizeTransactionGroups,
} from '../src/pages/moneywiz/transactions.js';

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

test('summarizePortfolio totals included net worth and absolute liabilities', () => {
    const groups = groupAccounts([
        {
            id: '1',
            attributes: {
                name: 'Checking',
                order: 1,
                current_balance: '100.00',
                currency_code: 'INR',
                primary_currency_code: 'INR',
                include_net_worth: true,
            },
        },
        {
            id: '2',
            attributes: {
                name: 'Credit card',
                order: 2,
                current_balance: '-40.00',
                currency_code: 'INR',
                primary_currency_code: 'INR',
                include_net_worth: true,
            },
        },
        {
            id: '3',
            attributes: {
                name: 'Tracking only',
                order: 3,
                current_balance: '-900.00',
                currency_code: 'INR',
                primary_currency_code: 'INR',
                include_net_worth: false,
            },
        },
    ], {}, []);

    assert.deepEqual(summarizePortfolio(groups), {
        netWorth: {amount: '60', currencyCode: 'INR'},
        liabilities: {amount: '40', currencyCode: 'INR'},
    });
});

test('applyRunningBalances keeps amount and running balance as separate columns', () => {
    const rows = applyRunningBalances([
        {id: 1, amount: '-50.00', currency_code: 'INR'},
        {id: 2, amount: '100.00', currency_code: 'INR'},
        {id: 3, amount: '-30.00', currency_code: 'INR'},
    ], '20.00', 'INR', (amount, currencyCode) => `${currencyCode} ${amount}`);

    assert.deepEqual(rows.map(row => row.running_balance), ['20', '70', '-30']);
    assert.deepEqual(rows.map(row => row.display_running_balance), ['INR 20', 'INR 70', 'INR -30']);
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

test('MoneyWiz API helper does not call Firefly write endpoints', () => {
    const api = fs.readFileSync(path.join(repoRoot, 'resources/assets/v2/src/pages/moneywiz/api.js'), 'utf8');

    assert.doesNotMatch(api, /api\.post\('\/api\/v1\/transactions'/);
    assert.doesNotMatch(api, /api\.put\(`\/api\/v1\/transactions/);
    assert.doesNotMatch(api, /api\.delete\(`\/api\/v1\/transactions/);
    assert.doesNotMatch(api, /moneyWizPost\('/);
    assert.doesNotMatch(api, /moneyWizPatch\('/);
    assert.match(api, /\/moneywiz\/archive\/accounts-data/);
    assert.match(api, /\/moneywiz\/archive\/transactions/);
    assert.match(api, /\/moneywiz\/archive\/layout-preferences/);
});

test('MoneyWiz UI keeps write actions disabled in archive mode', () => {
    const blade = fs.readFileSync(path.join(repoRoot, 'resources/views/v2/moneywiz/index.blade.php'), 'utf8');

    assert.doesNotMatch(blade, /openGroupModal/);
    assert.doesNotMatch(blade, /openAccountModal/);
    assert.doesNotMatch(blade, /duplicateTransaction/);
    assert.doesNotMatch(blade, /deleteTransaction/);
    assert.doesNotMatch(blade, /setTransactionPending/);
    assert.doesNotMatch(blade, /makeScheduled/);
    assert.match(blade, /Read-only archive/);
    assert.match(blade, /display_running_balance/);
});
