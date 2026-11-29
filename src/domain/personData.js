import { rentalError, textValue } from './rentals.js';

// Isomorphic (browser and Worker) change detector for erasure previews; not a security hash.
function fingerprint(text) {
    let a = 0x811c9dc5, b = 0x01000193;
    for (let index = 0; index < text.length; index++) {
        const code = text.charCodeAt(index);
        a = Math.imul(a ^ code, 0x01000193) >>> 0;
        b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
    }
    return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}
function personFingerprint(data, ref) {
    const parsed = parseRef(ref);
    if (parsed.kind === 'tenant') return (data.tenants || []).find(tenant => tenant.id === parsed.tenantId);
    return (data.rentals || []).find(rental => rental.id === parsed.rentalId)?.applications?.find(item => item.id === parsed.applicationId);
}

// Stable person references. Names are never used as an identifier: two people with the
// same name stay two references, and every lookup or deletion works on exactly one reference.
//   tenant:<tenantId>
//   applicant:<rentalId>:<applicationId>:<partyId>
export const REDACTED = '[geschwärzt: Daten Dritter]';
export const BACKUP_NOTICE = 'Gelöschte Daten werden sofort aus der Anwendung und der Datenbank entfernt. Zugehörige Dateien entfernt der tägliche Wartungslauf nach spätestens 24 Stunden aus dem Dateispeicher. Wiederherstellungsstände der Infrastruktur-Anbieter (Datenbank, Dateispeicher) können die Daten bis zum Ablauf ihres jeweiligen Aufbewahrungsfensters noch enthalten. Domus spielt solche Stände nicht gezielt zurück; nach einer Wiederherstellung muss diese Löschung erneut angewendet werden. Die konkreten Fenster sind beim Betreiber dokumentiert und vor dem Produktivbetrieb zu bestätigen.';

const lower = value => String(value || '').toLocaleLowerCase('de');
const partyIdOf = (application, party, index) => party.id || `${application.id}:${index}`;
export const tenantRef = id => `tenant:${id}`;
export const applicantRef = (rentalId, applicationId, partyId) => `applicant:${rentalId}:${applicationId}:${partyId}`;

export function parseRef(ref) {
    if (typeof ref !== 'string' || ref.length > 400) throw rentalError('Ungültiger Personenbezug.');
    const [kind, ...rest] = ref.split(':');
    if (kind === 'tenant' && rest.length === 1 && rest[0]) return { kind, tenantId: rest[0] };
    // Legacy party ids are `<applicationId>:<index>`, so the party part may contain one colon.
    if (kind === 'applicant' && rest.length >= 3 && rest.every(Boolean)) return { kind, rentalId: rest[0], applicationId: rest[1], partyId: rest.slice(2).join(':') };
    throw rentalError('Ungültiger Personenbezug.');
}

function applicantEntries(data) {
    return (data.rentals || []).flatMap(rental => (rental.applications || []).flatMap(application => (application.parties || []).map((party, index) => ({
        rental, application, party, index, partyId: partyIdOf(application, party, index),
        ref: applicantRef(rental.id, application.id, partyIdOf(application, party, index)),
    }))));
}

function resolve(data, ref) {
    const parsed = parseRef(ref);
    if (parsed.kind === 'tenant') {
        const tenant = (data.tenants || []).find(item => item.id === parsed.tenantId);
        if (!tenant) throw rentalError('Person nicht gefunden.', 404);
        return { kind: 'tenant', ref, tenant, name: tenant.name };
    }
    const entry = applicantEntries(data).find(item => item.ref === ref);
    if (!entry) throw rentalError('Person nicht gefunden.', 404);
    return { kind: 'applicant', ref, ...entry, name: entry.party.name };
}

const propertyName = (data, id) => (data.properties || []).find(property => property.id === id)?.name || '';

