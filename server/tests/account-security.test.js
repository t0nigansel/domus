// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { assistantRequest, PASSWORD_CHECKS_PER_15_MIN } from '../cloud/assistant-api.js';
import { authOptions } from '../cloud/auth.js';
import { revokeOAuthGrants } from '../cloud/mcp-auth.js';
import { PAGE_SECURITY_HEADERS, withPageSecurityHeaders } from '../cloud/routing.js';

describe('page security headers', () => {
    it('prevents framing, restricts scripts and enables HSTS only on HTTPS', () => {
        const page = withPageSecurityHeaders(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }), new Request('https://domus.tgansel.com/mcp/consent'));
        const csp = page.headers.get('Content-Security-Policy');
        expect(csp).toContain("frame-ancestors 'none'");
        expect(csp).toContain("script-src 'self'");
        expect(csp).not.toMatch(/script-src[^;]*unsafe/);
        expect(page.headers.get('X-Frame-Options')).toBe('DENY');
        expect(page.headers.get('Referrer-Policy')).toBe('no-referrer');
        expect(page.headers.get('Strict-Transport-Security')).toContain('max-age=31536000');
        expect(page.headers.get('Content-Type')).toBe('text/html');
        const local = withPageSecurityHeaders(new Response('ok'), new Request('http://localhost:8787/'));
        expect(local.headers.get('Strict-Transport-Security')).toBeNull();
        expect(local.headers.get('Content-Security-Policy')).toBe(PAGE_SECURITY_HEADERS['Content-Security-Policy']);
    });
});

describe('OAuth grant revocation', () => {
    it('deletes tokens and consents only when MCP is enabled', async () => {
        const database = { query: vi.fn() };
        await revokeOAuthGrants({ DOMUS_MCP_ENABLED: 'false' }, database, 'u1');
        expect(database.query).not.toHaveBeenCalled();
        await revokeOAuthGrants({ DOMUS_MCP_ENABLED: 'true' }, database, 'u1');
        expect(database.query.mock.calls.map(([sql, params]) => [sql.match(/"(\w+)"/)[1], params])).toEqual([
            ['oauthAccessToken', ['u1']], ['oauthRefreshToken', ['u1']], ['oauthConsent', ['u1']],
        ]);
    });

    it('revokes MCP grants after a successful password change but not after a failed one', async () => {
        const tables = { user: [], session: [], account: [], verification: [], rateLimit: [], organization: [], member: [], invitation: [] };
        const mail = vi.fn();
        const adapter = memoryAdapter(tables);
        const query = vi.fn();
        // revokeOAuthGrants uses raw SQL on the pg pool; the memory adapter stands in for Better Auth's tables.
        const database = Object.assign((...args) => adapter(...args), { query });
        const options = authOptions({
            BETTER_AUTH_URL: 'http://localhost:8787',
            BETTER_AUTH_SECRET: 'domus-test-secret-at-least-thirty-two-characters',
            PUBLIC_REGISTRATION: 'true',
        }, database, mail);
        // MCP plugins need extra tables; the hook itself is exercised with MCP "enabled" via env below.
        const auth = betterAuth({ ...options, rateLimit: { enabled: false, storage: 'database' }, logger: { disabled: true } });
        const post = (path, body, cookie) => auth.handler(new Request(`http://localhost:8787/api/auth/${path}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8787', ...(cookie ? { Cookie: cookie } : {}) },
            body: JSON.stringify(body),
        }));
        const credentials = { email: 'owner@example.invalid', password: 'a-long-test-password-345' };
        await post('sign-up/email', { ...credentials, name: 'Owner' });
        await auth.handler(new Request(mail.mock.calls[0][0].text.match(/http[^\s]+/)[0]));
        const cookie = (await post('sign-in/email', credentials)).headers.get('set-cookie').split(';')[0];
        // MCP disabled in env: hook must not touch OAuth tables.
        expect((await post('change-password', { currentPassword: credentials.password, newPassword: 'another-long-password-678' }, cookie)).status).toBe(200);
        expect(query).not.toHaveBeenCalled();

        const mcpAuth = betterAuth({ ...authOptions({
            BETTER_AUTH_URL: 'http://localhost:8787',
            BETTER_AUTH_SECRET: 'domus-test-secret-at-least-thirty-two-characters',
            PUBLIC_REGISTRATION: 'true', DOMUS_MCP_ENABLED: 'true',
        }, database, mail), plugins: [], rateLimit: { enabled: false, storage: 'database' }, logger: { disabled: true } });
        const signIn = await mcpAuth.handler(new Request('http://localhost:8787/api/auth/sign-in/email', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8787' },
            body: JSON.stringify({ email: credentials.email, password: 'another-long-password-678' }),
        }));
        const mcpCookie = signIn.headers.get('set-cookie').split(';')[0];
        const change = body => mcpAuth.handler(new Request('http://localhost:8787/api/auth/change-password', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8787', Cookie: mcpCookie },
            body: JSON.stringify(body),
        }));
        expect((await change({ currentPassword: 'wrong-password-000000', newPassword: 'third-long-password-901' })).status).toBe(400);
        expect(query).not.toHaveBeenCalled();
        expect((await change({ currentPassword: 'another-long-password-678', newPassword: 'third-long-password-901' })).status).toBe(200);
        expect(query.mock.calls.map(([sql]) => sql.match(/"(\w+)"/)[1])).toEqual(['oauthAccessToken', 'oauthRefreshToken', 'oauthConsent']);
        expect(query.mock.calls.every(([, params]) => params[0] === tables.user[0].id)).toBe(true);
    });

    it('revokes MCP grants after a password reset via email link', async () => {
        const tables = { user: [], session: [], account: [], verification: [], rateLimit: [], organization: [], member: [], invitation: [] };
        const mail = vi.fn();
        const adapter = memoryAdapter(tables);
        const query = vi.fn();
        const database = Object.assign((...args) => adapter(...args), { query });
        const auth = betterAuth({ ...authOptions({
            BETTER_AUTH_URL: 'http://localhost:8787',
            BETTER_AUTH_SECRET: 'domus-test-secret-at-least-thirty-two-characters',
            PUBLIC_REGISTRATION: 'true', DOMUS_MCP_ENABLED: 'true',
        }, database, mail), plugins: [], rateLimit: { enabled: false, storage: 'database' }, logger: { disabled: true } });
        const post = (path, body) => auth.handler(new Request(`http://localhost:8787/api/auth/${path}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8787' },
            body: JSON.stringify(body),
        }));
        await post('sign-up/email', { email: 'reset@example.invalid', password: 'a-long-test-password-345', name: 'Reset' });
        await post('request-password-reset', { email: 'reset@example.invalid', redirectTo: '/?auth=reset' });
        const resetMail = mail.mock.calls.find(([message]) => message.subject.includes('Passwort'));
        const token = new URL(resetMail[0].text.match(/http[^\s]+/)[0]).pathname.split('/').at(-1);
        expect((await post('reset-password', { token, newPassword: 'brand-new-password-123' })).status).toBe(200);
        expect(query.mock.calls.map(([sql]) => sql.match(/"(\w+)"/)[1])).toEqual(['oauthAccessToken', 'oauthRefreshToken', 'oauthConsent']);
    });
});

