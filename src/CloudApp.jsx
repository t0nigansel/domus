import { useTranslation } from './i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import App from './App';
import { CloudAuthContext } from './context/CloudAuthContext';
import { advanceApiSession, setApiSessionIdentity } from './utils/api';
import DomusLogo from './components/DomusLogo';
import { McpConsent } from './pages/McpAccess';
import LandingPage from './pages/LandingPage';
import TurnstileWidget from './components/TurnstileWidget';
import './CloudApp.css';

const authErrors = {
    INVALID_EMAIL_OR_PASSWORD: 'E-Mail-Adresse oder Passwort stimmen nicht.',
    EMAIL_NOT_VERIFIED: 'Bitte bestätige zuerst deine E-Mail-Adresse. Du kannst den Link unten erneut anfordern.',
    INVALID_TOKEN: 'Dieser Link ist ungültig oder abgelaufen. Bitte fordere einen neuen an.',
    TOKEN_EXPIRED: 'Dieser Link ist abgelaufen. Bitte fordere einen neuen an.',
    PASSWORD_TOO_SHORT: 'Bitte verwende mindestens 12 Zeichen für dein Passwort.',
    TURNSTILE_FAILED: 'Die Sicherheitsprüfung ist fehlgeschlagen. Bitte versuche es erneut.',
};

