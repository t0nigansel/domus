// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createCloudApp } from '../cloud/app.js';
import { withAccountTransaction } from '../cloud/database.js';
import { authOptions, missingAuthSettings } from '../cloud/auth.js';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { betterAuth } from 'better-auth';

describe('Cloud isolation from local storage', () => {
    const app = createCloudApp({ DOMUS_ENV: 'preview' });
    it('exposes liveness but keeps data and documentation closed', async () => {
        expect((await request(app).get('/api/health')).body).toEqual({ service: 'domus', environment: 'preview', status: 'setup' });
        for (const path of ['/api/properties', '/api/tenants', '/api/files/raw-files', '/api/rentals', '/api/unknown']) {
            const response = await request(app).get(path);
            expect(response.status).toBe(503);
            expect(response.headers['cache-control']).toBe('no-store');
        }
        expect((await request(app).post('/api/files/upload').send({ base64: 'dGVzdA==' })).status).toBe(503);
        expect((await request(app).get('/api-docs')).status).toBe(404);
    });
});

describe('Transaction-scoped account context', () => {
    it('rolls back failed operations and never accepts missing account context', async () => {
        const client = { query: vi.fn().mockResolvedValue({ rows: [] }) };
        await expect(withAccountTransaction(client, '', () => {})).rejects.toThrow('Account ID');
        expect(client.query).not.toHaveBeenCalled();
        const failure = new Error('constraint failed');
        await expect(withAccountTransaction(client, 'account-a', async () => { throw failure; })).rejects.toBe(failure);
        expect(client.query.mock.calls).toEqual([
            ['BEGIN'], ["SELECT set_config('app.account_id', $1, true), set_config('statement_timeout', $2, true)", ['account-a', '10000']], ['ROLLBACK'],
        ]);
    });
});

describe('Registration policy', () => {
    it('requires database, mail and a sufficiently long secret before activation', () => {
        expect(missingAuthSettings({})).toContain('HYPERDRIVE');
        expect(missingAuthSettings({ BETTER_AUTH_SECRET: 'short' })).toContain('BETTER_AUTH_SECRET_LENGTH');
        expect(missingAuthSettings({ PUBLIC_REGISTRATION: 'true' })).not.toContain('PILOT_EMAILS');
        expect(missingAuthSettings({ PUBLIC_REGISTRATION: 'false' })).toContain('PILOT_EMAILS');
    });
    it('rejects registration outside the pilot and requires email verification for invited users', async () => {
        const database = { user: [], session: [], account: [], verification: [], rateLimit: [], organization: [], member: [], invitation: [] };
        const mail = vi.fn();
        const options = authOptions({
            BETTER_AUTH_URL: 'http://localhost:8787',
            BETTER_AUTH_SECRET: 'domus-test-secret-at-least-thirty-two-characters',
            PILOT_EMAILS: 'invited@example.invalid',
        }, memoryAdapter(database), mail);
        // No external services or shared test state; production uses DB rate limits.
        const auth = betterAuth({ ...options, rateLimit: { enabled: false, storage: 'database' }, logger: { disabled: true } });
        const signup = email => auth.handler(new Request('http://localhost:8787/api/auth/sign-up/email', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8787' },
            body: JSON.stringify({ email, name: 'Pilot Test', password: 'a-long-test-password-345' }),
        }));
        expect((await signup('outsider@example.invalid')).status).toBe(403);
        expect(database.user).toHaveLength(0);
        const invited = await signup('invited@example.invalid');
        expect(invited.status).toBe(200);
        expect(database.user).toHaveLength(1);
        expect(database.user[0].emailVerified).toBe(false);
        expect(mail).toHaveBeenCalledOnce();
        expect(invited.headers.get('set-cookie')).toBeNull();
    });
    it('allows public signup, requires verification and limits signup attempts per IP', async () => {
        const database = { user: [], session: [], account: [], verification: [], rateLimit: [], organization: [], member: [], invitation: [] };
        const mail = vi.fn();
        const auth = betterAuth({ ...authOptions({
            BETTER_AUTH_URL: 'http://localhost:8787',
            BETTER_AUTH_SECRET: 'domus-test-secret-at-least-thirty-two-characters',
            PUBLIC_REGISTRATION: 'true',
        }, memoryAdapter(database), mail), logger: { disabled: true } });
        const post = (path, body, ip = '192.0.2.1') => auth.handler(new Request(`http://localhost:8787/api/auth/${path}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8787', 'cf-connecting-ip': ip },
            body: JSON.stringify(body),
        }));
        const credentials = { email: 'public@example.invalid', password: 'a-long-test-password-345' };
        const signup = await post('sign-up/email', { ...credentials, name: 'Public Test' });
        expect(signup.status).toBe(200);
        expect(signup.headers.get('set-cookie')).toBeNull();
        expect(database.user[0].emailVerified).toBe(false);
        expect((await post('sign-in/email', credentials)).status).toBe(403);
        expect(mail).toHaveBeenCalledOnce();
        const verificationURL = mail.mock.calls[0][0].text.match(/http[^\s]+/)[0];
        expect((await auth.handler(new Request(verificationURL))).status).toBeLessThan(400);
        expect(database.user[0].emailVerified).toBe(true);
        expect((await post('sign-in/email', credentials)).status).toBe(200);
        for (let attempt = 0; attempt < 4; attempt++) {
            expect((await post('sign-up/email', {})).status).not.toBe(429);
        }
        expect((await post('sign-up/email', {})).status).toBe(429);
        expect((await post('sign-up/email', {}, '192.0.2.2')).status).not.toBe(429);
    });
});
