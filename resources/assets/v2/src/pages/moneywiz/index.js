import '../../boot/bootstrap.js';
import './moneywiz.scss';
import {addMonths, format} from 'date-fns';
import dates from '../shared/dates.js';
import {
    createMoneyWizAccount,
    createMoneyWizGroup,
    createTransaction,
    deleteMoneyWizAccount,
    deleteMoneyWizGroup,
    deleteRecurrence,
    deleteTransactionGroup,
    listAccountTransactions,
    listCategories,
    listCurrencies,
    listMoneyWizAccounts,
    listRecurrences,
    listTags,
    listTransactions,
    reorderMoneyWizAccounts,
    reorderMoneyWizGroups,
    triggerRecurrence,
    updateMoneyWizAccount,
    updateMoneyWizGroup,
    updateTransaction,
} from './api.js';
import {
    defaultMoneyWizPreferences,
    loadMoneyWizPreferences,
    saveMoneyWizPreferences as persistMoneyWizPreferences,
} from './preferences.js';
import {fetchAllPages} from './pagination.js';
import {findAccount, groupAccounts, sumPrimaryBalances} from './state.js';
import {buildEntryPayload, groupTransactionsByMonth, normalizeTransactionGroups} from './transactions.js';
import {buildMonthGrid, normalizeRecurrences} from './calendar.js';
import formatMoneyValue from '../../util/format-money.js';

function emptyEntry() {
    return {
        mode: 'create',
        transactionGroupId: null,
        transactionJournalId: null,
        type: 'withdrawal',
        source_name: '',
        destination_name: '',
        amount: '',
        description: '',
        tagsText: '',
        category_name: '',
        date: format(new Date(), 'yyyy-MM-dd'),
    };
}

function emptyAccountForm() {
    return {
        id: null,
        mode: 'create',
        name: '',
        object_group_id: '',
        opening_balance: '',
        virtual_balance: '0',
    };
}

