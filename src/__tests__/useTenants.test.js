import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useTenants } from '../hooks/domain/useTenants';

const { tenantService, propertyService } = vi.hoisted(() => ({
    tenantService: { getAll: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    propertyService: { update: vi.fn() },
}));
vi.mock('../db/services', () => ({ tenantService, propertyService }));
beforeEach(() => { vi.clearAllMocks(); tenantService.getAll.mockResolvedValue([]); });

it('makes one tenant write and refreshes properties without a second occupant write', async () => {
    const created = { id: 't1', name: 'Alex', propertyId: 'p1' };
    tenantService.create.mockResolvedValueOnce(created);
    const refreshProperties = vi.fn().mockResolvedValue();
    const { result } = renderHook(() => useTenants([{ id: 'p1', name: 'Wohnung' }], refreshProperties));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.addTenant('p1', { name: 'Alex' }); });
    expect(result.current.tenants).toEqual([created]);
    expect(tenantService.create).toHaveBeenCalledOnce();
    expect(refreshProperties).toHaveBeenCalledOnce();
    expect(propertyService.update).not.toHaveBeenCalled();
});

it('retains the last loaded tenant after a rejected update', async () => {
    const tenant = { id: 't1', name: 'Alex' };
    tenantService.getAll.mockResolvedValueOnce([tenant]);
    tenantService.update.mockRejectedValueOnce(new Error('Update offline'));
    const refreshProperties = vi.fn();
    const { result } = renderHook(() => useTenants([], refreshProperties));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await expect(result.current.updateTenant('t1', { name: 'Entwurf' })).rejects.toThrow('Update offline'); });
    expect(result.current.tenants).toEqual([tenant]);
    expect(refreshProperties).not.toHaveBeenCalled();
});