// Candidates carry enough context (contact, flat, process, status) to tell namesakes apart.
export function findPersons(data, query) {
    const term = lower(textValue(query, 'Suchbegriff', true, 200));
    const matches = values => values.some(value => lower(value).includes(term));
    const tenants = (data.tenants || []).filter(tenant => matches([tenant.name, tenant.email, tenant.phone])).map(tenant => {
        const leases = (data.leases || []).filter(lease => lease.tenantIds.includes(tenant.id));
        return { ref: tenantRef(tenant.id), kind: 'tenant', name: tenant.name, email: tenant.email || '', phone: tenant.phone || '',
            context: leases.length ? leases.map(lease => `${propertyName(data, lease.propertyId) || 'Wohnung'} · Mietverhältnis ab ${lease.start}${lease.end ? ` bis ${lease.end}` : ''}`).join('; ')
                : `${propertyName(data, tenant.propertyId) || 'ohne Wohnung'} · Bestandsmieter`,
            linkedRef: tenant.sourcePersonRef || null };
    });
    const applicants = applicantEntries(data).filter(entry => matches([entry.party.name, entry.party.email, entry.party.phone])).map(entry => ({
        ref: entry.ref, kind: 'applicant', name: entry.party.name, email: entry.party.email || '', phone: entry.party.phone || '',
        context: `${propertyName(data, entry.rental.propertyId) || 'Wohnung'} · ${entry.rental.title || 'Vermietung'}${entry.rental.phase === 'Archived' ? ' (archiviert)' : ''} · Bewerbung ${entry.application.status || 'New'}`,
        linkedRef: (data.tenants || []).find(tenant => tenant.sourcePersonRef === entry.ref)?.id ? tenantRef(data.tenants.find(tenant => tenant.sourcePersonRef === entry.ref).id) : null,
    }));
    return [...tenants, ...applicants];
}

