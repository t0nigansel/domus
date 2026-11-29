import { escapeHtml, pdfHtml } from './assistant-documents.js';
import { NOTICE_VERSION, noticeFields } from '../../src/domain/tenantPrivacy.js';

export function contractHtml(snapshot) {
    // Render the complete frozen text, including annexes; never interpolate HTML from it.
    return pdfHtml({ title: 'Domus – Auftragsverarbeitungsvertrag', sender: {}, content: `<p>${escapeHtml(snapshot)}</p>` });
}
export function tenantNoticeHtml(value) {
    const visibleFields = noticeFields.filter(([key]) => !['dpoContact', 'transferDetails', 'automationDetails'].includes(key));
    const sections = visibleFields.slice(5).filter(([key]) => value[key]?.trim());
    const conditional = [
        ['Datenschutzbeauftragter', value.dpo === 'yes' ? value.dpoContact : 'Es ist kein Datenschutzbeauftragter benannt.'],
        ['Drittlandübermittlungen', value.transfers === 'yes' ? value.transferDetails : 'Es finden keine Übermittlungen in Drittländer statt.'],
        ['Automatisierte Entscheidungen einschließlich Profiling', value.automation === 'yes' ? value.automationDetails : 'Es finden keine automatisierten Entscheidungen nach Art. 22 DSGVO statt.'],
    ];
    return pdfHtml({
        title: 'Datenschutzhinweise für meine Mieter', sender: value,
        content: `<p>Informationen bei der Direkterhebung nach Art. 13 DSGVO. Vorlagenstand: ${NOTICE_VERSION}</p><h2>Verantwortlicher und Kontakt</h2><p>${escapeHtml([value.name, value.address, value.email, value.phone, value.representative].filter(Boolean).join('\n'))}</p>`
            + [...sections.map(([key, label]) => [label, value[key]]), ...conditional].map(([label, text]) => `<h2>${escapeHtml(label)}</h2><p>${escapeHtml(text)}</p>`).join(''),
    });
}
