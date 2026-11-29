// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import db from '../db.js';
import { changeEntity } from '../entityOperations.js';

beforeEach(() => {
    db.data = { properties: [{ id: 'p1', name: 'Wohnung 1', occupants: 0 }, { id: 'p2', name: 'Wohnung 2', occupants: 0 }], tenants: [], leases: [], rentals: [], documents: [], documentFiles: {}, issues: [], contacts: [], costs: [] };
});

describe('Shared entity mutations', () => {
    it('updates legacy occupants with tenant creation, moving, ending and deletion', () => {
        const tenant = changeEntity(db.data, 'tenants', 'POST', 't1', { name: 'Alex', propertyId: 'p1', status: 'Active' });
        expect(db.data.properties.map(p => p.occupants)).toEqual([1, 0]);
        changeEntity(db.data, 'tenants', 'PUT', tenant.id, { propertyId: 'p2' });
        expect(db.data.properties.map(p => p.occupants)).toEqual([0, 1]);
        changeEntity(db.data, 'tenants', 'PUT', tenant.id, { status: 'Past' });
        expect(db.data.properties.map(p => p.occupants)).toEqual([0, 0]);
        changeEntity(db.data, 'tenants', 'PUT', tenant.id, { status: 'Active' });
        changeEntity(db.data, 'tenants', 'DELETE', tenant.id);
        expect(db.data.properties.map(p => p.occupants)).toEqual([0, 0]);
    });

    it('rejects invalid related changes without altering either record', () => {
        const tenant = changeEntity(db.data, 'tenants', 'POST', 't1', { name: 'Alex', propertyId: 'p1', status: 'Active' });
        const before = structuredClone(db.data);
        expect(() => changeEntity(db.data, 'tenants', 'PUT', tenant.id, { propertyId: 'missing' })).toThrow();
        expect(db.data).toEqual(before);
    });

    it('preserves linked records and occupants when deletion is rejected', () => {
        changeEntity(db.data, 'tenants', 'POST', 't1', { name: 'Alex', propertyId: 'p1', status: 'Active' });
        db.data.costs = [{ id: 'c1', name: 'Kosten', amount: 20, tenantIds: ['t1'], propertyIds: ['p2'] }];
        const before = structuredClone(db.data);
        expect(() => changeEntity(db.data, 'tenants', 'DELETE', 't1')).toThrow(/Kosten/);
        expect(() => changeEntity(db.data, 'properties', 'DELETE', 'p2')).toThrow(/Kosten/);
        expect(db.data).toEqual(before);
    });

    it('uses the same validation and referential rules through the local HTTP adapter', async () => {
        expect((await request(app).post('/api/costs').send({ name: 'Negative', amount: -1 })).status).toBe(400);
        expect((await request(app).post('/api/tenants').send({ name: 'Alex', propertyId: 'missing' })).status).toBe(404);
        expect((await request(app).post('/api/tenants').send({ id: 't1', name: 'Alex', propertyId: 'p1', status: 'Active' })).status).toBe(201);
        expect(db.data.properties[0].occupants).toBe(1);
        expect((await request(app).post('/api/tenants').send({ id: 't1', name: 'Duplicate' })).status).toBe(409);
        expect((await request(app).delete('/api/properties/p1')).status).toBe(409);
        expect((await request(app).delete('/api/tenants/t1')).status).toBe(200);
        expect(db.data.properties[0].occupants).toBe(0);
    });
});