// Collects everything that relates to exactly one person. `shared` marks records that also
// contain other people's data; they need a review before an export and are never deleted wholesale.
export function collectPersonData(data, ref, { statements = [] } = {}) {
    const person = resolve(data, ref);
    const records = [];
    const add = record => records.push({ shared: false, thirdParties: [], retention: null, ...record });
    const tenantName = id => (data.tenants || []).find(tenant => tenant.id === id)?.name || 'Vertragspartei';
    if (person.kind === 'tenant') {
        const { tenant } = person;
        add({ id: `tenant:${tenant.id}`, type: 'tenant', label: 'Stammdaten Mieter', data: pick(tenant, ['name', 'email', 'phone', 'status', 'leaseStart', 'leaseEnd', 'propertyName', 'paymentHistory', 'createdAt']) });
        for (const lease of (data.leases || []).filter(item => item.tenantIds.includes(tenant.id))) {
            const others = lease.tenantIds.filter(id => id !== tenant.id);
            add({ id: `lease:${lease.id}`, type: 'lease', label: `Mietverhältnis ${propertyName(data, lease.propertyId)} ab ${lease.start}`,
                data: { start: lease.start, end: lease.end, coldRentCents: lease.coldRentCents, utilitiesCents: lease.utilitiesCents, depositCents: lease.depositCents, included: lease.included,
                    parties: lease.tenantIds.map(id => ({ id, name: tenantName(id), self: id === tenant.id })) },
                shared: others.length > 0, thirdParties: others.map(tenantName),
                retention: 'Vertragsunterlage: Aufbewahrung wegen gesetzlicher Pflichten oder offener Ansprüche prüfen.' });
            const contract = (data.documents || []).find(doc => doc.id === lease.contractDocumentId);
            if (contract) add({ id: `document:${contract.id}`, type: 'document', label: `Mietvertrag: ${contract.name}`, data: pick(contract, ['name', 'category', 'date']),
                file: !!data.documentFiles?.[contract.id], shared: others.length > 0, thirdParties: others.map(tenantName),
                retention: 'Vertragsunterlage: Aufbewahrung wegen gesetzlicher Pflichten oder offener Ansprüche prüfen.' });
        }
        for (const issue of (data.issues || []).filter(item => item.tenantId === tenant.id)) {
            add({ id: `issue:${issue.id}`, type: 'issue', label: `Anliegen: ${issue.title}`, data: pick(issue, ['title', 'description', 'status', 'priority', 'dueDate', 'createdAt']), freeText: true });
            for (const attachment of issue.attachments || []) {
                const doc = (data.documents || []).find(item => item.id === attachment.id);
                if (doc) add({ id: `document:${doc.id}`, type: 'document', label: `Anlage zum Anliegen: ${doc.name}`, data: pick(doc, ['name', 'category', 'date']), file: !!data.documentFiles?.[doc.id],
                    shared: documentUsedElsewhere(data, doc.id, { issueId: issue.id }) });
            }
        }
        for (const cost of (data.costs || []).filter(item => item.tenantIds?.includes(tenant.id))) {
            const others = cost.tenantIds.filter(id => id !== tenant.id);
            add({ id: `cost:${cost.id}`, type: 'cost', label: `Kosten: ${cost.name}`, data: pick(cost, ['name', 'amount', 'dueDate', 'paidDate', 'description']), shared: others.length > 0, thirdParties: others.map(tenantName),
                retention: 'Buchungsbeleg: steuerliche Aufbewahrung prüfen.' });
        }
        for (const statement of statements) {
            for (const unit of statement.units || []) for (const period of unit.periods || []) {
                if (!period.tenantIds?.includes(tenant.id)) continue;
                const others = period.tenantIds.filter(id => id !== tenant.id);
                const row = statement.result?.rows?.find(item => item.periodId === period.id);
                add({ id: `statement:${statement.id}:${period.id}`, type: 'statement', label: `Nebenkostenabrechnung ${statement.start} bis ${statement.end} (${unit.name})`,
                    data: { start: period.start, end: period.end, status: statement.status, ...(row ? { totalCents: row.totalCents, advanceCents: row.advanceCents, balanceCents: row.balanceCents } : {}) },
                    shared: others.length > 0, thirdParties: others.map(tenantName),
                    retention: statement.status === 'final' ? 'Abgeschlossene Abrechnung: Aufbewahrung wegen Abrechnungs- und Steuerpflichten prüfen.' : null, source: 'statement' });
            }
        }
        if (tenant.sourcePersonRef) {
            try { const origin = resolve(data, tenant.sourcePersonRef); records.push(...collectPersonData(data, origin.ref).records.map(record => ({ ...record, origin: 'Bewerbung' }))); }
            catch { /* the originating application was already removed */ }
        }
    } else {
        const { rental, application, party } = person;
        const others = application.parties.filter((_, index) => partyIdOf(application, application.parties[index], index) !== person.partyId);
        add({ id: `party:${person.ref}`, type: 'applicant', label: `Bewerbung: ${rental.title || propertyName(data, rental.propertyId)}`,
            data: { ...pick(party, ['name', 'email', 'phone']), details: party.details || {}, proofs: party.proofs || {}, stage: application.stage || 'viewing', status: application.status, closedAt: application.closedAt || null } });
        add({ id: `application:${application.id}`, type: 'application', label: 'Anfrage und Notizen zur Bewerbung', data: pick(application, ['inquiry', 'notes', 'status']),
            shared: others.length > 0, thirdParties: others.map(other => other.name), freeText: true });
        for (const viewing of (rental.viewings || []).filter(item => item.applicationId === application.id)) {
            add({ id: `viewing:${viewing.id}`, type: 'viewing', label: `Besichtigung ${viewing.date} ${viewing.time}`, data: pick(viewing, ['date', 'time', 'status', 'notes']),
                shared: others.length > 0, thirdParties: others.map(other => other.name), freeText: true });
        }
    }
    // Free text elsewhere may mention the person by name; it is listed for manual review only.
    const name = lower(person.name);
    const mentions = name.length >= 3 ? [
        ...(data.properties || []).filter(item => lower(item.notes).includes(name) || lower(item.occupancyNote).includes(name)).map(item => ({ id: `property:${item.id}`, label: `Notiz Wohnung ${item.name}` })),
        ...(data.rentals || []).filter(item => lower(item.notes).includes(name)).map(item => ({ id: `rental:${item.id}`, label: `Notiz Vermietung ${item.title}` })),
        ...(data.contacts || []).filter(item => lower(item.description).includes(name)).map(item => ({ id: `contact:${item.id}`, label: `Notiz Kontakt ${item.name}` })),
    ] : [];
    return { ref, kind: person.kind, name: person.name, records: dedupe(records), mentions };
}

function pick(source, keys) {
    return Object.fromEntries(keys.filter(key => source[key] !== undefined && source[key] !== '').map(key => [key, structuredClone(source[key])]));
}
function dedupe(records) {
    const seen = new Map();
    for (const record of records) {
        const previous = seen.get(record.id);
        if (!previous) seen.set(record.id, record);
        else seen.set(record.id, { ...previous, shared: previous.shared || record.shared, thirdParties: [...new Set([...previous.thirdParties, ...record.thirdParties])], retention: previous.retention || record.retention });
    }
    return [...seen.values()];
}
function documentUsedElsewhere(data, documentId, { issueId } = {}) {
    return (data.leases || []).some(lease => lease.contractDocumentId === documentId)
        || (data.issues || []).some(issue => issue.id !== issueId && issue.attachments?.some(item => item.id === documentId))
        || (data.costs || []).some(cost => cost.attachments?.some(item => item.id === documentId));
}

