import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('full manual rental workflow uses isolated API and keeps future occupancy unchanged', async ({ page }) => {
    test.setTimeout(60000);
    page.setDefaultTimeout(10000);
    const directory = await mkdtemp(path.join(os.tmpdir(), 'domus-rental-e2e-'));
    await mkdir(path.join(directory, 'raw'));
    const child = spawn(process.execPath, ['--input-type=module', '-e', `
        import app from './server/app.js';
        import db from './server/db.js';
        db.data = { properties: [{ id: 'unit', name: 'Beispielwohnung', location: '1. OG', status: 'Vacant', occupants: 0, coldRent: 500, nebenkosten: 100 }], tenants: [], rentals: [], leases: [], documents: [], issues: [], costs: [], contacts: [] };
        const server = app.listen(0, '127.0.0.1', () => console.log('READY:' + server.address().port));
    `], { cwd: process.cwd(), windowsHide: true, env: { ...process.env, NODE_ENV: 'test', DOMUS_RAW_DIR: path.join(directory, 'raw'), DOMUS_FILES_DIR: path.join(directory, 'files') }, stdio: ['ignore', 'pipe', 'pipe'] });
    try {
        const port = await new Promise((resolve, reject) => {
            let output = '';
            const timer = setTimeout(() => reject(new Error('Isolated API did not start')), 10000);
            child.stdout.on('data', chunk => { output += chunk; const match = output.match(/READY:(\d+)/); if (match) { clearTimeout(timer); resolve(match[1]); } });
            child.once('error', error => { clearTimeout(timer); reject(error); });
            child.once('exit', code => { clearTimeout(timer); reject(new Error(`Isolated API exited: ${code}`)); });
        });
        await page.route('**/api/**', async route => {
            const url = new URL(route.request().url());
            const response = await route.fetch({ url: `http://127.0.0.1:${port}${url.pathname}${url.search}` });
            await route.fulfill({ response });
        });
        await page.goto('/rentals?propertyId=unit');
        await page.getByRole('button', { name: 'Neu vermieten', exact: true }).click();
        await page.getByLabel('Bezeichnung', { exact: true }).fill('Neuvermietung Beispielwohnung');
        await page.getByLabel('Verfügbar ab').fill('2099-01-01');
        await page.getByLabel('Kaltmiete (€ / Monat)').fill('850.25');
        await page.getByText('Weitere Angaben und Inserat', { exact: true }).click();
        await page.getByLabel('Kaution (€)').fill('2550.75');
        await page.getByRole('button', { name: 'Speichern' }).click();
        await expect(page).toHaveURL(/\/rentals\/[^/?]+$/);
        const rentalUrl = page.url();
        await page.getByRole('button', { name: 'Weiter', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Interessenten', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Bewerbung hinzufügen' }).click();
        await page.getByRole('group', { name: 'Vertragspartei 1' }).getByLabel('Name', { exact: true }).fill('Alex Beispiel');
        await page.getByRole('button', { name: 'Partei hinzufügen', exact: true }).click();
        await page.getByRole('group', { name: 'Vertragspartei 2' }).getByLabel('Name', { exact: true }).fill('Kim Beispiel');
        await page.getByLabel('Anfrage', { exact: true }).fill('Wir möchten gemeinsam einziehen.');
        await page.getByRole('button', { name: 'Speichern' }).click();
        await expect(page.getByRole('heading', { name: 'Alex Beispiel & Kim Beispiel' })).toBeVisible();
        await page.getByRole('button', { name: 'Für Vertrag auswählen', exact: true }).click();
        await page.getByRole('button', { name: 'Weiter', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Besichtigungen', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Besichtigung hinzufügen' }).click();
        await page.getByLabel('Datum', { exact: true }).fill('2098-12-01');
        await page.getByLabel(/^Uhrzeit/).fill('15:30');
        await page.getByRole('button', { name: 'Speichern' }).click();
        await expect(page.getByRole('heading', { name: '01.12.2098 · 15:30', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Weiter', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Vertrag', exact: true })).toBeVisible();
        await expect(page.getByRole('combobox', { name: 'Mietvertrag (optional)', exact: true })).toHaveValue('');
        await page.getByLabel('Mietbeginn', { exact: true }).fill('2099-01-01');
        await page.getByRole('button', { name: 'Speichern', exact: true }).click();
        await expect(page.getByText('Vermietung abgeschlossen.', { exact: true })).toBeVisible();
        await page.reload();
        await expect(page.getByText('Vermietung abgeschlossen.', { exact: true })).toBeVisible();

        // A contract file is optional at completion and can be assigned later.
        const read = endpoint => fetch(`http://127.0.0.1:${port}/api/${endpoint}`).then(response => response.json());
        const completed = await read('rentals');
        expect(completed.leases).toHaveLength(1);
        expect(completed.leases[0]).toMatchObject({ start: '2099-01-01', status: 'Planned', coldRentCents: 85025, depositCents: 255075 });
        expect(completed.leases[0].contractDocumentId).toBeFalsy();
        expect(completed.leases[0].tenantIds).toHaveLength(2);

        await page.goto('/properties/unit?tab=files');
        await page.getByRole('button', { name: 'Dateien hinzufügen', exact: true }).click();
        await page.getByLabel('Kategorie für neue Dateien').selectOption('Leases');
        await page.getByLabel('Dateien hochladen (bis 20 MB je Datei)').setInputFiles({ name: 'fiktiver-vertrag.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 fictional signed contract fixture') });
        await expect(page.getByRole('heading', { name: 'fiktiver-vertrag.pdf' })).toBeVisible();
        await page.goto(rentalUrl);
        await page.getByRole('link', { name: 'Mietverhältnis ansehen', exact: true }).click();
        const lease = page.getByRole('article', { name: 'Mietvertrag', exact: true });
        await expect(lease.getByRole('heading', { name: 'Alex Beispiel & Kim Beispiel', exact: true })).toBeVisible();
        await expect(lease.getByText('Geplant', { exact: true })).toBeVisible();
        await lease.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
        await lease.getByRole('combobox', { name: 'Mietvertrag', exact: true }).selectOption({ label: 'fiktiver-vertrag.pdf' });
        await lease.getByRole('button', { name: 'Speichern', exact: true }).click();
        await expect(lease.getByRole('link', { name: 'Mietvertrag ansehen', exact: true })).toBeVisible();
        expect((await read('rentals')).leases).toHaveLength(1);
        await page.screenshot({ path: 'test-results/rentals-desktop.png', fullPage: true });
        await page.setViewportSize({ width: 390, height: 844 });
        expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        await page.screenshot({ path: 'test-results/rentals-mobile.png', fullPage: true });
        await page.goto('/properties/unit');
        await expect(page.getByText('Leerstehend', { exact: true }).first()).toBeVisible();
        await expect(page.getByText('Kein Mieter erfasst', { exact: true })).toBeVisible();
        expect((await read('properties')).find(property => property.id === 'unit')).toMatchObject({ status: 'Vacant', occupants: 0 });
    } finally {
        if (child.exitCode === null && child.signalCode === null) {
            await new Promise(resolve => {
                const timer = setTimeout(resolve, 2000);
                child.once('exit', () => { clearTimeout(timer); resolve(); });
                child.kill();
            });
        }
        if (path.dirname(directory) === os.tmpdir() && path.basename(directory).startsWith('domus-rental-e2e-')) await rm(directory, { recursive: true, force: true });
    }
});
