import React, { useEffect, useState } from 'react';
import { useTranslation } from '../i18n';
import { api } from '../utils/api';

export function McpConnections() {
    const { t } = useTranslation();
    const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    useEffect(() => { let active = true;
        api.get('/mcp/connections').then(value => { if (active) setData(value); }).catch(err => { if (active) setError(err.message); });
        return () => { active = false; };
    }, []);
    return <section className="assistant-card">
        <h2>{t('KI-Assistenten über MCP')}</h2>
        <p>{t('Verbinde deinen Assistenten mit dieser Adresse und melde dich mit deinem Domus-Konto an.')}</p>
        {data && <p><code>{data.url}</code></p>}
        <p className="text-muted">{t('Der Assistent kann deine Daten nur lesen; sein KI-Anbieter erhält dabei Zugriff darauf.')}</p>
        {error && <p role="alert">{error}</p>}
        {data && !data.connections.length && <p>{t('Keine Assistenten verbunden.')}</p>}
        {data?.connections.map(connection => <div className="assistant-row" key={connection.id}>
            <span>{connection.name} · {t('Nur Lesen')}</span>
            <button type="button" className="btn-outline" disabled={busy} onClick={async () => {
                setBusy(true); setError('');
                try { await api.delete(`/mcp/connections/${encodeURIComponent(connection.id)}`); setData(await api.get('/mcp/connections')); }
                catch (err) { setError(err.message); }
                finally { setBusy(false); }
            }}>{t('Verbindung trennen')}</button>
        </div>)}
    </section>;
}

export function McpConsent() {
    const { t } = useTranslation();
    const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const [acknowledged, setAcknowledged] = useState(false);
    const query = window.location.search.slice(1);
    useEffect(() => {
        let active = true;
        api.get(`/mcp/consent?oauth_query=${encodeURIComponent(query)}`).then(value => { if (active) setData(value); }).catch(err => { if (active) setError(err.message); });
        return () => { active = false; };
    }, [query]);
    const unverified = data?.trust === 'unverified';
    async function decide(accept) {
        setBusy(true); setError('');
        try {
            const body = { accept, oauth_query: query, ...(accept && unverified ? { acknowledge_unverified: acknowledged, scope: data.scopes.join(' ') } : {}) };
            const response = await fetch('/api/auth/oauth2/consent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const result = await response.json();
            if (!response.ok || !result.redirect || !result.url) throw new Error(t('Die Verbindung konnte nicht freigegeben werden.'));
            window.location.assign(result.url);
        } catch (err) { setError(err.message); setBusy(false); }
    }
    return <main className="cloud-welcome"><section className="cloud-auth">
        <h1>{t('Assistent mit Domus verbinden')}</h1>
        {error && <p role="alert" className="auth-error">{error}</p>}
        {!data && !error && <p role="status">{t('Lädt …')}</p>}
        {data && <>
            {/* The redirect target is the real identity; the client name is self-declared by the client. */}
            <p className="mcp-consent-target">{t('Zugriff erhält: {host}', { host: data.redirectHost })}</p>
            {data.trust === 'trusted' && <p>{t('Bekannter KI-Anbieter. Der Assistent nennt sich „{name}“.', { name: data.name })}</p>}
            {data.trust === 'local' && <p>{t('Lokale App auf diesem Gerät. Der Assistent nennt sich „{name}“.', { name: data.name })}</p>}
            {unverified && <div role="alert" className="auth-error mcp-consent-warning">
                <p><strong>{t('Nicht verifizierter Assistent')}</strong></p>
                <p>{t('Der Name „{name}“ wurde vom Assistenten selbst angegeben und ist nicht geprüft. Deine Daten gehen an {host}.', { name: data.name, host: data.redirectHost })}</p>
                <p>{t('Erlaube den Zugriff nur, wenn du diese Verbindung gerade selbst eingerichtet hast. Hast du diesen Link per E-Mail oder Nachricht bekommen, lehne ab.')}</p>
            </div>}
            <p>{t('Dieser Assistent darf deine Wohnungen, Mietverhältnisse, Mieter, Kosten, Schäden und Dokumente lesen und auswerten. Er darf nichts ändern oder versenden.')}</p>
            <p>{t('Dabei werden auch personenbezogene Mieterdaten und Dokumenteninhalte an den KI-Anbieter des Assistenten übermittelt. Du kannst den Zugriff jederzeit in den Einstellungen widerrufen.')}</p>
            {data.scopes.includes('offline_access') && <p>{t('Die Verbindung bleibt nach deiner Abmeldung bestehen, bis du sie trennst.')}</p>}
            {unverified && <>
                <p>{t('Für nicht verifizierte Assistenten gilt der Zugriff nur kurz und muss danach neu bestätigt werden.')}</p>
                <label className="mcp-consent-ack"><input type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} /> {t('Ich habe diese Verbindung selbst eingerichtet und vertraue {host}.', { host: data.redirectHost })}</label>
            </>}
            <div className="rental-actions"><button className="btn-primary" disabled={busy || (unverified && !acknowledged)} onClick={() => decide(true)}>{t('Lesezugriff erlauben')}</button><button className="btn-outline" disabled={busy} onClick={() => decide(false)}>{t('Ablehnen')}</button></div>
        </>}
    </section></main>;
}
