// @vitest-environment node
import { beforeEach, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import db from '../db.js';
import { creationIntent, RECEIPT_RESPONSE_MS, withLocalCreationReceipt } from '../creationReceipts.js';

beforeEach(() => {
    db.data = { properties: [{ id: 'p1', name: 'Flat', occupants: 0 }], tenants: [], leases: [], rentals: [], documents: [], documentFiles: {}, issues: [], contacts: [], costs: [] };
});
const post = (path, body, key = 'test-create-001') => request(app).post(`/api/${path}`).set('Idempotency-Key', key).send(body);

it('replays concurrent tenant creates without repeating occupancy changes', async () => {
    const body = { name: 'Alex', propertyId: 'p1', status: 'Active' };
    const responses = await Promise.all([post('tenants', body), post('tenants', body)]);
    expect(responses.map(r => r.status)).toEqual([201, 201]);
    expect(responses[1].body).toEqual(responses[0].body);
    expect(db.data.tenants).toHaveLength(1);
    expect(db.data.properties[0].occupants).toBe(1);
    expect((await post('tenants', { ...body, name: 'Other' })).status).toBe(409);
});

it('returns the original response after updates and refuses replay after deletion', async () => {
    const body = { name: 'Water', amount: 10 };
    const first = await post('costs', body);
    await request(app).put(`/api/costs/${first.body.id}`).send({ name: 'Updated' });
    expect((await post('costs', body)).body).toEqual(first.body);
    await request(app).delete(`/api/costs/${first.body.id}`);
    expect((await post('costs', body)).status).toBe(409);
    expect(db.data.costs).toHaveLength(0);
});

it('does not reserve failed attempts and supports callers without a key', async () => {
    expect((await post('costs', { name: 'Invalid', amount: -1 })).status).toBe(400);
    expect((await post('costs', { name: 'Valid', amount: 1 })).status).toBe(201);
    for (let i = 0; i < 2; i++) expect((await request(app).post('/api/costs').send({ name: 'Intentional duplicate', amount: 2 })).status).toBe(201);
    expect(db.data.costs).toHaveLength(3);
});

it('canonicalizes property order, checks paths and validates key length', () => {
    const intent = creationIntent('POST', '/costs', 'valid-key-1', { name: 'Water', amount: 10 });
    expect(creationIntent('POST', '/costs', 'valid-key-1', { amount: 10, name: 'Water' })).toEqual(intent);
    expect(creationIntent('POST', '/contacts', 'valid-key-1', { name: 'Water', amount: 10 }).hash).not.toBe(intent.hash);
    expect(creationIntent('POST', '/jobs', 'valid-key-1', {})).toBeNull();
    expect(() => creationIntent('POST', '/costs', 'bad', {})).toThrow();
});

it('retains an expired tombstone instead of recreating a record', () => {
    const data = {};
    const intent = creationIntent('POST', '/costs', 'valid-key-1', {});
    withLocalCreationReceipt(data, intent, () => ({ id: 'original' }));
    data.creationReceipts[intent.key].created_at = new Date(Date.now() - RECEIPT_RESPONSE_MS - 1).toISOString();
    expect(() => withLocalCreationReceipt(data, intent, () => { throw new Error('must not create'); })).toThrow(/bereits verarbeitet/);
});

it('replays rental creation and application creation', async () => {
    const body = { propertyId: 'p1', title: 'Rental', availableFrom: '2027-01-01', coldRent: 700, utilities: 100, deposit: 1400 };
    const first = await post('rentals', body);
    expect(first.status).toBe(201);
    expect((await post('rentals', body)).body).toEqual(first.body);
    const path = `rentals/${first.body.id}/applications`;
    const application = { parties: [{ name: 'Alex' }], status: 'Interested' };
    const saved = await post(path, application, 'application-key-1');
    expect(saved.status).toBe(201);
    expect((await post(path, application, 'application-key-1')).body).toEqual(saved.body);
    expect(db.data.rentals).toHaveLength(1);
    expect(db.data.rentals[0].applications).toHaveLength(1);
});
