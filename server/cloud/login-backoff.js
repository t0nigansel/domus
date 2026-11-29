import { APIError } from 'better-auth/api';

// The IP-based limiter does not stop slow credential stuffing against one address from many IPs.
// Failed sign-ins are therefore also counted per email, in Better Auth's rateLimit table; its pruning
// removes rows older than the longest configured window (1 h), which matches FAILURE_WINDOW_MS.
export const FREE_ATTEMPTS = 5;
export const FAILURE_WINDOW_MS = 60 * 60 * 1000;
export const MAX_LOCK_MS = 15 * 60 * 1000;
const BASE_LOCK_MS = 30 * 1000;
const MODEL = 'rateLimit';

export function lockDuration(failures) {
    if (failures < FREE_ATTEMPTS) return 0;
    return Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** (failures - FREE_ATTEMPTS));
}

async function loginKey(email) {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return null;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
    return `login-fail:${[...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')}`;
}

async function readFailures(adapter, key, now) {
    const row = (await adapter.findMany({ model: MODEL, where: [{ field: 'key', value: key }] }))[0];
    if (!row) return { row: null, count: 0, last: 0 };
    const last = Number(row.lastRequest);
    return now - last >= FAILURE_WINDOW_MS ? { row, count: 0, last } : { row, count: Number(row.count), last };
}

export async function assertLoginAllowed(ctx, now = Date.now()) {
    const key = await loginKey(ctx.body?.email);
    if (!key) return;
    const { count, last } = await readFailures(ctx.context.adapter, key, now);
    const retryAfter = Math.ceil((last + lockDuration(count) - now) / 1000);
    if (retryAfter > 0) {
        throw new APIError('TOO_MANY_REQUESTS', { message: 'Zu viele fehlgeschlagene Anmeldungen. Bitte später erneut versuchen.', code: 'LOGIN_LOCKED' }, { 'Retry-After': String(retryAfter) });
    }
}

export async function recordLoginResult(ctx, now = Date.now()) {
    const key = await loginKey(ctx.body?.email);
    if (!key) return;
    const returned = ctx.context.returned;
    const adapter = ctx.context.adapter;
    if (!(returned instanceof APIError)) {
        await adapter.deleteMany({ model: MODEL, where: [{ field: 'key', value: key }] });
        return;
    }
    // Only wrong credentials count; unverified email or our own lock must not extend the lockout.
    if (returned.statusCode !== 401) return;
    const { row, count } = await readFailures(adapter, key, now);
    const data = { count: count + 1, lastRequest: now };
    if (row) await adapter.update({ model: MODEL, where: [{ field: 'key', value: key }], update: data });
    else await adapter.create({ model: MODEL, data: { key, ...data } });
}
