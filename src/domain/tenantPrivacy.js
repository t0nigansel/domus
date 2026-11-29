// Information for direct collection (Art. 13 DSGVO), edited by the landlord.
export const NOTICE_VERSION = 'MIETER-2026-11-18';
export const noticeFields = [
    ['name', 'Verantwortlicher: Name / Firma'],
    ['address', 'Vollständige Anschrift'],
    ['email', 'Kontakt-E-Mail'],
    ['phone', 'Telefon (optional)'],
    ['representative', 'Vertreter und Kontakt (falls zutreffend)'],
    ['purposes', 'Zwecke und jeweilige Rechtsgrundlagen'],
    ['interests', 'Berechtigte Interessen bei Art. 6 Abs. 1 lit. f'],
    ['recipients', 'Tatsächliche Empfänger / Empfängerkategorien'],
    ['retention', 'Speicherdauer oder konkrete Kriterien'],
    ['authority', 'Zuständige Datenschutzaufsicht und Kontakt / Beschwerdeweg'],
    ['provision', 'Bereitstellungspflichten und Folgen der Nichtbereitstellung'],
    ['rights', 'Betroffenenrechte'],
    ['dpoContact', 'Datenschutzbeauftragter: Kontakt (falls benannt)'],
    ['transferDetails', 'Drittländer: Empfänger, Grundlage, Garantien und Zugang zu einer Kopie'],
    ['automationDetails', 'Automatisierte Entscheidungen: Logik, Tragweite und Auswirkungen'],
    ['additional', 'Weitere Verarbeitungen / spätere Zweckänderungen (falls zutreffend)'],
];
export const noticeChoices = [
    ['dpo', 'Datenschutzbeauftragter', [['unknown', 'Bitte prüfen'], ['no', 'Keiner benannt; Benennungspflicht geprüft'], ['yes', 'Benannt']]],
    ['transfers', 'Übermittlungen in Drittländer', [['unknown', 'Bitte prüfen'], ['no', 'Keine; tatsächliche Empfänger geprüft'], ['yes', 'Ja']]],
    ['automation', 'Automatisierte Entscheidungen einschließlich Profiling', [['unknown', 'Bitte prüfen'], ['no', 'Keine Entscheidungen nach Art. 22 DSGVO'], ['yes', 'Ja']]],
];
export function defaultNotice(sender = {}) {
    return {
        ...Object.fromEntries(noticeFields.map(([key]) => [key, ''])),
        name: sender.name || '', address: sender.address || '', email: sender.email || '', phone: sender.phone || '',
        purposes: 'Anbahnung, Durchführung und Beendigung des Mietvertrags, Kommunikation, Mietzahlungen und Betriebskostenabrechnung: Art. 6 Abs. 1 lit. b DSGVO. Geltendmachung und Abwehr von Ansprüchen: Art. 6 Abs. 1 lit. f DSGVO.',
        interests: 'Geltendmachung und Abwehr von Ansprüchen aus dem Mietverhältnis.',
        provision: 'Für Abschluss und Durchführung des Mietvertrags erforderliche Angaben sind vertraglich notwendig. Ohne sie kann der Vertrag gegebenenfalls nicht abgeschlossen oder durchgeführt werden.',
        rights: 'Unter den gesetzlichen Voraussetzungen bestehen Rechte auf Auskunft, Berichtigung, Löschung, Einschränkung und Datenübertragbarkeit. Gegen eine Verarbeitung auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO besteht aus Gründen Ihrer besonderen Situation ein Widerspruchsrecht. Eine gegebenenfalls erteilte Einwilligung ist jederzeit mit Wirkung für die Zukunft widerrufbar; die Rechtmäßigkeit bis zum Widerruf bleibt unberührt. Sie können sich bei einer Datenschutzaufsichtsbehörde beschweren, insbesondere am Aufenthaltsort, Arbeitsplatz oder Ort des mutmaßlichen Verstoßes. Für die Ausübung Ihrer Rechte wenden Sie sich an den oben genannten Verantwortlichen.',
        dpo: 'unknown', transfers: 'unknown', automation: 'unknown', reviewed: false,
    };
}
export function noticeProblems(value) {
    const required = ['name', 'address', 'email', 'purposes', 'interests', 'recipients', 'retention', 'authority', 'provision', 'rights'];
    const missing = required.filter(key => !value[key]?.trim()).map(key => noticeFields.find(([field]) => field === key)[1]);
    if (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) missing.push('Gültige Kontakt-E-Mail');
    for (const [key, label] of noticeChoices) if (!['yes', 'no'].includes(value[key])) missing.push(`${label}: Auswahl fehlt`);
    for (const [choice, field] of [['dpo', 'dpoContact'], ['transfers', 'transferDetails'], ['automation', 'automationDetails']]) {
        if (value[choice] === 'yes' && !value[field]?.trim()) missing.push(noticeFields.find(([key]) => key === field)[1]);
    }
    if (!value.reviewed) missing.push('Vorschläge auf die tatsächliche Verarbeitung anpassen und Vollständigkeit bestätigen');
    return missing;
}
export function validateNotice(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => ![...noticeFields.map(([key]) => key), ...noticeChoices.map(([key]) => key), 'reviewed'].includes(key))) throw new Error('Ungültige Mietervorlage.');
    const result = {};
    for (const [key] of noticeFields) {
        if (input[key] != null && (typeof input[key] !== 'string' || input[key].length > 12000)) throw new Error(`${key}: Text ist ungültig oder zu lang.`);
        result[key] = (input[key] || '').trim();
    }
    for (const [key] of noticeChoices) {
        if (!['unknown', 'yes', 'no'].includes(input[key])) throw new Error(`${key}: Bitte eine gültige Auswahl treffen.`);
        result[key] = input[key];
    }
    if (typeof input.reviewed !== 'boolean') throw new Error('Bitte die Prüfung bestätigen oder offen lassen.');
    result.reviewed = input.reviewed;
    return result;
}
