import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

// Isolated UI checks: requests are intercepted, no user data or live services.
const server = await createServer({ mode: 'cloud', server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage();
const base = server.resolvedUrls.local[0];
const directory = 'test-results/ui-layout';
await mkdir(directory, { recursive: true });
let signedIn = false, empty = false;
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const property = { id: 'p1', name: 'Wohnung am Park', location: 'Erdgeschoss', status: 'Occupied', condition: 'Unknown', coldRent: 750, nebenkosten: 150, size: 72, buildingId: 'b1', occupants: 1 };
const tenant = { id: 't1', name: 'Alex Beispiel', status: 'Active', propertyId: 'p1', email: 'alex@example.invalid', phone: '', leaseStart: '2026-01-01', leaseEnd: '', paymentHistory: [] };
const building = { id: 'b1', name: 'Haus am Park', street: 'Beispielstraße 12', city: 'Berlin', revision: 1 };
await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/session' && !signedIn) return route.fulfill({ status: 401, json: {} });
    const responses = {
        '/api/access': { ready: true },
        '/api/session': { user: { id: 'test', name: 'Test User' }, account: { id: 'test', name: 'Meine Immobilien' } },
        '/api/settings': { language: 'de', appearance: 'system', sender: {}, provider: '' },
        '/api/mcp/connections': { connections: [], url: 'https://example.invalid/mcp' },
        '/api/properties': empty ? [] : [property],
        '/api/tenants': empty ? [] : [tenant],
        '/api/buildings': empty ? [] : [building],
        '/api/buildings/b1': building,
        '/api/rentals': { rentals: [], leases: [], legacyTenants: empty ? [] : [tenant] },
        '/api/documents': empty ? [] : [{ id: 'd1', name: 'Mietvertrag.pdf', type: 'pdf', category: 'Leases', propertyId: 'p1', hasFile: false, date: '2026-01-01' }],
        '/api/costs': empty ? [] : [{ id: 'c1', name: 'Gebäudeversicherung', amount: 1200, recurrence: 'yearly', dueDate: '2026-12-01', buildingId: 'b1', propertyIds: [], tenantIds: [], issueIds: [] }],
        '/api/issues': empty ? [] : [{ id: 'i1', title: 'Wasserhahn prüfen', description: 'Küche', status: 'Open', priority: 'Medium', propertyId: 'p1', attachments: [] }],
        '/api/contacts': [],
    };
    await route.fulfill({ json: responses[path] ?? [] });
});

async function geometry(label, desktop) {
    const metrics = await page.locator('.main-content > .page-container').evaluate(el => ({
        x: el.getBoundingClientRect().x,
        width: el.getBoundingClientRect().width,
        sidebar: globalThis.document.querySelector('.sidebar').getBoundingClientRect().right,
        scroll: globalThis.document.documentElement.scrollWidth,
        viewport: globalThis.innerWidth,
    }));
    assert(metrics.scroll <= metrics.viewport, `${label}: horizontal overflow ${JSON.stringify(metrics)}`);
    assert(Math.abs(metrics.x - (desktop ? metrics.sidebar : 0)) < 1, `${label}: gap next to menu ${JSON.stringify(metrics)}`);
    return metrics;
}

try {
    for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({ width, height: 950 });
        await page.goto(base);
        await page.getByRole('link', { name: 'Registrieren', exact: true }).waitFor();
        assert(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
        await page.screenshot({ path: `${directory}/landing-${theme}-${width}.png`, fullPage: true });
        await page.getByRole('link', { name: 'Registrieren', exact: true }).click();
        await page.getByLabel('Name', { exact: true }).waitFor();
        await page.screenshot({ path: `${directory}/registration-${theme}-${width}.png`, fullPage: true });
        await page.getByRole('link', { name: 'Zur Startseite' }).click();
    }
    signedIn = true; empty = true;
    await page.goto(base);
    await page.getByRole('link', { name: 'Wohnung anlegen', exact: true }).waitFor();
    await page.screenshot({ path: `${directory}/getting-started-mobile.png`, fullPage: true });
    await page.getByRole('link', { name: 'Wohnung anlegen', exact: true }).click();
    await page.getByRole('button', { name: 'Speichern', exact: true }).waitFor();
    empty = false;
    await page.goto(base);
    await page.getByRole('button', { name: 'Mieter hinzufügen', exact: true }).click();
    for (const label of ['Wohnung', 'Mietbeginn', 'Mietende']) {
        await page.locator('form').getByLabel(label, { exact: true }).focus();
        assert(await page.locator('form').getByLabel(label, { exact: true }).evaluate(field => field === field.ownerDocument.activeElement));
    }
    await page.goto(base);
    await page.getByRole('link', { name: 'Wasserhahn prüfen', exact: true }).click();
    const issueTitle = page.getByRole('textbox', { name: 'Titel', exact: true });
    await issueTitle.waitFor();
    assert.equal(await issueTitle.inputValue(), 'Wasserhahn prüfen');
    const routes = ['/', '/properties', '/buildings', '/costs', '/contacts', '/tenants/t1', '/documents', '/issues', '/settings', '/rentals?propertyId=p1', '/properties/p1/exposes', '/buildings/b1/statements'];
    for (const theme of ['light', 'dark']) for (const width of [1920, 390]) {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({ width, height: 1000 });
        for (const [index, path] of routes.entries()) {
            await page.goto(new URL(path, base).href);
            await page.locator('.main-content > .page-container').waitFor();
            // Wait for fixture requests to settle before opening their records.
            await page.waitForLoadState('networkidle');
            const before = await geometry(path, width > 700);
            const toggle = page.getByRole('button', { name: 'Aufklappen', exact: true }).first();
            if (await toggle.count()) {
                await toggle.click();
                const after = await geometry(`${path} expanded`, width > 700);
                assert.equal(after.x, before.x, `${path}: shifted on expansion`);
                assert.equal(after.width, before.width, `${path}: changed width on expansion`);
            }
            if (path === '/properties') {
                const condition = page.getByRole('region', { name: 'Belegung und Miete' }).getByText('Zustand', { exact: true }).locator('..').locator('dd');
                assert.equal(await condition.textContent(), 'Unbekannt');
                for (const tab of ['Wohnungsdaten', 'Vermietung', 'Fotos & Dokumente', 'Historie']) {
                    await page.getByRole('tab', { name: tab, exact: true }).click();
                    await geometry(`${path} ${tab}`, width > 700);
                }
            }
            if (path === '/buildings') {
                await page.getByRole('heading', { name: 'Hausdaten', exact: true }).locator('..').getByRole('button', { name: 'Bearbeiten', exact: true }).click();
                await geometry('house edit', width > 700);
            }
            await page.screenshot({ path: `${directory}/${index}-${theme}-${width}.png`, fullPage: true });
        }
    }
    assert.deepEqual(errors, [], 'Browser runtime errors');
    console.log('UI layout passed: landing, registration, first setup, 12 routes, expanded rows and apartment tabs; light/dark, mobile and wide desktop.');
} finally {
    await browser.close();
    await server.close();
}
