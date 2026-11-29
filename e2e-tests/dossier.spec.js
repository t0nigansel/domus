import { test, expect } from '@playwright/test';

// Apartment page: edit master data in "Wohnungsdaten", import a raw file in "Fotos & Dokumente".
test('apartment data saves and raw files import into the apartment', async ({ page }) => {
    let property = { id: 'demo', name: 'Testwohnung', location: 'Top Left', status: 'Vacant', condition: 'Good', coldRent: 800, nebenkosten: 100, occupants: 0 };
    let documents = [];
    await page.route('**/api/**', async route => {
        const req = route.request();
        const endpoint = new URL(req.url()).pathname;
        let body = [];
        if (endpoint === '/api/properties') body = [property];
        else if (endpoint === '/api/properties/demo') {
            if (req.method() !== 'GET') property = { ...property, ...req.postDataJSON() };
            body = property;
        } else if (endpoint === '/api/rentals') body = { rentals: [], leases: [], legacyTenants: [] };
        else if (endpoint === '/api/documents') body = documents;
        else if (endpoint === '/api/files/raw-files') body = [{ path: 'demo/plan.pdf', name: 'plan.pdf', bytes: 128 }];
        else if (endpoint === '/api/files/import') {
            const input = req.postDataJSON();
            const document = { id: 'plan', name: 'plan.pdf', propertyId: input.propertyId, category: input.category, type: 'pdf', size: '1 KB', hasFile: true, published: false, date: '2026-01-15' };
            documents.push(document);
            body = { document, duplicate: false };
        } else if (endpoint === '/api/files/plan/metadata') {
            documents = documents.map(d => ({ ...d, ...req.postDataJSON() }));
            body = documents[0];
        }
        await route.fulfill({ json: body });
    });

    await page.goto('/properties/demo?tab=data');
    const address = page.getByRole('region', { name: 'Bezeichnung und Adresse' });
    await address.getByRole('button', { name: 'Bearbeiten' }).click();
    await address.getByLabel('Straße und Hausnummer').fill('Beispielstraße 12');
    await address.getByRole('button', { name: 'Speichern' }).click();
    await expect(address.getByText('Stammdaten gespeichert.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('region', { name: 'Bezeichnung und Adresse' }).getByText('Beispielstraße 12')).toBeVisible();

    await page.getByRole('tab', { name: 'Fotos & Dokumente' }).click();
    const files = page.getByRole('region', { name: 'Fotos & Dokumente' });
    await files.getByRole('button', { name: 'Dateien hinzufügen' }).click();
    await files.getByLabel('Kategorie für neue Dateien').selectOption('FloorPlans');
    await files.getByRole('button', { name: 'Rohdaten einlesen' }).click();
    await files.getByRole('button', { name: 'Importieren', exact: true }).click();
    await expect(files.getByText('plan.pdf', { exact: true })).toBeVisible();
    await expect(files.getByText(/Grundrisse · 15\.01\.2026/)).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: 'test-results/dossier-mobile.png', fullPage: true });
});
