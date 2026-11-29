import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCosts } from '../hooks/domain/useCosts';
import { costService } from '../db/services';

vi.mock('../db/services', () => ({ costService: { getAll: vi.fn(), create: vi.fn(), update: vi.fn() } }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('useCosts', () => {
  it('finishes loading on failure and recovers data and error state on refresh', async () => {
    const failure = new Error('Unavailable');
    const costs = [{ id: 'c1', amount: 1200, buildingId: 'b1' }];
    costService.getAll.mockRejectedValueOnce(failure).mockResolvedValueOnce(costs);
    const { result } = renderHook(() => useCosts());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(failure);
    await act(() => result.current.refreshCosts());
    expect(result.current.costs).toEqual(costs);
    expect(result.current.error).toBeNull();
  });

  it('preserves saved costs after a rejected update and replaces them after success', async () => {
    const cost = { id: 'c1', amount: 1200, buildingId: 'b1' };
    const updated = { ...cost, amount: 1300 };
    const failure = new Error('Update rejected');
    costService.getAll.mockResolvedValue([cost]);
    costService.update.mockRejectedValueOnce(failure).mockResolvedValueOnce(updated);
    const { result } = renderHook(() => useCosts());
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await expect(result.current.updateCost('c1', { amount: 1300 })).rejects.toBe(failure);
    });
    expect(result.current.costs).toEqual([cost]);
    await act(() => result.current.updateCost('c1', { amount: 1300 }));
    expect(result.current.costs).toEqual([updated]);
  });
});
