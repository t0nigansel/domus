import { randomUUID } from 'node:crypto';

// Internal process for personal data breaches at Domus as processor (Art. 33 Abs. 2 DSGVO):
// every affected controller (landlord account) must be informed without undue delay.
// Whether and when the controller notifies the supervisory authority (Art. 33 Abs. 1,
// 72 hours) is the controller's own decision and deadline. Nothing here sends messages.
export const PROCESSOR_DUTY = 'Domus informiert als Auftragsverarbeiter jeden betroffenen Verantwortlichen unverzüglich nach Kenntnis (Art. 33 Abs. 2 DSGVO).';
export const CONTROLLER_NOTE = 'Eine Meldung an die Aufsichtsbehörde binnen 72 Stunden (Art. 33 Abs. 1 DSGVO) obliegt dem jeweiligen Verantwortlichen und ist von der Information durch Domus getrennt. Domus meldet nicht an Behörden.';

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const timestamp = (value, label) => {
    const date = new Date(value);
    if (typeof value !== 'string' || !Number.isFinite(date.getTime())) fail(`${label}: gültigen Zeitpunkt mit Zeitzone angeben.`);
    if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(value)) fail(`${label}: Zeitzone angeben (z. B. 2026-11-18T09:30:00+01:00).`);
    return date.toISOString();
};
const text = (value, label, min = 0, max = 4000) => {
    if (value == null) value = '';
    if (typeof value !== 'string' || value.trim().length < min || value.length > max) fail(`${label}: Angabe fehlt oder ist zu lang.`);
    return value.trim();
};

export function incidentInput(input, now = new Date()) {
    const becameAwareAt = timestamp(input.becameAwareAt, 'Zeitpunkt der Kenntnis');
    if (new Date(becameAwareAt) > now) fail('Der Zeitpunkt der Kenntnis liegt in der Zukunft.');
    return { id: input.id || randomUUID(), becameAwareAt, recordedBy: text(input.recordedBy, 'Erfasst von', 2, 200),
        summary: text(input.summary, 'Beschreibung', 10), dataCategories: text(input.dataCategories, 'Datenkategorien'),
        knownEffects: text(input.knownEffects, 'Bekannte Auswirkungen') };
}

export function measureInput(input, now = new Date()) {
    return { at: input.at ? timestamp(input.at, 'Zeitpunkt') : now.toISOString(), action: text(input.action, 'Maßnahme', 5, 2000), by: text(input.by, 'Durchgeführt von', 2, 200) };
}

export function notificationInput(input, now = new Date()) {
    if (!['pending', 'notified', 'not_affected'].includes(input.status)) fail('Benachrichtigungsstatus: pending, notified oder not_affected.');
    if (input.status === 'notified') {
        const notifiedAt = timestamp(input.notifiedAt, 'Zeitpunkt der Benachrichtigung');
        if (new Date(notifiedAt) > now) fail('Der Benachrichtigungszeitpunkt liegt in der Zukunft.');
        return { status: 'notified', notifiedAt, notifiedVia: text(input.notifiedVia, 'Benachrichtigungsweg', 2, 200), note: text(input.note, 'Notiz', 0, 2000) };
    }
    if (input.status === 'not_affected') return { status: 'not_affected', notifiedAt: null, notifiedVia: null, note: text(input.note, 'Begründung', 10, 2000) };
    return { status: 'pending', notifiedAt: null, notifiedVia: null, note: text(input.note, 'Notiz', 0, 2000) };
}

// Report for the operator. Pending notifications show the time elapsed since awareness;
// "without undue delay" has no fixed hour count, so no deadline is invented here.
export function incidentReport(incident, accounts, now = new Date()) {
    const hours = Math.floor((now - new Date(incident.becameAwareAt)) / 3600000);
    const pending = accounts.filter(account => account.status === 'pending');
    const lines = [
        `Datenschutzvorfall ${incident.id} (${incident.status || 'open'})`,
        `Kenntnis: ${incident.becameAwareAt} · erfasst von ${incident.recordedBy}`,
        `Seit Kenntnis vergangen: ${hours} Stunden`,
        '', 'Beschreibung', incident.summary,
        '', 'Betroffene Datenkategorien', incident.dataCategories || '(noch offen)',
        '', 'Bekannte Auswirkungen', incident.knownEffects || '(noch offen)',
        '', 'Maßnahmen', ...(incident.measures?.length ? incident.measures.map(item => `- ${item.at} · ${item.by}: ${item.action}`) : ['(noch keine)']),
        '', `Betroffene Vermieterkonten: ${accounts.length}`,
        ...accounts.map(account => `- ${account.accountId}: ${{ pending: 'Information offen', notified: `informiert am ${account.notifiedAt} über ${account.notifiedVia}`, not_affected: 'nicht betroffen' }[account.status]}${account.note ? ` (${account.note})` : ''}`),
        '', PROCESSOR_DUTY,
        ...(pending.length ? [`OFFEN: ${pending.length} Verantwortliche noch nicht informiert.`] : []),
        CONTROLLER_NOTE,
    ];
    return { text: lines.join('\n'), pendingAccounts: pending.map(account => account.accountId), hoursSinceAwareness: hours };
}
