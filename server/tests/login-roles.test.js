// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { authOptions } from '../cloud/auth.js';
import { FREE_ATTEMPTS, MAX_LOCK_MS, lockDuration } from '../cloud/login-backoff.js';
import { assistantRequest } from '../cloud/assistant-api.js';

const URL_BASE = 'http://localhost:8787';
const PASSWORD = 'a-long-test-password-345';

async function setup() {
    const tables = { user: [], session: [], account: [], verification: [], rateLimit: [], organization: [], member: [], invitation: [] };
    const auth = betterAuth({ ...authOptions({
        BETTER_AUTH_URL: URL_BASE, BETTER_AUTH_SECRET: 'domus-test-secret-at-least-thirty-two-characters', PUBLIC_REGISTRATION: 'true',
    }, memoryAdapter(tables), vi.fn()), rateLimit: { enabled: false, storage: 'database' }, logger: { disabled: true } });
    await auth.api.signUpEmail({ body: { email: 'owner@example.invalid', name: 'Owner', password: PASSWORD } });
    tables.user[0].emailVerified = true;
    const signIn = (email, password) => auth.handler(new Request(`${URL_BASE}/api/auth/sign-in/email`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Origin: URL_BASE }, body: JSON.stringify({ email, password }),
    }));
    return { tables, signIn };
}

describe('per-email login backoff', () => {
    it('grows exponentially after the free attempts and is capped', () => {
        expect(lockDuration(FREE_ATTEMPTS - 1)).toBe(0);
        expect(lockDuration(FREE_ATTEMPTS)).toBe(30000);
        expect(lockDuration(FREE_ATTEMPTS + 1)).toBe(60000);
        expect(lockDuration(FREE_ATTEMPTS + 20)).toBe(MAX_LOCK_MS);
    });

    it('locks an address after repeated wrong passwords, even for the right one, regardless of case', async () => {
        const { tables, signIn } = await setup();
        for (let attempt = 0; attempt < FREE_ATTEMPTS; attempt++) {
            expect((await signIn('owner@example.invalid', 'wrong-password-0000')).status).toBe(401);
        }
        const locked = await signIn('OWNER@example.invalid', PASSWORD);
        expect(locked.status).toBe(429);
        expect((await locked.json()).code).toBe('LOGIN_LOCKED');
        expect(Number(locked.headers.get('Retry-After'))).toBeGreaterThan(0);
        // The lock itself must not count as a further failure, and the raw address is never stored.
        expect(tables.rateLimit).toHaveLength(1);
        expect(tables.rateLimit[0].count).toBe(FREE_ATTEMPTS);
        expect(tables.rateLimit[0].key).not.toContain('owner');
    });

    it('lets the right password in after the lock expires and clears the counter', async () => {
        const { tables, signIn } = await setup();
        for (let attempt = 0; attempt < FREE_ATTEMPTS; attempt++) await signIn('owner@example.invalid', 'wrong-password-0000');
        tables.rateLimit[0].lastRequest = Date.now() - lockDuration(FREE_ATTEMPTS) - 1000;
        expect((await signIn('owner@example.invalid', PASSWORD)).status).toBe(200);
        expect(tables.rateLimit).toHaveLength(0);
    });

    it('forgets old failures after an hour and counts unknown addresses the same way', async () => {
        const { tables, signIn } = await setup();
        for (let attempt = 0; attempt < FREE_ATTEMPTS; attempt++) await signIn('ghost@example.invalid', 'wrong-password-0000');
        expect((await signIn('ghost@example.invalid', 'wrong-password-0000')).status).toBe(429);
        tables.rateLimit[0].lastRequest = Date.now() - 61 * 60 * 1000;
        expect((await signIn('ghost@example.invalid', 'wrong-password-0000')).status).toBe(401);
        expect(tables.rateLimit[0].count).toBe(1);
    });
});

describe('owner-only account actions', () => {
    const client = role => ({ query: vi.fn(async sql => {
        if (sql.startsWith('SELECT deleting')) return { rows: [{ deleting: false }] };
        if (sql.startsWith('SELECT role FROM member')) return { rows: [{ role }] };
        if (sql.includes('count(*)')) return { rows: [{ count: 0 }] };
        return { rows: [] };
    }) });
    const post = (path, body) => new Request(`https://example.invalid/api/account/${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });

    it.each(['member', 'admin'])('refuses export and deletion for a %s before checking the password', async role => {
        const db = client(role);
        const auth = { api: { verifyPassword: vi.fn() } };
        const env = { ASSISTANT_WORKFLOW: { get: vi.fn(), create: vi.fn() } };
        await expect(assistantRequest(post('export', { requestKey: 'k1' }), env, db, { id: 'u2' }, { id: 'a1' }, auth)).rejects.toMatchObject({ status: 403 });
        await expect(assistantRequest(post('delete', { currentPassword: PASSWORD, confirmation: 'KONTO LÖSCHEN', requestKey: 'k2' }), env, db, { id: 'u2' }, { id: 'a1' }, auth)).rejects.toMatchObject({ status: 403 });
        expect(auth.api.verifyPassword).not.toHaveBeenCalled();
        const sql = db.query.mock.calls.map(([query]) => query);
        expect(sql.some(query => query.startsWith('INSERT'))).toBe(false);
        expect(env.ASSISTANT_WORKFLOW.create).not.toHaveBeenCalled();
    });

    it('still lets members manage their own password', async () => {
        const db = client('member');
        const auth = { api: { verifyPassword: vi.fn(), changePassword: vi.fn(async () => new Response('{}')) } };
        await assistantRequest(post('password', { currentPassword: PASSWORD, password: `${PASSWORD}-new` }), {}, db, { id: 'u2' }, { id: 'a1' }, auth);
        expect(auth.api.changePassword).toHaveBeenCalledOnce();
    });
});
