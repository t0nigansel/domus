import { useTranslation } from '../i18n';
import React, { useState } from 'react';
import { useData } from '../context/DataContext';
import { PageHeader, CollapsiblePanel, ListToolbar } from '../components/common';
import { SlidersHorizontal } from 'lucide-react';
import { useQuickAction } from '../hooks/useQuickAction';
import DocumentWorkspace from './DocumentWorkspace';
import { DOCUMENT_CATEGORIES, documentInUploadRange } from '../domain/documents';

const Documents = () => {
    const { t } = useTranslation();
    const { documents, properties } = useData();
    const [isAddingDocument, setIsAddingDocument] = useQuickAction();
    const [selectedCategory, setSelectedCategory] = useState('All');
    const [searchTerm, setSearchTerm] = useState('');
    const [uploadedFrom, setUploadedFrom] = useState('');
    const [uploadedTo, setUploadedTo] = useState('');
    const [propertyId, setPropertyId] = useState('');
    const [showFilters, setShowFilters] = useState(false);
    const dateFilterActive = !!(uploadedFrom || uploadedTo);
    const documentsInRange = documents.filter(document => (!propertyId || document.propertyId === propertyId) && documentInUploadRange(document, uploadedFrom, uploadedTo));
    const filtersActive = dateFilterActive || !!propertyId || selectedCategory !== 'All' || !!searchTerm;

    function resetFilters() {
        setSearchTerm('');
        setSelectedCategory('All');
        setPropertyId('');
        setUploadedFrom('');
        setUploadedTo('');
    }

    // Gleiche Zuordnung wie der Filter in DocumentWorkspace (d.category === Kategorie).
    const categoryCounts = documentsInRange.reduce((counts, document) => {
        counts[document.category] = (counts[document.category] || 0) + 1;
        return counts;
    }, { All: documentsInRange.length });
    const filters = [['All', t('Alle'), documentsInRange.length], ...Object.entries(DOCUMENT_CATEGORIES).filter(([key]) => key === selectedCategory || categoryCounts[key]).map(([key, label]) => [key, t(label), categoryCounts[key] || 0])];

    return (
        <div className="page-container">
            <PageHeader title={t("Documents")} actionLabel="Hochladen" onAction={() => setIsAddingDocument(true)} />

            <CollapsiblePanel title={t("Upload Document")} isOpen={isAddingDocument} onClose={() => setIsAddingDocument(false)}>
                <DocumentWorkspace showFiles={false} />
            </CollapsiblePanel>

            {documents.length > 0 && <><ListToolbar
                search={{ value: searchTerm, onChange: setSearchTerm, placeholder: t("Search files...") }}
                filters={filters}
                filter={selectedCategory}
                onFilter={setSelectedCategory}
                filterLabel={t("Categories")}
                actions={<div className="list-filters document-filter-toggle">
                    <button type="button" className={showFilters || dateFilterActive || propertyId ? 'active' : ''} aria-expanded={showFilters} onClick={() => setShowFilters(open => !open)}>
                        <SlidersHorizontal size={14} aria-hidden="true" />{t('Filter')}
                    </button>
                </div>}
            />

            {showFilters && <div className="document-date-filters" role="group" aria-label={t('Filter')}>
                {properties.length > 0 && <label>
                    {t('Property')}
                    <select className="edit-select" value={propertyId} onChange={e => setPropertyId(e.target.value)}>
                        <option value="">{t('Alle Wohnungen')}</option>
                        {properties.map(property => <option key={property.id} value={property.id}>{property.name}</option>)}
                    </select>
                </label>}
                <label>
                    {t('Upload-Datum ab')}
                    <input className="edit-input" type="date" value={uploadedFrom} max={uploadedTo || undefined} onChange={e => setUploadedFrom(e.target.value)} />
                </label>
                <label>
                    {t('Upload-Datum bis')}
                    <input className="edit-input" type="date" value={uploadedTo} min={uploadedFrom || undefined} onChange={e => setUploadedTo(e.target.value)} />
                </label>
                {dateFilterActive && <button type="button" className="btn-outline" onClick={() => { setUploadedFrom(''); setUploadedTo(''); }}>{t('Zeitraum zurücksetzen')}</button>}
            </div>}
            </>}

            <DocumentWorkspace showControls={false} propertyId={propertyId} categoryFilter={selectedCategory} searchTerm={searchTerm} uploadedFrom={uploadedFrom} uploadedTo={uploadedTo}
                onResetFilters={filtersActive ? resetFilters : undefined} />
        </div>
    );
};

export default Documents;