// Art. 15 Abs. 1 lit. a-h, Abs. 2 DSGVO. Values come from the landlord's own notice template.
const ACCOMPANYING = [
    ['purposes', 'Verarbeitungszwecke (Art. 15 Abs. 1 lit. a)'],
    ['categories', 'Kategorien personenbezogener Daten (lit. b)'],
    ['recipients', 'Empfänger oder Kategorien von Empfängern (lit. c)'],
    ['retention', 'Geplante Speicherdauer oder Kriterien (lit. d)'],
    ['rights', 'Rechte auf Berichtigung, Löschung, Einschränkung und Widerspruch (lit. e)'],
    ['authority', 'Beschwerderecht bei einer Aufsichtsbehörde (lit. f)'],
    ['source', 'Herkunft der Daten, soweit nicht bei der Person erhoben (lit. g)'],
    ['automation', 'Automatisierte Entscheidungsfindung einschließlich Profiling (lit. h)'],
    ['transfers', 'Garantien bei Übermittlung in Drittländer (Abs. 2)'],
];
const CATEGORY_LABELS = { tenant: 'Stamm- und Kontaktdaten, Zahlungen', lease: 'Vertragsdaten', document: 'Dokumente', issue: 'Anliegen und Schadensmeldungen', cost: 'Kostenzuordnungen', statement: 'Nebenkostenabrechnungen', applicant: 'Bewerbungsdaten', application: 'Anfragen und Notizen', viewing: 'Besichtigungstermine' };

export function accompanyingInformation(notice = {}, collection) {
    const choice = (value, yes, no) => value === 'yes' ? yes : value === 'no' ? no : '';
    return {
        purposes: notice.purposes || '', recipients: notice.recipients || '', retention: notice.retention || '',
        categories: [...new Set(collection.records.map(record => CATEGORY_LABELS[record.type]).filter(Boolean))].join(', '),
        rights: notice.rights || '', authority: notice.authority || '',
        source: collection.records.some(record => record.origin) ? 'Die Daten wurden bei Ihnen selbst im Rahmen Ihrer Bewerbung erhoben.' : 'Die Daten wurden bei Ihnen selbst oder im Rahmen des Mietverhältnisses erhoben.',
        automation: choice(notice.automation, notice.automationDetails || '', 'Es findet keine automatisierte Entscheidungsfindung nach Art. 22 DSGVO statt.'),
        transfers: choice(notice.transfers, notice.transferDetails || '', 'Es findet keine Übermittlung in Drittländer statt.'),
    };
}

// The draft is only ever returned to the landlord; there is no send path.
export function accessDraft(collection, notice, decisions = {}) {
    const blockers = [];
    const records = [];
    for (const record of collection.records) {
        const decision = decisions[record.id];
        if (record.shared && !['include', 'redact', 'exclude'].includes(decision)) { blockers.push(`Daten Dritter prüfen: ${record.label}`); continue; }
        if (decision === 'exclude') { if (!decisions[`${record.id}:reason`]?.trim?.()) blockers.push(`Ausschluss begründen: ${record.label}`); continue; }
        records.push({ id: record.id, label: record.label, data: decision === 'redact' ? redact(record.data, record.thirdParties) : record.data,
            ...(record.file ? { file: decision === 'redact' ? 'Kopie nach Schwärzung manuell beifügen' : 'Kopie beifügen' } : {}) });
    }
    if (collection.mentions.length) for (const mention of collection.mentions) if (!decisions[`mention:${mention.id}`]) blockers.push(`Freitext prüfen: ${mention.label}`);
    const info = accompanyingInformation(notice, collection);
    for (const [key, label] of ACCOMPANYING) if (!info[key]?.trim()) blockers.push(`Begleitinformation fehlt: ${label}`);
    return { status: blockers.length ? 'incomplete' : 'ready-for-review', ref: collection.ref, name: collection.name, blockers, records,
        accompanying: ACCOMPANYING.map(([key, label]) => ({ key, label, text: info[key] || '' })),
        note: 'Entwurf zur Prüfung. Domus versendet keine Auskunft. Bitte Inhalt und Schwärzungen prüfen und selbst übermitteln.' };
}

function redact(value, names) {
    if (Array.isArray(value)) return value.map(item => redact(item, names));
    if (value && typeof value === 'object') {
        if (value.self === false) return { name: REDACTED };
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redact(item, names)]));
    }
    if (typeof value !== 'string') return value;
    return names.filter(name => name && name.length >= 2).reduce((text, name) => text.split(name).join(REDACTED), value);
}

