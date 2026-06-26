import {api} from '../../boot/axios.js';

export function listAccounts(params = {}) {
    return api.get('/api/v1/accounts', {params}).then(response => response.data);
}

function csrfHeaders() {
    const token = document.head.querySelector('meta[name="csrf-token"]')?.content;

    return token ? {'X-CSRF-TOKEN': token} : {};
}

function moneyWizPost(url, payload = {}) {
    return api.post(url, payload, {headers: csrfHeaders()}).then(response => response.data);
}

function moneyWizPatch(url, payload = {}) {
    return api.patch(url, payload, {headers: csrfHeaders()}).then(response => response.data);
}

export function listMoneyWizAccounts() {
    return api.get('/moneywiz/accounts-data').then(response => response.data);
}

export function createMoneyWizAccount(payload) {
    return moneyWizPost('/moneywiz/accounts', payload);
}

export function updateMoneyWizAccount(accountId, payload) {
    return moneyWizPatch(`/moneywiz/accounts/${accountId}`, payload);
}

export function deleteMoneyWizAccount(accountId) {
    return api.delete(`/moneywiz/accounts/${accountId}`, {headers: csrfHeaders()}).then(response => response.data);
}

export function createMoneyWizGroup(payload) {
    return moneyWizPost('/moneywiz/groups', payload);
}

export function updateMoneyWizGroup(groupId, payload) {
    return moneyWizPatch(`/moneywiz/groups/${groupId}`, payload);
}

export function deleteMoneyWizGroup(groupId) {
    return api.delete(`/moneywiz/groups/${groupId}`, {headers: csrfHeaders()}).then(response => response.data);
}

export function reorderMoneyWizAccounts(payload) {
    return moneyWizPatch('/moneywiz/accounts/order', payload);
}

export function reorderMoneyWizGroups(payload) {
    return moneyWizPatch('/moneywiz/groups/order', payload);
}

export function listAccountTransactions(accountId, params = {}) {
    return api.get(`/api/v1/accounts/${accountId}/transactions`, {params}).then(response => response.data);
}

export function listTransactions(params = {}) {
    return api.get('/api/v1/transactions', {params}).then(response => response.data);
}

export function createTransaction(payload) {
    return api.post('/api/v1/transactions', payload).then(response => response.data);
}

export function updateTransaction(groupId, payload) {
    return api.put(`/api/v1/transactions/${groupId}`, payload).then(response => response.data);
}

export function deleteTransactionGroup(groupId) {
    return api.delete(`/api/v1/transactions/${groupId}`).then(response => response.data);
}

export function listObjectGroups(params = {}) {
    return api.get('/api/v1/object-groups', {params}).then(response => response.data);
}

export function createObjectGroup(payload) {
    return api.post('/api/v1/object-groups', payload).then(response => response.data);
}

export function listRecurrences(params = {}) {
    return api.get('/api/v1/recurrences', {params}).then(response => response.data);
}

export function triggerRecurrence(recurrenceId, payload = {}) {
    return api.post(`/api/v1/recurrences/${recurrenceId}/trigger`, payload).then(response => response.data);
}

export function deleteRecurrence(recurrenceId) {
    return api.delete(`/api/v1/recurrences/${recurrenceId}`).then(response => response.data);
}

export function listCategories(params = {}) {
    return api.get('/api/v1/categories', {params}).then(response => response.data);
}

export function listTags(params = {}) {
    return api.get('/api/v1/tags', {params}).then(response => response.data);
}

export function listCurrencies(params = {}) {
    return api.get('/api/v1/currencies', {params}).then(response => response.data);
}
