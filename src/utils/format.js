import { getLocale } from '../i18n';

// Single source for user-facing dates and amounts: German style (01.12.2026, 1.200,00 €).
export function formatDate(value) {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString(getLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatCurrency(value, { decimals = 2 } = {}) {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '';
    return amount.toLocaleString(getLocale(), { style: 'currency', currency: 'EUR', minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
