import Preferences from '../../api/v1/preferences/index.js';

const api = new Preferences();
const preferenceName = 'moneywiz_mode';

export const defaultMoneyWizPreferences = {
    selectedAccountId: null,
    collapsedGroups: {},
    skippedRecurrences: {},
    showRunningBalance: true,
    showPlusMinus: true,
    separateIncomeExpenseColumns: false,
    quickEntryLayout: {
        fields: ['account', 'amount', 'description', 'tags', 'category', 'date'],
        showTime: false,
        showNotes: false,
        showAttachments: false,
    },
};

function mergePreferences(value = {}) {
    return {
        ...defaultMoneyWizPreferences,
        ...value,
        collapsedGroups: {
            ...defaultMoneyWizPreferences.collapsedGroups,
            ...(value.collapsedGroups ?? {}),
        },
        skippedRecurrences: {
            ...defaultMoneyWizPreferences.skippedRecurrences,
            ...(value.skippedRecurrences ?? {}),
        },
        quickEntryLayout: {
            ...defaultMoneyWizPreferences.quickEntryLayout,
            ...(value.quickEntryLayout ?? {}),
        },
    };
}

export function loadMoneyWizPreferences() {
    return api.getByName(preferenceName)
        .then(response => mergePreferences(response.data.data.attributes.data ?? {}))
        .catch(() => mergePreferences());
}

export function saveMoneyWizPreferences(value) {
    return api.postByName(preferenceName, value);
}
