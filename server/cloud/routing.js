// Production aliases are explicit: the request Host never chooses the redirect target.
export function canonicalRedirect(request, env) {
    if (env.DOMUS_ENV !== 'production' || !env.BETTER_AUTH_URL) return null;
    const canonical = new URL(env.BETTER_AUTH_URL);
    if (canonical.origin !== 'https://domus.tgansel.com') return null;
    const incoming = new URL(request.url);
    // The former workers.dev address keeps working as a permanent redirect. zuloni.com is no
    // longer an alias: since 2026-11-29 it belongs to another project (Worker "zuloni").
    const aliases = ['domus.toni-gansel.workers.dev'];
    if (!aliases.includes(incoming.hostname) && !(incoming.hostname === canonical.hostname && incoming.protocol !== 'https:')) return null;
    const destination = new URL(canonical.origin);
    destination.pathname = incoming.pathname;
    destination.search = incoming.search;
    // Verification/reset links already sent may carry an absolute callback on the old host.
    // Rewrite only our fixed aliases; arbitrary callback URLs remain subject to auth validation.
    if (incoming.pathname.startsWith('/api/auth/')) {
        const value = incoming.searchParams.get('callbackURL');
        if (value) {
            try {
                const callback = new URL(value);
                if (aliases.includes(callback.hostname) && ['http:', 'https:'].includes(callback.protocol) && !callback.username && !callback.password) {
                    const updated = new URL(canonical.origin);
                    updated.pathname = callback.pathname;
                    updated.search = callback.search;
                    updated.hash = callback.hash;
                    destination.searchParams.set('callbackURL', updated.href);
                }
            } catch { /* Relative callbacks are already valid on the new origin. */ }
        }
    }
    return Response.redirect(destination.href, 308);
}

export function isAssetRequest(request) {
    const path = new URL(request.url).pathname;
    return ['GET', 'HEAD'].includes(request.method)
        && path !== '/api' && !path.startsWith('/api/')
        && path !== '/api-docs' && !path.startsWith('/api-docs/');
}

// The SPA is served by the Worker (run_worker_first), so browser hardening headers must be added here.
// No inline scripts are emitted by the Vite build, which keeps script-src strict.
const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
export function pageContentSecurityPolicy({ turnstile = false } = {}) {
    const external = turnstile ? ` ${TURNSTILE_ORIGIN}` : '';
    return [
        "default-src 'self'", `script-src 'self'${external}`, "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self'",
        `frame-src 'self' blob:${external}`, "object-src 'none'", "base-uri 'none'",
        "form-action 'self'", "frame-ancestors 'none'",
    ].join('; ');
}
export const PAGE_SECURITY_HEADERS = {
    'Content-Security-Policy': pageContentSecurityPolicy(),
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
};

export function withPageSecurityHeaders(response, request, options = {}) {
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(PAGE_SECURITY_HEADERS)) headers.set(name, value);
    headers.set('Content-Security-Policy', pageContentSecurityPolicy(options));
    if (new URL(request.url).protocol === 'https:') headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
