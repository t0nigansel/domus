import { rentalError, textValue, validDate } from './rentals.js';
import { calculateStatement } from './utilityStatements.js';

// § 556 Abs. 3 Satz 2 BGB: the statement must reach the tenant no later than the end of the
// twelfth month after the end of the billing period. Example: end 2025-12-31 → 2026-12-31.
export function statementDeadline(periodEnd) {
    const end = validDate(periodEnd, 'Abrechnungsende');
    const [year, month, day] = end.split('-').map(Number);
    // §§ 187, 188 BGB: same calendar day one year later; if that day does not exist
    // (29 February), the last day of that month. This is the earlier, conservative reading
    // for period ends on 28 February before a leap year.
    const lastOfMonth = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
    return `${year + 1}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastOfMonth)).padStart(2, '0')}`;
}

export const LATE_NOTICE = 'Die reguläre Abrechnungsfrist ist überschritten. Nachforderungen sind nach § 556 Abs. 3 Satz 3 BGB grundsätzlich ausgeschlossen, es sei denn, die verspätete Geltendmachung ist nicht vom Vermieter zu vertreten. Ob eine Ausnahme vorliegt, ist im Einzelfall zu prüfen; ein Guthaben des Mieters bleibt unabhängig davon auszuzahlen.';
export const DELIVERY_CHANNELS = { post: 'Brief', registered: 'Einschreiben', email: 'E-Mail', courier: 'Bote', hand: 'Persönliche Übergabe', other: 'Sonstiges' };
export const DELIVERY_BASES = { receipt: 'Empfangsbestätigung des Mieters', returnReceipt: 'Rückschein', messenger: 'Zustellungsprotokoll eines Boten', witness: 'Übergabe vor Zeugen', confirmation: 'Bestätigung des Mieters per E-Mail', other: 'Sonstiger Nachweis' };

// Three separate facts per recipient: PDF created, sent, receipt documented.
// Neither creating nor sending a PDF ever implies that it was received.
export function deliveryStatus(statement, today) {
    const deadline = statementDeadline(statement.end);
    const rows = statement.result?.rows || calculateStatement(statement).rows;
    return rows.filter(row => !row.owner).map(row => {
        const pdfId = (statement.pdfIds || []).find(id => id.endsWith(`-${row.periodId}`)) || null;
        const delivery = statement.delivery?.[row.periodId] || {};
        const received = delivery.received || null;
        const state = received ? 'received' : delivery.sent ? 'sent' : pdfId ? 'pdf-created' : 'open';
        const late = received ? received.date > deadline : today > deadline;
        return { periodId: row.periodId, name: row.name, unit: row.unit, balanceCents: row.balanceCents, deadline, state, pdfId,
            sent: delivery.sent || null, received, late, ...(late ? { notice: LATE_NOTICE } : {}) };
    });
}

export function recordDelivery(statement, input, today) {
    if (statement.status !== 'final') throw rentalError('Versand und Zugang lassen sich erst für eine finalisierte Abrechnung erfassen.', 409);
    if (!input || typeof input !== 'object') throw rentalError('Ein JSON-Objekt ist erforderlich.');
    const row = deliveryStatus(statement, today).find(item => item.periodId === input.periodId);
    if (!row) throw rentalError('Empfänger nicht gefunden.', 404);
    const date = validDate(input.date, 'Datum');
    if (date > today) throw rentalError('Das Datum liegt in der Zukunft.');
    const note = textValue(input.note, 'Notiz', false, 1000);
    const delivery = structuredClone(statement.delivery || {});
    const entry = delivery[row.periodId] ||= {};
    if (input.event === 'sent') {
        if (!row.pdfId) throw rentalError('Zuerst das PDF erstellen.', 409);
        if (!Object.hasOwn(DELIVERY_CHANNELS, input.channel)) throw rentalError('Bitte den Versandweg angeben.');
        if (entry.received) throw rentalError('Der Zugang ist bereits dokumentiert.', 409);
        entry.sent = { date, channel: input.channel, note };
    } else if (input.event === 'received') {
        if (!entry.sent) throw rentalError('Zuerst den Versand erfassen.', 409);
        if (date < entry.sent.date) throw rentalError('Der Zugang kann nicht vor dem Versand liegen.');
        if (!Object.hasOwn(DELIVERY_BASES, input.basis)) throw rentalError('Bitte die Grundlage der Zugangsdokumentation angeben.');
        if (input.basis === 'other' && note.length < 5) throw rentalError('Bitte den sonstigen Nachweis beschreiben.');
        entry.received = { date, basis: input.basis, note, recordedAt: today };
    } else throw rentalError('Unbekanntes Ereignis.');
    return delivery;
}

// A finalized statement keeps the values used at the time. This verifies that the stored
// result still equals a recalculation from the stored inputs (e.g. after code changes).
export function verifyFinalStatement(statement) {
    if (statement.status !== 'final' || !statement.result) return { reproducible: false, reason: 'Nicht finalisiert.' };
    const recalculated = calculateStatement(statement);
    const same = JSON.stringify(recalculated.rows) === JSON.stringify(statement.result.rows);
    return same ? { reproducible: true } : { reproducible: false, reason: 'Die gespeicherten Werte weichen von einer Neuberechnung ab. Die gespeicherte Fassung bleibt maßgeblich.' };
}

// Corrections never change the final version; they start a new numbered version.
export function correctionDraft(source) {
    if (source.status !== 'final') throw rentalError('Nur finalisierte Abrechnungen werden über eine neue Version korrigiert.', 409);
    const { id: _id, revision: _revision, result: _result, pdfIds: _pdfIds, delivery: _delivery, finalizedAt: _finalizedAt, ...copy } = source;
    return { ...copy, sourceId: source.id, correctionOf: source.id, version: (source.version || 1) + 1, status: 'draft',
        houseConfirmed: false, advancesConfirmed: false, heatingConfirmed: false };
}

// Plain-language allocation per line for the PDF and preview.
export function shareText(line) {
    if (!line.denominator) return '';
    const percent = (line.numerator / line.denominator) * 100;
    return `${percent.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} %`;
}
