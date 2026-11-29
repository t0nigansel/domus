import { useTranslation } from '../i18n';
import React, { useState } from 'react';
import { useData } from '../context/DataContext';
import { Calendar, CheckCircle, AlertCircle, XCircle, Euro } from 'lucide-react';
import AttachmentField from '../components/AttachmentField';
import { formatDate, formatCurrency } from '../utils/format';
import { PageHeader, CollapsiblePanel, useToast, List, ListRow, ListEmpty, Badge } from '../components/common';
import { useQuickAction } from '../hooks/useQuickAction';
import { COST_RECURRENCES } from '../domain/costs';
import { useCloudAuth } from '../context/CloudAuthContext';
import { useAssistant } from '../hooks/useAssistant';
import './Costs.css';

const recurrenceLabels = { none: 'One-off', monthly: 'Monthly', yearly: 'Yearly' };

function RecurrenceField({ id, value, onChange }) {
    const { t } = useTranslation();
    return <div className="form-group">
        <label htmlFor={id}>{t('Recurrence')}</label>
        <select id={id} name="recurrence" className="edit-select" value={value} onChange={onChange}>
            {COST_RECURRENCES.map(recurrence => <option key={recurrence} value={recurrence}>{t(recurrenceLabels[recurrence])}</option>)}
        </select>
    </div>;
}

function BuildingField({ id, value, onChange, buildings, error }) {
    const { t } = useTranslation();
    return <div className="form-group">
        <label htmlFor={id}>{t('Haus (optional)')}</label>
        <select id={id} className="edit-select" value={value || ''} onChange={onChange} disabled={!buildings}>
            <option value="">{t('Ohne Hauszuordnung')}</option>
            {value && !buildings?.some(building => building.id === value) && <option value={value}>{t('Zugeordnetes Haus')}</option>}
            {buildings?.map(building => <option key={building.id} value={building.id}>{building.name}</option>)}
        </select>
        {error && <p role="alert">{error}</p>}
    </div>;
}

function Association({ label, items, selected, onToggle }) {
    if (items.length === 0) return null;
    return <div className="association-group">
        <div className="association-label">{label}</div>
        <div className="tenant-selection">
            {items.map(item => (
                <label key={item.id} className="tenant-checkbox">
                    <input type="checkbox" checked={selected.includes(item.id)} onChange={() => onToggle(item.id)} />
                    <span>{item.label}</span>
                </label>
            ))}
        </div>
    </div>;
}

