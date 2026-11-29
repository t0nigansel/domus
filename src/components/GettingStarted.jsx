import { Link } from 'react-router-dom';
import { Building2, FileText, KeyRound, Check } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useTranslation } from '../i18n';
import './GettingStarted.css';

export default function GettingStarted() {
    const { t } = useTranslation();
    const { properties, documents = [] } = useData();
    if (properties.length && documents.length) return null;
    const property = properties[0];
    return <section className="getting-started" aria-labelledby="getting-started-title">
        <div className="getting-started-heading"><p className="getting-started-eyebrow">{t('Dein Start mit Domus')}</p><h2 id="getting-started-title">{t('Richte deine Verwaltung ein.')}</h2><p>{t('Beginne mit einer Wohnung. Alles Weitere kannst du nach und nach ergänzen.')}</p></div>
        <ol className="getting-started-steps">
            <li><div className="getting-started-icon">{property ? <Check size={22} aria-hidden="true" /> : <Building2 size={22} aria-hidden="true" />}</div><div><h3>{t('1. Wohnung anlegen')}</h3><p>{property ? t('Deine erste Wohnung ist angelegt.') : t('Ein Name und die wichtigsten Angaben reichen für den Anfang.')}</p>{!property && <Link className="btn-primary" to="/properties" state={{ openAdd: true }}>{t('Wohnung anlegen')}</Link>}{property && <Link className="btn-outline" to={`/properties/${property.id}`}>{t('Wohnung öffnen')}</Link>}</div></li>
            <li><div className="getting-started-icon"><FileText size={22} aria-hidden="true" /></div><div><h3>{t('2. Unterlagen ablegen')}</h3><p>{t('Lade zum Beispiel einen Mietvertrag oder eine Rechnung hoch.')}</p><Link className="btn-outline" to={property ? `/properties/${property.id}?tab=files` : '/documents'} state={{ openAdd: !property }}>{t('Unterlagen hinzufügen')}</Link></div></li>
            <li><div className="getting-started-icon"><KeyRound size={22} aria-hidden="true" /></div><div><h3>{t('Bei Bedarf: Mietverhältnis erfassen')}</h3><p>{t('Ergänze Mieter und Vertragsdaten direkt bei der Wohnung. Das geht auch später.')}</p>{property && <Link className="btn-outline" to={`/properties/${property.id}?tab=rental`}>{t('Zur Vermietung')}</Link>}</div></li>
        </ol>
        <p className="getting-started-note">{t('Mehrere Wohnungen in einem Gebäude? Lege zusätzlich ein Haus an und ordne die Wohnungen zu.')} <Link to="/buildings">{t('Zu den Häusern')}</Link></p>
    </section>;
}
