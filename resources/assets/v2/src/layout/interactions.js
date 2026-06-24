export function installLogoutFormHandler(documentRef) {
    if (!documentRef) {
        return;
    }

    const logoutForm = documentRef.getElementById('logout-form');
    if (!logoutForm) {
        return;
    }

    documentRef.querySelectorAll('.logout-link').forEach((link) => {
        link.addEventListener('click', (event) => {
            event.preventDefault();
            logoutForm.submit();
        });
    });
}

if (typeof document !== 'undefined') {
    installLogoutFormHandler(document);
}
