export function groupAccounts(apiAccounts, collapsedGroups, objectGroups = [], preferences = {}) {
    const groups = {};
    for (const objectGroup of objectGroups) {
        const key = String(objectGroup.id);
        groups[key] = {
            key,
            id: parseInt(key),
            title: objectGroup.title,
            order: objectGroup.order ?? 999999,
            collapsed: Boolean(collapsedGroups[key]),
            accounts: [],
        };
    }

    for (const item of apiAccounts) {
        const attrs = item.attributes;
        const groupId = attrs.object_group_id ?? '0';
        const key = String(groupId ?? '0');
        if (!groups[key]) {
            groups[key] = {
                key,
                id: key === '0' ? null : parseInt(key),
                title: attrs.object_group_title || 'Ungrouped',
                order: attrs.object_group_order ?? 999999,
                collapsed: Boolean(collapsedGroups[key]),
                accounts: [],
            };
        }
        groups[key].accounts.push({
            id: parseInt(item.id),
            name: attrs.name,
            type: attrs.type,
            order: attrs.order ?? 999999,
            current_balance: attrs.current_balance,
            pc_current_balance: attrs.pc_current_balance,
            currency_code: attrs.currency_code || attrs.primary_currency_code,
            primary_currency_code: attrs.primary_currency_code,
            account_role: attrs.account_role,
            object_group_title: attrs.object_group_title || groups[key].title,
            include_net_worth: attrs.include_net_worth !== false,
        });
    }
    applyLayoutAccountOrder(groups, preferences.accountOrder ?? {});
    for (const group of Object.values(groups)) {
        group.accounts.sort((left, right) => {
            const order = preferences.accountOrder?.[group.key];
            if (Array.isArray(order)) {
                const indexed = new Map(order.map((id, index) => [parseInt(id), index]));
                const leftIndex = indexed.has(left.id) ? indexed.get(left.id) : Number.MAX_SAFE_INTEGER;
                const rightIndex = indexed.has(right.id) ? indexed.get(right.id) : Number.MAX_SAFE_INTEGER;
                if (leftIndex !== rightIndex) {
                    return leftIndex - rightIndex;
                }
            }
            if (left.order === right.order) {
                return left.name.localeCompare(right.name);
            }

            return left.order - right.order;
        });
    }

    const groupOrder = Array.isArray(preferences.groupOrder) ? preferences.groupOrder.map(id => parseInt(id)) : [];
    const indexedGroups = new Map(groupOrder.map((id, index) => [id, index]));

    return Object.values(groups).sort((left, right) => {
        const leftIndex = left.id !== null && indexedGroups.has(left.id) ? indexedGroups.get(left.id) : Number.MAX_SAFE_INTEGER;
        const rightIndex = right.id !== null && indexedGroups.has(right.id) ? indexedGroups.get(right.id) : Number.MAX_SAFE_INTEGER;
        if (leftIndex !== rightIndex) {
            return leftIndex - rightIndex;
        }
        if (left.order === right.order) {
            return left.title.localeCompare(right.title);
        }
        return left.order - right.order;
    });
}

function applyLayoutAccountOrder(groups, accountOrder) {
    const orderedGroupKeys = Object.keys(accountOrder).filter(key => Array.isArray(accountOrder[key]));
    if (orderedGroupKeys.length === 0) {
        return;
    }

    const accountsById = new Map();
    for (const group of Object.values(groups)) {
        for (const account of group.accounts) {
            accountsById.set(account.id, account);
        }
        group.accounts = [];
    }

    const assigned = new Set();
    for (const groupKey of orderedGroupKeys) {
        if (!groups[groupKey]) {
            continue;
        }
        for (const accountId of accountOrder[groupKey]) {
            const id = parseInt(accountId);
            const account = accountsById.get(id);
            if (!account || assigned.has(id)) {
                continue;
            }
            account.object_group_title = groups[groupKey].title;
            groups[groupKey].accounts.push(account);
            assigned.add(id);
        }
    }

    for (const account of accountsById.values()) {
        if (assigned.has(account.id)) {
            continue;
        }
        const key = String(account.object_group_id ?? 0);
        if (groups[key]) {
            groups[key].accounts.push(account);
        }
    }
}

export function findAccount(groups, accountId) {
    for (const group of groups) {
        const account = group.accounts.find(candidate => candidate.id === accountId);
        if (account) {
            return account;
        }
    }
    return null;
}

export function sumPrimaryBalances(groups) {
    const accounts = groups.flatMap(group => group.accounts);
    const currencyCode = accounts.find(account => account.primary_currency_code)?.primary_currency_code
        ?? accounts.find(account => account.currency_code)?.currency_code
        ?? 'INR';
    const amount = accounts.reduce(
        (sum, account) => sum + parseFloat(account.pc_current_balance ?? account.current_balance ?? 0),
        0
    );

    return {amount: String(amount), currencyCode};
}

export function summarizePortfolio(groups) {
    const accounts = groups
        .flatMap(group => group.accounts)
        .filter(account => account.include_net_worth !== false);
    const currencyCode = accounts.find(account => account.primary_currency_code)?.primary_currency_code
        ?? accounts.find(account => account.currency_code)?.currency_code
        ?? 'INR';
    const balances = accounts.map(account => parseFloat(account.pc_current_balance ?? account.current_balance ?? 0));
    const netWorth = balances.reduce((sum, amount) => sum + amount, 0);
    const liabilities = balances
        .filter(amount => amount < 0)
        .reduce((sum, amount) => sum + Math.abs(amount), 0);

    return {
        netWorth: {amount: String(netWorth), currencyCode},
        liabilities: {amount: String(liabilities), currencyCode},
    };
}
