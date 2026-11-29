import { safeHref } from '../utils/safeHref';
import { useTranslation } from '../i18n';
import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Wallet, Home, AlertCircle, CheckCircle, Paperclip, File, Trash2 } from 'lucide-react';
import StatCard from '../components/StatCard';
import GettingStarted from '../components/GettingStarted';
import { PageHeader } from '../components/common';
import { useData } from '../context/DataContext';
import { formatDate, formatCurrency } from '../utils/format';
import './Dashboard.css';

const Dashboard = () => {
    const { t } = useTranslation();
    const { issues, properties } = useData();
    const navigate = useNavigate();

    // Calculate stats
    const stats = useMemo(() => {
        const totalProperties = properties.length;
        const occupied = properties.filter(p => p.status === 'Occupied').length;
        const maintenance = properties.filter(p => p.status === 'Maintenance').length;
        const activeIssuesCount = issues.filter(i => i.status !== 'Closed').length;

        // Calculate Revenue (sum of total rent for occupied units)
        const rentedProperties = properties.filter(p => p.status === 'Occupied' && !['NonRental', 'Usufruct'].includes(p.occupancyKind));
        const revenueIncomplete = rentedProperties.some(p => !Number.isFinite(p.coldRent) || !Number.isFinite(p.nebenkosten));
        const totalRevenue = rentedProperties
            .reduce((sum, p) => sum + (p.coldRent + p.nebenkosten), 0);

        const occupancyRate = totalProperties ? Math.round((occupied / totalProperties) * 100) : 0;

        return {
            revenue: revenueIncomplete ? null : totalRevenue,
            occupancy: occupancyRate,
            maintenance: maintenance,
            issues: activeIssuesCount,
            total: totalProperties
        };
    }, [properties, issues]);

    const [expandedIssueId, setExpandedIssueId] = React.useState(null);
    const [editFormData, setEditFormData] = React.useState({});
    const [issueBusy, setIssueBusy] = React.useState(false);
    const [issueError, setIssueError] = React.useState('');
    const { updateIssue, resolveIssue } = useData();

    const activeIssues = issues.filter(i => i.status !== 'Closed').slice(0, 5);

    const handleIssueClick = (issue) => {
        if (issueBusy) return;
        setIssueError('');
        if (expandedIssueId === issue.id) {
            setExpandedIssueId(null);
        } else {
            setExpandedIssueId(issue.id);
            setEditFormData({ ...issue });
        }
    };

    const handleEditChange = (e) => {
        const { name, value } = e.target;
        setEditFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSave = async (e) => {
        e.stopPropagation();
        setIssueBusy(true); setIssueError('');
        try {
            await updateIssue(expandedIssueId, editFormData);
            setExpandedIssueId(null);
        } catch (error) { setIssueError(error.message); }
        finally { setIssueBusy(false); }
    };

    const handleResolve = async (e) => {
        e.stopPropagation();
        setIssueBusy(true); setIssueError('');
        try {
            await resolveIssue(expandedIssueId);
            setExpandedIssueId(null);
        } catch (error) { setIssueError(error.message); }
        finally { setIssueBusy(false); }
    }

    const fileInputRef = React.useRef(null);

    const handleFileUpload = (e) => {
        const file = e.target.files[0];
        if (file) {
            const newFile = {
                id: `f${Date.now()}`,
                name: file.name,
                url: URL.createObjectURL(file),
                type: file.type
            };
            setEditFormData(prev => ({
                ...prev,
                attachments: [...(prev.attachments || []), newFile]
            }));
        }
    };

    return (
        <div className="page-container dashboard-container">
            <PageHeader title="Dashboard" />
            <GettingStarted />

            {properties.length > 0 && <section className="stats-grid">
                <StatCard title={t("Monatliche Soll-Gesamtmiete")} value={stats.revenue === null ? t('Angaben fehlen') : formatCurrency(stats.revenue, { decimals: Number.isInteger(stats.revenue) ? 0 : 2 })} icon={Wallet} color="primary" />
                <StatCard title={t("Occupancy Rate")} value={`${stats.occupancy}%`} icon={CheckCircle} color="success" />
                <StatCard
                    title={t("Open Issues")}
                    value={stats.issues}
                    icon={AlertCircle}
                    color="warning"
                    onClick={() => navigate('/issues')}
                    style={{ cursor: 'pointer' }}
                />
                <StatCard
                    title={t("Properties")}
                    value={stats.total}
                    icon={Home}
                    color="primary"
                    onClick={() => navigate('/properties')}
                    style={{ cursor: 'pointer' }}
                />
            </section>}

            {properties.length > 0 && <div className="dashboard-content">
                <section className="dashboard-section">
                    <h2>{t("Active Issues")}</h2>
                    {activeIssues.length > 0 ? (
                        <div className="issues-list">
                            {activeIssues.map(issue => {
                                const relatedProperty = properties.find(p => p.id === issue.propertyId);
                                const isExpanded = expandedIssueId === issue.id;

                                return (
                                    <div
                                        key={issue.id}
                                        className={`issue-item ${isExpanded ? 'expanded' : ''}`}
                                    >
                                        <div className="issue-summary">
                                            <div className="issue-icon-wrapper">
                                                <AlertCircle size={20} color="var(--color-warning)" />
                                            </div>
                                            <div className="issue-info">
                                                <h4><Link to={`/issues?issue=${encodeURIComponent(issue.id)}`}>{issue.title}</Link></h4>
                                                <p className="issue-meta">
                                                    {[relatedProperty ? relatedProperty.name : t("General"), issue.dueDate && `${t("Due:")} ${formatDate(issue.dueDate)}`].filter(Boolean).join(' • ')}
                                                </p>
                                            </div>
                                            <span className={`priority-badge ${issue.priority?.toLowerCase()}`}>{t(issue.priority)}</span>
                                            <button type="button" className="btn-text small" aria-expanded={isExpanded} onClick={() => handleIssueClick(issue)}>{t(isExpanded ? 'Schließen' : 'Bearbeiten')}</button>
                                        </div>

                                        {isExpanded && (
                                            <div className="issue-edit-form" onClick={(e) => e.stopPropagation()}>
                                                <div className="form-group">
                                                    <label>{t("Title")}</label>
                                                    <input
                                                        type="text"
                                                        name="title"
                                                        value={editFormData.title || ''}
                                                        onChange={handleEditChange}
                                                        className="edit-input"
                                                    />
                                                </div>
                                                <div className="form-group">
                                                    <label>{t("Description")}</label>
                                                    <textarea
                                                        name="description"
                                                        value={editFormData.description || ''}
                                                        onChange={handleEditChange}
                                                        className="edit-textarea"
                                                        rows="3"
                                                    />
                                                </div>
                                                <div className="form-row">
                                                    <div className="form-group" style={{ flex: 1 }}>
                                                        <label>{t("Priority")}</label>
                                                        <select name="priority" value={editFormData.priority} onChange={handleEditChange} className="edit-select">
                                                            <option value="Low">{t("Low")}</option>
                                                            <option value="Medium">{t("Medium")}</option>
                                                            <option value="High">{t("High")}</option>
                                                        </select>
                                                    </div>
                                                    <div className="form-group" style={{ flex: 1 }}>
                                                        <label>{t("Due Date")}</label>
                                                        <input type="date" name="dueDate" value={editFormData.dueDate || ''} onChange={handleEditChange} className="edit-input" />
                                                    </div>
                                                </div>
                                                <div className="form-group">
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                        <label>{t("Attachments")}</label>
                                                        <input
                                                            type="file"
                                                            ref={fileInputRef}
                                                            style={{ display: 'none' }}
                                                            onChange={handleFileUpload}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                        <button className="btn-text small" onClick={(e) => {
                                                            e.stopPropagation();
                                                            fileInputRef.current.click();
                                                        }}>
                                                            <Paperclip size={14} />{t("Add File")}</button>
                                                    </div>
                                                    <div className="attachments-list">
                                                        {(editFormData.attachments && editFormData.attachments.length > 0) ? (
                                                            editFormData.attachments.map(file => (
                                                                <div key={file.id} className="attachment-item">
                                                                    <div className="file-info">
                                                                        <File size={16} className="text-muted" />
                                                                        <a href={safeHref(file.url)} className="file-link" target="_blank" rel="noopener noreferrer">{file.name}</a>
                                                                    </div>
                                                                    <button className="btn-icon-danger" onClick={(e) => {
                                                                        e.stopPropagation(); // Stop expansion toggle
                                                                        setEditFormData(prev => ({
                                                                            ...prev,
                                                                            attachments: prev.attachments.filter(f => f.id !== file.id)
                                                                        }));
                                                                    }}>
                                                                        <Trash2 size={14} />
                                                                    </button>
                                                                </div>
                                                            ))
                                                        ) : (
                                                            <p className="text-muted small">{t("No attachments.")}</p>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="form-actions">
                                                    <button className="btn-primary small" disabled={issueBusy} onClick={handleSave}>{t("Save")}</button>
                                                    <button className="btn-outline small" disabled={issueBusy} onClick={handleResolve}>{t("Erledigen")}</button>
                                                </div>
                                                {issueError && <p role="alert">{t(issueError)}</p>}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="empty-state">
                            <p>{t("No open issues. Great job!")}</p>
                        </div>
                    )}
                </section>

                <section className="dashboard-section">
                    <h2>{t("Quick Actions")}</h2>
                    <div className="action-buttons">
                        <button
                            className="btn-action"
                            onClick={() => navigate('/contacts?filter=tenants', { state: { openAdd: true } })}
                        >{t("Add Tenant")}</button>
                        <button
                            className="btn-action"
                            onClick={() => navigate('/costs', { state: { openAdd: true } })}
                        >{t("Log Expense")}</button>
                        <button
                            className="btn-action"
                            onClick={() => navigate('/issues', { state: { openAdd: true } })}
                        >{t("Anliegen melden")}</button>
                    </div>
                </section>
            </div>}
        </div>
    );
};

export default Dashboard;