function dateFromStore(key, fallback) {
    const value = window.store?.get(key);
    if (value) {
        return String(value).slice(0, 10);
    }

    return fallback;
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
        preferences: JSON.parse(JSON.stringify(defaultMoneyWizPreferences)),
        quickMenuOpen: false,
        entry: emptyEntry(),
        activeModule: 'accounts',
        settingsSection: 'categories',
        recurrences: [],
        calendarMonth: new Date(),
        calendarSearch: '',
        calendarDateFilter: '',
        categories: [],
        tags: [],
        currencies: [],
        groupForm: {id: null, title: '', mode: 'create'},
        accountForm: emptyAccountForm(),
        formError: '',
        contextMenu: {open: false, type: '', x: 0, y: 0, group: null, account: null, recurrence: null},
        dragState: null,

        get allTransactionsMode() {
            return this.selectedAccountId === null;
        },

        get contextStyle() {
            return `left: ${this.contextMenu.x}px; top: ${this.contextMenu.y}px;`;
        },

        get accountOptions() {
            return this.accountGroups.flatMap(group => group.accounts);
        },

        get categoryOptions() {
            return this.categories.map(category => category.attributes.name).filter(Boolean);
        },

        get tagOptions() {
            return this.tags.map(tag => tag.attributes.tag).filter(Boolean);
        },

        get calendarTitle() {
            return format(this.calendarMonth, 'MMMM, yyyy');
        },

        get calendarCells() {
            return buildMonthGrid(this.calendarMonth, this.visibleRecurrences);
        },

        get visibleRecurrences() {
            return this.recurrences.filter(item => !this.preferences.skippedRecurrences?.[`${item.id}:${item.date_key}`]);
        },

        get todayRecurrences() {
            const today = format(new Date(), 'yyyy-MM-dd');
            return this.visibleRecurrences.filter(item => item.date_key === today);
        },

        get filteredRecurrences() {
            const needle = this.calendarSearch.trim().toLowerCase();
            return this.visibleRecurrences
                .filter(item => !this.calendarDateFilter || item.date_key === this.calendarDateFilter)
                .filter(item => !needle || `${item.title} ${item.source_name} ${item.destination_name}`.toLowerCase().includes(needle));
        },

        get calendarMonthTotal() {
            const key = format(this.calendarMonth, 'yyyy-MM');
            const total = this.visibleRecurrences
                .filter(item => item.month_key === key)
                .reduce((sum, item) => sum + parseFloat(item.amount || 0), 0);

            return this.formatMoney(String(total), 'INR');
        },

        async init() {
            document.body.classList.add('mw-moneywiz-route');
            this.preferences = await loadMoneyWizPreferences();
            const usedPreload = this.applyAccountPayload(window.moneywizPreload?.accounts);
            if (usedPreload) {
                await this.selectPreferredAccount();
                this.openRequestedCreateModal();
                this.loadAccounts(false, false);
                return;
            }

            await this.loadAccounts(true, true);
            this.openRequestedCreateModal();
        },

        goDashboard() {
            window.location.href = '/';
        },

        async setModule(module) {
            this.activeModule = module;
            this.closeContextMenu();
            if (module === 'calendar') {
                await this.loadCalendar();
            }
            if (module === 'settings') {
                await this.loadSettingsData();
            }
        },

        applyAccountPayload(payload) {
            if (!payload?.data) {
                return false;
            }

            this.accountGroups = groupAccounts(payload.data, this.preferences.collapsedGroups, payload.object_groups ?? []);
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
            await persistMoneyWizPreferences(this.preferences);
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
            await persistMoneyWizPreferences(this.preferences);
            await this.loadTransactions();
        },

        toggleGroup(key) {
            this.preferences.collapsedGroups[key] = !this.preferences.collapsedGroups[key];
            persistMoneyWizPreferences(this.preferences);
        },

        isCollapsed(key) {
            return Boolean(this.preferences.collapsedGroups[key]);
        },

        transactionParams() {
            const params = {limit: 500};
            if (this.transactionDateMode === 'range') {
                params.start = this.dateStart;
                params.end = this.dateEnd;
            }

            return params;
        },

        async setTransactionDateMode(mode) {
            this.transactionDateMode = mode;
            await this.loadTransactions();
        },

        async loadTransactions() {
            this.loading.transactions = true;
            const params = this.transactionParams();
            const fetcher = this.selectedAccountId
                ? nextParams => listAccountTransactions(this.selectedAccountId, nextParams)
                : nextParams => listTransactions(nextParams);
            const response = await fetchAllPages(fetcher, params);
            let rows = normalizeTransactionGroups(response.data, this.selectedAccountId, this.formatMoney.bind(this));
            if (this.transactionSearch.trim() !== '') {
                const needle = this.transactionSearch.trim().toLowerCase();
                rows = rows.filter(row => `${row.description} ${row.account_line}`.toLowerCase().includes(needle));
            }
            this.transactionMonths = groupTransactionsByMonth(rows);
            this.loading.transactions = false;
        },

        async loadCalendar() {
            const response = await fetchAllPages(listRecurrences, {limit: 500}, 20);
            this.recurrences = normalizeRecurrences(response.data);
        },

        async loadSettingsData() {
            if (this.categories.length > 0 || this.tags.length > 0 || this.currencies.length > 0) {
                return;
            }
            const [categories, tags, currencies] = await Promise.all([
                listCategories({limit: 500}),
                listTags({limit: 500}),
                listCurrencies({limit: 500}),
            ]);
            this.categories = categories.data;
            this.tags = tags.data;
            this.currencies = currencies.data;
        },

        async ensureLookupData() {
            await this.loadSettingsData();
        },

        async saveGeneralPreference(key, value) {
            this.preferences[key] = value;
            await persistMoneyWizPreferences(this.preferences);
        },

        saveMoneyWizPreferences(value) {
            return persistMoneyWizPreferences(value);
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

        closeContextMenu() {
            this.contextMenu.open = false;
        },

        openGroupContext(event, group) {
            this.contextMenu = {open: true, type: 'group', x: event.clientX, y: event.clientY, group, account: null, recurrence: null};
        },

        openAccountContext(event, account, group) {
            this.contextMenu = {open: true, type: 'account', x: event.clientX, y: event.clientY, group, account, recurrence: null};
        },

        openRecurrenceContext(event, recurrence) {
            this.contextMenu = {open: true, type: 'recurrence', x: event.clientX, y: event.clientY, group: null, account: null, recurrence};
        },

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
            await reorderMoneyWizGroups({
                group_ids: this.accountGroups.filter(group => group.id !== null).map(group => group.id),
            });
            await this.loadAccounts(false, false);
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
            await updateMoneyWizAccount(account.id, {
                name: account.name,
                object_group_id: targetGroup.id ?? 0,
            });
            const accountIds = targetGroup.accounts.map(item => item.id).filter(id => id !== account.id);
            const insertIndex = beforeAccountId ? accountIds.indexOf(beforeAccountId) : accountIds.length;
            accountIds.splice(insertIndex < 0 ? accountIds.length : insertIndex, 0, account.id);
            await reorderMoneyWizAccounts({object_group_id: targetGroup.id ?? 0, account_ids: accountIds});
            await this.loadAccounts(false, false);
        },

        openGroupModal(group = null) {
            this.closeContextMenu();
            this.formError = '';
            this.groupForm = {
                id: group?.id ?? null,
                title: group?.title ?? '',
                mode: group ? 'edit' : 'create',
            };
            new window.bootstrap.Modal(document.getElementById('moneywizGroupModal')).show();
            window.setTimeout(() => document.getElementById('moneywizGroupName')?.focus(), 150);
        },

        openAccountModal(group = null, account = null) {
            this.closeContextMenu();
            this.formError = '';
            this.accountForm = account
                ? {id: account.id, mode: 'edit', name: account.name, object_group_id: group?.id ? String(group.id) : '', opening_balance: '', virtual_balance: '0'}
                : {...emptyAccountForm(), object_group_id: group?.id ? String(group.id) : ''};
            new window.bootstrap.Modal(document.getElementById('moneywizAccountModal')).show();
            window.setTimeout(() => document.getElementById('moneywizAccountName')?.focus(), 150);
        },

        async saveGroup() {
            try {
                const response = this.groupForm.mode === 'edit'
                    ? await updateMoneyWizGroup(this.groupForm.id, {title: this.groupForm.title})
                    : await createMoneyWizGroup({title: this.groupForm.title});
                this.applyAccountPayload(response);
                window.bootstrap.Modal.getInstance(document.getElementById('moneywizGroupModal')).hide();
            } catch (error) {
                this.formError = error.response?.data?.message ?? 'Could not save the group.';
            }
        },

        async deleteGroup(group) {
            this.closeContextMenu();
            if (!group?.id) {
                return;
            }
            const confirmed = window.confirm(`Delete group "${group.title}"? Accounts in the group will become ungrouped.`);
            if (!confirmed) {
                return;
            }

            const response = await deleteMoneyWizGroup(group.id);
            this.applyAccountPayload(response);
        },

        async saveAccount() {
            try {
                const payload = {...this.accountForm, object_group_id: this.accountForm.object_group_id || 0};
                const response = this.accountForm.mode === 'edit'
                    ? await updateMoneyWizAccount(this.accountForm.id, payload)
                    : await createMoneyWizAccount(payload);
                this.applyAccountPayload(response);
                window.bootstrap.Modal.getInstance(document.getElementById('moneywizAccountModal')).hide();
                await this.selectPreferredAccount(response.selected_account_id);
            } catch (error) {
                this.formError = error.response?.data?.message ?? 'Could not save the account.';
            }
        },

        async deleteAccount(account) {
            this.closeContextMenu();
            if (!account?.id) {
                return;
            }
            const confirmed = window.confirm(`Delete account "${account.name}" from MoneyWiz mode? Existing transactions remain in Firefly.`);
            if (!confirmed) {
                return;
            }
            const response = await deleteMoneyWizAccount(account.id);
            this.applyAccountPayload(response);
            await this.selectPreferredAccount();
        },

        openRequestedCreateModal() {
            const action = new URLSearchParams(window.location.search).get('new');
            if (action === 'group') {
                this.openGroupModal();
            }
            if (action === 'account') {
                this.openAccountModal();
            }
        },

        openQuickMenu() {
            this.quickMenuOpen = !this.quickMenuOpen;
        },

        quickAdd(type) {
            this.quickMenuOpen = false;
            this.openQuickEntry(type);
        },

        async openQuickEntry(type, transaction = null) {
            await this.ensureLookupData();
            const selected = findAccount(this.accountGroups, this.selectedAccountId);
            this.entry = {
                mode: transaction ? 'edit' : 'create',
                transactionGroupId: transaction ? transaction.id : null,
                transactionJournalId: transaction ? transaction.journalId : null,
                group_title: transaction?.group_title ?? '',
                originalTransactions: transaction?.transactions ?? [],
                type,
                source_name: type === 'deposit' ? '' : (transaction?.source_name ?? selected?.name ?? ''),
                destination_name: type === 'withdrawal' ? '' : (transaction?.destination_name ?? selected?.name ?? ''),
                amount: transaction ? String(Math.abs(parseFloat(transaction.amount))) : '',
                description: transaction?.description ?? '',
                tagsText: (transaction?.tags ?? []).join(','),
                category_name: transaction?.category_name ?? '',
                date: transaction ? transaction.date.slice(0, 10) : format(new Date(), 'yyyy-MM-dd'),
            };
            const modal = new window.bootstrap.Modal(document.getElementById('moneywizQuickEntryModal'));
            modal.show();
            window.setTimeout(() => document.getElementById('moneywizEntryAmount')?.focus(), 150);
        },

        setEntryType(type) {
            const selected = findAccount(this.accountGroups, this.selectedAccountId);
            this.entry.type = type;
            if (type === 'deposit') {
                this.entry.destination_name = this.entry.destination_name || selected?.name || '';
                this.entry.source_name = '';
            }
            if (type === 'withdrawal') {
                this.entry.source_name = this.entry.source_name || selected?.name || '';
                this.entry.destination_name = '';
            }
            if (type === 'transfer') {
                this.entry.source_name = this.entry.source_name || selected?.name || '';
            }
        },

        entryPayload() {
            return buildEntryPayload(this.entry);
        },

        async saveQuickEntry() {
            if (this.entry.mode === 'edit') {
                await updateTransaction(this.entry.transactionGroupId, this.entryPayload());
            } else {
                await createTransaction(this.entryPayload());
            }
            window.bootstrap.Modal.getInstance(document.getElementById('moneywizQuickEntryModal')).hide();
            await this.loadTransactions();
            await this.loadAccounts(false, false);
        },

        editTransaction(transaction) {
            this.openQuickEntry(transaction.type, transaction);
        },

        async duplicateTransaction(transaction) {
            await this.openQuickEntry(transaction.type, {...transaction, id: null});
            this.entry.mode = 'create';
            this.entry.transactionGroupId = null;
            this.entry.transactionJournalId = null;
        },

        async deleteTransaction(transaction) {
            const confirmed = window.confirm(`Delete "${transaction.description}"?`);
            if (!confirmed) {
                return;
            }
            await deleteTransactionGroup(transaction.id);
            await this.loadTransactions();
            await this.loadAccounts(false, false);
        },

        makeScheduled(transaction) {
            const params = new URLSearchParams({
                description: transaction.description,
                amount: String(Math.abs(parseFloat(transaction.amount))),
                source_name: transaction.source_name,
                destination_name: transaction.destination_name,
                date: transaction.date.slice(0, 10),
            });
            window.location.href = `/recurring/create?${params.toString()}`;
        },

        adjustBalance() {
            if (this.selectedAccountId) {
                window.location.href = `/accounts/reconcile/${this.selectedAccountId}/index`;
            }
        },

        moveCalendarMonth(direction) {
            this.calendarMonth = addMonths(this.calendarMonth, direction);
            this.calendarDateFilter = '';
        },

        filterCalendarDate(dateKey) {
            if (!dateKey) {
                return;
            }
            this.calendarDateFilter = this.calendarDateFilter === dateKey ? '' : dateKey;
        },

        async payRecurrence(recurrence) {
            this.closeContextMenu();
            await triggerRecurrence(recurrence.id, {date: recurrence.date_key || format(new Date(), 'yyyy-MM-dd')});
            await this.loadTransactions();
            await this.loadAccounts(false, false);
        },

        async skipRecurrence(recurrence) {
            this.closeContextMenu();
            const key = `${recurrence.id}:${recurrence.date_key}`;
            this.preferences.skippedRecurrences[key] = true;
            await persistMoneyWizPreferences(this.preferences);
        },

        editRecurrence(recurrence) {
            this.closeContextMenu();
            window.location.href = `/recurring/edit/${recurrence.id}`;
        },

        async deleteScheduledRecurrence(recurrence) {
            this.closeContextMenu();
            const confirmed = window.confirm(`Delete scheduled transaction "${recurrence.title}"?`);
            if (!confirmed) {
                return;
            }
            await deleteRecurrence(recurrence.id);
            await this.loadCalendar();
        },

        duplicateRecurrence(recurrence) {
            this.closeContextMenu();
            const params = new URLSearchParams({
                description: recurrence.description,
                amount: String(Math.abs(parseFloat(recurrence.amount))),
                source_name: recurrence.source_name,
                destination_name: recurrence.destination_name,
                date: recurrence.date_key || format(new Date(), 'yyyy-MM-dd'),
            });
            window.location.href = `/recurring/create?${params.toString()}`;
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
