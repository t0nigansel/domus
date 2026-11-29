import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCloudAuth } from '../context/CloudAuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { AssistantField as Field, AssistantCheck as Check } from './AssistantCommon';
import { api, API_BASE_URL, sessionFetch } from '../utils/api';
import { noticeChoices, noticeFields, noticeProblems } from '../domain/tenantPrivacy';
import './PrivacySettings.css';

export function PrivacyGate({ children }) {
    const auth = useCloudAuth();
    const state = usePrivacy();
    const location = useLocation();
    if (!auth) return children;
    if (!state?.data) return <section className="assistant-card"><p role="status">Datenschutzstatus wird geladen …</p>{state?.error && <><p role="alert">{state.error}</p><button className="btn-outline" onClick={() => state.run(state.refresh)}>Erneut versuchen</button></>}</section>;
    if (state.data.required && location.pathname !== '/settings') return <div className="page-container assistant-page"><h1>Vor der Erfassung von Mieterdaten</h1><p>Bitte lies und schließe zuerst den AVV ab. Bestehende Daten bleiben erhalten.</p><PrivacySettings contractOnly /></div>;
    return <>{!state.data.acceptances.length && !state.data.current.canAccept && <p className="assistant-notice privacy-banner">Der AVV liegt als Entwurf vor und kann noch nicht abgeschlossen werden. <Link to="/settings#privacy">Datenschutz und Vertragsentwurf ansehen</Link></p>}{children}</>;
}

