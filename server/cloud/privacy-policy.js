import { avvCatalog } from './avv-catalog.js';
import { withAccountTransaction } from './database.js';
import { rentalError } from '../../src/domain/rentals.js';

export function currentAvv(catalog = avvCatalog) {
    const document = catalog.versions.find(item => item.version === catalog.current);
    if (!document) throw rentalError('Die AVV-Fassung fehlt.', 503);
    return document;
}
export function canAcceptAvv(document) {
    return document.complete === true && !!document.approval?.approvedBy && !!document.approval?.approvedAt
        && document.approval?.providerOffer === true && !!document.text?.trim()
        && !/ENTWURF|________________|\[BETREIBER[^\]]*\]/i.test(document.text);
}
// All account writes may contain personal data in free text, even apartment data.
// Administrative settings, evidence, export and deletion remain reachable.
export function requiresAvv(request) {
    const resource = new URL(request.url).pathname.split('/')[2];
    return !['GET', 'HEAD', 'OPTIONS', 'DELETE'].includes(request.method)
        && !['privacy', 'settings', 'account', 'jobs', 'llm-connections', 'persons'].includes(resource);
}
export async function assertAvvInTransaction(client, accountId, catalog = avvCatalog) {
    if (!canAcceptAvv(currentAvv(catalog))) return;
    const accepted = await client.query('SELECT version FROM privacy_acceptances WHERE account_id=$1 LIMIT 1', [accountId]);
    if (!accepted.rows.length) throw rentalError('Bitte zuerst unter Einstellungen → Datenschutz den AVV abschließen. Bestehende Daten bleiben erhalten.', 403);
}
export async function assertAvv(client, accountId, catalog = avvCatalog) {
    if (!canAcceptAvv(currentAvv(catalog))) return;
    return withAccountTransaction(client, accountId, () => assertAvvInTransaction(client, accountId, catalog), { readOnly: true });
}
