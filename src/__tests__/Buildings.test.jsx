import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import Properties from '../pages/Properties';
import { ToastProvider } from '../components/common';

const { data, buildings } = vi.hoisted(() => ({ data: {}, buildings: [{ id: 'b1', name: 'Testhaus', street: 'Testweg 1' }, { id: 'b2', name: 'Zweites Haus' }] }));
vi.mock('../context/DataContext', () => ({ useData: () => data }));
vi.mock('../context/CloudAuthContext', () => ({ useCloudAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('../hooks/useAssistant', () => ({ useAssistant: path => ({ data: path === '/buildings' ? buildings : buildings.find(building => path === `/buildings/${building.id}`), refresh: vi.fn(), error: '', busy: false }) }));
vi.mock('../hooks/domain/useRentals', () => ({ useRentals: () => ({ leases: [], rentals: [], legacyTenants: [], loading: false, error: '' }) }));
vi.mock('../components/PropertyFiles', () => ({ default: ({ building }) => <section aria-label="Hausdateien">{building?.id}</section> }));

function Back() { const navigate = useNavigate(); return <button onClick={() => navigate(-1)}>Browser zurück</button>; }
function show(path = '/properties') {
    return render(<MemoryRouter initialEntries={[path]}><ToastProvider><Back /><Routes>
        {['/properties', '/properties/:id', '/buildings', '/buildings/:id'].map(path => <Route key={path} path={path} element={<Properties />} />)}
    </Routes></ToastProvider></MemoryRouter>);
}
const row = name => screen.getByRole('heading', { name, level: 3 }).closest('.list-row');
beforeEach(() => Object.assign(data, { properties: [{ id: 'p1', name: 'EG rechts', status: 'Vacant' }], tenants: [], documents: [], issues: [], costs: [], refreshAll: vi.fn(), updateProperty: vi.fn() }));

describe('Buildings in the apartment overview', () => {
    it('reveals assignment and cost controls only on request', () => {
        data.properties[0].buildingId = 'b1';
        data.costs = [{ id: 'c1', name: 'Hausversicherung', amount: 850, buildingId: 'b1' }];
        show('/buildings/b1');
        expect(screen.getByRole('heading', { name: 'Hausversicherung' })).toBeVisible();
        expect(screen.queryByLabelText('Leistungsbeginn')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Zuordnung entfernen' })).not.toBeInTheDocument();
        fireEvent.click(within(screen.getByRole('heading', { name: 'Wohnungen (1)' }).closest('section')).getByRole('button', { name: 'Bearbeiten' }));
        expect(screen.getByRole('button', { name: 'Zuordnung entfernen' })).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Fertig' }));
        expect(screen.queryByRole('button', { name: 'Zuordnung entfernen' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Kosten bearbeiten' }));
        expect(screen.getByLabelText('Leistungsbeginn')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Fertig' }));
        expect(screen.queryByLabelText('Leistungsbeginn')).not.toBeInTheDocument();
    });
    it('discards a house edit when cancelled', () => {
        show('/buildings/b1');
        fireEvent.click(within(screen.getByRole('heading', { name: 'Hausdaten' }).closest('section')).getByRole('button', { name: 'Bearbeiten' }));
        fireEvent.change(screen.getByLabelText('Hausbezeichnung'), { target: { value: 'Nicht speichern' } });
        fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
        fireEvent.click(within(screen.getByRole('heading', { name: 'Hausdaten' }).closest('section')).getByRole('button', { name: 'Bearbeiten' }));
        expect(screen.getByLabelText('Hausbezeichnung')).toHaveValue('Testhaus');
    });
    it('switches between apartment and house lists and opens houses in place', () => {
        show();
        expect(row('EG rechts')).toBeVisible();
        fireEvent.click(screen.getByRole('link', { name: 'H\u00e4user', exact: true }));
        expect(screen.queryByRole('heading', { name: 'EG rechts' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Anlegen' })).toBeVisible();
        const heading = screen.getByRole('heading', { name: 'Häuser', level: 1 }), building = row('Testhaus');
        fireEvent.click(within(building).getByRole('heading', { name: 'Testhaus' }));
        expect(screen.getByRole('heading', { name: 'Häuser', level: 1 })).toBe(heading);

        expect(within(building).getByRole('region', { name: 'Hausdateien' })).toHaveTextContent('b1');
        expect(building.querySelector('.page-container')).toBeNull();
        expect(screen.queryByText('Wohnung nicht gefunden.')).not.toBeInTheDocument();
        fireEvent.click(within(building).getByRole('button', { name: 'Zuklappen' }));
        expect(screen.queryByRole('region', { name: 'Hausdateien' })).not.toBeInTheDocument();
    });
    it('supports direct house links and browser back, with only one building or apartment expanded', () => {
        show('/buildings/b1');
        expect(within(row('Testhaus')).getByRole('heading', { name: 'Hausdaten' })).toBeVisible();
        fireEvent.click(within(row('Zweites Haus')).getByRole('heading'));
        expect(within(row('Testhaus')).queryByRole('region', { name: 'Hausdateien' })).not.toBeInTheDocument();
        expect(within(row('Zweites Haus')).getByRole('region', { name: 'Hausdateien' })).toHaveTextContent('b2');
        fireEvent.click(screen.getByRole('button', { name: 'Browser zurück' }));
        expect(within(row('Testhaus')).getByRole('region', { name: 'Hausdateien' })).toHaveTextContent('b1');
        fireEvent.click(screen.getByRole('link', { name: 'Wohnungen', exact: true }));
        fireEvent.click(within(row('EG rechts')).getByRole('heading'));
        expect(screen.queryByRole('region', { name: 'Hausdateien' })).not.toBeInTheDocument();
        expect(within(row('EG rechts')).getByRole('tab', { name: 'Wohnungsdaten' })).toBeVisible();
    });
    it('identifies a missing building without confusing it with an apartment', () => {
        show('/buildings/missing');
        expect(screen.getByRole('alert')).toHaveTextContent('Haus nicht gefunden.');
        expect(screen.queryByText('Wohnung nicht gefunden.')).not.toBeInTheDocument();
    });
});
