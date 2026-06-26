export function groupAccounts(apiAccounts, collapsedGroups, objectGroups = []) {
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
        });
    }
    for (const group of Object.values(groups)) {
        group.accounts.sort((left, right) => {
            if (left.order === right.order) {
                return left.name.localeCompare(right.name);
            }

            return left.order - right.order;
        });
    }

    return Object.values(groups).sort((left, right) => {
        if (left.order === right.order) {
            return left.title.localeCompare(right.title);
        }
        return left.order - right.order;
    });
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
