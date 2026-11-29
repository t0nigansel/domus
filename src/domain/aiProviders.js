// Data flows to external AI providers, shown before activation. Bump the version whenever a
// flow changes; existing connections must then be confirmed again before they are used.
export const AI_DISCLOSURE_VERSION = '2026-11-18';

const PROVIDER_NAMES = { openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google' };

// Points that require a decision by the operator or legal review before production.
export const OPEN_REVIEW_POINTS = [
    'Rolle des KI-Anbieters je Verbindung (eigener Vertrag des Vermieters, Auftragsverarbeitung oder eigene Verantwortlichkeit) ist nicht abschließend geklärt.',
    'Speicherort und Speicherdauer beim Anbieter hängen vom Vertrag und den API-Einstellungen des Vermieters ab und sind von Domus nicht überprüfbar.',
    'Ob der Anbieter Eingaben zu eigenen Zwecken (z. B. Training, Missbrauchsüberwachung) weiterverwendet, ist je Anbieter und Vertragsart zu prüfen.',
    'Übermittlungen in Drittländer (insbesondere USA) und die jeweilige Grundlage (Angemessenheitsbeschluss, Standardvertragsklauseln) sind je Anbieter zu prüfen.',
    'Für MCP-Assistenten bestimmt der verbundene Client den Empfänger; Domus kennt nur den Namen und das Weiterleitungsziel der Verbindung.',
];

export function aiDisclosures() {
    return {
        version: AI_DISCLOSURE_VERSION,
        flows: {
            analysis: {
                title: 'Belegauswertung in der Nebenkostenabrechnung',
                initiator: 'Der angemeldete Vermieter startet die Auswertung für einen Abrechnungslauf und bestätigt sie jeweils einzeln.',
                credentials: 'Eigener API-Schlüssel des Vermieters. Domus speichert ihn verschlüsselt und nutzt ihn nur für vom Vermieter gestartete Aufträge.',
                data: 'Inhalt der Belege dieses Abrechnungslaufs, die nicht ausgeschlossen sind (Text und Seitenbilder). Belege können Namen, Anschriften und Verbrauchswerte enthalten. Keine anderen Kontodaten.',
                recipient: provider => `${PROVIDER_NAMES[provider] || 'Gewählter Anbieter'}, direkt vom Domus-Server über die API des Anbieters.`,
                scope: 'Technisch beschränkt auf die nicht ausgeschlossenen Belege des gewählten Abrechnungslaufs, höchstens 100 Belege je Auftrag.',
            },
            expose: {
                title: 'Exposé-Erstellung',
                initiator: 'Der angemeldete Vermieter startet die Erstellung für ein Exposé.',
                credentials: 'Eigener API-Schlüssel des Vermieters.',
                data: 'Wohnungsangaben und ausgewählte Objektbilder dieses Exposés sowie eine Websuche zur Lage. Keine Mieter- oder Bewerberdaten.',
                recipient: provider => `${PROVIDER_NAMES[provider] || 'Gewählter Anbieter'}, direkt vom Domus-Server.`,
                scope: 'Technisch beschränkt auf die im Exposé ausgewählten Angaben und Bilder.',
            },
            test: {
                title: 'Verbindungsprüfung',
                initiator: 'Der Vermieter prüft eine gespeicherte Verbindung.',
                credentials: 'Eigener API-Schlüssel des Vermieters.',
                data: 'Ein leeres Test-PDF und eine allgemeine Suchanfrage. Keine Kontodaten.',
                recipient: provider => `${PROVIDER_NAMES[provider] || 'Gewählter Anbieter'}.`,
                scope: 'Keine personenbezogenen Daten.',
            },
            mcp: {
                title: 'Verbundener KI-Assistent (MCP)',
                initiator: 'Der Vermieter verbindet einen Assistenten selbst und erteilt die Freigabe über die Domus-Anmeldung (OAuth).',
                credentials: 'Kein API-Schlüssel. Kurzlebige Zugriffstoken (15 Minuten), bei bestätigten Clients zusätzlich ein Erneuerungstoken.',
                data: 'Lesezugriff auf Wohnungen, Mietverhältnisse, Mieter mit Kontaktangaben, Kosten, Schadensmeldungen, Dokumentlisten und Dokumenttext. Keine Bewerberdaten, keine Schreibzugriffe.',
                recipient: () => 'Der Anbieter des verbundenen Assistenten, wenn der Assistent ein Werkzeug aufruft. Welcher Anbieter das ist, bestimmt der Client.',
                scope: 'Technisch beschränkt auf die freigegebenen Lesewerkzeuge und die Berechtigung domus:read.',
            },
        },
        revocation: 'Eine Verbindung kann jederzeit entzogen werden. Danach scheitert der nächste Zugriff mit der bisherigen Freigabe. Bereits übertragene Daten liegen beim Anbieter; Domus kann sie dort nicht löschen.',
        openPoints: OPEN_REVIEW_POINTS,
    };
}

export function disclosureFor(flow, provider) {
    const disclosure = aiDisclosures();
    const item = disclosure.flows[flow];
    return { version: disclosure.version, ...item, recipient: item.recipient(provider), revocation: disclosure.revocation, openPoints: disclosure.openPoints };
}

export function disclosureView(provider) {
    const disclosure = aiDisclosures();
    return { version: disclosure.version, revocation: disclosure.revocation, openPoints: disclosure.openPoints,
        flows: Object.fromEntries(Object.entries(disclosure.flows).map(([key, item]) => [key, { ...item, recipient: item.recipient(provider) }])) };
}

export const REVOCATION_NOTICE = 'Verbindung entzogen. Bereits übertragene Daten liegen beim Anbieter und werden dadurch nicht gelöscht.';
