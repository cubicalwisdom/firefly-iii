import '../../boot/bootstrap.js';
import './moneywiz.scss';
import {addMonths, format} from 'date-fns';
import dates from '../shared/dates.js';
import {listArchiveTransactions, listMoneyWizAccounts} from './api.js';
import {
    defaultMoneyWizPreferences,
    loadMoneyWizPreferences,
    saveMoneyWizPreferences as persistMoneyWizPreferences,
} from './preferences.js';
import {fetchAllPages} from './pagination.js';
import {findAccount, groupAccounts, summarizePortfolio, sumPrimaryBalances} from './state.js';
import {
    applyRunningBalances,
    groupTransactionsByMonth,
    normalizeTransactionGroups,
} from './transactions.js';
import formatMoneyValue from '../../util/format-money.js';

function dateFromStore(key, fallback) {
    const value = window.store?.get(key);
    if (value) {
        return String(value).slice(0, 10);
    }

    return fallback;
}

function clonePreferences() {
    return JSON.parse(JSON.stringify(defaultMoneyWizPreferences));
}

function moneywizMode() {
    return {
        loading: {accounts: false, transactions: false},
        accountGroups: [],
        selectedAccountId: null,
        selectedAccountName: 'MoneyWiz Mode',
        selectedAccountBalance: '',
        transactionSearch: '',
        transactionMonths: [],
        transactionDateMode: 'range',
        dateStart: dateFromStore('start', format(addMonths(new Date(), -1), 'yyyy-MM-dd')),
        dateEnd: dateFromStore('end', format(new Date(), 'yyyy-MM-dd')),
        preferences: clonePreferences(),
        activeModule: 'accounts',
        settingsSection: 'general',
        dragState: null,

        get allTransactionsMode() {
            return this.selectedAccountId === null;
        },

        get portfolioSummary() {
            return summarizePortfolio(this.accountGroups);
        },

        async init() {
            document.body.classList.add('mw-moneywiz-route');
            this.preferences = await loadMoneyWizPreferences();
            this.transactionDateMode = this.preferences.transactionDateMode ?? this.transactionDateMode;
            this.dateStart = this.preferences.dateStart ?? this.dateStart;
            this.dateEnd = this.preferences.dateEnd ?? this.dateEnd;
            const usedPreload = this.applyAccountPayload(window.moneywizPreload?.accounts);
            if (usedPreload) {
                await this.selectPreferredAccount();
                this.loadAccounts(false, false);
                return;
            }

            await this.loadAccounts(true, true);
        },

        goDashboard() {
            window.location.href = '/';
        },

        async setModule(module) {
            this.activeModule = module;
        },

        applyAccountPayload(payload) {
            if (!payload?.data) {
                return false;
            }

            this.accountGroups = groupAccounts(payload.data, this.preferences.collapsedGroups, payload.object_groups ?? [], this.preferences);
            this.refreshSelectedAccountBalance();

            return true;
        },

        async loadAccounts(showLoading = true, selectAfterLoad = true) {
            if (showLoading) {
                this.loading.accounts = true;
            }
            const response = await listMoneyWizAccounts();
            this.applyAccountPayload(response);
            if (selectAfterLoad) {
                await this.selectPreferredAccount(response.selected_account_id ?? null);
            }
            if (showLoading) {
                this.loading.accounts = false;
            }
        },

        async selectPreferredAccount(forcedAccountId = null) {
            const targetId = forcedAccountId ?? parseInt(this.preferences.selectedAccountId);
            const savedAccount = findAccount(this.accountGroups, parseInt(this.preferences.selectedAccountId));
            const firstAccount = this.accountGroups.flatMap(group => group.accounts)[0] ?? null;
            const forcedAccount = targetId ? findAccount(this.accountGroups, parseInt(targetId)) : null;
            const nextAccount = forcedAccount || savedAccount || firstAccount;
            if (nextAccount) {
                await this.selectAccount(nextAccount.id);
                return;
            }
            await this.selectAllAccounts();
        },

        async selectAllAccounts() {
            const total = sumPrimaryBalances(this.accountGroups);
            this.selectedAccountId = null;
            this.selectedAccountName = 'All transactions';
            this.selectedAccountBalance = this.formatMoney(total.amount, total.currencyCode);
            this.preferences.selectedAccountId = null;
            await this.savePreferences();
            await this.loadTransactions();
        },

        refreshSelectedAccountBalance() {
            if (this.selectedAccountId === null) {
                const total = sumPrimaryBalances(this.accountGroups);
                this.selectedAccountBalance = this.formatMoney(total.amount, total.currencyCode);
                return;
            }
            const account = findAccount(this.accountGroups, parseInt(this.selectedAccountId));
            if (!account) {
                return;
            }
            this.selectedAccountName = account.name;
            this.selectedAccountBalance = this.formatMoney(account.current_balance, account.currency_code);
        },

        async selectAccount(accountId) {
            const account = findAccount(this.accountGroups, parseInt(accountId));
            if (!account) {
                return;
            }
            const group = this.accountGroups.find(candidate => candidate.accounts.some(item => item.id === account.id));
            if (group) {
                this.preferences.collapsedGroups[group.key] = false;
            }
            this.selectedAccountId = account.id;
            this.selectedAccountName = account.name;
            this.selectedAccountBalance = this.formatMoney(account.current_balance, account.currency_code);
            this.preferences.selectedAccountId = account.id;
            await this.savePreferences();
            await this.loadTransactions();
        },

        async toggleGroup(key) {
            this.preferences.collapsedGroups[key] = !this.preferences.collapsedGroups[key];
            await this.savePreferences();
        },

        isCollapsed(key) {
            return Boolean(this.preferences.collapsedGroups[key]);
        },

        transactionParams() {
            const params = {
                limit: 500,
                search: this.transactionSearch.trim(),
            };
            if (this.selectedAccountId !== null) {
                params.account_id = this.selectedAccountId;
            }
            if (this.transactionDateMode === 'range') {
                params.start = this.dateStart;
                params.end = this.dateEnd;
            }

            return params;
        },

        async setTransactionDateMode(mode) {
            this.transactionDateMode = mode;
            this.preferences.transactionDateMode = mode;
            await this.savePreferences();
            await this.loadTransactions();
        },

        async setDateRange() {
            this.preferences.dateStart = this.dateStart;
            this.preferences.dateEnd = this.dateEnd;
            await this.savePreferences();
            await this.loadTransactions();
        },

        async loadTransactions() {
            this.loading.transactions = true;
            const response = await fetchAllPages(nextParams => listArchiveTransactions({
                ...this.transactionParams(),
                ...nextParams,
            }), {limit: 500});
            let rows = normalizeTransactionGroups(response.data, this.selectedAccountId, this.formatMoney.bind(this));
            const runningBalance = this.runningBalanceSeed();
            rows = applyRunningBalances(rows, runningBalance.amount, runningBalance.currencyCode, this.formatMoney.bind(this));
            this.transactionMonths = groupTransactionsByMonth(rows);
            this.loading.transactions = false;
        },

        async saveGeneralPreference(key, value) {
            this.preferences[key] = value;
            await this.savePreferences();
        },

        async savePreferences() {
            this.preferences = await persistMoneyWizPreferences(this.preferences);
        },

        formatMoney(amount, currencyCode) {
            return formatMoneyValue(amount ?? '0', currencyCode ?? 'INR');
        },

        formatGroupBalance(group) {
            if (group.accounts.length === 0) {
                return this.formatMoney('0', 'INR');
            }
            const total = sumPrimaryBalances([group]);
            return this.formatMoney(total.amount, total.currencyCode);
        },

        formatPortfolioAmount(type) {
            const value = this.portfolioSummary[type];

            return this.formatMoney(value.amount, value.currencyCode);
        },

        runningBalanceSeed() {
            if (this.selectedAccountId !== null) {
                const account = findAccount(this.accountGroups, parseInt(this.selectedAccountId));

                return {
                    amount: account?.current_balance ?? '0',
                    currencyCode: account?.currency_code ?? 'INR',
                };
            }

            const total = sumPrimaryBalances(this.accountGroups);

            return {amount: total.amount, currencyCode: total.currencyCode};
        },

        closeContextMenu() {},

        startGroupDrag(event, group) {
            this.dragState = {type: 'group', groupKey: group.key};
            event.dataTransfer.effectAllowed = 'move';
        },

        async dropGroup(event, targetGroup) {
            if (this.dragState?.type !== 'group' || this.dragState.groupKey === targetGroup.key) {
                return;
            }
            const fromIndex = this.accountGroups.findIndex(group => group.key === this.dragState.groupKey);
            const toIndex = this.accountGroups.findIndex(group => group.key === targetGroup.key);
            if (fromIndex < 0 || toIndex < 0) {
                return;
            }
            const nextGroups = [...this.accountGroups];
            const [moved] = nextGroups.splice(fromIndex, 1);
            nextGroups.splice(toIndex, 0, moved);
            this.accountGroups = nextGroups;
            await this.saveLayoutOrder();
        },

        startAccountDrag(event, account, group) {
            this.dragState = {type: 'account', accountId: account.id, groupKey: group.key};
            event.dataTransfer.effectAllowed = 'move';
        },

        async dropAccountOnGroup(event, targetGroup) {
            await this.moveDraggedAccount(targetGroup, null);
        },

        async dropAccountOnAccount(event, targetAccount, targetGroup) {
            await this.moveDraggedAccount(targetGroup, targetAccount.id);
        },

        async moveDraggedAccount(targetGroup, beforeAccountId = null) {
            if (this.dragState?.type !== 'account') {
                return;
            }
            const sourceGroup = this.accountGroups.find(group => group.key === this.dragState.groupKey);
            const account = sourceGroup?.accounts.find(item => item.id === this.dragState.accountId);
            if (!account) {
                return;
            }
            sourceGroup.accounts = sourceGroup.accounts.filter(item => item.id !== account.id);
            account.object_group_title = targetGroup.title;
            const accountIds = targetGroup.accounts.map(item => item.id).filter(id => id !== account.id);
            const insertIndex = beforeAccountId ? accountIds.indexOf(beforeAccountId) : accountIds.length;
            const nextIndex = insertIndex < 0 ? accountIds.length : insertIndex;
            targetGroup.accounts.splice(nextIndex, 0, account);
            await this.saveLayoutOrder();
        },

        async saveLayoutOrder() {
            this.preferences.groupOrder = this.accountGroups
                .filter(group => group.id !== null)
                .map(group => group.id);
            this.preferences.accountOrder = Object.fromEntries(
                this.accountGroups.map(group => [String(group.id ?? 0), group.accounts.map(account => account.id)])
            );
            await this.savePreferences();
            this.refreshSelectedAccountBalance();
        },
    };
}

function loadPage() {
    if (window.__moneywizStarted) {
        return;
    }
    window.__moneywizStarted = true;
    Alpine.data('moneywizMode', moneywizMode);
    Alpine.data('dates', dates);
    Alpine.start();
}

document.addEventListener('firefly-iii-bootstrapped', () => {
    loadPage();
});

if (window.bootstrapped) {
    loadPage();
}
