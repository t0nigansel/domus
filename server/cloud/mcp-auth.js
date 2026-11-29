import { jwt } from 'better-auth/plugins';
import { mcp } from '@better-auth/mcp';
import { verifyOAuthQueryParams } from '@better-auth/oauth-provider';
import { APIError } from 'better-auth/api';
import { rentalError } from '../../src/domain/rentals.js';

export const MCP_SCOPE = 'domus:read';
export const mcpResource = env => `${new URL(env.BETTER_AUTH_URL).origin}/mcp`;
export const mcpEnabled = env => env.DOMUS_MCP_ENABLED === 'true';

// Dynamic client registration lets anyone pick a client_name, so the name proves nothing.
// What matters is where the authorization code is delivered: known assistant hosts and
// redirects that stay on the user's own device cannot be used for remote consent phishing.
const TRUSTED_REDIRECT_HOSTS = ['claude.ai', 'claude.com', 'chatgpt.com', 'chat.openai.com'];
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
export const UNUSED_CLIENT_TTL_HOURS = 24;

export function redirectTrust(redirectUri, env = {}) {
    let url;
    try { url = new URL(redirectUri); } catch { return { host: '', level: 'unverified' }; }
    const web = url.protocol === 'https:' || url.protocol === 'http:';
    if (!web) return { host: `${url.protocol}//${url.host}`, level: 'local' };
    if (LOOPBACK_HOSTS.includes(url.hostname)) return { host: url.host, level: 'local' };
    const extra = (env.MCP_TRUSTED_REDIRECT_HOSTS || '').split(',').map(host => host.trim().toLowerCase()).filter(Boolean);
    const trusted = url.protocol === 'https:' && !url.port && [...TRUSTED_REDIRECT_HOSTS, ...extra].includes(url.hostname);
    return { host: url.host, level: trusted ? 'trusted' : 'unverified' };
}

// Runs before Better Auth's /oauth2/consent. Unverified redirect targets need an explicit
// acknowledgement and never receive offline_access, so a phished grant dies with its 15-minute token.
export async function guardConsent(ctx, env) {
    if (!mcpEnabled(env) || ctx.path !== '/oauth2/consent' || ctx.body?.accept !== true) return;
    const query = typeof ctx.body.oauth_query === 'string' ? ctx.body.oauth_query : '';
    if (!await verifyOAuthQueryParams(query, ctx.context.secret)) throw new APIError('BAD_REQUEST', { message: 'Die Verbindungsanfrage ist ungültig oder abgelaufen.' });
    const params = new URLSearchParams(query);
    if (redirectTrust(params.get('redirect_uri'), env).level !== 'unverified') return;
    if (ctx.body.acknowledge_unverified !== true) throw new APIError('BAD_REQUEST', { message: 'Bitte bestätige, dass du diese Verbindung selbst eingerichtet hast.', code: 'UNVERIFIED_CLIENT_NOT_ACKNOWLEDGED' });
    const requested = (ctx.body.scope || params.get('scope') || '').split(' ').filter(Boolean);
    const scope = requested.filter(value => value !== 'offline_access');
    if (!scope.includes(MCP_SCOPE)) throw new APIError('BAD_REQUEST', { message: 'Die Verbindungsanfrage ist ungültig.' });
    return { context: { body: { ...ctx.body, scope: scope.join(' ') } } };
}

// Unauthenticated registration would otherwise let the client table grow without bound.
export async function removeUnusedOAuthClients(client) {
    await client.query(`DELETE FROM "oauthClient" c WHERE c."createdAt" < now() - make_interval(hours => $1)
        AND c."userId" IS NULL
        AND NOT EXISTS (SELECT 1 FROM "oauthConsent" WHERE "clientId" = c."clientId")
        AND NOT EXISTS (SELECT 1 FROM "oauthAccessToken" WHERE "clientId" = c."clientId")
        AND NOT EXISTS (SELECT 1 FROM "oauthRefreshToken" WHERE "clientId" = c."clientId")`, [UNUSED_CLIENT_TTL_HOURS]);
}

