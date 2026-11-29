import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useRentals } from '../hooks/domain/useRentals';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../db/services/rentalService', () => ({ rentalService: { request } }));
beforeEach(() => request.mockReset());

it('retains a successful creation when its following refresh fails', async () => {
    const created = { id: 'r1', title: 'Neuvermietung' };
    request.mockResolvedValueOnce({ rentals: [], leases: [], legacyTenants: [] })
        .mockResolvedValueOnce(created).mockRejectedValueOnce(new Error('Refresh offline'));
    const refreshAll = vi.fn().mockResolvedValue();
    const { result } = renderHook(() => useRentals(refreshAll));
    await waitFor(() => expect(result.current.loading).toBe(false));
    let saved;
    await act(async () => { saved = await result.current.save('', { title: created.title }); });
    expect(saved).toEqual(created);
    expect(result.current.rentals).toEqual([created]);
    expect(result.current.error).toBe('');
    expect(result.current.message).toContain('Gespeichert. Die Anzeige');
    expect(refreshAll).toHaveBeenCalledOnce();
});

it('returns no result for a rejected mutation and does not refresh', async () => {
    request.mockResolvedValueOnce({ rentals: [], leases: [], legacyTenants: [] }).mockRejectedValueOnce(new Error('Speichern fehlgeschlagen'));
    const refreshAll = vi.fn();
    const { result } = renderHook(() => useRentals(refreshAll));
    await waitFor(() => expect(result.current.loading).toBe(false));
    let saved;
    await act(async () => { saved = await result.current.save('', {}); });
    expect(saved).toBeNull();
    expect(result.current.error).toBe('Speichern fehlgeschlagen');
    expect(refreshAll).not.toHaveBeenCalled();
});