export function accessDraftText(draft) {
    const lines = [`Auskunft nach Art. 15 DSGVO: ${draft.name}`, `Status: ${draft.status === 'ready-for-review' ? 'Entwurf, bereit zur Prüfung' : 'Entwurf, unvollständig'}`, ''];
    if (draft.blockers.length) lines.push('Offen vor Übermittlung:', ...draft.blockers.map(item => `- ${item}`), '');
    lines.push('1. Verarbeitete personenbezogene Daten');
    for (const record of draft.records) lines.push('', `${record.label}`, JSON.stringify(record.data, null, 2), ...(record.file ? [`Datei: ${record.file}`] : []));
    lines.push('', '2. Informationen nach Art. 15 Abs. 1 und 2 DSGVO');
    for (const item of draft.accompanying) lines.push('', item.label, item.text || '(fehlt)');
    lines.push('', draft.note);
    return lines.join('\n');
}

// Erasure plan. Every item names what happens to it; shared items are never removed for
// the other people involved, and kept items need a documented reason.
export function erasurePlan(data, ref, options = {}) {
    const collection = collectPersonData(data, ref, options);
    const items = collection.records.filter(record => !record.origin).map(record => {
        const options = record.shared ? ['unlink', 'retain'] : ['delete', 'retain'];
        if (['lease'].includes(record.type) || (record.type === 'document' && record.shared) || record.type === 'statement') options.splice(0, options.length, 'retain');
        if (record.type === 'tenant' && (data.leases || []).some(lease => lease.tenantIds.includes(parseRef(ref).tenantId))) options.splice(0, options.length, 'retain');
        return { id: record.id, type: record.type, label: record.label, shared: record.shared, file: !!record.file, options,
            // Items with a possible retention duty get no default; the landlord decides.
            proposed: options.length === 1 ? options[0] : record.retention ? null : options[0],
            retentionHint: record.retention, dependencies: dependencies(data, record) };
    });
    const planId = fingerprint(JSON.stringify([items.map(item => [item.id, item.options, item.dependencies]), personFingerprint(data, ref)]));
    return { ref, name: collection.name, planId, items, mentions: collection.mentions, backups: BACKUP_NOTICE };
}

function dependencies(data, record) {
    const [type, id] = [record.type, record.id.split(':').slice(1).join(':')];
    if (type === 'document') return [
        ...(data.leases || []).filter(lease => lease.contractDocumentId === id).map(lease => `Mietverhältnis ab ${lease.start}`),
        ...(data.issues || []).filter(issue => issue.attachments?.some(item => item.id === id)).map(issue => `Anliegen ${issue.title}`),
        ...(data.costs || []).filter(cost => cost.attachments?.some(item => item.id === id)).map(cost => `Kosten ${cost.name}`),
    ];
    if (type === 'tenant') return [
        ...(data.issues || []).filter(issue => issue.tenantId === id).map(issue => `Anliegen ${issue.title}`),
        ...(data.costs || []).filter(cost => cost.tenantIds?.includes(id)).map(cost => `Kosten ${cost.name}`),
    ];
    return [];
}

