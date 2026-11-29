import { createHash } from 'node:crypto';
import { avvCatalog } from './avv-catalog.js';
import { withAccountTransaction } from './database.js';
import { canAcceptAvv, currentAvv } from './privacy-policy.js';
import { defaultNotice, noticeProblems, validateNotice } from '../../src/domain/tenantPrivacy.js';
import { rentalError } from '../../src/domain/rentals.js';
import { readJson } from './files.js';
import { contractHtml, tenantNoticeHtml } from './privacy-documents.js';
import { renderPdf } from './assistant-documents.js';

const json = value => Response.json(value, { headers: { 'Cache-Control': 'no-store' } });
const digest = text => createHash('sha256').update(text, 'utf8').digest('hex');
const attachment = (body, type, name) => new Response(body, { headers: {
    'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `attachment; filename="${name}"`,
} });
function controllerInput(value) {
    if (!value || typeof value !== 'object' || Object.keys(value).some(key => !['name', 'address', 'email', 'representative'].includes(key))) throw rentalError('Bitte die Vertragspartei angeben.');
    const result = {};
    for (const key of ['name', 'address', 'email', 'representative']) {
        if (typeof value[key] !== 'string' || value[key].trim().length > 2000) throw rentalError('Ungültige Vertragspartei.');
        result[key] = value[key].trim();
    }
    if (!result.name || !result.address || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) throw rentalError('Name, vollständige Anschrift und gültige Kontakt-E-Mail sind erforderlich.');
    return result;
}

