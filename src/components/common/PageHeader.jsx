import { useTranslation } from '../../i18n';
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';

// backTo/backLabel render the app's single back-link style: above the title, arrow icon, short label.
export const PageHeader = ({ title, description, actionLabel = 'Anlegen', onAction, actionDisabled = false, backTo, backLabel }) => {
    const { t } = useTranslation();
    return (
        <header className="page-header">
            <div>
                {backTo && (
                    <Link to={backTo} className="page-back-link">
                        <ArrowLeft size={16} aria-hidden="true" />
                        <span>{t(backLabel || 'Zurück')}</span>
                    </Link>
                )}
                <h1 className="page-title">{t(title)}</h1>
                {description && <p className="page-subtitle">{t(description)}</p>}
            </div>
            {onAction && (
                <button className="btn-primary" onClick={onAction} disabled={actionDisabled}>
                    <Plus size={20} />
                    <span>{t(actionLabel)}</span>
                </button>
            )}
        </header>
    );
};
