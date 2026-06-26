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

    <div class="mw-shell" @click="closeContextMenu" @keydown.escape.window="closeContextMenu">
        <nav id="mw-module-rail" class="mw-rail" aria-label="MoneyWiz modules">
            <button type="button" class="mw-rail-button" :class="{active: activeModule === 'accounts'}" title="All transactions" @click="setModule('accounts'); selectAllAccounts()">
                <em class="fa-solid fa-building-columns"></em>
            </button>
            <button type="button" class="mw-rail-button" :class="{active: activeModule === 'calendar'}" title="Calendar" @click="setModule('calendar')">
                <em class="fa-solid fa-calendar-days"></em>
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
                        <div class="mw-sidebar-tools">
                            <button type="button" title="New group" @click.stop="openGroupModal()">
                                <em class="fa-solid fa-folder-plus"></em>
                            </button>
                            <button type="button" title="New account" @click.stop="openAccountModal()">
                                <em class="fa-solid fa-plus"></em>
                            </button>
                        </div>
                    </div>
                    <div class="mw-loading" x-show="loading.accounts">Loading accounts...</div>
                    <template x-for="group in accountGroups" :key="group.key">
                        <section class="mw-account-group"
                                 draggable="true"
                                 @dragstart.stop="startGroupDrag($event, group)"
                                 @dragover.prevent
                                 @drop.stop="dropGroup($event, group)">
                            <div class="mw-group-header" @contextmenu.prevent.stop="openGroupContext($event, group)">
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
                                         @drop.stop="dropAccountOnAccount($event, account, group)"
                                         @contextmenu.prevent.stop="openAccountContext($event, account, group)">
                                        <button type="button" class="mw-row-main" @click="selectAccount(account.id)">
                                            <span x-text="account.name"></span>
                                            <span x-text="formatMoney(account.current_balance, account.currency_code)"></span>
                                        </button>
                                    </div>
                                </template>
                            </div>
                        </section>
                    </template>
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
                            <input type="date" x-show="transactionDateMode === 'range'" x-model="dateStart" @change="loadTransactions">
                            <input type="date" x-show="transactionDateMode === 'range'" x-model="dateEnd" @change="loadTransactions">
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
                                        <button type="button" class="mw-transaction-main" @click="editTransaction(transaction)">
                                            <span>
                                                <span class="mw-transaction-description" x-text="transaction.description"></span>
                                                <small class="mw-transaction-account" x-show="transaction.account_line" x-text="transaction.account_line"></small>
                                            </span>
                                            <span class="mw-transaction-date" x-text="transaction.display_date"></span>
                                            <span class="mw-transaction-amount" x-text="transaction.display_amount"></span>
                                        </button>
                                        <button type="button" class="btn btn-sm btn-light" @click="duplicateTransaction(transaction)">Duplicate</button>
                                        <div class="dropdown">
                                            <button type="button" class="btn btn-sm btn-light dropdown-toggle" data-bs-toggle="dropdown">Options</button>
                                            <ul class="dropdown-menu">
                                                <li><button class="dropdown-item" type="button" @click="editTransaction(transaction)">Edit</button></li>
                                                <li><button class="dropdown-item" type="button" @click="deleteTransaction(transaction)">Delete</button></li>
                                                <li><button class="dropdown-item" type="button" @click="makeScheduled(transaction)">Make Scheduled</button></li>
                                            </ul>
                                        </div>
                                    </div>
                                </template>
                            </section>
                        </template>
                    </div>

                    <footer class="mw-register-footer">
                        <span>Balance</span>
                        <strong x-text="selectedAccountBalance"></strong>
                        <div class="mw-quick-wrap">
                            <div class="mw-quick-menu" x-show="quickMenuOpen" @click.outside="quickMenuOpen = false" x-cloak>
                                <button type="button" @click="quickAdd('withdrawal')">Expense</button>
                                <button type="button" @click="quickAdd('deposit')">Income</button>
                                <button type="button" @click="quickAdd('transfer')">Transfer</button>
                                <button type="button" @click="adjustBalance">Adjust Balance</button>
                            </div>
                            <button type="button" class="mw-add-button" @click="openQuickMenu">+</button>
                        </div>
                    </footer>
                </main>
            </div>

            <section class="mw-calendar" x-show="activeModule === 'calendar'" x-cloak>
                <header class="mw-calendar-header">
                    <button type="button" @click="moveCalendarMonth(-1)">‹</button>
                    <strong x-text="calendarTitle"></strong>
                    <button type="button" @click="moveCalendarMonth(1)">›</button>
                    <input type="search" placeholder="Search" x-model="calendarSearch">
                </header>
                <div class="mw-calendar-grid">
                    <template x-for="day in ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']" :key="day">
                        <span class="mw-calendar-weekday" x-text="day"></span>
                    </template>
                    <template x-for="cell in calendarCells" :key="cell.key">
                        <button type="button" class="mw-calendar-day" :class="{today: cell.isToday, muted: !cell.currentMonth}" @click="filterCalendarDate(cell.date_key)">
                            <span x-text="cell.day"></span>
                            <i x-show="cell.hasItems"></i>
                        </button>
                    </template>
                </div>
                <div class="mw-calendar-sections">
                    <h2>Today</h2>
                    <div class="mw-scheduled-grid">
                        <template x-for="recurrence in todayRecurrences" :key="`today-${recurrence.id}`">
                            <article class="mw-scheduled-card" @contextmenu.prevent.stop="openRecurrenceContext($event, recurrence)">
                                <strong x-text="recurrence.display_date"></strong>
                                <span x-text="recurrence.title"></span>
                                <small x-text="recurrence.source_name || recurrence.destination_name"></small>
                                <small x-text="recurrence.repeat_text"></small>
                                <b :class="parseFloat(recurrence.amount) < 0 ? 'negative' : 'positive'" x-text="formatMoney(recurrence.amount, recurrence.currency_code)"></b>
                            </article>
                        </template>
                    </div>
                    <h2>All others</h2>
                    <div class="mw-scheduled-grid">
                        <template x-for="recurrence in filteredRecurrences" :key="recurrence.id">
                            <article class="mw-scheduled-card" @contextmenu.prevent.stop="openRecurrenceContext($event, recurrence)">
                                <strong x-text="recurrence.display_date"></strong>
                                <span x-text="recurrence.title"></span>
                                <small x-text="recurrence.source_name || recurrence.destination_name"></small>
                                <small x-text="recurrence.repeat_text"></small>
                                <b :class="parseFloat(recurrence.amount) < 0 ? 'negative' : 'positive'" x-text="formatMoney(recurrence.amount, recurrence.currency_code)"></b>
                            </article>
                        </template>
                    </div>
                </div>
                <footer class="mw-register-footer">
                    <span>This Month</span>
                    <strong x-text="calendarMonthTotal"></strong>
                    <button type="button" class="mw-add-button" @click="window.location.href = '/recurring/create'">+</button>
                </footer>
            </section>

            <section class="mw-panel" x-show="activeModule === 'settings'" x-cloak>
                <header class="mw-panel-header">Settings</header>
                <div class="mw-settings">
                    <nav class="mw-settings-nav">
                        <button type="button" :class="{active: settingsSection === 'categories'}" @click="settingsSection = 'categories'">Categories</button>
                        <button type="button" :class="{active: settingsSection === 'tags'}" @click="settingsSection = 'tags'">Tags</button>
                        <button type="button" :class="{active: settingsSection === 'currencies'}" @click="settingsSection = 'currencies'">Currencies</button>
                        <button type="button" :class="{active: settingsSection === 'general'}" @click="settingsSection = 'general'">General</button>
                        <button type="button" :class="{active: settingsSection === 'layout'}" @click="settingsSection = 'layout'">Transaction Layout</button>
                    </nav>
                    <div class="mw-settings-content">
                        <div x-show="settingsSection === 'categories'">
                            <template x-for="category in categories" :key="category.id">
                                <div class="mw-settings-row" x-text="category.attributes.name"></div>
                            </template>
                        </div>
                        <div x-show="settingsSection === 'tags'">
                            <template x-for="tag in tags" :key="tag.id">
                                <div class="mw-settings-row" x-text="tag.attributes.tag"></div>
                            </template>
                        </div>
                        <div x-show="settingsSection === 'currencies'">
                            <template x-for="currency in currencies" :key="currency.id">
                                <div class="mw-settings-row">
                                    <span x-text="currency.attributes.name"></span>
                                    <span x-text="currency.attributes.code"></span>
                                </div>
                            </template>
                        </div>
                        <div class="mw-settings-checks" x-show="settingsSection === 'general'">
                            <label><input type="checkbox" x-model="preferences.showRunningBalance" @change="saveGeneralPreference('showRunningBalance', preferences.showRunningBalance)"> Show running balance</label>
                            <label><input type="checkbox" x-model="preferences.showPlusMinus" @change="saveGeneralPreference('showPlusMinus', preferences.showPlusMinus)"> Show plus/minus sign</label>
                        </div>
                        <div class="mw-settings-checks" x-show="settingsSection === 'layout'">
                            <label><input type="checkbox" x-model="preferences.quickEntryLayout.showNotes" @change="saveMoneyWizPreferences(preferences)"> Show notes</label>
                            <label><input type="checkbox" x-model="preferences.quickEntryLayout.showAttachments" @change="saveMoneyWizPreferences(preferences)"> Show attachments</label>
                            <label><input type="checkbox" x-model="preferences.quickEntryLayout.showTime" @change="saveMoneyWizPreferences(preferences)"> Show time</label>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    </div>

    <div class="mw-context-menu" x-show="contextMenu.open" :style="contextStyle" @click.stop x-cloak>
        <template x-if="contextMenu.type === 'group'">
            <div>
                <button type="button" @click="openAccountModal(contextMenu.group)">New account</button>
                <button type="button" x-show="contextMenu.group?.id" @click="openGroupModal(contextMenu.group)">Rename group</button>
                <button type="button" x-show="contextMenu.group?.id" @click="deleteGroup(contextMenu.group)">Delete group</button>
            </div>
        </template>
        <template x-if="contextMenu.type === 'account'">
            <div>
                <button type="button" @click="openAccountModal(contextMenu.group, contextMenu.account)">Edit account</button>
                <button type="button" @click="openAccountModal(contextMenu.group, contextMenu.account)">Move to group</button>
                <button type="button" @click="deleteAccount(contextMenu.account)">Delete account</button>
            </div>
        </template>
        <template x-if="contextMenu.type === 'recurrence'">
            <div>
                <button type="button" @click="payRecurrence(contextMenu.recurrence)">Pay</button>
                <button type="button" @click="skipRecurrence(contextMenu.recurrence)">Skip</button>
                <button type="button" @click="editRecurrence(contextMenu.recurrence)">Edit</button>
                <button type="button" @click="deleteScheduledRecurrence(contextMenu.recurrence)">Delete</button>
                <button type="button" @click="duplicateRecurrence(contextMenu.recurrence)">Duplicate</button>
            </div>
        </template>
    </div>

    <datalist id="moneywizAccountOptions">
        <template x-for="account in accountOptions" :key="account.id">
            <option :value="account.name"></option>
        </template>
    </datalist>
    <datalist id="moneywizCategoryOptions">
        <template x-for="category in categoryOptions" :key="category">
            <option :value="category"></option>
        </template>
    </datalist>
    <datalist id="moneywizTagOptions">
        <template x-for="tag in tagOptions" :key="tag">
            <option :value="tag"></option>
        </template>
    </datalist>

    <div class="modal fade" id="moneywizQuickEntryModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-md">
            <form class="modal-content mw-entry-modal" @submit.prevent="saveQuickEntry">
                <div class="modal-header">
                    <div class="btn-group w-100" role="group">
                        <button type="button" class="btn" :class="entry.type === 'withdrawal' ? 'btn-primary' : 'btn-secondary'" @click="setEntryType('withdrawal')">Expense</button>
                        <button type="button" class="btn" :class="entry.type === 'deposit' ? 'btn-primary' : 'btn-secondary'" @click="setEntryType('deposit')">Income</button>
                        <button type="button" class="btn" :class="entry.type === 'transfer' ? 'btn-primary' : 'btn-secondary'" @click="setEntryType('transfer')">Transfer</button>
                    </div>
                    <button type="button" class="btn-close ms-2" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                <div class="modal-body">
                    <div class="mb-2" x-show="entry.type !== 'deposit'">
                        <label class="form-label">From Account</label>
                        <input class="form-control" list="moneywizAccountOptions" x-model="entry.source_name">
                    </div>
                    <div class="mb-2" x-show="entry.type !== 'withdrawal'">
                        <label class="form-label">To Account</label>
                        <input class="form-control" list="moneywizAccountOptions" x-model="entry.destination_name">
                    </div>
                    <div class="mb-2">
                        <label class="form-label">Amount</label>
                        <input class="form-control" id="moneywizEntryAmount" inputmode="decimal" x-model="entry.amount">
                    </div>
                    <div class="mb-2">
                        <label class="form-label">Description</label>
                        <input class="form-control" x-model="entry.description">
                    </div>
                    <div class="mb-2">
                        <label class="form-label">Tags</label>
                        <input class="form-control" list="moneywizTagOptions" x-model="entry.tagsText">
                    </div>
                    <div class="mb-2">
                        <label class="form-label">Category</label>
                        <input class="form-control" list="moneywizCategoryOptions" x-model="entry.category_name">
                    </div>
                    <div class="mb-2">
                        <label class="form-label">Date</label>
                        <input class="form-control" type="date" x-model="entry.date">
                    </div>
                </div>
                <div class="modal-footer">
                    <button type="submit" class="btn btn-primary">Save</button>
                </div>
            </form>
        </div>
    </div>

    <div class="modal fade" id="moneywizGroupModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-sm">
            <form class="modal-content mw-entry-modal" @submit.prevent="saveGroup">
                <div class="modal-header">
                    <h2 class="modal-title fs-6" x-text="groupForm.mode === 'edit' ? 'Rename group' : 'New group'"></h2>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                <div class="modal-body">
                    <div class="alert alert-danger py-2" x-show="formError" x-text="formError"></div>
                    <label class="form-label" for="moneywizGroupName">Group name</label>
                    <input class="form-control" id="moneywizGroupName" x-model="groupForm.title">
                </div>
                <div class="modal-footer">
                    <button type="submit" class="btn btn-primary" x-text="groupForm.mode === 'edit' ? 'Save' : 'Create'"></button>
                </div>
            </form>
        </div>
    </div>

    <div class="modal fade" id="moneywizAccountModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-md">
            <form class="modal-content mw-entry-modal" @submit.prevent="saveAccount">
                <div class="modal-header">
                    <h2 class="modal-title fs-6" x-text="accountForm.mode === 'edit' ? 'Edit account' : 'New account'"></h2>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                <div class="modal-body">
                    <div class="alert alert-danger py-2" x-show="formError" x-text="formError"></div>
                    <div class="mb-2">
                        <label class="form-label" for="moneywizAccountName">Account name</label>
                        <input class="form-control" id="moneywizAccountName" x-model="accountForm.name">
                    </div>
                    <div class="mb-2">
                        <label class="form-label" for="moneywizAccountGroup">Put in group</label>
                        <select class="form-select" id="moneywizAccountGroup" x-model="accountForm.object_group_id">
                            <option value="">Ungrouped</option>
                            <template x-for="group in accountGroups.filter(item => item.id !== null)" :key="group.id">
                                <option :value="String(group.id)" x-text="group.title"></option>
                            </template>
                        </select>
                    </div>
                    <div class="mb-2" x-show="accountForm.mode === 'create'">
                        <label class="form-label" for="moneywizAccountOpeningBalance">Opening balance</label>
                        <input class="form-control" id="moneywizAccountOpeningBalance" inputmode="decimal" x-model="accountForm.opening_balance">
                    </div>
                </div>
                <div class="modal-footer">
                    <button type="submit" class="btn btn-primary" x-text="accountForm.mode === 'edit' ? 'Save' : 'Create'"></button>
                </div>
            </form>
        </div>
    </div>
</main>
</body>
</html>