// Gemeinsame Felder für "Neue Kosten" und das Bearbeiten einer Kostenzeile.
function CostFields({ idPrefix, value, onChange, tenants, properties, issues, buildings, showBuilding, onError, onUploadingChange }) {
    const { t } = useTranslation();
    const set = patch => onChange({ ...value, ...patch });
    const toggle = (key) => (id) => set({ [key]: (value[key] || []).includes(id) ? value[key].filter(item => item !== id) : [...(value[key] || []), id] });
    const tenantItems = tenants.filter(tenant => tenant.status === 'Active').map(tenant => ({ id: tenant.id, label: tenant.name }));
    const propertyItems = properties.map(property => ({ id: property.id, label: property.name }));
    const issueItems = issues.filter(issue => issue.status !== 'Closed').map(issue => ({ id: issue.id, label: issue.title }));
    const hasAssociations = tenantItems.length + propertyItems.length + issueItems.length > 0;

    return <>
        <div className="form-row">
            <div className="form-group" style={{ flex: 2 }}>
                <label htmlFor={`${idPrefix}-name`}>{t("Name")}</label>
                <input id={`${idPrefix}-name`} type="text" required value={value.name} onChange={e => set({ name: e.target.value })} className="edit-input" placeholder={t("e.g., Property Insurance")} />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
                <label htmlFor={`${idPrefix}-amount`}>{t("Amount (€)")}</label>
                <input id={`${idPrefix}-amount`} type="number" step="0.01" required value={value.amount} onChange={e => set({ amount: e.target.value })} className="edit-input" placeholder="0.00" />
            </div>
        </div>
        <div className="form-row">
            <div className="form-group" style={{ flex: 1 }}>
                <label htmlFor={`${idPrefix}-due`}>{t("Due Date")}</label>
                <input id={`${idPrefix}-due`} type="date" value={value.dueDate} onChange={e => set({ dueDate: e.target.value })} className="edit-input" />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
                <label htmlFor={`${idPrefix}-paid`}>{t("Paid Date")}</label>
                <input id={`${idPrefix}-paid`} type="date" value={value.paidDate} onChange={e => set({ paidDate: e.target.value })} className="edit-input" />
            </div>
        </div>
        <div className="form-row">
            <div className="form-group" style={{ flex: 1 }}>
                <label htmlFor={`${idPrefix}-description`}>{t("Description")}</label>
                <textarea id={`${idPrefix}-description`} value={value.description} onChange={e => set({ description: e.target.value })} className="edit-textarea" rows="2" />
            </div>
        </div>
        <div className="form-row">
            <div className="form-group" style={{ flex: 1 }}>
                <label className="checkbox-label-inline">
                    <input type="checkbox" checked={!!value.utilityBillable} onChange={e => set({ utilityBillable: e.target.checked })} />
                    <span>{t("Utility Billable")}</span>
                </label>
            </div>
        </div>
        <RecurrenceField id={`${idPrefix}-recurrence`} value={value.recurrence} onChange={e => set({ recurrence: e.target.value })} />
        {showBuilding && <BuildingField id={`${idPrefix}-building`} value={value.buildingId} onChange={e => set({ buildingId: e.target.value })} buildings={buildings.data} error={buildings.error} />}
        {hasAssociations && <div className="form-group">
            <label>{t("Associations")}</label>
            <div className="associations-container">
                <Association label={t("Tenants")} items={tenantItems} selected={value.tenantIds || []} onToggle={toggle('tenantIds')} />
                <Association label={t("Properties")} items={propertyItems} selected={value.propertyIds || []} onToggle={toggle('propertyIds')} />
                <Association label={t("Issues")} items={issueItems} selected={value.issueIds || []} onToggle={toggle('issueIds')} />
            </div>
        </div>}
        <AttachmentField value={value.attachments || []} onChange={attachments => set({ attachments })} onError={onError} onUploadingChange={onUploadingChange} />
    </>;
}

