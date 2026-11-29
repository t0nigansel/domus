import { rentalError } from '../../src/domain/rentals.js';
import { accessDraft, accessDraftText, applyErasure, collectPersonData, erasurePlan, findPersons, parseRef, rectifyPerson } from '../../src/domain/personData.js';
import { cleanupCandidates } from '../../src/domain/applicantData.js';
import { accountAction } from './store.js';
import { recordList } from './assistant-store.js';
import { readJson } from './files.js';

const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

// Every route works inside the caller's own account transaction (RLS + explicit account_id),
// so a reference from another account resolves to "not found" like any unknown id.
export async function personRequest(request, client, user, account) {
    const url = new URL(request.url);
    const [, , ref, action] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const method = request.method;
    const input = ['POST', 'PUT'].includes(method) ? await readJson(request) : null;
    if (ref && ref !== 'cleanup') parseRef(ref);
    const write = (method === 'PUT' && ref && !action) || (method === 'POST' && action === 'erasure');
    const audit = write ? { action: method === 'PUT' ? 'RECTIFY' : 'ERASE', entity: 'persons' } : null;
    return accountAction(client, account, user.id, async data => {
        const statements = () => recordList(client, account.id, 'utility-statements');
        if (method === 'GET' && !ref) {
            const query = url.searchParams.get('q') || '';
            if (query.trim().length < 2) throw rentalError('Bitte mindestens zwei Zeichen eingeben.');
            return json(findPersons(data, query));
        }
        if (method === 'GET' && ref === 'cleanup' && !action) return json(cleanupCandidates(data));
        if (method === 'GET' && !action) return json(collectPersonData(data, ref, { statements: await statements() }));
        if (method === 'POST' && action === 'access-draft') {
            const notice = (await client.query('SELECT data FROM privacy_templates WHERE account_id=$1', [account.id])).rows[0]?.data || {};
            const decisions = input?.decisions && typeof input.decisions === 'object' && !Array.isArray(input.decisions) ? input.decisions : {};
            const draft = accessDraft(collectPersonData(data, ref, { statements: await statements() }), notice, decisions);
            if (url.searchParams.get('format') === 'text') return new Response(accessDraftText(draft), { headers: {
                'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
                'Content-Disposition': 'attachment; filename="auskunft-entwurf.txt"' } });
            return json(draft);
        }
        if (method === 'GET' && action === 'erasure') return json(erasurePlan(data, ref, { statements: await statements() }));
        if (method === 'POST' && action === 'erasure') {
            const parsed = parseRef(ref);
            const result = applyErasure(data, ref, input?.planId, input?.decisions, { statements: await statements() });
            // Stored idempotency responses may still hold a copy of the removed data.
            const targets = [parsed.tenantId, parsed.rentalId, ...result.files].filter(Boolean);
            await client.query('UPDATE creation_receipts SET response=NULL WHERE account_id=$1 AND target_id = ANY($2::text[])', [account.id, targets]);
            return json(result);
        }
        if (method === 'PUT' && !action) return json(rectifyPerson(data, ref, input));
        throw rentalError('Funktion nicht gefunden.', 404);
    }, audit);
}
