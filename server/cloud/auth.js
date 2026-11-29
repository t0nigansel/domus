import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { organization } from 'better-auth/plugins';
import { ensureAccount } from './store.js';
import { turnstileEnabled, verifyTurnstile } from './turnstile.js';
import { assertLoginAllowed, recordLoginResult } from './login-backoff.js';
import { mcpPlugins, mcpEnabled, revokeOAuthGrants, guardConsent } from './mcp-auth.js';

export function missingAuthSettings(env) {
    const missing = ['BETTER_AUTH_URL', 'BETTER_AUTH_SECRET', 'MAIL_FROM']
        .filter(key => !env[key]?.trim());
    if (env.PUBLIC_REGISTRATION !== 'true' && !env.PILOT_EMAILS?.trim()) missing.push('PILOT_EMAILS');
    if (!env.EMAIL?.send && !env.RESEND_API_KEY?.trim()) missing.push('EMAIL');
    if (!env.HYPERDRIVE?.connectionString && !env.DATABASE_URL) missing.push('HYPERDRIVE');
    if (env.BETTER_AUTH_SECRET && env.BETTER_AUTH_SECRET.length < 32) missing.push('BETTER_AUTH_SECRET_LENGTH');
    if (Boolean(env.TURNSTILE_SITE_KEY?.trim()) !== Boolean(env.TURNSTILE_SECRET_KEY?.trim())) missing.push('TURNSTILE');
    return missing;
}

export function authOptions(env, database, sendMail = message => sendEmail(env, message)) {
    const allowed = new Set((env.PILOT_EMAILS || '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean));
    return {
        appName: 'Domus',
        baseURL: env.BETTER_AUTH_URL,
        secret: env.BETTER_AUTH_SECRET,
        ...(mcpEnabled(env) ? { disabledPaths: ['/token'] } : {}),
        user: { changeEmail: { enabled: true, sendChangeEmailConfirmation: ({ user, url }) => sendMail({ to: user.email, subject: 'Domus: E-Mail-Adresse ändern', text: `Bestätige die Änderung deiner E-Mail-Adresse:\n${url}` }) } },
        database,
        trustedOrigins: [env.BETTER_AUTH_URL],
        emailAndPassword: {
            enabled: true,
            minPasswordLength: 12,
            requireEmailVerification: true,
            revokeSessionsOnPasswordReset: true,
            onPasswordReset: ({ user }) => revokeOAuthGrants(env, database, user?.id),
            resetPasswordTokenExpiresIn: 60 * 60,
            sendResetPassword: ({ user, url }) => sendMail({
                to: user.email, subject: 'Domus: Passwort zurücksetzen',
                text: `Über diesen Link kannst du dein Passwort zurücksetzen:\n${url}`,
            }),
        },
        emailVerification: {
            sendOnSignUp: true,
            expiresIn: 24 * 60 * 60,
            sendVerificationEmail: ({ user, url }) => sendMail({
                to: user.email, subject: 'Domus: E-Mail-Adresse bestätigen',
                text: `Bestätige deine E-Mail-Adresse über diesen Link:\n${url}`,
            }),
            afterEmailVerification: async user => {
                if (typeof database.connect !== 'function') return;
                const client = await database.connect();
                try { await ensureAccount(client, { ...user, emailVerified: true }); }
                finally { client.release(); }
            },
        },
        // storage 'database' also provides the rateLimit model used by the per-email login backoff.
        rateLimit: {
            enabled: true, storage: 'database', window: 60, max: 30,
            customRules: {
                '/sign-up/email': { window: 60 * 60, max: 5 }, '/oauth2/register': { window: 60 * 60, max: 10 },
                // Both send mail to arbitrary addresses; keep them from being used for mail bombing.
                '/request-password-reset': { window: 60 * 60, max: 5 }, '/send-verification-email': { window: 60 * 60, max: 5 },
            },
        },
        advanced: {
            useSecureCookies: new URL(env.BETTER_AUTH_URL).protocol === 'https:',
            ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
        },
        hooks: {
            before: createAuthMiddleware(async ctx => {
                if (ctx.path === '/sign-up/email' && env.PUBLIC_REGISTRATION !== 'true' && !allowed.has(ctx.body?.email?.trim().toLowerCase())) {
                    throw new APIError('FORBIDDEN', { message: 'Die Registrierung ist derzeit nur auf Einladung möglich.' });
                }
                if (ctx.path === '/sign-up/email' && turnstileEnabled(env)
                    && !await verifyTurnstile(env, ctx.headers?.get('x-turnstile-token'), ctx.headers?.get('cf-connecting-ip'))) {
                    throw new APIError('BAD_REQUEST', { message: 'Die Sicherheitsprüfung ist fehlgeschlagen.', code: 'TURNSTILE_FAILED' });
                }
                if (ctx.path === '/sign-in/email') await assertLoginAllowed(ctx);
                if (ctx.path.startsWith('/organization/')) throw new APIError('FORBIDDEN', { message: 'Teamzugänge sind noch nicht freigeschaltet.' });
                return guardConsent(ctx, env);
            }),
            after: createAuthMiddleware(async ctx => {
                if (ctx.path === '/sign-in/email') return recordLoginResult(ctx);
                if (ctx.path !== '/change-password' || ctx.context.returned instanceof APIError) return;
                await revokeOAuthGrants(env, database, ctx.context.session?.user?.id);
            }),
        },
        plugins: [organization({ allowUserToCreateOrganization: false }), ...mcpPlugins(env, database)],
    };
}

export function createAuth(env, database, sendMail) {
    return betterAuth(authOptions(env, database, sendMail));
}

async function sendEmail(env, message) {
    if (env.EMAIL?.send) {
        await env.EMAIL.send({ from: env.MAIL_FROM, ...message });
        return;
    }
    const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.MAIL_FROM, ...message }),
    });
    if (!response.ok) throw new Error('Email delivery failed');
}
