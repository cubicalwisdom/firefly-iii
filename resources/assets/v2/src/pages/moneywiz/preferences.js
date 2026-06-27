import {loadArchiveLayoutPreferences, saveArchiveLayoutPreferences} from './api.js';

export const defaultMoneyWizPreferences = {
    version: 1,
    selectedAccountId: null,
    collapsedGroups: {},
    groupOrder: [],
    accountOrder: {},
    transactionDateMode: 'range',
    dateStart: null,
    dateEnd: null,
    showRunningBalance: true,
};

function mergePreferences(value = {}) {
    return {
        ...defaultMoneyWizPreferences,
        ...value,
        collapsedGroups: {
            ...defaultMoneyWizPreferences.collapsedGroups,
            ...(value.collapsedGroups ?? {}),
        },
        groupOrder: Array.isArray(value.groupOrder) ? value.groupOrder : [],
        accountOrder: {
            ...defaultMoneyWizPreferences.accountOrder,
            ...(value.accountOrder ?? {}),
        },
    };
}

export function loadMoneyWizPreferences() {
    return loadArchiveLayoutPreferences()
        .then(response => mergePreferences(response ?? {}))
        .catch(() => mergePreferences());
}

export function saveMoneyWizPreferences(value) {
    return saveArchiveLayoutPreferences(value).then(response => mergePreferences(response ?? value));
}
