// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { canonicalRedirect, isAssetRequest } from '../cloud/routing.js';
import { authOptions } from '../cloud/auth.js';

const production = { DOMUS_ENV: 'production', BETTER_AUTH_URL: 'https://domus.tgansel.com' };

describe('Domus canonical domain', () => {
    it.each(['domus.toni-gansel.workers.dev'])('redirects %s while preserving deep links and query values', hostname => {
        const response = canonicalRedirect(new Request(`https://${hostname}/properties/example?tab=rental&new=1`), production);
        expect(response.status).toBe(308);
        expect(response.headers.get('Location')).toBe('https://domus.tgansel.com/properties/example?tab=rental&new=1');
    });
    it.each(['www.zuloni.com', 'zuloni.com'])('no longer redirects %s, which belongs to another project', hostname => {
        expect(canonicalRedirect(new Request(`https://${hostname}/`), production)).toBeNull();
    });
    it('preserves OAuth links and POST method semantics through a permanent 308', () => {
        const response = canonicalRedirect(new Request('https://domus.toni-gansel.workers.dev/api/auth/verify-email?token=test&callbackURL=%2Fsettings', { method: 'POST', body: 'fixture' }), production);
        expect(response.status).toBe(308);
        expect(response.headers.get('Location')).toBe('https://domus.tgansel.com/api/auth/verify-email?token=test&callbackURL=%2Fsettings');
    });
    it('updates previously mailed auth callbacks without trusting unrelated redirect destinations', () => {
        const oldCallback = 'https://domus.toni-gansel.workers.dev/?auth=reset';
        const response = canonicalRedirect(new Request(`https://domus.toni-gansel.workers.dev/api/auth/reset-password/test?callbackURL=${encodeURIComponent(oldCallback)}`), production);
        expect(new URL(response.headers.get('Location')).searchParams.get('callbackURL')).toBe('https://domus.tgansel.com/?auth=reset');
        const unrelated = 'https://attacker.example/path';
        const untouched = canonicalRedirect(new Request(`https://domus.toni-gansel.workers.dev/api/auth/verify-email?token=test&callbackURL=${encodeURIComponent(unrelated)}`), production);
        expect(new URL(untouched.headers.get('Location')).searchParams.get('callbackURL')).toBe(unrelated);
    });
    it('upgrades canonical HTTP, does not loop and leaves preview/custom untrusted hosts unchanged', () => {
        expect(canonicalRedirect(new Request('http://domus.tgansel.com/documents'), production)?.headers.get('Location')).toBe('https://domus.tgansel.com/documents');
        for (const url of ['https://domus.tgansel.com/', 'https://domus-preview.toni-gansel.workers.dev/', 'https://domus.tgansel.com.attacker.example/']) {
            expect(canonicalRedirect(new Request(url), production)).toBeNull();
        }
        expect(canonicalRedirect(new Request('https://domus.toni-gansel.workers.dev/'), { ...production, DOMUS_ENV: 'preview' })).toBeNull();
        expect(canonicalRedirect(new Request('https://domus.toni-gansel.workers.dev/'), { ...production, BETTER_AUTH_URL: 'https://untrusted.example/' })).toBeNull();
    });
    it('ignores spoofed Host and forwarded host headers when selecting the target', () => {
        const response = canonicalRedirect(new Request('https://domus.toni-gansel.workers.dev/settings', { headers: { Host: 'attacker.example', 'X-Forwarded-Host': 'attacker.example' } }), production);
        expect(response.headers.get('Location')).toBe('https://domus.tgansel.com/settings');
        const doubleSlash = canonicalRedirect(new Request('https://domus.toni-gansel.workers.dev//attacker.example/path?next=https://attacker.example'), production);
        expect(new URL(doubleSlash.headers.get('Location')).origin).toBe('https://domus.tgansel.com');
    });
});

describe('Worker-first static assets', () => {
    it('serves frontend GET/HEAD routes while retaining API ownership and rejecting arbitrary writes', () => {
        for (const url of ['/', '/properties/flat-1', '/assets/index.js', '/mcp/consent']) {
            expect(isAssetRequest(new Request(`https://domus.tgansel.com${url}`))).toBe(true);
            expect(isAssetRequest(new Request(`https://domus.tgansel.com${url}`, { method: 'HEAD' }))).toBe(true);
            expect(isAssetRequest(new Request(`https://domus.tgansel.com${url}`, { method: 'POST' }))).toBe(false);
        }
        for (const path of ['/api', '/api/health', '/api/unknown', '/api-docs', '/api-docs/example']) {
            expect(isAssetRequest(new Request(`https://domus.tgansel.com${path}`))).toBe(false);
        }
    });
    it('uses the new auth identity and canonical URL without changing existing technical scopes', () => {
        const options = authOptions({ BETTER_AUTH_URL: production.BETTER_AUTH_URL }, {});
        expect(options.appName).toBe('Domus');
        expect(options.baseURL).toBe('https://domus.tgansel.com');
        expect(options.trustedOrigins).toEqual(['https://domus.tgansel.com']);
    });
});
