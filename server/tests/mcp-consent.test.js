// @vitest-environment node
import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { authOptions } from '../cloud/auth.js';
import { redirectTrust, mcpAccountRequest } from '../cloud/mcp-auth.js';

const BASE = 'http://localhost:8787';

describe('MCP redirect trust', () => {
    it.each([
        ['https://claude.ai/api/mcp/auth_callback', 'trusted'],
        ['https://chatgpt.com/connector/oauth/cb', 'trusted'],
        ['http://localhost:6274/oauth/callback', 'local'],
        ['http://127.0.0.1:33418/cb', 'local'],
        ['cursor://anysphere.cursor-mcp/oauth/callback', 'local'],
        ['https://claude.ai.evil.example/cb', 'unverified'],
        ['https://evil.example/claude.ai', 'unverified'],
        ['http://claude.ai/cb', 'unverified'],
        ['https://claude.ai:8443/cb', 'unverified'],
        ['not a url', 'unverified'],
    ])('%s → %s', (uri, level) => expect(redirectTrust(uri).level).toBe(level));

    it('accepts additional operator-configured hosts', () => {
        expect(redirectTrust('https://mcp.partner.example/cb', { MCP_TRUSTED_REDIRECT_HOSTS: 'mcp.partner.example' }).level).toBe('trusted');
    });
});

async function setup() {
    const tables = { user: [], session: [], account: [], verification: [], rateLimit: [], organization: [], member: [], invitation: [],
        oauthClient: [], oauthConsent: [], oauthAccessToken: [], oauthRefreshToken: [], oauthResource: [], oauthClientResource: [], oauthClientAssertion: [], jwks: [] };
    const mail = vi.fn();
    const env = { BETTER_AUTH_URL: BASE, BETTER_AUTH_SECRET: 'domus-test-secret-at-least-thirty-two-characters', PUBLIC_REGISTRATION: 'true', DOMUS_MCP_ENABLED: 'true' };
    // The token claim hook reads consent ids with raw SQL on the pg pool; answer it from the memory tables.
    const adapter = memoryAdapter(tables);
    const database = Object.assign((...args) => adapter(...args), { query: async (sql, [userId]) => {
        if (!sql.includes('FROM "oauthConsent"')) throw new Error(`unexpected SQL: ${sql}`);
        return { rows: tables.oauthConsent.filter(row => row.userId === userId).map(row => ({ id: row.id })) };
    } });
    const auth = betterAuth({ ...authOptions(env, database, mail), rateLimit: { enabled: false, storage: 'database' }, logger: { disabled: true } });
    const call = (path, { method = 'POST', body, cookie } = {}) => auth.handler(new Request(`${BASE}/api/auth/${path}`, {
        method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Origin: BASE, ...(cookie ? { Cookie: cookie } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    }));
    const credentials = { email: 'owner@example.invalid', password: 'a-long-test-password-345' };
    await call('sign-up/email', { body: { ...credentials, name: 'Owner' } });
    await auth.handler(new Request(mail.mock.calls[0][0].text.match(/http[^\s]+/)[0]));
    const cookie = (await call('sign-in/email', { body: credentials })).headers.get('set-cookie').split(';')[0];

    async function authorize(redirectUri) {
        const registered = await (await call('oauth2/register', { body: {
            client_name: 'Claude', redirect_uris: [redirectUri], token_endpoint_auth_method: 'none',
            grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
        } })).json();
        const verifier = randomBytes(32).toString('base64url');
        const params = new URLSearchParams({
            response_type: 'code', client_id: registered.client_id, redirect_uri: redirectUri,
            scope: 'domus:read offline_access', state: 'state-1', resource: `${BASE}/mcp`,
            code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
        });
        const response = await call(`oauth2/authorize?${params}`, { method: 'GET', cookie });
        const location = new URL(response.headers.get('location'), BASE);
        expect(location.pathname).toBe('/mcp/consent');
        return { query: location.search.slice(1), clientId: registered.client_id, verifier, redirectUri };
    }
    async function consentInfo(query) {
        const request = new Request(`${BASE}/api/mcp/consent?oauth_query=${encodeURIComponent(query)}`, { headers: { Cookie: cookie } });
        return (await mcpAccountRequest(request, env, auth)).json();
    }
    async function exchange({ clientId, verifier, redirectUri }, consentResponse) {
        const code = new URL((await consentResponse.json()).url).searchParams.get('code');
        const response = await auth.handler(new Request(`${BASE}/api/auth/oauth2/token`, {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier, resource: `${BASE}/mcp` }),
        }));
        expect(response.status).toBe(200);
        return response.json();
    }
    return { call, cookie, authorize, consentInfo, exchange, tables };
}

describe('MCP consent for unverified clients', () => {
    it('requires acknowledgement and withholds refresh tokens for unknown redirect hosts', async () => {
        const { call, cookie, authorize, consentInfo, exchange, tables } = await setup();
        const flow = await authorize('https://claude-connect.evil.example/cb');
        const info = await consentInfo(flow.query);
        expect(info).toMatchObject({ name: 'Claude', redirectHost: 'claude-connect.evil.example', trust: 'unverified', scopes: ['domus:read'] });

        const missingAck = await call('oauth2/consent', { body: { accept: true, oauth_query: flow.query }, cookie });
        expect(missingAck.status).toBe(400);
        expect(tables.oauthConsent).toHaveLength(0);

        // Even a client-supplied scope cannot smuggle offline_access back in.
        const accepted = await call('oauth2/consent', { body: { accept: true, oauth_query: flow.query, acknowledge_unverified: true, scope: 'domus:read offline_access' }, cookie });
        expect(accepted.status).toBe(200);
        expect(tables.oauthConsent[0].scopes).toEqual(['domus:read']);
        const tokens = await exchange(flow, accepted);
        expect(tokens.access_token).toBeTruthy();
        expect(tokens.refresh_token).toBeUndefined();
    });

    it('rejects a tampered oauth_query', async () => {
        const { call, cookie, authorize } = await setup();
        const flow = await authorize('https://evil.example/cb');
        const tampered = flow.query.replace(encodeURIComponent('https://evil.example/cb'), encodeURIComponent('https://claude.ai/cb'));
        expect((await call('oauth2/consent', { body: { accept: true, oauth_query: tampered }, cookie })).status).toBe(400);
    });

    it('keeps offline access for known assistant hosts without extra confirmation', async () => {
        const { call, cookie, authorize, consentInfo, exchange } = await setup();
        const flow = await authorize('https://claude.ai/api/mcp/auth_callback');
        expect(await consentInfo(flow.query)).toMatchObject({ trust: 'trusted', scopes: ['domus:read', 'offline_access'] });
        const accepted = await call('oauth2/consent', { body: { accept: true, oauth_query: flow.query }, cookie });
        expect(accepted.status).toBe(200);
        expect((await exchange(flow, accepted)).refresh_token).toBeTruthy();
    });
});
