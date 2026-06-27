<!DOCTYPE html>
<html lang="{{ trans('config.html_language') }}">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <meta name="robots" content="noindex, nofollow, noarchive, noodp, NoImageIndex, noydir">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <base href="{{ route('index') }}/">
    <title>MoneyWiz Mode » Firefly III</title>
    <script type="text/javascript" nonce="{{ $JS_NONCE }}">
        window.moneywizPreload = @json($moneyWizPreload);
    </script>
    @vite(['src/sass/app.scss', 'src/pages/moneywiz/index.js'])
    <style>[x-cloak] { display: none !important; }</style>
</head>
<body class="mw-moneywiz-standalone">
<main class="moneywiz-mode" x-data="moneywizMode" x-cloak>
    <header class="mw-topbar">
        <a class="mw-brand-button" href="/" title="Go to Firefly III dashboard">
            <em class="fa-solid fa-bolt"></em>
            <span>MoneyWiz Mode</span>
        </a>
    </header>

    <div class="mw-shell" @keydown.escape.window="closeContextMenu">
        <nav id="mw-module-rail" class="mw-rail" aria-label="MoneyWiz modules">
            <button type="button" class="mw-rail-button" :class="{active: activeModule === 'accounts'}" title="All transactions" @click="setModule('accounts'); selectAllAccounts()">
                <em class="fa-solid fa-building-columns"></em>
            </button>
            <button type="button" class="mw-rail-button" :class="{active: activeModule === 'settings'}" title="Settings" @click="setModule('settings')">
                <em class="fa-solid fa-gear"></em>
            </button>
        </nav>

        <div class="mw-workspace">
            <div class="mw-accounts-module" x-show="activeModule === 'accounts'">
                <aside class="mw-sidebar">
                    <div class="mw-sidebar-header">
                        <button type="button" class="mw-sidebar-title" @click="selectAllAccounts">Accounts</button>
                        <span class="mw-readonly-badge">Read-only archive</span>
                    </div>
                    <div class="mw-sidebar-scroll">
                        <div class="mw-loading" x-show="loading.accounts">Loading accounts...</div>
                        <template x-for="group in accountGroups" :key="group.key">
                            <section class="mw-account-group"
                                     draggable="true"
                                     @dragstart.stop="startGroupDrag($event, group)"
                                     @dragover.prevent
                                     @drop.stop="dropGroup($event, group)">
                                <div class="mw-group-header">
                                    <button type="button" class="mw-row-main" @click="toggleGroup(group.key)">
                                        <span x-text="group.title"></span>
                                        <span x-text="formatGroupBalance(group)"></span>
                                    </button>
                                    <button type="button" class="mw-disclosure" @click.stop="toggleGroup(group.key)" :title="isCollapsed(group.key) ? 'Expand group' : 'Collapse group'">
                                        <em class="fa-solid" :class="isCollapsed(group.key) ? 'fa-chevron-right' : 'fa-chevron-down'"></em>
                                    </button>
                                </div>
                                <div x-show="!isCollapsed(group.key)" class="mw-account-list"
                                     @dragover.prevent
                                     @drop.stop="dropAccountOnGroup($event, group)">
                                    <template x-for="account in group.accounts" :key="account.id">
                                        <div class="mw-account-row"
                                             :class="{active: selectedAccountId === account.id}"
                                             draggable="true"
                                             @dragstart.stop="startAccountDrag($event, account, group)"
                                             @dragover.prevent
                                             @drop.stop="dropAccountOnAccount($event, account, group)">
                                            <button type="button" class="mw-row-main" @click="selectAccount(account.id)">
                                                <span x-text="account.name"></span>
                                                <span x-text="formatMoney(account.current_balance, account.currency_code)"></span>
                                            </button>
                                        </div>
                                    </template>
                                </div>
                            </section>
                        </template>
                    </div>
                    <div class="mw-sidebar-summary">
                        <span>Net Worth</span>
                        <strong x-text="formatPortfolioAmount('netWorth')"></strong>
                        <span>Liabilities</span>
                        <strong x-text="formatPortfolioAmount('liabilities')"></strong>
                    </div>
                </aside>

                <main class="mw-register">
                    <header class="mw-register-header">
                        <div class="mw-register-title">
                            <h1 x-text="selectedAccountName"></h1>
                            <span x-show="allTransactionsMode">All accounts</span>
                        </div>
                        <div class="mw-date-controls">
                            <button type="button" :class="{active: transactionDateMode === 'range'}" @click="setTransactionDateMode('range')">Range</button>
                            <button type="button" :class="{active: transactionDateMode === 'all'}" @click="setTransactionDateMode('all')">Show all</button>
                            <input type="date" x-show="transactionDateMode === 'range'" x-model="dateStart" @change="setDateRange">
                            <input type="date" x-show="transactionDateMode === 'range'" x-model="dateEnd" @change="setDateRange">
                        </div>
                        <input type="search" class="form-control form-control-sm" placeholder="Search in selected account" x-model="transactionSearch" @input.debounce.300ms="loadTransactions">
                    </header>

                    <div class="mw-register-list">
                        <div class="mw-loading" x-show="loading.transactions">Loading transactions...</div>
                        <div class="mw-empty" x-show="!loading.transactions && transactionMonths.length === 0">No transactions</div>
                        <template x-for="month in transactionMonths" :key="month.key">
                            <section>
                                <h2 class="mw-month-heading" x-text="month.title"></h2>
                                <template x-for="transaction in month.transactions" :key="transaction.id">
                                    <div class="mw-transaction-row" :data-type="transaction.type">
                                        <div class="mw-transaction-main">
                                            <span>
                                                <span class="mw-transaction-description" x-text="transaction.description"></span>
                                                <small class="mw-transaction-account" x-show="transaction.account_line" x-text="transaction.account_line"></small>
                                            </span>
                                            <span class="mw-transaction-date" x-text="transaction.display_date"></span>
                                            <span class="mw-transaction-amount" x-text="transaction.display_amount"></span>
                                            <span class="mw-transaction-balance" x-show="preferences.showRunningBalance" x-text="transaction.display_running_balance"></span>
                                        </div>
                                    </div>
                                </template>
                            </section>
                        </template>
                    </div>

                    <footer class="mw-register-footer">
                        <span>Balance</span>
                        <strong x-text="selectedAccountBalance"></strong>
                    </footer>
                </main>
            </div>

            <section class="mw-panel" x-show="activeModule === 'settings'" x-cloak>
                <header class="mw-panel-header">Settings</header>
                <div class="mw-settings">
                    <nav class="mw-settings-nav">
                        <button type="button" class="active">General</button>
                    </nav>
                    <div class="mw-settings-content">
                        <div class="mw-settings-checks">
                            <label><input type="checkbox" x-model="preferences.showRunningBalance" @change="saveGeneralPreference('showRunningBalance', preferences.showRunningBalance)"> Show running balance</label>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    </div>
</main>
</body>
</html>
