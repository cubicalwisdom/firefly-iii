> Superseded on 2026-06-28 by the MoneyWiz read-only archive pivot. MoneyWiz Mode no longer writes to Firefly APIs or stores MoneyWiz archive data in Firefly tables. The current target is a read-only archive SQLite snapshot at `portable-data/archive/moneywiz-readonly.sqlite` plus layout preferences at `portable-data/archive/moneywiz-layout-preferences.json`.

# MoneyWiz Mode For Firefly - Design

Date: 2026-06-25
Status: Draft for user review

## Goal

Create a MoneyWiz-like daily workflow inside the installed portable Firefly III instance without replacing Firefly's accounting engine.

The feature should make Firefly usable as a MoneyWiz replacement for the user's day-to-day work:

- fast account-first navigation;
- MoneyWiz-style account groups;
- account-scoped transaction register;
- quick transaction entry, edit, duplicate, delete, and scheduled actions;
- calendar/scheduled view;
- compact settings for the MoneyWiz mode.

Payees are intentionally out of scope. Categories and tags are enough for this user's workflow.

## Guiding Rule

Reuse Firefly data and backend behavior wherever it is already a good fit. Build new code only where MoneyWiz has a workflow Firefly does not currently expose.

## Firefly Objects To Reuse

The design reuses these existing Firefly concepts:

- Accounts for MoneyWiz accounts.
- Object groups for MoneyWiz account groups.
- Transactions and transaction journals for expense, income, transfer, and adjustment entries.
- Categories for MoneyWiz categories.
- Tags for MoneyWiz tags.
- Currencies for active currency and display currency behavior.
- Recurring transactions or scheduled transaction support for MoneyWiz-style scheduled items.
- Attachments where Firefly already supports transaction attachments.

## New Plumbing Needed

This is not a Firefly rewrite. It is mostly a new UI surface plus small backend/API additions.

The likely backend additions are:

- account create/update should support assigning an account to an object group;
- account group edit/delete/order should work cleanly for account groups, not only for other Firefly objects;
- a user preference should store MoneyWiz mode sidebar state, including collapsed groups and last selected account;
- quick-entry defaults should remember selected account, transaction type, field visibility, and field order;
- duplicate/edit actions should expose a MoneyWiz-fast path that opens the compact modal with values prefilled;
- scheduled actions should connect the compact UI to Firefly's existing recurrence behavior where available.

If a backend feature is not reusable from Firefly and does not clearly help this user's workflow, it should be removed from scope instead of recreated.

## Main Layout

MoneyWiz Mode should be a dedicated Firefly page, separate from the standard Firefly transaction pages.

The first screen should be the usable workspace:

- a narrow left rail for major modules;
- account module selected by default;
- grouped account sidebar;
- selected-account transaction register;
- account-scoped search;
- bottom selected-account balance;
- bottom-right quick add button.

The layout should feel native to Firefly, but its workflow should match MoneyWiz speed.

## Account Sidebar

The account sidebar should show single-level account groups.

Each group should show:

- group name;
- group balance;
- expand/collapse state;
- optional visibility toggle if Firefly can support it cleanly;
- child accounts in the order imported from MoneyWiz or adjusted by the user.

Each account row should show:

- account name;
- current balance;
- type icon or compact account marker;
- selected state.

MoneyWiz has one practical group level in the source data, so true nested folders are out of scope for the first version.

## Account Groups

Account groups should be implemented through Firefly object groups.

Required group operations:

- create group;
- rename group;
- delete group after moving or ungrouping accounts;
- assign account to group during account create/edit;
- move account between groups;
- preserve imported group order where possible;
- preserve collapsed state as a MoneyWiz mode user preference.

During MoneyWiz import, accounts should be imported as clean account names plus group membership. They should not be flattened as "Group > Account".

## Transaction Register

The register should show transactions for the selected account.

Rows should be compact and scan-friendly:

- transaction type/status icon;
- description;
- date;
- transaction amount;
- running balance when enabled;
- color/status marker for income, expense, transfer, and scheduled items where applicable.

The register should support:

- grouping by month;
- account-scoped search;
- selected row state;
- fast row actions.

The row action behavior should match the screenshots:

- Duplicate opens the compact transaction modal with values prefilled.
- Options opens Edit, Delete, and Make Scheduled.
- Edit opens the compact modal on the correct transaction type.
- Delete uses Firefly's existing delete behavior with a confirmation.

## Quick Add And Compact Modal

The bottom-right plus button should open a MoneyWiz-style quick menu:

- Expense;
- Income;
- Transfer;
- Adjust Balance.

Selecting an entry type opens a compact modal.

Expense and income modal fields:

