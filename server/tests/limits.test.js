// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { ACCOUNT_DATA_BYTES, ENTITY_LIMITS, PER_RENTAL_LIMITS, WRITES_PER_HOUR, assertAccountLimits, assertAssistantRecordLimit, assertWriteRate } from '../cloud/limits.js';
import { accountAction, emptyData } from '../cloud/store.js';
import { authOptions, missingAuthSettings } from '../cloud/auth.js';
import { verifyTurnstile } from '../cloud/turnstile.js';
import { pageContentSecurityPolicy } from '../cloud/routing.js';

const rows = (count, extra = {}) => Array.from({ length: count }, (_, index) => ({ id: `r${index}`, ...extra }));

describe('account data limits', () => {
    it('rejects growth beyond an entity limit but allows edits and deletes on over-limit accounts', () => {
        const before = { ...emptyData(), contacts: rows(ENTITY_LIMITS.contacts) };
        expect(() => assertAccountLimits(before, { ...before, contacts: rows(ENTITY_LIMITS.contacts + 1) })).toThrow(expect.objectContaining({ status: 413 }));
        const overLimit = { ...emptyData(), contacts: rows(ENTITY_LIMITS.contacts + 5) };
        expect(() => assertAccountLimits(overLimit, { ...overLimit, contacts: rows(ENTITY_LIMITS.contacts + 4) })).not.toThrow();
        expect(() => assertAccountLimits(overLimit, structuredClone(overLimit))).not.toThrow();
    });

    it('limits applications per rental', () => {
        const rental = count => ({ ...emptyData(), rentals: [{ id: 'rent', applications: rows(count), viewings: [] }] });
        expect(() => assertAccountLimits(rental(PER_RENTAL_LIMITS.applications), rental(PER_RENTAL_LIMITS.applications + 1))).toThrow(expect.objectContaining({ status: 413 }));
        expect(() => assertAccountLimits(rental(1), rental(2))).not.toThrow();
    });

    it('caps total stored data volume, ignoring attached building context', () => {
        const big = 'x'.repeat(10000);
        const after = { ...emptyData(), costs: rows(Math.ceil(ACCOUNT_DATA_BYTES / 10000) + 1, { note: big }) };
        expect(() => assertAccountLimits(emptyData(), after)).toThrow(expect.objectContaining({ status: 413 }));
        const withBuildings = { ...emptyData(), buildings: rows(Math.ceil(ACCOUNT_DATA_BYTES / 10000) + 1, { note: big }) };
        expect(() => assertAccountLimits(emptyData(), withBuildings)).not.toThrow();
    });

    it('enforces write rate and assistant record caps from the database counts', async () => {
        const client = count => ({ query: vi.fn(async () => ({ rows: [{ count }] })) });
        await expect(assertWriteRate(client(WRITES_PER_HOUR - 1), 'a')).resolves.toBeUndefined();
        await expect(assertWriteRate(client(WRITES_PER_HOUR), 'a')).rejects.toMatchObject({ status: 429 });
        await expect(assertAssistantRecordLimit(client(500), 'a', 'buildings')).rejects.toMatchObject({ status: 413 });
    });

    it('applies limits inside accountAction before anything is saved', async () => {
        const client = { query: vi.fn(async sql => ({ rows: sql.startsWith('SELECT role FROM member') ? [{ role: 'owner' }] : sql.includes('count(*)') ? [{ count: 0 }] : [] })) };
        const action = data => { data.contacts.push(...rows(ENTITY_LIMITS.contacts + 1)); };
        await expect(accountAction(client, { id: 'domus-u1' }, 'u1', action, { action: 'POST', entity: 'contacts' })).rejects.toMatchObject({ status: 413 });
        const sql = client.query.mock.calls.map(([query]) => query);
        expect(sql.some(query => query.startsWith('INSERT INTO contacts'))).toBe(false);
        expect(sql.at(-1)).toBe('ROLLBACK');
        expect(sql.some(query => query.includes("set_config('statement_timeout'"))).toBe(true);
    });
});

describe('Turnstile', () => {
    const env = { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'secret' };
    it('is inactive without keys and rejects half configuration', async () => {
        expect(await verifyTurnstile({}, undefined)).toBe(true);
        expect(missingAuthSettings({ TURNSTILE_SITE_KEY: 'site' })).toContain('TURNSTILE');
        expect(missingAuthSettings(env)).not.toContain('TURNSTILE');
    });
    it('verifies tokens with Cloudflare and fails closed on errors', async () => {
        const ok = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
        expect(await verifyTurnstile(env, 'token', '192.0.2.1', ok)).toBe(true);
        const body = ok.mock.calls[0][1].body;
        expect([body.get('secret'), body.get('response'), body.get('remoteip')]).toEqual(['secret', 'token', '192.0.2.1']);
        expect(await verifyTurnstile(env, '', null, ok)).toBe(false);
        expect(await verifyTurnstile(env, 'token', null, async () => ({ ok: true, json: async () => ({ success: false }) }))).toBe(false);
        expect(await verifyTurnstile(env, 'token', null, async () => { throw new Error('network'); })).toBe(false);
    });
    it('blocks signup without a valid token when enabled', async () => {
        const tables = { user: [], session: [], account: [], verification: [], rateLimit: [], organization: [], member: [], invitation: [] };
        const auth = betterAuth({ ...authOptions({
            BETTER_AUTH_URL: 'http://localhost:8787', BETTER_AUTH_SECRET: 'domus-test-secret-at-least-thirty-two-characters',
            PUBLIC_REGISTRATION: 'true', ...env,
        }, memoryAdapter(tables), vi.fn()), rateLimit: { enabled: false, storage: 'database' }, logger: { disabled: true } });
        const signup = token => auth.handler(new Request('http://localhost:8787/api/auth/sign-up/email', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8787', ...(token ? { 'X-Turnstile-Token': token } : {}) },
            body: JSON.stringify({ email: 'bot@example.invalid', name: 'Bot', password: 'a-long-test-password-345' }),
        }));
        const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: false }) }));
        vi.stubGlobal('fetch', fetchMock);
        try {
            const missing = await signup();
            expect(missing.status).toBe(400);
            expect((await missing.json()).code).toBe('TURNSTILE_FAILED');
            expect((await signup('bad')).status).toBe(400);
            expect(tables.user).toHaveLength(0);
            fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ success: true }) }));
            expect((await signup('good')).status).toBe(200);
            expect(tables.user).toHaveLength(1);
        } finally { vi.unstubAllGlobals(); }
    });
    it('allows the Turnstile origin in the CSP only when enabled', () => {
        expect(pageContentSecurityPolicy()).not.toContain('challenges.cloudflare.com');
        expect(pageContentSecurityPolicy({ turnstile: true })).toMatch(/script-src 'self' https:\/\/challenges\.cloudflare\.com/);
    });
});