// The catalog/renderer parameters allow testing released fixtures without releasing a draft.
export async function privacyRequest(request, env, client, user, account, catalog = avvCatalog, renderer = renderPdf) {
    const path = new URL(request.url).pathname.split('/').filter(Boolean).slice(2).map(decodeURIComponent);
    const method = request.method;
    const input = ['POST', 'PUT'].includes(method) ? await readJson(request) : null;
    const document = currentAvv(catalog);
    const result = await withAccountTransaction(client, account.id, async () => {
        const member = (await client.query('SELECT role FROM member WHERE "organizationId"=$1 AND "userId"=$2', [account.id, user.id])).rows[0];
        if (!member) throw rentalError('Kein Zugriff.', 403);
        const accepted = async () => (await client.query('SELECT version,user_id,accepted_at,sha256,controller FROM privacy_acceptances WHERE account_id=$1 ORDER BY accepted_at DESC', [account.id])).rows;
        if (!path.length && method === 'GET') {
            const acceptances = await accepted();
            const stored = (await client.query('SELECT data FROM privacy_templates WHERE account_id=$1', [account.id])).rows[0];
            const settings = (await client.query('SELECT data FROM user_settings WHERE account_id=$1 AND user_id=$2', [account.id, user.id])).rows[0];
            return { json: { current: { ...document, canAccept: canAcceptAvv(document), sha256: digest(document.text) }, acceptances,
                required: canAcceptAvv(document) && !acceptances.length, template: stored?.data || defaultNotice(settings?.data?.sender),
                controller: { name: settings?.data?.sender?.name || '', address: settings?.data?.sender?.address || '', email: settings?.data?.sender?.email || user.email || '', representative: '' }, canSign: member.role === 'owner' } };
        }
        if (path.join('/') === 'accept' && method === 'POST') {
            if (member.role !== 'owner') throw rentalError('Nur die Kontoinhaberin oder der Kontoinhaber darf den AVV abschließen.', 403);
            if (!canAcceptAvv(document)) throw rentalError('Dieser AVV ist ein Entwurf und noch nicht zum Abschluss freigegeben.', 409);
            if (input.version !== document.version || input.sha256 !== digest(document.text)) throw rentalError('Die AVV-Fassung hat sich geändert. Bitte erneut lesen.', 409);
            if (input.confirmed !== true || Object.keys(input).some(key => !['version', 'sha256', 'confirmed', 'controller'].includes(key))) throw rentalError('Bitte den Vertrag ausdrücklich abschließen.');
            const controller = controllerInput(input.controller);
            // Serialize duplicate clicks and use database time; retries return the original evidence.
            const locked = await client.query('SELECT id FROM domus_accounts WHERE id=$1 AND NOT deleting FOR UPDATE', [account.id]);
            if (!locked.rows.length) throw rentalError('Dieses Konto ist nicht mehr verfügbar.', 410);
            const timestamp = (await client.query('SELECT now() AS accepted_at')).rows[0].accepted_at;
            const snapshot = `${document.text}\n\nAbschlussnachweis\nVertragsversion: ${document.version}\nVermieterkonto: ${account.id}\nAuftraggeber: ${controller.name}\nAnschrift: ${controller.address}\nKontakt: ${controller.email}\nVertretung: ${controller.representative || 'nicht angegeben'}\nAbschließender Benutzer: ${user.id}\nZeitpunkt (UTC): ${new Date(timestamp).toISOString()}\nErklärung: Ich schließe den angezeigten AVV einschließlich Anlagen verbindlich für dieses Vermieterkonto ab.\nBetreiberangebot: ${document.approval.approvedBy}, ${document.approval.approvedAt}\n`;
            await client.query('INSERT INTO privacy_acceptances(account_id,version,user_id,accepted_at,snapshot,sha256,controller) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(account_id,version) DO NOTHING', [account.id, document.version, user.id, timestamp, snapshot, digest(snapshot), JSON.stringify(controller)]);
            return { json: { acceptances: await accepted() } };
        }
        if (path[0] === 'contracts' && path.length === 2 && method === 'GET') {
            const row = (await client.query('SELECT snapshot,sha256 FROM privacy_acceptances WHERE account_id=$1 AND version=$2', [account.id, path[1]])).rows[0];
            if (!row) throw rentalError('Vertragsnachweis nicht gefunden.', 404);
            if (digest(row.snapshot) !== row.sha256) throw rentalError('Der Vertragsnachweis konnte nicht geprüft werden.', 503);
            return { text: row.snapshot, name: 'domus-avv-abgeschlossen.txt' };
        }
        if (path.join('/') === 'avv' && method === 'GET') return { text: document.text, name: 'domus-avv.txt' };
        if (path.join('/') === 'template' && method === 'PUT') {
            let value;
            try { value = validateNotice(input); } catch (error) { throw rentalError(error.message); }
            await client.query('INSERT INTO privacy_templates(account_id,data,updated_by) VALUES($1,$2,$3) ON CONFLICT(account_id) DO UPDATE SET data=EXCLUDED.data,updated_by=EXCLUDED.updated_by,updated_at=now()', [account.id, JSON.stringify(value), user.id]);
            return { json: { template: value } };
        }
        if (path.join('/') === 'template/pdf' && method === 'GET') {
            const value = (await client.query('SELECT data FROM privacy_templates WHERE account_id=$1', [account.id])).rows[0]?.data;
            if (!value) throw rentalError('Bitte zuerst die Mietervorlage speichern.');
            const problems = noticeProblems(value);
            if (problems.length) throw rentalError(`Bitte vor dem Export ergänzen: ${problems.join('; ')}`);
            return { html: tenantNoticeHtml(value), name: 'datenschutzhinweise-mieter.pdf' };
        }
        throw rentalError('Datenschutzfunktion nicht gefunden.', 404);
    });
    if (result.json) return json(result.json);
    if (result.text !== undefined) {
        if (new URL(request.url).searchParams.get('format') === 'pdf') return attachment(await renderer(env, contractHtml(result.text)), 'application/pdf', result.name.replace('.txt', '.pdf'));
        return attachment(result.text, 'text/plain; charset=utf-8', result.name);
    }
    return attachment(await renderer(env, result.html), 'application/pdf', result.name);
}
