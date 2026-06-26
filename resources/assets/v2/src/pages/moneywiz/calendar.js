import {format, isValid, parseISO} from 'date-fns';

function parseDate(value) {
    if (!value) {
        return null;
    }
    const parsed = parseISO(value);

    return isValid(parsed) ? parsed : null;
}

function recurrenceText(repetitions = []) {
    if (!Array.isArray(repetitions) || repetitions.length === 0) {
        return 'Not repeating';
    }
    const repetition = repetitions[0];
    const type = repetition.type ?? 'recurring';
    const moment = parseInt(repetition.moment ?? 1);

    if (type === 'monthly') {
        return 'Every Month';
    }
    if (type === 'weekly') {
        return 'Every Week';
    }
    if (type === 'yearly') {
        return 'Every Year';
    }
    if (type === 'daily' && moment > 1) {
        return `Every ${moment} days`;
    }
    if (type === 'daily') {
        return 'Every Day';
    }

    return type;
}

function firstTransaction(attrs) {
    return Array.isArray(attrs.transactions) && attrs.transactions.length > 0 ? attrs.transactions[0] : {};
}

export function normalizeRecurrences(apiRecurrences) {
    return apiRecurrences.map(item => {
        const attrs = item.attributes;
        const date = parseDate(attrs.first_date);
        const transaction = firstTransaction(attrs);
        const amount = transaction.amount ?? '0';
        const signedAmount = attrs.type === 'withdrawal' ? `-${amount}` : amount;

        return {
            id: parseInt(item.id),
            title: attrs.title,
            date: attrs.first_date,
            date_key: date ? format(date, 'yyyy-MM-dd') : '',
            month_key: date ? format(date, 'yyyy-MM') : '',
            display_date: date ? format(date, 'dd MMM yyyy') : '',
            active: attrs.active,
            type: attrs.type,
            description: attrs.description || attrs.title,
            source_name: transaction.source_name ?? '',
            destination_name: transaction.destination_name ?? '',
            repeat_text: recurrenceText(attrs.repetitions),
            amount: signedAmount,
            currency_code: transaction.currency_code ?? 'INR',
            transactions: attrs.transactions ?? [],
            raw: item,
        };
    });
}

export function buildMonthGrid(monthDate, recurrences = []) {
    const year = monthDate.getFullYear();
    const month = monthDate.getMonth();
    const first = new Date(year, month, 1);
    const firstDay = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];

    for (let index = 0; index < firstDay; index += 1) {
        cells.push({key: `empty-start-${index}`, day: '', date_key: '', hasItems: false, currentMonth: false});
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
        const date = new Date(year, month, day);
        const dateKey = format(date, 'yyyy-MM-dd');
        cells.push({
            key: dateKey,
            day,
            date_key: dateKey,
            hasItems: recurrences.some(item => item.date_key === dateKey),
            isToday: dateKey === format(new Date(), 'yyyy-MM-dd'),
            currentMonth: true,
        });
    }
    while (cells.length % 7 !== 0) {
        cells.push({key: `empty-end-${cells.length}`, day: '', date_key: '', hasItems: false, currentMonth: false});
    }

    return cells;
}
