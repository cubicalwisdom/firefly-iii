import {api} from '../../boot/axios.js';

function csrfHeaders() {
    const token = document.head.querySelector('meta[name="csrf-token"]')?.content;

    return token ? {'X-CSRF-TOKEN': token} : {};
}

export function listMoneyWizAccounts() {
    return api.get('/moneywiz/archive/accounts-data').then(response => response.data);
}

export function listArchiveTransactions(params = {}) {
    return api.get('/moneywiz/archive/transactions', {params}).then(response => response.data);
}

export function loadArchiveLayoutPreferences() {
    return api.get('/moneywiz/archive/layout-preferences').then(response => response.data.data);
}

export function saveArchiveLayoutPreferences(payload) {
    return api.put('/moneywiz/archive/layout-preferences', payload, {headers: csrfHeaders()}).then(response => response.data.data);
}
