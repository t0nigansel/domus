import { useState } from 'react';
import { useTranslation } from '../i18n';
import AttachmentField from './AttachmentField';
import { ISSUE_STATUS, PRIORITY_LEVEL } from '../constants/status';

/**
 * Formular für Anlegen und Bearbeiten eines Anliegens.
 * Felder: Titel, Priorität, Beschreibung, Status, Fälligkeit, Anhänge, Betrifft (Haus oder Wohnung).
 */
export default function IssueForm({ value, onChange, properties, onSubmit, onCancel, submitLabel, idPrefix, children, onError }) {
    const { t } = useTranslation();
    const [uploading, setUploading] = useState(false);
    const set = (key, next) => onChange({ ...value, [key]: next });
    const field = (key) => ({ id: `${idPrefix}-${key}`, name: key, value: value[key] ?? '', onChange: e => set(key, e.target.value) });

    return (
        <form className="issue-form" onSubmit={e => { e.preventDefault(); onSubmit(); }} onClick={e => e.stopPropagation()}>
            <div className="form-row">
                <div className="form-group" style={{ flex: 2 }}>
                    <label htmlFor={`${idPrefix}-title`}>{t("Titel")} <span className="required-mark" aria-hidden="true">*</span></label>
                    <input {...field('title')} type="text" required maxLength={240} className="edit-input" placeholder={t("z. B. Heizung im Bad tropft")} />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor={`${idPrefix}-propertyId`}>{t("Betrifft")}</label>
                    <select {...field('propertyId')} className="edit-select">
                        <option value="">{t("Haus")}</option>
                        {properties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                </div>
            </div>

            <div className="form-row">
                <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor={`${idPrefix}-priority`}>{t("Priority")}</label>
                    <select {...field('priority')} className="edit-select">
                        <option value={PRIORITY_LEVEL.HIGH}>{t("High")}</option>
                        <option value={PRIORITY_LEVEL.MEDIUM}>{t("Medium")}</option>
                        <option value={PRIORITY_LEVEL.LOW}>{t("Low")}</option>
                    </select>
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor={`${idPrefix}-status`}>{t("Status")}</label>
                    <select {...field('status')} className="edit-select">
                        <option value={ISSUE_STATUS.OPEN}>{t("Open")}</option>
                        <option value={ISSUE_STATUS.IN_PROGRESS}>{t("In Progress")}</option>
                        <option value={ISSUE_STATUS.CLOSED}>{t("Closed")}</option>
                    </select>
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor={`${idPrefix}-dueDate`}>{t("Due Date")} <span className="optional-mark">({t("optional")})</span></label>
                    <input {...field('dueDate')} type="date" className="edit-input" />
                </div>
            </div>

            <div className="form-group">
                <label htmlFor={`${idPrefix}-description`}>{t("Description")}</label>
                <textarea {...field('description')} className="edit-textarea" rows="3" placeholder={t("Was ist passiert, wo genau, seit wann?")} />
            </div>

            <AttachmentField value={value.attachments} onChange={attachments => set('attachments', attachments)} propertyId={value.propertyId} onError={onError} onUploadingChange={setUploading} />

            <div className="form-actions">
                <button type="submit" className="btn-primary small" disabled={uploading}>{submitLabel}</button>
                <button type="button" className="btn-outline small" onClick={onCancel}>{t("Cancel")}</button>
                {children}
            </div>
        </form>
    );
}
