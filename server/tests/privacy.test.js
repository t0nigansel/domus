// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { privacyRequest } from '../cloud/privacy-api.js';
import { assertAvv, canAcceptAvv, requiresAvv } from '../cloud/privacy-policy.js';
import { domainRequest } from '../cloud/domain-api.js';
import { defaultNotice, noticeProblems, validateNotice } from '../../src/domain/tenantPrivacy.js';
import { contractHtml, tenantNoticeHtml } from '../cloud/privacy-documents.js';

const { catalog } = vi.hoisted(() => ({ catalog: { current: 'v1', versions: [] } }));
vi.mock('../cloud/avv-catalog.js', () => ({ avvCatalog: catalog }));
const approved = version => ({ version, text: `Vollständige synthetische Testfassung ${version} einschließlich Anlagen.`, complete: true, approval: { approvedBy: 'Test operator', approvedAt: '2026-11-18', providerOffer: true } });
const hash = value => createHash('sha256').update(value).digest('hex');
const user = { id: 'a', email: 'a@example.invalid', emailVerified: true };
const account = { id: 'domus-a', name: 'A', deleting: false };
const env = { BETTER_AUTH_URL: 'https://domus.example' };
const controller = { name: 'Müller & Söhne', address: 'Äußere Straße 123\n12345 Köln', email: 'vermieter@example.invalid', representative: '' };
function database() {
    const evidence = new Map(), templates = new Map();
    const client = { role: 'owner', query: vi.fn(async (sql, args = []) => {
        if (sql.startsWith('SELECT a.id, o.name')) return { rows: [account] };
        if (sql.startsWith('SELECT role FROM member')) return { rows: client.role ? [{ role: client.role }] : [] };
        if (sql.startsWith('SELECT id FROM domus_accounts')) return { rows: [{ id: args[0] }] };
        if (sql === 'SELECT now() AS accepted_at') return { rows: [{ accepted_at: new Date('2026-11-18T12:00:00Z') }] };
        if (sql.startsWith('INSERT INTO privacy_acceptances')) {
            const [accountId, version, actor, at, snapshot, sha, party] = args;
            const key = `${accountId}:${version}`;
            if (!evidence.has(key)) evidence.set(key, { account_id: accountId, version, user_id: actor, accepted_at: at, snapshot, sha256: sha, controller: JSON.parse(party) });
        }
        if (sql.startsWith('SELECT') && sql.includes('FROM privacy_acceptances')) return { rows: [...evidence.values()].filter(row => row.account_id === args[0] && (args.length < 2 || row.version === args[1])) };
        if (sql.startsWith('INSERT INTO privacy_templates')) templates.set(args[0], JSON.parse(args[1]));
        if (sql.startsWith('SELECT data FROM privacy_templates')) return { rows: templates.has(args[0]) ? [{ data: templates.get(args[0]) }] : [] };
        if (sql.startsWith('SELECT data FROM user_settings')) return { rows: [{ data: { sender: controller } }] };
        return { rows: [] };
    }) };
    return { client, evidence, templates };
}
function request(path = '', method = 'GET', body) {
    return new Request(`${env.BETTER_AUTH_URL}/api/privacy${path}`, { method, headers: { Origin: env.BETTER_AUTH_URL, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
function acceptBody() { return { version: catalog.current, sha256: hash(catalog.versions[0].text), confirmed: true, controller }; }
beforeEach(() => { catalog.current = 'v1'; catalog.versions = [approved('v1')]; });

describe('AVV and account privacy API', () => {
    it('does not release a draft, incomplete document or an offer without operator approval', async () => {
        for (const document of [{ ...approved('v1'), complete: false }, { ...approved('v1'), approval: null }, { ...approved('v1'), text: 'ENTWURF _____' }]) expect(canAcceptAvv(document)).toBe(false);
        catalog.versions[0].approval = null;
        const { client, evidence } = database();
        await expect(assertAvv(client, account.id)).resolves.toBeUndefined();
        expect(client.query).not.toHaveBeenCalled();
        await expect(privacyRequest(request('/accept', 'POST', acceptBody()), env, client, user, account)).rejects.toMatchObject({ status: 409 });
        expect(evidence.size).toBe(0);
        expect((await (await privacyRequest(request(), env, client, user, account)).json()).required).toBe(false);
    });
    it.each(['new', 'existing'])('requires an AVV for a %s account without changing existing tenant data', async () => {
        const { client, evidence } = database();
        const status = await (await privacyRequest(request(), env, client, user, account)).json();
        expect(status.required).toBe(true);
        expect(status.template.name).toBe(controller.name);
        expect(evidence.size).toBe(0);
        expect(client.query.mock.calls.some(([sql]) => /UPDATE tenants|DELETE FROM tenants/.test(sql))).toBe(false);
    });
    it.each(['tenants', 'properties', 'contacts', 'rentals/r1/applications', 'files/upload', 'files/import', 'utility-statements', 'exposes/e1/analyze'])('blocks direct POST /%s before its handler or upload', async path => {
        const { client } = database();
        const req = new Request(`${env.BETTER_AUTH_URL}/api/${path}`, { method: 'POST', headers: { Origin: env.BETTER_AUTH_URL, 'Content-Type': 'application/json' }, body: '{}' });
        await expect(domainRequest(req, env, client, user, {})).rejects.toMatchObject({ status: 403 });
        expect(client.query.mock.calls.some(([sql]) => /^INSERT INTO (tenants|assistant_records|document_files)/.test(sql))).toBe(false);
    });
    it('keeps read, deletion, privacy, settings and export routes reachable', () => {
        for (const [path, method] of [['/tenants', 'GET'], ['/tenants/t1', 'DELETE'], ['/privacy/accept', 'POST'], ['/account/export', 'POST'], ['/settings', 'PUT']]) expect(requiresAvv(new Request(`${env.BETTER_AUTH_URL}/api${path}`, { method }))).toBe(false);
    });
    it('records an explicit owner acceptance once and returns the original snapshot after a version switch', async () => {
        const { client, evidence } = database();
        const invoke = () => privacyRequest(request('/accept', 'POST', acceptBody()), env, client, user, account);
        await invoke();
        const first = await (await privacyRequest(request('/contracts/v1'), env, client, user, account)).text();
        await invoke();
        expect(evidence.size).toBe(1);
        expect(first).toContain('Müller & Söhne');
        expect(first).toContain('2026-11-18T12:00:00.000Z');
        expect(first).toContain('Abschließender Benutzer: a');
        await expect(assertAvv(client, account.id)).resolves.toBeUndefined();
        catalog.current = 'v2'; catalog.versions = [approved('v2')];
        expect(await (await privacyRequest(request('/contracts/v1'), env, client, user, account)).text()).toBe(first);
        expect(evidence.get('domus-a:v1').sha256).toBe(hash(first));
        const renderer = vi.fn(async () => Buffer.from('%PDF-test'));
        await privacyRequest(new Request(`${env.BETTER_AUTH_URL}/api/privacy/contracts/v1?format=pdf`), env, client, user, account, catalog, renderer);
        expect(renderer).toHaveBeenCalledWith(env, contractHtml(first));
    });
    it('rejects missing confirmation, stale versions, non-owner signatures and foreign-account injection', async () => {
        const { client } = database();
        for (const patch of [{ confirmed: false }, { version: 'old' }, { account_id: 'domus-b' }, { sha256: 'wrong' }]) await expect(privacyRequest(request('/accept', 'POST', { ...acceptBody(), ...patch }), env, client, user, account)).rejects.toBeInstanceOf(Error);
        client.role = 'member';
        await expect(privacyRequest(request('/accept', 'POST', acceptBody()), env, client, user, account)).rejects.toMatchObject({ status: 403 });
        client.role = null;
        await expect(privacyRequest(request(), env, client, user, account)).rejects.toMatchObject({ status: 403 });
    });
    it('isolates evidence and templates and refuses incomplete PDFs', async () => {
        const { client, templates } = database();
        await privacyRequest(request('/accept', 'POST', acceptBody()), env, client, user, account);
        await expect(privacyRequest(request('/contracts/v1'), env, client, { ...user, id: 'b' }, { id: 'domus-b' })).rejects.toMatchObject({ status: 404 });
        const value = defaultNotice(controller);
        await privacyRequest(request('/template', 'PUT', value), env, client, user, account);
        const other = await (await privacyRequest(request(), env, client, { ...user, id: 'b' }, { id: 'domus-b' })).json();
        expect(templates.has('domus-b')).toBe(false);
        expect(other.acceptances).toEqual([]);
        const renderer = vi.fn(async () => Buffer.from('%PDF-test'));
        await expect(privacyRequest(request('/template/pdf'), env, client, user, account, catalog, renderer)).rejects.toThrow('vor dem Export');
        expect(renderer).not.toHaveBeenCalled();
        Object.assign(value, { recipients: 'Tatsächliche Empfänger geprüft.', retention: 'Anwendbare Kriterien.', authority: 'Zuständige Behörde mit Kontakt.', dpo: 'no', transfers: 'no', automation: 'no', reviewed: true });
        await privacyRequest(request('/template', 'PUT', value), env, client, user, account);
        const pdf = await privacyRequest(request('/template/pdf'), env, client, user, account, catalog, renderer);
        expect(pdf.headers.get('Content-Type')).toBe('application/pdf');
        expect(renderer).toHaveBeenCalledWith(env, tenantNoticeHtml(value));
        await expect(privacyRequest(request('/template', 'PUT', { ...value, account_id: 'domus-b' }), env, client, user, account)).rejects.toThrow('Ungültige Mietervorlage');
    });
    it('checks conditional disclosures and escapes content in both PDF formats', () => {
        const value = { ...defaultNotice(controller), dpo: 'yes', transfers: 'yes', automation: 'yes' };
        expect(noticeProblems(value).join(' ')).toContain('Garantien');
        expect(noticeProblems(value).join(' ')).toContain('Logik');
        expect(() => validateNotice({ ...value, address: 'x'.repeat(12001) })).toThrow();
        expect(tenantNoticeHtml({ ...value, recipients: '<script>alert(1)</script>' })).not.toContain('<script>');
        expect(contractHtml('<img src=https://example.invalid>')).toContain('&lt;img');
    });
});