const Costs = () => {
    const { t } = useTranslation();
    const { costs, tenants, properties, issues, addCost, updateCost } = useData();
    const auth = useCloudAuth();
    const buildings = useAssistant('/buildings', !!auth);
    const [isAddingCost, setIsAddingCost] = useQuickAction();
    const { addToast } = useToast();

    // Inline expansion state
    const [expandedCostId, setExpandedCostId] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [editFormData, setEditFormData] = useState({});

    // New Cost State (Top Panel)
    const [newCostData, setNewCostData] = useState({
        name: '',
        description: '',
        amount: '',
        dueDate: '',
        paidDate: '',
        recurrence: 'none',
        buildingId: '',
        utilityBillable: false,
        tenantIds: [],
        propertyIds: [],
        issueIds: [],
        attachments: []
    });

    // Handle "Add Cost" (Top Panel)
    const handleAddSubmit = async (e) => {
        e.preventDefault();
        try {
            await addCost({
                ...newCostData,
                buildingId: newCostData.buildingId || null,
                amount: parseFloat(newCostData.amount),
                paidDate: newCostData.paidDate || null
            });
            setIsAddingCost(false);
            setNewCostData({
                name: '',
                description: '',
                amount: '',
                dueDate: '',
                paidDate: '',
                recurrence: 'none',
                buildingId: '',
                utilityBillable: false,
                tenantIds: [],
                propertyIds: [],
                issueIds: [],
                attachments: []
            });
            addToast('Cost added successfully');
        } catch {
            addToast('Failed to add cost', 'error');
        }
    };

    // Handle Inline Edit Save
    const handleInlineSave = async (e, id) => {
        e.preventDefault();
        try {
            await updateCost(id, {
                ...editFormData,
                buildingId: editFormData.buildingId || null,
                amount: parseFloat(editFormData.amount)
            });
            setExpandedCostId(null);
            addToast('Cost updated successfully');
        } catch {
            addToast('Failed to update cost', 'error');
        }
    };

    const toggleExpand = (cost) => {
        if (expandedCostId === cost.id) {
            setExpandedCostId(null);
        } else {
            setExpandedCostId(cost.id);
            // Pre-fill form data for this cost
            setEditFormData({
                name: cost.name,
                description: cost.description,
                amount: cost.amount,
                dueDate: cost.dueDate,
                paidDate: cost.paidDate || '',
                recurrence: cost.recurrence || 'none',
                buildingId: cost.buildingId || '',
                utilityBillable: cost.utilityBillable,
                tenantIds: cost.tenantIds || [],
                propertyIds: cost.propertyIds || [],
                issueIds: cost.issueIds || [],
                attachments: cost.attachments || []
            });
        }
    };

    // Helper to determine status icon
    const getStatusIcon = (cost) => {
        if (cost.paidDate) return <CheckCircle size={20} className="text-success" />;

        const today = new Date();
        const dueDate = new Date(cost.dueDate);

        if (dueDate < today) return <XCircle size={20} className="text-danger" />;
        return <AlertCircle size={20} className="text-warning" />;
    };

    const getStatusText = (cost) => {
        if (cost.paidDate) return t('Paid on {date}', { date: formatDate(cost.paidDate) });

        const today = new Date();
        const dueDate = new Date(cost.dueDate);

        if (dueDate < today) return t('Overdue');
        return t('Unpaid');
    };

    const formatAmount = (amount) => formatCurrency(amount);

    return (
        <div className="page-container">
            <PageHeader title={t("Costs")} onAction={() => setIsAddingCost(true)} />

            <CollapsiblePanel title={t("New Cost")} isOpen={isAddingCost} onClose={() => setIsAddingCost(false)}>
                <form onSubmit={handleAddSubmit}>
                    <CostFields idPrefix="new-cost" value={newCostData} onChange={setNewCostData} tenants={tenants} properties={properties} issues={issues}
                        buildings={buildings} showBuilding={!!auth} onError={message => addToast(message, 'error')} onUploadingChange={setUploading} />
                    <div className="form-actions">
                        <button type="submit" className="btn-primary small" disabled={uploading}>{t("Save")}</button>
                        <button type="button" className="btn-outline small" onClick={() => setIsAddingCost(false)}>{t("Cancel")}</button>
                    </div>
                </form>
            </CollapsiblePanel>

            {costs.length > 0 ? (
                <List>
                    {costs.map(cost => {
                        const isExpanded = expandedCostId === cost.id;
                        return (
                            <ListRow
                                key={cost.id}
                                expanded={isExpanded}
                                onToggle={() => toggleExpand(cost)}
                                icon={getStatusIcon(cost)}
                                title={cost.name}
                                subtitle={getStatusText(cost)}
                                meta={<>
                                    {cost.buildingId && <Badge>{buildings.data?.find(building => building.id === cost.buildingId)?.name || t('Hauskosten')}</Badge>}
                                    {cost.utilityBillable && <Badge tone="primary">{t("Utility Billable")}</Badge>}
                                    {cost.dueDate && <Badge icon={Calendar}>{t("Due:")} {formatDate(cost.dueDate)}</Badge>}
                                    <Badge icon={Euro} tone="strong">
                                        {formatAmount(cost.amount)}
                                        {cost.recurrence === 'monthly' && ` ${t('/ month')}`}
                                        {cost.recurrence === 'yearly' && ` ${t('/ year')}`}
                                    </Badge>
                                </>}
                            >
                                        {isExpanded && <form onSubmit={(e) => handleInlineSave(e, cost.id)}>
                                            <CostFields idPrefix={`cost-${cost.id}`} value={editFormData} onChange={setEditFormData} tenants={tenants} properties={properties} issues={issues}
                                                buildings={buildings} showBuilding={!!auth} onError={message => addToast(message, 'error')} onUploadingChange={setUploading} />
                                            <div className="form-actions">
                                                <button type="submit" className="btn-primary small" disabled={uploading}>{t("Save")}</button>
                                                <button type="button" className="btn-outline small" onClick={() => setExpandedCostId(null)}>{t("Cancel")}</button>
                                            </div>
                                        </form>}
                            </ListRow>
                        );
                    })}
                </List>
            ) : (
                <ListEmpty icon={<Euro size={40} />}>{t("Noch keine Kosten erfasst.")}</ListEmpty>
            )}
        </div>
    );
};

export default Costs;
