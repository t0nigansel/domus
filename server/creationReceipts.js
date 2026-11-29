import { createHash } from 'node:crypto';
import { rentalError } from '../src/domain/rentals.js';
import { isCreationRequest, stableJson } from '../src/domain/idempotency.js';

export const RECEIPT_RESPONSE_MS = 24 * 60 * 60 * 1000;

export function creationIntent(method, path, key, input) {
    if (!isCreationRequest(method, path) || !key) return null;
    if (!/^[A-Za-z0-9._:-]{8,200}$/.test(key)) throw rentalError('Ungültige Wiederholungskennung.');
    const hash = value => createHash('sha256').update(value).digest('hex');
    return { key: hash(key), hash: hash(`${path}\n${stableJson(input)}`), resource: path.split('/')[1] };
}

function replay(receipt, intent) {
    if (receipt.request_hash !== intent.hash) throw rentalError('Diese Wiederholungskennung gehört zu einer anderen Anfrage.', 409);
    if (receipt.response == null || Date.now() - new Date(receipt.created_at).getTime() >= RECEIPT_RESPONSE_MS) {
        throw rentalError('Dieser Vorgang wurde bereits verarbeitet. Bitte die Übersicht aktualisieren.', 409);
    }
    return structuredClone(receipt.response);
}

// Called inside the existing account write transaction and lock, after authorization.
export async function withCreationReceipt(client, accountId, userId, intent, action) {
    if (!intent) return action();
    const previous = await client.query('SELECT request_hash,response,status,created_at FROM creation_receipts WHERE account_id=$1 AND user_id=$2 AND request_key=$3', [accountId, userId, intent.key]);
    if (previous.rows.length) return Response.json(replay(previous.rows[0], intent), {
        status: previous.rows[0].status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
    const response = await action();
    if (!response.ok) return response;
    const result = await response.clone().json();
    await client.query('INSERT INTO creation_receipts(account_id,user_id,request_key,request_hash,resource,target_id,status,response) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
        [accountId, userId, intent.key, intent.hash, intent.resource, result.id || null, response.status, JSON.stringify(result)]);
    return response;
}

// Local JSON storage uses the same rules; its caller commits this draft atomically.
export function withLocalCreationReceipt(data, intent, action) {
    if (!intent) return action();
    const previous = data.creationReceipts?.[intent.key];
    if (previous) return replay(previous, intent);
    const result = action();
    data.creationReceipts ||= {};
    data.creationReceipts[intent.key] = { request_hash: intent.hash, resource: intent.resource, target_id: result.id || null, response: structuredClone(result), created_at: new Date().toISOString() };
    // Retain hash tombstones, but discard old response copies instead of allowing duplicates.
    for (const receipt of Object.values(data.creationReceipts)) if (Date.now() - new Date(receipt.created_at).getTime() >= RECEIPT_RESPONSE_MS) receipt.response = null;
    return result;
}

export function invalidateLocalCreationReceipts(data, resource, id) {
    for (const receipt of Object.values(data.creationReceipts || {})) if (receipt.resource === resource && receipt.target_id === id) receipt.response = null;
}
