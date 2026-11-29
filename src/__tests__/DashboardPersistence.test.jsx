import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '../pages/Dashboard';

const { data } = vi.hoisted(() => ({ data: {
    properties: [{ id: 'p1', name: 'Wohnung', status: 'Vacant' }], documents: [{ id: 'd1' }],
    issues: [{ id: 'i1', title: 'Wasserhahn', description: '', status: 'Open', priority: 'Medium', attachments: [] }],
    updateIssue: vi.fn(), resolveIssue: vi.fn(),
} }));
vi.mock('../context/DataContext', () => ({ useData: () => data }));
vi.mock('../components/AttachmentField', () => ({ default: () => null }));
beforeEach(() => vi.clearAllMocks());

it('keeps the edited issue open after a failed save and closes only after success', async () => {
    data.updateIssue.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({});
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Wasserhahn' })).toHaveAttribute('href', '/issues?issue=i1');
    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten' }));
    fireEvent.change(screen.getByDisplayValue('Wasserhahn'), { target: { value: 'Entwurf behalten' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
    expect(screen.getByDisplayValue('Entwurf behalten')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(screen.queryByDisplayValue('Entwurf behalten')).not.toBeInTheDocument());
    expect(data.updateIssue).toHaveBeenLastCalledWith('i1', expect.objectContaining({ title: 'Entwurf behalten' }));
});

it('keeps the issue open when resolving fails', async () => {
    data.resolveIssue.mockRejectedValueOnce(new Error('Nicht gespeichert'));
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten' }));
    fireEvent.click(screen.getByRole('button', { name: 'Erledigen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nicht gespeichert');
    expect(screen.getByDisplayValue('Wasserhahn')).toBeVisible();
});