// Applies landlord decisions to the account snapshot. Returns a summary without personal data.
export function applyErasure(data, ref, planId, decisions, options = {}) {
    const plan = erasurePlan(data, ref, options);
    if (plan.planId !== planId) throw rentalError('Die Daten haben sich seit der Vorschau geändert. Bitte die Löschvorschau neu laden.', 409);
    const chosen = new Map();
    for (const item of plan.items) {
        const decision = decisions?.[item.id];
        const action = decision?.action;
        if (!item.options.includes(action)) throw rentalError(`Bitte eine zulässige Entscheidung treffen: ${item.label}`);
        if (action === 'retain' && (typeof decision.reason !== 'string' || decision.reason.trim().length < 5)) throw rentalError(`Aufbewahrung begründen: ${item.label}`);
        chosen.set(item.id, action);
    }
    const parsed = parseRef(ref);
    const summary = { deleted: [], unlinked: [], retained: [], files: [] };
    const removeDocument = id => {
        data.documents = (data.documents || []).filter(doc => doc.id !== id);
        if (data.documentFiles?.[id]) { summary.files.push(id); delete data.documentFiles[id]; }
    };
    for (const [id, action] of chosen) {
        const [type, ...rest] = id.split(':');
        const key = rest.join(':');
        if (action === 'retain') { summary.retained.push({ id, reason: decisions[id].reason.trim().slice(0, 1000) }); continue; }
        if (type === 'document' && action === 'delete') {
            if (documentUsedElsewhere(data, key, { issueId: (data.issues || []).find(issue => issue.attachments?.some(item => item.id === key) && issue.tenantId === parsed.tenantId)?.id })) throw rentalError('Dokument wird noch anderweitig verwendet.', 409);
            removeDocument(key);
            for (const issue of data.issues || []) issue.attachments = (issue.attachments || []).filter(item => item.id !== key);
        } else if (type === 'issue') {
            if (action === 'delete') data.issues = data.issues.filter(issue => issue.id !== key);
            else { const issue = data.issues.find(item => item.id === key); if (issue) issue.tenantId = null; }
        } else if (type === 'cost') {
            const cost = data.costs.find(item => item.id === key);
            if (action === 'unlink' && cost) cost.tenantIds = cost.tenantIds.filter(tenantId => tenantId !== parsed.tenantId);
            if (action === 'delete') data.costs = data.costs.filter(item => item.id !== key);
        } else if (type === 'tenant') {
            for (const issue of data.issues || []) if (issue.tenantId === key) issue.tenantId = null;
            for (const cost of data.costs || []) if (cost.tenantIds?.includes(key)) cost.tenantIds = cost.tenantIds.filter(tenantId => tenantId !== key);
            data.tenants = data.tenants.filter(tenant => tenant.id !== key);
        } else if (type === 'party' || type === 'application' || type === 'viewing') {
            eraseApplicantPart(data, parsed, type, key, action);
        }
        summary[action === 'delete' ? 'deleted' : 'unlinked'].push(id);
    }
    // A tenant created from this application keeps its own reference; only the back link goes.
    if (parsed.kind === 'applicant') for (const tenant of data.tenants || []) if (tenant.sourcePersonRef === ref && chosen.get(`party:${ref}`) === 'delete') delete tenant.sourcePersonRef;
    return { ...summary, backups: BACKUP_NOTICE };
}

function eraseApplicantPart(data, parsed, type, key, action) {
    const rental = (data.rentals || []).find(item => item.id === parsed.rentalId);
    const application = rental?.applications.find(item => item.id === parsed.applicationId);
    if (!application) return;
    if (type === 'party') {
        const remaining = application.parties.filter((party, index) => partyIdOf(application, party, index) !== parsed.partyId);
        // Persist the remaining legacy ids before indices shift.
        application.parties = application.parties.map((party, index) => ({ ...party, id: partyIdOf(application, party, index) })).filter(party => party.id !== parsed.partyId);
        if (!remaining.length) {
            rental.applications = rental.applications.filter(item => item.id !== application.id);
            rental.viewings = (rental.viewings || []).filter(viewing => viewing.applicationId !== application.id);
            if (rental.selectedApplicationId === application.id) rental.selectedApplicationId = null;
        }
    } else if (type === 'application') {
        if (action === 'delete') { application.inquiry = ''; application.notes = ''; }
    } else if (type === 'viewing' && action === 'delete') {
        rental.viewings = (rental.viewings || []).filter(viewing => viewing.id !== key);
    }
}

// Art. 16 DSGVO for the person's own master data. Signed contract snapshots stay unchanged.
export function rectifyPerson(data, ref, input) {
    const person = resolve(data, ref);
    if (!input || typeof input !== 'object' || Object.keys(input).some(key => !['name', 'email', 'phone'].includes(key))) throw rentalError('Nur Name, E-Mail und Telefon können hier berichtigt werden.');
    const fields = {};
    if (input.name !== undefined) fields.name = textValue(input.name, 'Name', true, 200);
    if (input.email !== undefined) {
        fields.email = textValue(input.email, 'E-Mail', false, 250);
        if (fields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) throw rentalError('Bitte eine gültige E-Mail-Adresse angeben.');
    }
    if (input.phone !== undefined) fields.phone = textValue(input.phone, 'Telefon', false, 100);
    if (person.kind === 'tenant') Object.assign(person.tenant, fields);
    else {
        const { application } = person;
        application.parties = application.parties.map((party, index) => ({ ...party, id: partyIdOf(application, party, index) }));
        Object.assign(application.parties.find(party => party.id === person.partyId), fields);
    }
    const snapshots = person.kind === 'tenant' ? (data.leases || []).filter(lease => lease.tenantIds.includes(person.tenant.id) && lease.partySnapshot).length : 0;
    return { ref, updated: Object.keys(fields), ...(snapshots ? { note: 'Die beim Vertragsabschluss gespeicherte Parteienangabe bleibt als Nachweis unverändert.' } : {}) };
}
