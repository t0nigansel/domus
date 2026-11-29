import { useTranslation } from '../i18n';
import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { Phone, Mail, Home, Calendar, Clock } from 'lucide-react';
import { useData } from '../context/DataContext';
import { PageHeader } from '../components/common';
import { formatDate, formatCurrency } from '../utils/format';
import './TenantDetails.css';

const TenantDetails = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const { tenants, properties = [] } = useData();
    const tenant = tenants.find(tenant => tenant.id === id);

    if (!tenant) {
        return (
            <div className="page-container tenant-not-found">
                <h2>{t("Tenant Not Found")}</h2>
                <Link to="/contacts?filter=tenants" className="btn-primary">{t("Zu den Kontakten")}</Link>
            </div>
        );
    }

    return (
        <div className="page-container tenant-details-container">
            <PageHeader title={tenant.name} backTo="/contacts?filter=tenants" backLabel="Zu den Kontakten" description={tenant.status} />


            <div className="tenant-grid">
                {/* Contact & Lease Info */}
                <div className="left-col">
                    <section className="info-card">
                        <h3>{t("Contact Information")}</h3>
                        <div className="info-list">
                            <div className="info-row-detail">
                                <Mail size={18} className="text-muted" />
                                <span>{tenant.email || t('Noch nicht erfasst')}</span>
                            </div>
                            {tenant.phone && <div className="info-row-detail">
                                <Phone size={18} className="text-muted" />
                                <span>{tenant.phone}</span>
                            </div>}
                        </div>
                    </section>

                    <section className="info-card">
                        <h3>{t("Lease Details")}</h3>
                        {tenant.leaseManaged && <Link className="btn-outline" to={`/rentals?propertyId=${tenant.propertyId}`}>{t("Mietverhältnisse und Historie")}</Link>}
                        <div className="info-list">
                            <div className="info-row-detail">
                                <Home size={18} className="text-muted" />
                                {tenant.propertyId ? <Link to={`/properties/${tenant.propertyId}`} className="link-text">
                                    {tenant.propertyName || properties.find(property => property.id === tenant.propertyId)?.name || t('Wohnung öffnen')}
                                </Link> : <span>{t('Noch nicht zugeordnet')}</span>}
                            </div>
                            <div className="info-row-detail">
                                <Calendar size={18} className="text-muted" />
                                <span>{tenant.leaseStart ? formatDate(tenant.leaseStart) : t('Noch nicht erfasst')} – {tenant.leaseEnd ? formatDate(tenant.leaseEnd) : t('unbefristet')}</span>
                            </div>
                        </div>
                    </section>
                </div>

                {/* Payment History */}
                <div className="right-col">
                    <section className="info-card">
                        <div className="card-header-row section-heading">
                            <h3>{t("Payment History")}</h3>
                        </div>
                        {tenant.paymentHistory?.length > 0 ? (
                            <table className="payments-table">
                                <thead>
                                    <tr>
                                        <th>{t("Date")}</th>
                                        <th>{t("Amount")}</th>
                                        <th>{t("Status")}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {tenant.paymentHistory.map(payment => (
                                        <tr key={payment.id}>
                                            <td>{formatDate(payment.date)}</td>
                                            <td>{formatCurrency(payment.amount)}</td>
                                            <td>
                                                <span className="status-pd paid">{t("Paid")}</span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        ) : (
                            <div className="empty-history">
                                <Clock size={24} className="text-muted" />
                                <p>{t("No payment history available.")}</p>
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
};

export default TenantDetails;
