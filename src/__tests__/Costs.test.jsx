import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Costs from '../pages/Costs';

const { data, buildings } = vi.hoisted(() => ({
    data: { costs: [], tenants: [], properties: [], issues: [], addCost: vi.fn(), updateCost: vi.fn() },
    buildings: { data: [{ id: 'b1', name: 'Gartenhaus' }, { id: 'b2', name: 'Stadthaus' }], error: '' },
}));
vi.mock('../context/DataContext', () => ({ useData: () => data }));
vi.mock('../context/CloudAuthContext', () => ({ useCloudAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('../hooks/useAssistant', () => ({ useAssistant: () => buildings }));
vi.mock('../components/common', async importOriginal => ({ ...await importOriginal(), useToast: () => ({ addToast: vi.fn() }) }));

function show() { return render(<MemoryRouter><Costs /></MemoryRouter>); }

beforeEach(() => { data.costs = []; vi.clearAllMocks(); });

describe('Building costs', () => {
    it.each(['monthly', 'yearly'])('saves a %s total for a house without tenant or apartment assignments', async recurrence => {
        show();
        fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }));
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Gebäudeversicherung' } });
        fireEvent.change(screen.getByLabelText('Betrag (€)'), { target: { value: '1200' } });
        fireEvent.change(screen.getByLabelText('Haus (optional)'), { target: { value: 'b1' } });
        fireEvent.change(screen.getByRole('combobox', { name: 'Wiederholung' }), { target: { value: recurrence } });
        fireEvent.submit(screen.getByRole('button', { name: 'Speichern' }).closest('form'));
        await waitFor(() => expect(data.addCost).toHaveBeenCalledWith(expect.objectContaining({
            buildingId: 'b1', amount: 1200, recurrence, tenantIds: [], propertyIds: [],
        })));
    });

    it('shows the house and retains, changes and removes its assignment when editing', async () => {
        data.costs = [{ id: 'c1', name: 'Wasserrechnung', amount: 500, recurrence: 'yearly', buildingId: 'b1', dueDate: '2026-12-01' }];
        show();
        expect(screen.getByText('Gartenhaus')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Aufklappen' }));
        expect(screen.getByLabelText('Haus (optional)')).toHaveValue('b1');
        fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
        await waitFor(() => expect(data.updateCost).toHaveBeenLastCalledWith('c1', expect.objectContaining({ buildingId: 'b1', tenantIds: [], propertyIds: [] })));
        fireEvent.click(screen.getByRole('button', { name: 'Aufklappen' }));
        fireEvent.change(screen.getByLabelText('Haus (optional)'), { target: { value: 'b2' } });
        fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
        await waitFor(() => expect(data.updateCost).toHaveBeenLastCalledWith('c1', expect.objectContaining({ buildingId: 'b2' })));
        fireEvent.click(screen.getByRole('button', { name: 'Aufklappen' }));
        fireEvent.change(screen.getByLabelText('Haus (optional)'), { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
        await waitFor(() => expect(data.updateCost).toHaveBeenLastCalledWith('c1', expect.objectContaining({ buildingId: null })));
    });
});