export default function PrivacySettings({ contractOnly = false }) {
    const state = usePrivacy();
    if (!state) return null;
    if (!state.data) return <section id="privacy" className="assistant-card"><h2>Datenschutz</h2><p role="status">Lädt …</p></section>;
    return <section id="privacy" className="assistant-card privacy-settings">
        <h2>Datenschutz</h2>
        <p>Die öffentliche <a href="/datenschutz.html">Datenschutzerklärung von Domus</a>, dein AVV mit Domus und deine Datenschutzhinweise für Mieter sind eigenständige Dokumente.</p>
        {state.error && <p role="alert" className="assistant-error">{state.error}</p>}
        <Contract key={state.data.current.version} state={state} />
        {!contractOnly && <TenantNotice state={state} />}
    </section>;
}
function Contract({ state }) {
    const { current, acceptances, canSign } = state.data;
    const [controller, setController] = useState(state.data.controller);
    const [confirmed, setConfirmed] = useState(false);
    const inFlight = useRef(false);
    const acceptedCurrent = acceptances.some(item => item.version === current.version);
    return <section>
        <h3>Auftragsverarbeitungsvertrag mit Domus</h3>
        <p role="status">{acceptances.length ? 'AVV abgeschlossen.' : current.canAccept ? 'AVV noch nicht abgeschlossen.' : 'Entwurf – nicht zum Abschluss freigegeben. Die Datensperre ist nicht aktiviert.'}</p>
        <p>Fassung: {current.version}</p>
        <details><summary>Vollständigen AVV einschließlich Anlagen lesen</summary><div className="privacy-contract">{current.text}</div></details>
        <div className="assistant-actions"><a className="btn-outline" href={`${API_BASE_URL}/privacy/avv`}>AVV als Text herunterladen</a><a className="btn-outline" href={`${API_BASE_URL}/privacy/avv?format=pdf`}>AVV als PDF herunterladen</a></div>
        {!current.canAccept && <p>Der Betreiber muss Vertragsanlagen und Betriebsnachweise vervollständigen und die Fassung ausdrücklich freigeben. Die Anzeige dieses Entwurfs ist kein Vertragsabschluss.</p>}
        {acceptances.map(item => <div key={item.version} className="assistant-notice"><p>Abgeschlossen am {new Date(item.accepted_at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })} · {item.version}<br />Durch Benutzer {item.user_id} für {item.controller.name}</p><a href={`${API_BASE_URL}/privacy/contracts/${encodeURIComponent(item.version)}`}>Akzeptierte Fassung und Abschlussnachweis (Text)</a>{' · '}<a href={`${API_BASE_URL}/privacy/contracts/${encodeURIComponent(item.version)}?format=pdf`}>PDF</a></div>)}
        {current.canAccept && !acceptedCurrent && (canSign ? <form onSubmit={event => {
            event.preventDefault();
            if (inFlight.current) return;
            inFlight.current = true;
            state.run(async () => {
                await api.post('/privacy/accept', { version: current.version, sha256: current.sha256, controller, confirmed });
                await state.refresh();
            }).finally(() => { inFlight.current = false; });
        }}>
            <h4>Auftraggeber / Vermieter</h4>
            <div className="assistant-grid">{[['name', 'Name / Firma'], ['address', 'Vollständige Anschrift'], ['email', 'Kontakt-E-Mail'], ['representative', 'Vertretungsberechtigte Person (falls zutreffend)']].map(([key, label]) => <Field key={key} label={label} value={controller[key]} required={key !== 'representative'} type={key === 'email' ? 'email' : 'text'} multiline={key === 'address'} maxLength={2000} onChange={value => setController({ ...controller, [key]: value })} />)}</div>
            <Check value={confirmed} onChange={setConfirmed} required>Ich schließe den angezeigten AVV einschließlich Anlagen verbindlich für dieses Vermieterkonto ab und bin hierzu berechtigt.</Check>
            <button className="btn-primary" disabled={state.busy || !confirmed}>AVV verbindlich abschließen</button>
        </form> : <p>Den AVV kann nur die Kontoinhaberin oder der Kontoinhaber abschließen.</p>)}
    </section>;
}
function TenantNotice({ state }) {
    const [value, setValue] = useState(state.data.template);
    const [message, setMessage] = useState('');
    const inFlight = useRef(false);
    const problems = noticeProblems(value);
    const change = (key, next) => { setMessage(''); setValue({ ...value, [key]: next, reviewed: false }); };
    const save = async () => { await api.put('/privacy/template', value); setMessage('Mietervorlage gespeichert.'); };
    const exportPdf = () => {
        if (inFlight.current) return;
        inFlight.current = true;
        state.run(async () => {
            await save();
            const response = await sessionFetch(`${API_BASE_URL}/privacy/template/pdf`);
            if (!response.ok) throw new Error((await response.json()).error || 'PDF konnte nicht erstellt werden.');
            const url = URL.createObjectURL(await response.blob());
            const link = document.createElement('a');
            link.href = url; link.download = 'datenschutzhinweise-mieter.pdf'; link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }).finally(() => { inFlight.current = false; });
    };
    return <section className="privacy-template">
        <h3>Datenschutzhinweise für meine Mieter</h3>
        <p>Bearbeitbare Vorlage für die Direkterhebung. Prüfe und ersetze die Vorschläge anhand deiner tatsächlichen Verarbeitung. Angaben zu Dienstleistern, Drittländern und Fristen werden nicht automatisch als zutreffend angenommen. Bei Daten aus anderen Quellen sind zusätzliche Hinweise nach Art. 14 DSGVO zu prüfen.</p>
        <p>Ergänze insbesondere gesetzliche Pflichten mit der jeweiligen Grundlage (Art. 6 Abs. 1 lit. c DSGVO), freiwillige Angaben, Einwilligungszwecke und weitere Interessen, soweit sie bei dir zutreffen. Benenne bei Drittlandübermittlungen auch den Zugang zu den Garantien. Informiere vor einer späteren Zweckänderung erneut.</p>
        <p>Du kannst das PDF selbst aushändigen. Es erfolgt kein automatischer Versand.</p>
        <form onSubmit={event => { event.preventDefault(); state.run(save); }}>
            <div className="assistant-grid">{noticeFields.map(([key, label]) => <Field key={key} label={label} value={value[key]} multiline={!['name', 'email', 'phone'].includes(key)} maxLength={12000} onChange={next => change(key, next)} />)}</div>
            <div className="assistant-grid">{noticeChoices.map(([key, label, options]) => <label key={key} className="assistant-field">{label}<select value={value[key]} onChange={event => change(key, event.target.value)}>{options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select></label>)}</div>
            <Check value={value.reviewed} onChange={reviewed => setValue({ ...value, reviewed })}>Ich habe die Vorschläge angepasst und die Angaben auf Vollständigkeit und Übereinstimmung mit meiner tatsächlichen Verarbeitung geprüft.</Check>
            {problems.length > 0 && <div className="assistant-notice"><h4>Vor dem PDF-Export fehlen noch:</h4><ul>{problems.map(problem => <li key={problem}>{problem}</li>)}</ul></div>}
            {message && <p role="status">{message}</p>}
            <div className="form-actions"><button className="btn-outline" disabled={state.busy}>Vorlage speichern</button><button type="button" className="btn-primary" disabled={state.busy || problems.length > 0} onClick={exportPdf}>Als PDF herunterladen</button></div>
        </form>
    </section>;
}