describe('account password re-check rate limit', () => {
    function fakeClient() {
        const audit = [];
        const query = vi.fn(async (sql, params = []) => {
            if (sql.startsWith('SELECT deleting')) return { rows: [{ deleting: false }] };
            if (sql.startsWith('SELECT role')) return { rows: [{ role: 'owner' }] };
            if (sql.includes("entity='account-password-check'")) return { rows: [{ count: audit.length }] };
            if (sql.startsWith('INSERT INTO audit_log')) { audit.push(params); return { rows: [] }; }
            return { rows: [] };
        });
        return { query, audit };
    }
    const request = body => new Request('https://domus.tgansel.com/api/account/email', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });

    it(`blocks password guessing after ${PASSWORD_CHECKS_PER_15_MIN} attempts without calling verifyPassword`, async () => {
        const client = fakeClient();
        const auth = { api: {
            verifyPassword: vi.fn(async () => { throw Object.assign(new Error('invalid'), { body: { code: 'INVALID_PASSWORD' } }); }),
            changeEmail: vi.fn(),
        } };
        const call = () => assistantRequest(request({ currentPassword: 'guess', email: 'x@example.invalid' }), {}, client, { id: 'u1' }, { id: 'domus-u1' }, auth);
        for (let attempt = 0; attempt < PASSWORD_CHECKS_PER_15_MIN; attempt++) await expect(call()).rejects.toThrow('invalid');
        await expect(call()).rejects.toMatchObject({ status: 429 });
        expect(auth.api.verifyPassword).toHaveBeenCalledTimes(PASSWORD_CHECKS_PER_15_MIN);
        expect(client.audit.every(params => params[4] === 'account-password-check' && params[2] === 'u1')).toBe(true);
    });
});
