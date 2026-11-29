// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { accountAction, entities, loadData } from '../cloud/store.js';
import { domainRequest } from '../cloud/domain-api.js';

vi.mock('../cloud/assistant-api.js', () => ({ assistantRequest: async () => null }));

const account = { id: 'domus-user', name: 'Test account', deleting: false };
const env = { BETTER_AUTH_URL: 'https://domus.example' };
const user = { id: 'user', name: 'Owner', emailVerified: true };

function database() {
    const tables = {
        properties: [{ id: 'p1', name: 'Apartment', status: 'Vacant', occupants: 0 }],
        tenants: [{ id: 't1', name: 'Tenant', status: 'Past' }, { id: 'legacy', name: 'Legacy tenant' }],
        leases: [{ id: 'l1', propertyId: 'p1', tenantIds: ['t1'], start: '2000-01-01', end: null, coldRentCents: 75000, utilitiesCents: 15000 }],
        rentals: [{ id: 'r1', propertyId: 'p1', applications: [], viewings: [] }],
        documents: [{ id: 'd1', name: 'lease.pdf', hasFile: true }],
        issues: [{ id: 'i1', title: 'Tap' }],
        costs: [{ id: 'c1', name: 'Insurance', amount: 100, tenantIds: [], propertyIds: [], issueIds: [] }],
        contacts: [{ id: 'contact1', name: 'Plumber' }],
    };
    const file = { name: 'lease.pdf', mime: 'application/pdf', key: 'domus-user/d1', bytes: 7, hash: '0'.repeat(64) };
    const client = { query: vi.fn(async sql => {
        if (sql.startsWith('SELECT a.id, o.name')) return { rows: [account] };
        if (sql.startsWith('SELECT role FROM member')) return { rows: [{ role: 'owner' }] };
        if (sql.startsWith('SELECT entity, data FROM')) {
            return { rows: [...sql.matchAll(/FROM (\w+) WHERE account_id = \$1/g)]
                .flatMap(([, entity]) => tables[entity].map(data => ({ entity, data: structuredClone(data) }))) };
        }
        if (sql.startsWith('SELECT id, data FROM document_files')) return { rows: [{ id: 'd1', data: file }] };
        return { rows: [] };
    }) };
    return { client, tables };
}

function selectedTables(client) {
    return client.query.mock.calls
        .filter(([sql]) => sql.startsWith('SELECT entity, data FROM'))
        .flatMap(([sql]) => [...sql.matchAll(/FROM (\w+) WHERE account_id = \$1/g)].map(([, table]) => table));
}

afterEach(() => vi.restoreAllMocks());

describe('Account read dependencies', () => {
    it.each([
        ['contacts', ['contacts']],
        ['costs', ['costs']],
        ['issues', ['issues']],
        ['documents', ['documents']],
        ['properties', ['properties', 'tenants', 'leases']],
        ['tenants', ['properties', 'tenants', 'leases']],
        ['rentals', ['rentals', 'leases', 'tenants']],
    ])('loads only dependencies for GET /%s inside the read-only account transaction', async (resource, expected) => {
        const { client } = database();
        const response = await domainRequest(new Request(`${env.BETTER_AUTH_URL}/api/${resource}`), env, client, user, {});
        expect(response.status).toBe(200);
        expect(selectedTables(client)).toEqual(expected);
        const queries = client.query.mock.calls.map(([sql]) => sql);
        expect(queries).toContain('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        expect(queries).toContain("SELECT set_config('app.account_id', $1, true), set_config('statement_timeout', $2, true)");
        expect(queries.some(sql => sql.includes('document_files'))).toBe(false);
        expect(queries.some(sql => sql.includes('assistant_records'))).toBe(false);
        expect(client.query.mock.calls.find(([sql]) => sql.startsWith('SELECT entity, data FROM'))[1]).toEqual([account.id]);
        const body = await response.json();
        if (resource === 'properties') expect(body[0]).toMatchObject({ status: 'Occupied', occupants: 1, coldRent: 750, nebenkosten: 150 });
        if (resource === 'tenants') expect(body[0]).toMatchObject({ propertyName: 'Apartment', status: 'Active', leaseManaged: true });
        if (resource === 'rentals') {
            expect(body.rentals).toHaveLength(1);
            expect(body.leases[0].status).toBe('Active');
            expect(body.legacyTenants.map(tenant => tenant.id)).toEqual(['legacy']);
        }
    });

    it('loads document metadata and file metadata together for a download', async () => {
        const { client } = database();
        const get = vi.fn(async () => ({ body: 'fixture', size: 7 }));
        const response = await domainRequest(new Request(`${env.BETTER_AUTH_URL}/api/files/d1/content`), { ...env, FILES: { get } }, client, user, {});
        expect(await response.text()).toBe('fixture');
        expect(selectedTables(client)).toEqual(['documents']);
        expect(get).toHaveBeenCalledWith('domus-user/d1');
        expect(client.query.mock.calls.some(([sql]) => sql.startsWith('SELECT id, data FROM document_files'))).toBe(true);
    });

    it('preserves full snapshots by default and rejects unknown table names', async () => {
        const { client } = database();
        const data = await loadData(client, account.id);
        expect(selectedTables(client)).toEqual(entities);
        expect(data.documentFiles.d1.key).toBe('domus-user/d1');
        client.query.mockClear();
        await expect(loadData(client, account.id, ['unknown_table'])).rejects.toThrow('Unknown account data selection');
        expect(client.query).not.toHaveBeenCalled();
    });

    it('does not clone read-only snapshots, but keeps a full independent snapshot for writes', async () => {
        // Empty results isolate the accountAction clone from fixture row construction.
        const client = { query: vi.fn(async sql => ({ rows: sql.startsWith('SELECT role FROM member') ? [{ role: 'owner' }] : [] })) };
        const clone = vi.spyOn(globalThis, 'structuredClone');
        await accountAction(client, account, user.id, async data => data.contacts, null, ['contacts']);
        expect(clone).not.toHaveBeenCalled();
        expect(selectedTables(client)).toEqual(['contacts']);
        client.query.mockClear();
        await accountAction(client, account, user.id, async data => {
            data.contacts.push({ id: 'new', name: 'New contact' });
        }, { action: 'POST', entity: 'contacts' }, ['contacts']);
        expect(clone).toHaveBeenCalledOnce();
        expect(selectedTables(client)).toEqual(entities);
        expect(client.query.mock.calls.some(([sql]) => sql.startsWith('SELECT id, data FROM document_files'))).toBe(true);
        expect(client.query.mock.calls.some(([sql]) => sql.startsWith('INSERT INTO contacts'))).toBe(true);
        expect(client.query.mock.calls.some(([sql]) => sql.startsWith('INSERT INTO audit_log'))).toBe(true);
        expect(client.query.mock.calls.at(-1)).toEqual(['COMMIT']);
    });
});
