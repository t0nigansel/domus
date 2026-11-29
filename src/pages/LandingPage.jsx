import { ArrowRight, Building2, FileText, Coins, Check } from 'lucide-react';
import { useTranslation } from '../i18n';
import DomusLogo from '../components/DomusLogo';
import './LandingPage.css';

export default function LandingPage() {
    const { t } = useTranslation();
    return <main className="landing-page">
        <title>Domus · Immobilienverwaltung für private Vermieter</title>
        <meta name="description" content="Wohnungen, Mietverhältnisse, Dokumente und Kosten an einem Ort verwalten. Domus für private Vermieter kennenlernen und einen eigenen Zugang erstellen." />
        <header className="landing-nav">
            <a className="landing-brand" href="/" aria-label="Domus"><DomusLogo size={32} />Domus</a>
            <a className="btn-outline" href="/?auth=login">{t('Anmelden')}</a>
        </header>
        <section className="landing-hero">
            <div className="landing-intro">
                <p className="landing-eyebrow">{t('Für private Vermieter')}</p>
                <h1>{t('Deine Immobilien.')}<br /><span>{t('Alles an einem Ort.')}</span></h1>
                <p className="landing-lead">{t('Wohnungen, Mietverhältnisse, Unterlagen und Kosten zusammen verwalten. Damit du findest, was du gerade brauchst.')}</p>
                <div className="landing-actions">
                    <a className="btn-primary" href="/?auth=register">{t('Registrieren')}<ArrowRight size={18} aria-hidden="true" /></a>
                    <a className="landing-text-link" href="#so-funktionierts">{t('So funktioniert’s')}</a>
                </div>
                <p className="landing-note">{t('Frühe Version · Dein Konto startet leer. Du entscheidest, welche Daten du erfasst.')}</p>
            </div>
            <div className="landing-preview" aria-label={t('Beispielansicht mit fiktiven Daten')}>
                <div className="landing-preview-top"><span>DOMUS</span><span>{t('Beispieldaten')}</span></div>
                <h2>{t('Alles gehört zusammen.')}</h2>
                <div className="landing-demo-house"><Building2 size={24} aria-hidden="true" /><div><strong>{t('Haus am Park')}</strong><span>{t('2 Wohnungen · Ein gemeinsamer Überblick')}</span></div></div>
                <div className="landing-demo-unit"><span>{t('Erdgeschoss')}</span><span className="landing-demo-status">{t('Vermietet')}</span></div>
                <div className="landing-demo-unit"><span>{t('Obergeschoss')}</span><span className="landing-demo-status">{t('Frei')}</span></div>
                <div className="landing-demo-file"><FileText size={20} aria-hidden="true" /><div><strong>{t('Mietvertrag.pdf')}</strong><span>{t('Direkt bei der passenden Wohnung')}</span></div><Check size={18} aria-hidden="true" /></div>
                <div className="landing-demo-file"><Coins size={20} aria-hidden="true" /><div><strong>{t('Gebäudeversicherung')}</strong><span>{t('Als Kosten für das ganze Haus')}</span></div></div>
                <p>{t('Illustration der Verwaltung mit fiktiven Beispieldaten.')}</p>
            </div>
        </section>
        <section className="landing-benefits" aria-label={t('Das kannst du mit Domus verwalten')}>
            {[
                [Building2, 'Dein Bestand', 'Häuser, Wohnungen und Mietverhältnisse im Zusammenhang sehen.'],
                [FileText, 'Deine Unterlagen', 'Verträge, Rechnungen und Fotos am passenden Objekt ablegen.'],
                [Coins, 'Deine Kosten', 'Einmalige und regelmäßige Kosten für Haus oder Wohnung erfassen.'],
            ].map(([icon, title, description]) => {
                const Icon = icon;
                return <article key={title}><Icon size={22} aria-hidden="true" /><h2>{t(title)}</h2><p>{t(description)}</p></article>;
            })}
        </section>
        <section className="landing-start" id="so-funktionierts">
            <div><p className="landing-eyebrow">{t('Einfach anfangen')}</p><h2>{t('Vom leeren Konto zur ersten Wohnung.')}</h2><p>{t('Erfasse zuerst eine Wohnung. Ergänze danach ein Mietverhältnis oder lade deine Unterlagen hoch. Ein Haus kannst du bei Bedarf hinzufügen.')}</p></div>
            <ol>{['Zugang erstellen und E-Mail bestätigen', 'Die erste Wohnung anlegen', 'Unterlagen und Mietdaten ergänzen'].map(step => <li key={step}>{t(step)}</li>)}</ol>
        </section>
        <section className="landing-disclosure"><h2>{t('Du behältst den Überblick.')}</h2><p>{t('Verwaltungsdaten und Dateien lassen sich in den Einstellungen exportieren. Dort kannst du auch dein Konto löschen. KI-Funktionen sind optional und verwenden derzeit deinen eigenen API-Schlüssel; beim Anbieter können Kosten entstehen.')}</p><a href="/datenschutz.html">{t('Mehr zum Datenschutz')}</a></section>
    </main>;
}
