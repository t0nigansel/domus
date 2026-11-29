import { safeHref } from '../utils/safeHref';
import { useRef, useState } from 'react';
import { File, Paperclip, Trash2 } from 'lucide-react';
import { useTranslation } from '../i18n';
import { fileService } from '../db/services/fileService';
import './AttachmentField.css';

/**
 * Anhänge einer Maske (Anliegen, Kosten): Datei hinzufügen, Liste, Entfernen.
 * In der Cloud wird die Datei als Dokument hochgeladen, lokal bleibt ein Browser-Link.
 * Ältere Einträge können reine Dateinamen (Text) sein.
 */
export default function AttachmentField({ value = [], onChange, propertyId = null, onError, label, onUploadingChange }) {
    const { t } = useTranslation();
    const inputRef = useRef(null);
    const [uploading, setUploadingState] = useState(false);
    // The upload resolves later: use the latest list and handler (other fields may have changed meanwhile).
    const latest = useRef(value);
    latest.current = value;
    const latestOnChange = useRef(onChange);
    latestOnChange.current = onChange;
    const setUploading = (next) => { setUploadingState(next); onUploadingChange?.(next); };

    const add = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        if (import.meta.env.MODE === 'cloud') {
            setUploading(true);
            try {
                const { document } = await fileService.upload(file, { propertyId: propertyId || null, category: 'Misc' });
                latestOnChange.current([...latest.current, { id: document.id, name: document.name, type: document.type, url: fileService.url(document.id) }]);
            } catch (error) {
                onError?.(error.message);
            } finally {
                setUploading(false);
            }
            return;
        }
        onChange([...value, { id: `f${Date.now()}`, name: file.name, url: URL.createObjectURL(file), type: file.type }]);
    };

    return (
        <div className="form-group">
            <div className="attachment-field-header">
                <span className="attachment-field-label">{label || t("Attachments")} <span className="optional-mark">({t("optional")})</span></span>
                <input type="file" ref={inputRef} hidden accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp" onChange={add} />
                <button type="button" className="btn-text small" disabled={uploading} onClick={() => inputRef.current.click()}>
                    <Paperclip size={14} />{uploading ? t("Uploading …") : t("Add File")}
                </button>
            </div>
            {value.length > 0 && <div className="attachment-field-list">
                {value.map((file, index) => {
                    const name = typeof file === 'string' ? file : file.name;
                    return (
                        <div key={file.id || `${name}-${index}`} className="attachment-field-item">
                            <File size={16} className="text-muted" />
                            {safeHref(file.url) ? <a href={safeHref(file.url)} className="attachment-field-link" target="_blank" rel="noopener noreferrer">{name}</a> : <span>{name}</span>}
                            <button type="button" className="attachment-field-remove" aria-label={t("Remove")} onClick={() => onChange(value.filter((_, i) => i !== index))}>
                                <Trash2 size={14} />
                            </button>
                        </div>
                    );
                })}
            </div>}
        </div>
    );
}
