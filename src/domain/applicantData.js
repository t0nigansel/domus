import { rentalError, textValue, validDate } from './rentals.js';

// Phases for applicant data, aligned with the Datenschutzkonferenz guidance on tenant
// self-disclosures (Orientierungshilfe "Einholung von Selbstauskünften bei Mietinteressenten").
// The field catalogue is a product decision that must be checked against the current
// version of that guidance before production use; see APPLICANT_CATALOG_REVIEW.
export const APPLICANT_STAGES = {
    viewing: 'Besichtigung',
    interest: 'Konkretes Anmietungsinteresse',
    selection: 'Auswahl künftiger Mieter',
};
const ORDER = Object.keys(APPLICANT_STAGES);
export const APPLICANT_CATALOG_REVIEW = 'Feldkatalog vor Produktivbetrieb gegen die aktuelle DSK-Orientierungshilfe zu Mieterselbstauskünften fachlich prüfen.';

// Self-declared details per party. Each field becomes available from its stage on.
export const DETAIL_FIELDS = {
    currentAddress: { stage: 'interest', label: 'Aktuelle Anschrift', max: 500 },
    householdSize: { stage: 'interest', label: 'Anzahl einziehender Personen', integer: true },
    pets: { stage: 'interest', label: 'Haustiere (Art und Anzahl)', max: 500 },
    incomeDeclaration: { stage: 'interest', label: 'Selbstangabe: Einkommen deckt die Miete', options: ['', 'yes', 'no'] },
    occupation: { stage: 'interest', label: 'Beruf / Tätigkeit', max: 200 },
};
// Evidence is only recorded as "seen/received", never as a copy of the document itself.
export const PROOF_FIELDS = {
    incomeProof: { stage: 'selection', label: 'Einkommensnachweis' },
    creditReport: { stage: 'selection', label: 'Bonitätsauskunft' },
    identityCheck: { stage: 'selection', label: 'Identitätsprüfung (Ausweis eingesehen, keine Kopie)' },
    previousLandlord: { stage: 'selection', label: 'Bestätigung des Vorvermieters' },
};
const PROOF_STATUSES = ['requested', 'received', 'waived'];

export const stageOf = application => ORDER.includes(application?.stage) ? application.stage : 'viewing';
export const allowedIn = (fieldStage, stage) => ORDER.indexOf(fieldStage) <= ORDER.indexOf(stage);

export function validateStage(value) {
    if (!ORDER.includes(value)) throw rentalError('Ungültige Bewerbungsphase.');
    return value;
}

// Rejects any field that the current phase does not need yet. This runs on the server for
// every write path (browser, API, local server) and therefore also for scripted imports.
export function applicantParty(input, stage, previous = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw rentalError('Ungültige Vertragspartei.');
    const allowedKeys = ['id', 'name', 'email', 'phone', 'details', 'proofs'];
    const unknown = Object.keys(input).filter(key => !allowedKeys.includes(key));
    if (unknown.length) throw rentalError(`Nicht vorgesehene Angaben: ${unknown.join(', ')}`);
    const party = {
        ...(previous.id ? { id: previous.id } : {}),
        name: textValue(input.name, 'Name', true, 200),
        email: textValue(input.email, 'E-Mail', false, 250),
        phone: textValue(input.phone, 'Telefon', false, 100),
    };
    if (party.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(party.email)) throw rentalError('Bitte eine gültige E-Mail-Adresse angeben.');
    const details = {};
    for (const [key, value] of Object.entries(input.details ?? previous.details ?? {})) {
        const field = DETAIL_FIELDS[key];
        if (!field) throw rentalError(`Nicht vorgesehene Angabe: ${key}`);
        if (value === '' || value === null || value === undefined) continue;
        if (!allowedIn(field.stage, stage)) throw rentalError(`${field.label} erst ab Phase „${APPLICANT_STAGES[field.stage]}“ erfassen.`);
        if (field.integer) {
            const number = Number(value);
            if (!Number.isInteger(number) || number < 1 || number > 50) throw rentalError(`${field.label}: ganze Zahl erforderlich.`);
            details[key] = number;
        } else if (field.options) {
            if (!field.options.includes(value)) throw rentalError(`${field.label}: ungültige Auswahl.`);
            details[key] = value;
        } else details[key] = textValue(value, field.label, false, field.max);
    }
    const proofs = {};
    for (const [key, value] of Object.entries(input.proofs ?? previous.proofs ?? {})) {
        const field = PROOF_FIELDS[key];
        if (!field) throw rentalError(`Nicht vorgesehener Nachweis: ${key}`);
        if (!value) continue;
        if (!allowedIn(field.stage, stage)) throw rentalError(`${field.label} erst ab Phase „${APPLICANT_STAGES[field.stage]}“ anfordern.`);
        if (!PROOF_STATUSES.includes(value.status) || Object.keys(value).some(item => !['status', 'date', 'note'].includes(item))) throw rentalError(`${field.label}: ungültiger Status.`);
        proofs[key] = { status: value.status, date: validDate(value.date, `${field.label}: Datum`, true), note: textValue(value.note, `${field.label}: Notiz`, false, 500) };
    }
    if (Object.keys(details).length) party.details = details;
    if (Object.keys(proofs).length) party.proofs = proofs;
    return party;
}

// Moving forward is a status change only. It never creates requests or messages; what to ask
// for next is shown as a checklist the landlord works through manually.
export function nextStageChecklist(stage) {
    return [...Object.entries(DETAIL_FIELDS), ...Object.entries(PROOF_FIELDS)]
        .filter(([, field]) => field.stage === stage)
        .map(([key, field]) => ({ key, label: field.label }));
}

export function assertStageChange(application, nextStage) {
    const current = stageOf(application);
    validateStage(nextStage);
    if (ORDER.indexOf(nextStage) > ORDER.indexOf(current) + 1) throw rentalError('Phasen bitte nacheinander durchlaufen.');
    if (ORDER.indexOf(nextStage) > ORDER.indexOf(current) && ['Withdrawn', 'Rejected'].includes(application.status)) throw rentalError('Abgesagte oder zurückgezogene Bewerbungen nicht weiterführen.');
    // Going back is allowed, but data from later phases must be removed first.
    if (ORDER.indexOf(nextStage) < ORDER.indexOf(current)) {
        for (const party of application.parties || []) {
            const later = [...Object.entries(party.details || {}).map(([key]) => DETAIL_FIELDS[key]), ...Object.entries(party.proofs || {}).map(([key]) => PROOF_FIELDS[key])]
                .filter(field => field && !allowedIn(field.stage, nextStage));
            if (later.length) throw rentalError('Vor dem Zurückstufen die Angaben der späteren Phase entfernen.');
        }
    }
}

// Closed applications (rejected, withdrawn, or not chosen in a completed process) are listed
// for the cleanup step of the person-data workflow. No deadline is assumed here.
export function cleanupCandidates(data) {
    return (data.rentals || []).flatMap(rental => (rental.applications || [])
        .filter(application => ['Withdrawn', 'Rejected'].includes(application.status)
            || (['Completed', 'Archived'].includes(rental.phase) && rental.selectedApplicationId !== application.id))
        .map(application => ({ rentalId: rental.id, rentalTitle: rental.title, applicationId: application.id, status: application.status,
            closedAt: application.closedAt || null, stage: stageOf(application), parties: (application.parties || []).length })));
}
