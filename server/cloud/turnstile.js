// Optional bot protection for self-service registration (PUBLIC_REGISTRATION=true).
// Active only when both keys are configured; missingAuthSettings rejects a half configuration.
export const turnstileEnabled = env => Boolean(env.TURNSTILE_SITE_KEY?.trim() && env.TURNSTILE_SECRET_KEY?.trim());

export async function verifyTurnstile(env, token, ip, fetcher = fetch) {
    if (!turnstileEnabled(env)) return true;
    if (typeof token !== 'string' || !token || token.length > 2048) return false;
    const body = new FormData();
    body.set('secret', env.TURNSTILE_SECRET_KEY);
    body.set('response', token);
    if (ip) body.set('remoteip', ip);
    try {
        const response = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
        return response.ok && (await response.json()).success === true;
    } catch {
        return false;
    }
}