async function authRequest(path, input, headers = {}) {
    const response = await fetch(`/api/auth/${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(input),
    });
    const result = await response.json();
    if (!response.ok) {
        const message = response.status === 429 ? 'Zu viele Versuche. Bitte versuche es später erneut.'
            : authErrors[result.code] || (response.status === 403 ? 'Die Registrierung ist derzeit nur für freigeschaltete E-Mail-Adressen möglich.' : 'Die Anfrage konnte gerade nicht verarbeitet werden. Bitte versuche es erneut.');
        throw new Error(message);
    }
    return result;
}

export default function CloudApp() {
    const { t } = useTranslation();
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [ready, setReady] = useState(false);
    const [turnstileSiteKey, setTurnstileSiteKey] = useState(null);
    const [error, setError] = useState('');
    const [signingOut, setSigningOut] = useState(false);
    const generation = useRef(0);
    const loadSession = useCallback(async () => {
        const version = generation.current;
        const response = await fetch('/api/session', { cache: 'no-store' });
        if (version !== generation.current) return;
        if (response.status === 401) { advanceApiSession(); setSession(null); return; }
        if (!response.ok) throw new Error('Dein Zugang konnte gerade nicht geladen werden. Bitte versuche es erneut.');
        const result = await response.json();
        if (version === generation.current) {
            setApiSessionIdentity(result.user.id, result.account.id);
            setSession(result);
        }
    }, []);

    useEffect(() => {
        let active = true;
        async function start() {
            try {
                const response = await fetch('/api/access', { cache: 'no-store' });
                if (!response.ok) throw new Error('Domus ist gerade nicht erreichbar.');
                const access = await response.json();
                if (!active) return;
                setReady(access.ready);
                setTurnstileSiteKey(access.turnstileSiteKey || null);
                if (access.ready) await loadSession();
            } catch (err) { if (active) setError(err.message); }
            finally { if (active) setLoading(false); }
        }
        start();
        return () => { active = false; };
    }, [loadSession]);

    useEffect(() => {
        if (!session) return;
        const expired = () => { generation.current++; advanceApiSession(); setSession(null); };
        const refresh = () => loadSession().catch(err => setError(err.message));
        window.addEventListener('domus:unauthorized', expired);
        window.addEventListener('focus', refresh);
        const timer = window.setInterval(refresh, 60000);
        return () => {
            window.removeEventListener('domus:unauthorized', expired);
            window.removeEventListener('focus', refresh);
            window.clearInterval(timer);
        };
    }, [session, loadSession]);

    async function signOut() {
        setSigningOut(true); setError('');
        try {
            await authRequest('sign-out', {});
            generation.current++;
            advanceApiSession();
            setSession(null);
        } catch (err) { setError(err.message); }
        finally { setSigningOut(false); }
    }

    if (loading) return <main className="cloud-welcome"><p role="status">{t("Domus wird geladen …")}</p></main>;
    if (session) return <CloudAuthContext.Provider value={{ ...session, signOut, signingOut, error }}>
        {window.location.pathname === '/mcp/consent' ? <McpConsent /> : <App key={`${session.user.id}:${session.account.id}`} />}
    </CloudAuthContext.Provider>;
    const query = new URLSearchParams(window.location.search);
    if (ready && window.location.pathname === '/' && !['auth', 'verified', 'error'].some(key => query.has(key))) return <LandingPage />;
    return <main className="cloud-welcome">
        <section className="cloud-auth" aria-label={t("Domus-Zugang")}>
            <DomusLogo size={48} className="cloud-logo" />
            <p className="cloud-brand">DOMUS</p>
            {ready ? <AuthForm turnstileSiteKey={turnstileSiteKey} onLogin={async () => { generation.current++; advanceApiSession(); await loadSession(); }} /> : <>
                <h1>{t("Deine Immobilien.")}<br />{t("Alles an einem Ort.")}</h1>
                <p>{t("Der Zugang wird vorbereitet.")}</p>
            </>}
            {error && <p className="auth-error" role="alert">{t(error)}</p>}
            {!ready && error && <button className="btn-outline" onClick={() => window.location.reload()}>{t("Erneut versuchen")}</button>}
            {window.location.pathname !== '/mcp/consent' && <a className="auth-home" href="/">{t('Zur Startseite')}</a>}
        </section>
    </main>;
}

function AuthForm({ onLogin, turnstileSiteKey }) {
    const { t } = useTranslation();
    const query = new URLSearchParams(window.location.search);
    const [mode, setMode] = useState(['reset', 'register', 'forgot'].includes(query.get('auth')) ? query.get('auth') : 'login');
    // Keep the reset token in memory only: left in the URL it stays in history and can leak via screenshots or shared links.
    const [resetToken] = useState(() => query.get('token'));
    useEffect(() => {
        const current = new URL(window.location.href);
        if (!current.searchParams.has('token')) return;
        current.searchParams.delete('token');
        window.history.replaceState(null, '', `${current.pathname}${current.search}${current.hash}`);
    }, []);
    const [email, setEmail] = useState('');
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(query.has('error') ? 'Dieser Link ist ungültig oder abgelaufen. Bitte fordere einen neuen an.' : '');
    const [turnstileToken, setTurnstileToken] = useState('');
    const [turnstileRound, setTurnstileRound] = useState(0);
    const needsTurnstile = mode === 'register' && Boolean(turnstileSiteKey);
    const [message, setMessage] = useState(query.get('verified') === '1' ? 'Deine E-Mail-Adresse ist bestätigt. Du kannst dich jetzt anmelden.' : '');
    const titles = { login: 'Bei Domus anmelden', register: 'Zugang erstellen', forgot: 'Passwort zurücksetzen', reset: 'Neues Passwort setzen' };

    function changeMode(next) {
        setMode(next); setError(''); setMessage(''); setPassword('');
        if (window.location.pathname !== '/mcp/consent') window.history.replaceState(null, '', `${window.location.pathname}?auth=${next}`);
    }

    async function perform(action) {
        setBusy(true); setError(''); setMessage('');
        try { await action(); }
        catch (err) { setError(err.message); }
        finally { setBusy(false); }
    }

    function submit(event) {
        event.preventDefault();
        return perform(async () => {
            if (mode === 'login') {
                const result = await authRequest('sign-in/email', { email, password, ...(window.location.pathname === '/mcp/consent' ? { oauth_query: window.location.search.slice(1) } : {}) });
                if (result.redirect && result.url) { window.location.assign(result.url); return; }
                await onLogin();
            } else if (mode === 'register') {
                if (needsTurnstile && !turnstileToken) throw new Error('Bitte bestätige die Sicherheitsprüfung.');
                // Tokens are single-use: render a fresh challenge after every attempt.
                try { await authRequest('sign-up/email', { email, password, name, callbackURL: `${window.location.origin}/?verified=1` }, needsTurnstile ? { 'X-Turnstile-Token': turnstileToken } : {}); }
                finally { if (needsTurnstile) setTurnstileRound(round => round + 1); }
                setMessage('Bitte prüfe dein Postfach und den Spamordner. Bestätige deine E-Mail-Adresse über den Link und melde dich anschließend an.');
                setPassword('');
            } else if (mode === 'forgot') {
                await authRequest('request-password-reset', { email, redirectTo: `${window.location.origin}/?auth=reset` });
                setMessage('Wenn ein Zugang zu dieser Adresse besteht, erhältst du einen Link zum Zurücksetzen. Bitte prüfe auch den Spamordner.');
            } else {
                const token = resetToken;
                if (!token) throw new Error('Der Reset-Link ist unvollständig. Bitte fordere einen neuen Link an.');
                await authRequest('reset-password', { token, newPassword: password });
                changeMode('login');
                setMessage('Dein Passwort wurde geändert. Bitte melde dich mit dem neuen Passwort an.');
            }
        });
    }

    return <>
        <h1>{t(titles[mode])}</h1>
        {mode === 'register' && <p>{t("Erstelle deinen Zugang. Dein eigenes Verwaltungskonto startet leer.")}</p>}
        <form onSubmit={submit} className="auth-form" aria-busy={busy}>
            {mode === 'register' && <label>{t("Name")}<input autoComplete="name" maxLength={200} value={name} onChange={event => setName(event.target.value)} required disabled={busy} /></label>}
            {mode !== 'reset' && <label>{t("E-Mail-Adresse")}<input type="email" autoComplete="username" maxLength={250} value={email} onChange={event => setEmail(event.target.value)} required disabled={busy} /></label>}
            {mode !== 'forgot' && <label>{t("Passwort")}<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? undefined : 12} maxLength={128} value={password} onChange={event => setPassword(event.target.value)} required disabled={busy} />{mode !== 'login' && <small>{t("Mindestens 12 Zeichen")}</small>}</label>}
            {needsTurnstile && <TurnstileWidget siteKey={turnstileSiteKey} resetKey={turnstileRound} onToken={setTurnstileToken} onError={setError} />}
            {error && <p role="alert" className="auth-error">{t(error)}</p>}
            {message && <p role="status" className="auth-message">{t(message)}</p>}
            <button type="submit" className="btn-primary" disabled={busy || (needsTurnstile && !turnstileToken)}>{busy ? t("Bitte warten …") : { login: t("Anmelden"), register: t("Registrieren"), forgot: t("Link anfordern"), reset: t("Passwort speichern") }[mode]}</button>
        </form>
        <div className="auth-links" aria-busy={busy}>
            {mode === 'login' ? <>
                <button onClick={() => changeMode('register')} disabled={busy}>{t("Registrieren")}</button>
                <button onClick={() => changeMode('forgot')} disabled={busy}>{t("Passwort vergessen?")}</button>
            </> : <button onClick={() => changeMode('login')} disabled={busy}>{t("Zur Anmeldung")}</button>}
            {['login', 'register'].includes(mode) && <button disabled={busy || !email} onClick={() => perform(async () => {
                await authRequest('send-verification-email', { email, callbackURL: `${window.location.origin}/?verified=1` });
                setMessage('Falls deine Adresse noch nicht bestätigt ist, erhältst du einen neuen Bestätigungslink.');
            })}>{t("E-Mail zur Bestätigung erneut senden")}</button>}
            {mode === 'reset' && <button disabled={busy} onClick={() => changeMode('forgot')}>{t("Link anfordern")}</button>}
        </div>
    </>;
}