export function mcpPlugins(env, database) {
    if (!mcpEnabled(env)) return [];
    return [jwt({ disableSettingJwtHeader: true }), mcp({
        resource: mcpResource(env), loginPage: '/mcp/consent', consentPage: '/mcp/consent',
        scopes: [MCP_SCOPE, 'offline_access'], grantTypes: ['authorization_code', 'refresh_token'],
        allowDynamicClientRegistration: true, allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: 'infer',
        clientRegistrationDefaultScopes: [MCP_SCOPE, 'offline_access'],
        accessTokenExpiresIn: 900, refreshTokenReuseInterval: 0,
        // Bind tokens to specific grants so reconnecting cannot revive a revoked token.
        customAccessTokenClaims: async ({ user }) => ({ domusConsents: user ?
            (await database.query('SELECT id FROM "oauthConsent" WHERE "userId"=$1', [user.id])).rows.map(row => row.id) : [] }),
    })];
}

// A password reset/change must also end delegated access: otherwise a client connected
// with a briefly stolen session keeps refreshing tokens after the owner secured the account.
export async function revokeOAuthGrants(env, database, userId) {
    if (!mcpEnabled(env) || !userId || typeof database?.query !== 'function') return;
    for (const table of ['oauthAccessToken', 'oauthRefreshToken', 'oauthConsent']) {
        await database.query(`DELETE FROM "${table}" WHERE "userId"=$1`, [userId]);
    }
}

// Authentication records use Better Auth's adapter. Domain data is read only via domainRequest.
export async function mcpIdentity(auth, claims) {
    const context = await auth.$context;
    if (!claims.sub || !claims.azp || !Array.isArray(claims.domusConsents)) throw rentalError('MCP-Verbindung ungültig.', 401);
    const grant = await context.adapter.findOne({ model: 'oauthConsent', where: [
        { field: 'userId', value: claims.sub }, { field: 'clientId', value: claims.azp },
    ] });
    const client = await context.adapter.findOne({ model: 'oauthClient', where: [{ field: 'clientId', value: claims.azp }] });
    if (!grant || !client || client.disabled || !claims.domusConsents.includes(grant.id) || !grant.scopes.includes(MCP_SCOPE)) throw rentalError('MCP-Verbindung wurde getrennt.', 401);
    const user = await context.internalAdapter.findUserById(claims.sub);
    if (!user?.emailVerified) throw rentalError('Kein Zugriff.', 403);
    return user;
}

export async function mcpAccountRequest(request, env, auth) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/api/mcp/consent') {
        const query = url.searchParams.get('oauth_query') || '';
        const context = await auth.$context;
        if (!await verifyOAuthQueryParams(query, context.secret)) throw rentalError('Die Verbindungsanfrage ist ungültig oder abgelaufen.', 400);
        const params = new URLSearchParams(query);
        const client = await auth.api.getOAuthClientPublic({ headers: request.headers, query: { client_id: params.get('client_id') } });
        const trust = redirectTrust(params.get('redirect_uri'), env);
        const scopes = (params.get('scope') || '').split(' ').filter(Boolean)
            .filter(scope => trust.level !== 'unverified' || scope !== 'offline_access');
        return Response.json({ name: client.client_name || 'MCP-Assistent', redirectHost: trust.host, trust: trust.level, scopes });
    }
    if (request.method === 'GET' && url.pathname === '/api/mcp/connections') {
        const grants = await auth.api.getOAuthConsents({ headers: request.headers });
        const connections = [];
        for (const grant of grants) {
            if (!grant.scopes.includes(MCP_SCOPE)) continue;
            const client = await auth.api.getOAuthClientPublic({ headers: request.headers, query: { client_id: grant.clientId } });
            connections.push({ id: grant.id, name: client.client_name || 'MCP-Assistent', scopes: grant.scopes, createdAt: grant.createdAt });
        }
        return Response.json({ url: mcpResource(env), connections });
    }
    if (request.method === 'DELETE' && url.pathname.startsWith('/api/mcp/connections/')) {
        if (request.headers.get('Origin') !== new URL(env.BETTER_AUTH_URL).origin) throw rentalError('Ungültiger Ursprung.', 403);
        const id = decodeURIComponent(url.pathname.split('/').at(-1));
        const grants = await auth.api.getOAuthConsents({ headers: request.headers });
        const grant = grants.find(grant => grant.id === id && grant.scopes.includes(MCP_SCOPE));
        if (!grant) throw rentalError('Verbindung nicht gefunden.', 404);
        await auth.api.deleteOAuthConsent({ headers: request.headers, body: { id } });
        const context = await auth.$context;
        for (const model of ['oauthAccessToken', 'oauthRefreshToken']) await context.adapter.deleteMany({ model, where: [
            { field: 'userId', value: grant.userId }, { field: 'clientId', value: grant.clientId },
        ] });
        return Response.json({ disconnected: true });
    }
    throw rentalError('Nicht gefunden.', 404);
}
