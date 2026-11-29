// Isolated PostgreSQL/RLS and Chromium checks. Never connects to a configured live DB.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import pg from 'pg';
import { getMigrations } from 'better-auth/db/migration';
import { chromium } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { extractText } from 'unpdf';
import { authOptions } from '../server/cloud/auth.js';
import { domainRequest } from '../server/cloud/domain-api.js';
import { privacyRequest } from '../server/cloud/privacy-api.js';
import { avvCatalog } from '../server/cloud/avv-catalog.js';
import { withAccountTransaction } from '../server/cloud/database.js';
import { defaultNotice, noticeProblems } from '../src/domain/tenantPrivacy.js';

const container = `domus-privacy-${randomUUID().slice(0, 8)}`;
const output = 'test-results/privacy';
const clients = [];
let admin, browser;
let checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
const env = { BETTER_AUTH_URL: 'https://domus.example' };
const users = ['a', 'b'].map(id => ({ id, name: `Test ${id}`, email: `${id}@example.invalid`, emailVerified: true }));
const request = (path, method = 'GET', body) => new Request(`${env.BETTER_AUTH_URL}/api/${path}`, { method, headers: { Origin: env.BETTER_AUTH_URL, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
try {
    execFileSync('docker', ['run', '--rm', '-d', '--name', container, '-e', 'POSTGRES_PASSWORD=isolated-privacy-test', '-p', '127.0.0.1::5432', 'postgres:17-alpine'], { stdio: 'pipe' });
    const port = execFileSync('docker', ['port', container, '5432/tcp'], { encoding: 'utf8' }).trim().split(':').at(-1);
    const adminUrl = `postgres://postgres:isolated-privacy-test@127.0.0.1:${port}/postgres`;
    for (let attempt = 0; attempt < 60; attempt++) {
        const probe = new pg.Client({ connectionString: adminUrl });
        try { await probe.connect(); await probe.end(); break; }
        catch { await probe.end().catch(() => {}); await new Promise(resolve => setTimeout(resolve, 500)); }
    }
    admin = new pg.Client({ connectionString: adminUrl }); await admin.connect();
    await admin.query("CREATE ROLE domus_runtime LOGIN PASSWORD 'isolated-runtime-test'");
    const pool = new pg.Pool({ connectionString: adminUrl, max: 1 });
    try { await (await getMigrations(authOptions(env, pool))).runMigrations(); } finally { await pool.end(); }
    // Match deployed privileges: broad legacy grants precede the append-only migration.
    const migrations = (await readdir('server/cloud/migrations')).filter(name => /^\d+_.*\.sql$/.test(name)).sort();
    for (const name of migrations) {
        if (name.startsWith('004_')) await admin.query('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO domus_runtime');
        await admin.query(await readFile(`server/cloud/migrations/${name}`, 'utf8'));
    }
    for (const user of users) await admin.query('INSERT INTO "user"(id,name,email,"emailVerified","createdAt","updatedAt") VALUES($1,$2,$3,true,now(),now())', [user.id, user.name, user.email]);
    for (let index = 0; index < 3; index++) {
        const client = new pg.Client({ connectionString: `postgres://domus_runtime:isolated-runtime-test@127.0.0.1:${port}/postgres` });
        await client.connect(); clients.push(client);
    }
    const [a, b, secondA] = clients;
    const call = (path, method, body, user = users[0], client = a) => domainRequest(request(path, method, body), env, client, user, {});
    const accountA = (await (await call('session')).json()).account;
    const accountB = (await (await call('session', 'GET', undefined, users[1], b)).json()).account;
    check((await (await call('privacy')).json()).required, false, 'draft does not activate a productive gate');
    const draftText = avvCatalog.versions[0].text;
    await assert.rejects(call('privacy/accept', 'POST', {}), { status: 409 }); checks++;
    const tenant = await (await call('tenants', 'POST', { name: 'Bestehender Testmieter' })).json();
    // Only this isolated process uses a synthetic approved offer. No shipped document is released.
    avvCatalog.current = 'SYNTHETIC-v1';
    avvCatalog.versions = [{ version: 'SYNTHETIC-v1', text: 'Synthetische vollständige Testfassung einschließlich Anlagen. Kein echtes Vertragsangebot.', complete: true, approval: { approvedBy: 'Synthetic test operator', approvedAt: '2026-11-18', providerOffer: true } }];
    for (const [client, user] of [[a, users[0]], [b, users[1]]]) {
        const status = await (await call('privacy', 'GET', undefined, user, client)).json();
        check(status.required, true, 'new and existing accounts both require explicit acceptance');
        await assert.rejects(call('tenants', 'POST', { name: 'Blocked' }, user, client), { status: 403 }); checks++;
    }
    check((await (await call('tenants')).json()).map(item => item.id), [tenant.id], 'existing tenant survives activation');
    const controller = { name: 'Müller & Söhne', address: 'Äußere Überseestraße 123, Gebäudeteil mit außergewöhnlich langer Anschrift\n'.repeat(4) + '12345 Köln', email: 'm@example.invalid', representative: '' };
    const body = { version: avvCatalog.current, sha256: createHash('sha256').update(avvCatalog.versions[0].text).digest('hex'), confirmed: true, controller };
    check((await Promise.all([call('privacy/accept', 'POST', body), call('privacy/accept', 'POST', body, users[0], secondA)])).map(response => response.status), [200, 200], 'concurrent acceptance is idempotent');
    check((await admin.query('SELECT count(*)::int AS n FROM privacy_acceptances WHERE account_id=$1', [accountA.id])).rows[0].n, 1, 'single append-only evidence row');
    const original = await (await call(`privacy/contracts/${body.version}`)).text();
    const accepted = await (await call('privacy')).json();
    check(accepted.required, false, 'acceptance unlocks account');
    check(accepted.acceptances[0].user_id, users[0].id, 'signing actor is server-assigned');
    check(accepted.acceptances[0].sha256, createHash('sha256').update(original).digest('hex'), 'snapshot hash');
    check((await call('tenants', 'POST', { name: 'Erlaubter Testmieter' })).status, 201, 'write succeeds after acceptance');
    avvCatalog.current = 'SYNTHETIC-v2'; avvCatalog.versions = [{ ...avvCatalog.versions[0], version: 'SYNTHETIC-v2', text: 'Andere synthetische Vertragsfassung.' }];
    check(await (await call(`privacy/contracts/${body.version}`)).text(), original, 'original content remains after removal from current catalog');
    await assert.rejects(call(`privacy/contracts/${body.version}`, 'GET', undefined, users[1], b), { status: 404 }); checks++;
    const incomplete = defaultNotice(controller);
    await call('privacy/template', 'PUT', incomplete);
    await assert.rejects(call('privacy/template/pdf'), /vor dem Export/); checks++;
    const notice = { ...incomplete, recipients: 'Tatsächlich geprüfte Empfänger: Hausverwaltung und beauftragte Dienstleister nach Erforderlichkeit.', retention: 'Geprüfte Kriterien anhand Zweckbindung und anwendbarer Aufbewahrungspflichten.', authority: 'Synthetische Testaufsicht, Kontakt: test@example.invalid', dpo: 'no', transfers: 'no', automation: 'no', reviewed: true };
    check(noticeProblems(notice), [], 'complete notice passes validation');
    await call('privacy/template', 'PUT', notice);
    const other = await (await call('privacy', 'GET', undefined, users[1], b)).json();
    check(other.template.name, '', 'foreign template not returned');
    await assert.rejects(call('privacy/template', 'PUT', { ...notice, account_id: accountB.id }), /Ungültige Mietervorlage/); checks++;
    await withAccountTransaction(b, accountB.id, async () => {
        check((await b.query('SELECT * FROM privacy_acceptances WHERE account_id=$1', [accountA.id])).rows.length, 0, 'RLS hides populated foreign evidence');
        check((await b.query('SELECT * FROM privacy_templates WHERE account_id=$1', [accountA.id])).rows.length, 0, 'RLS hides populated foreign templates');
    });
    await assert.rejects(withAccountTransaction(a, accountA.id, () => a.query('UPDATE privacy_acceptances SET snapshot=$1 WHERE account_id=$2', ['changed', accountA.id])), { code: '42501' }); checks++;
    await assert.rejects(withAccountTransaction(a, accountA.id, () => a.query('INSERT INTO privacy_templates(account_id,data,updated_by) VALUES($1,$2,$3)', [accountB.id, '{}', users[0].id])), { code: '42501' }); checks++;
    browser = await chromium.launch({ headless: true });
    await mkdir(output, { recursive: true });
    const renderer = async (_env, html) => {
        const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, javaScriptEnabled: false });
        await page.route('**/*', route => route.abort());
        await page.setContent(html, { waitUntil: 'load' });
        await page.emulateMedia({ media: 'print' });
        check(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth), true, 'PDF HTML does not overflow');
        const pdf = await page.pdf({ format: 'A4', printBackground: true });
        await page.close();
        return pdf;
    };
    for (const [path, name, expectedText] of [['template/pdf', 'mieterhinweise', 'Müller & Söhne'], [`contracts/${body.version}?format=pdf`, 'avv-nachweis', 'SYNTHETIC-v1']]) {
        const response = await privacyRequest(request(`privacy/${path}`), env, a, users[0], accountA, avvCatalog, renderer);
        const bytes = new Uint8Array(await response.arrayBuffer());
        await writeFile(`${output}/${name}.pdf`, bytes);
        check((await PDFDocument.load(bytes)).getPageCount() > 0, true, 'PDF has pages');
        const text = (await extractText(bytes, { mergePages: true })).text;
        check(text.includes(expectedText), true, 'PDF text preserves umlauts and accepted version');
        check(text.includes('Köln'), true, 'long address survives PDF export');
    }
    const { contractHtml } = await import('../server/cloud/privacy-documents.js');
    await writeFile(`${output}/avv-entwurf.pdf`, await renderer(env, contractHtml(draftText)));
    // The account deletion cascade removes templates and evidence without runtime DELETE permission.
    // Exercise FK cascade in an otherwise empty account with a synthetic acceptance.
    await call('privacy/accept', 'POST', { ...body, version: avvCatalog.current, sha256: createHash('sha256').update(avvCatalog.versions[0].text).digest('hex') }, users[1], b);
    await call('privacy/template', 'PUT', notice, users[1], b);
    await withAccountTransaction(b, accountB.id, () => b.query('DELETE FROM domus_accounts WHERE id=$1', [accountB.id]));
    check((await admin.query('SELECT * FROM privacy_acceptances WHERE account_id=$1', [accountB.id])).rows.length, 0, 'account deletion cascades evidence');
    check((await admin.query('SELECT * FROM privacy_templates WHERE account_id=$1', [accountB.id])).rows.length, 0, 'account deletion cascades templates');
    console.log(`Privacy integration passed: ${checks} checks (PostgreSQL RLS, concurrent acceptance, request routing, PDF).`);
} finally {
    if (browser) await browser.close();
    for (const client of clients) await client.end();
    if (admin) await admin.end();
    try { execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' }); } catch { /* creation may have failed */ }
}