- account, prefilled from selected account;
- amount, focused by default;
- description;
- tags;
- category;
- date;
- optional extended fields behind Show All.

Transfer modal fields:

- from account;
- to account;
- transfer amount, focused by default;
- description;
- tags;
- date;
- optional extended fields behind Show All.

Adjust Balance should use Firefly's existing reconciliation/opening-balance-style behavior if available. If Firefly has no clean reusable equivalent, this should be designed as a transaction adjustment flow before implementation.

## Categories And Tags

Categories and tags should reuse Firefly's existing objects.

MoneyWiz Mode needs a compact management screen for:

- categories;
- tags.

Categories should support expense/income organization if Firefly's model and current UI can support that cleanly. If Firefly categories are not typed by income/expense, the first version should not force a new category type model unless it is necessary.

Category icons/colors are optional. They should only be added if Firefly already has suitable metadata or if the user approves a small MoneyWiz-mode-only preference layer for display.

Tags should use Firefly tags directly.

Payees are out of scope and should not be added to the MoneyWiz Mode UI.

## Currencies

Currencies should reuse Firefly currency support.

MoneyWiz Mode may expose a compact currency settings screen for:

- active currencies;
- default/local currency;
- showing currency symbol instead of currency code, if Firefly can support this as a user display preference.

No custom currency system should be built.

## Calendar And Scheduled View

MoneyWiz Mode should include a calendar module in the left rail.

The calendar view should show:

- month calendar;
- scheduled or upcoming items below the calendar;
- selected date filtering;
- search/filter where useful.

The backend should reuse Firefly recurring/scheduled transaction support where it maps cleanly.

If a MoneyWiz scheduled item cannot be represented by Firefly's existing recurrence model, it should be reported during import or trial verification instead of silently converted incorrectly.

## Settings

MoneyWiz Mode should have a compact settings modal with only useful sections:

- Categories;
- Tags;
- Currencies;
- General;
- Transaction Layout.

The following MoneyWiz settings sections are out of scope:

- SYNBits;
- Proxy;
- Backup;
- License;
- About and Help.

General settings should cover MoneyWiz-mode display preferences:

- show running balance;
- show plus/minus sign;
- optional separate income/expense columns;
- selected language only if Firefly already supports it.

Transaction Layout should cover quick-entry preferences:

- visible fields;
- field order;
- amount decimal behavior if feasible;
- date/time visibility;
- memo/notes visibility;
- attachment visibility;
- category icon visibility only if icons are supported.

These settings should affect MoneyWiz Mode only, not the entire Firefly app.

## Import Impact

The MoneyWiz import should be updated to match this model:

- create Firefly object groups from MoneyWiz account groups;
- import accounts with clean names;
- assign accounts to their object group;
- preserve group order;
- preserve account order where possible;
- preserve collapsed state as MoneyWiz mode preference, not as core accounting data;
- map MoneyWiz categories to Firefly categories;
- map MoneyWiz tags to Firefly tags;
- do not import or create payees as a first-version feature.

The existing trial import should be rerun only after the account-group import behavior is updated.

## Verification Plan

Implementation should be verified in this order:

1. Unit or feature tests for account group assignment through account create/update.
2. API checks for account responses including group fields.
3. UI tests for account sidebar grouping, selection, and collapsed state.
4. UI tests for quick add expense, income, transfer, and duplicate flows.
5. UI tests for transaction row actions.
6. UI tests for categories/tags/currencies settings screens.
7. Calendar view test using existing scheduled/recurring transaction data.
8. Migration trial against the MoneyWiz backup database.
9. Structural Firefly database checks after trial import.
10. Visual inspection in the portable Firefly trial instance before touching the real database.

The real Firefly database should not be modified until the trial import is visually approved.

## First-Version Removals

These MoneyWiz features are removed from the first version because they are not clearly reusable from Firefly or are not needed for the user's current workflow:

- Payees.
- Set as Pending.
- Category icons and colors, unless Firefly already exposes suitable metadata during implementation.
- Custom scheduled transaction semantics beyond Firefly's recurrence model.

## Explicit Non-Goals

- No full clone of MoneyWiz branding or styling.
- No payee manager.
- No custom pending transaction status in the first version.
- No custom accounting engine.
- No true multi-level account folders in the first version.
- No custom currency system.
- No SYNBits replacement.
- No production or real database import before trial approval.

## Open Decisions

These should be confirmed before implementation planning:

- Whether category icons/colors are required or optional.
- Whether Adjust Balance should be included in the first implementation slice or deferred until Firefly's best equivalent is confirmed.
- Whether scheduled transaction editing must be complete in the first version or whether the first version can show calendar items and create simple schedules only.
