import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api, advanceApiSession } from '../utils/api';

const success = () => ({ ok: true, status: 201, json: async () => ({ id: 'saved' }) });
const sent = index => fetch.mock.calls[index][1];
beforeEach(() => { advanceApiSession(); vi.stubGlobal('fetch', vi.fn()); });
afterEach(() => vi.restoreAllMocks());

async function reloadApi(user = 'user-a', account = 'account-a') {
    vi.resetModules();
    const module = await import('../utils/api');
    module.setApiSessionIdentity(user, account);
    return module;
}

it('retries a lost response with the original key and generated fields', async () => {
    fetch.mockRejectedValueOnce(new TypeError('connection lost')).mockResolvedValueOnce(success());
    const original = { id: 'first', createdAt: 'first-date', name: 'Water', amount: 10 };
    await expect(api.post('/costs', original)).rejects.toThrow('connection lost');
    await api.post('/costs', { ...original, id: 'regenerated', createdAt: 'new-date' });
    expect(sent(1)).toEqual(sent(0));
    expect(sent(0).headers['Idempotency-Key']).toBeTruthy();
});

it('retains the key for server errors, truncated JSON and processed conflicts', async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: 'unavailable' }) })
        .mockResolvedValueOnce({ ok: true, status: 201, json: async () => { throw new SyntaxError('truncated'); } })
        .mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: 'already processed' }) })
        .mockResolvedValueOnce(success());
    for (let i = 0; i < 3; i++) await expect(api.post('/costs', { amount: 10 })).rejects.toThrow();
    await api.post('/costs', { amount: 10 });
    for (let i = 1; i < 4; i++) expect(sent(i)).toEqual(sent(0));
});

it('starts a new intent after success, validation rejection or a session change', async () => {
    fetch.mockResolvedValueOnce(success()).mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: 'invalid' }) })
        .mockRejectedValueOnce(new Error('lost')).mockResolvedValueOnce(success());
    await api.post('/costs', { amount: 10 });
    await expect(api.post('/costs', { amount: 10 })).rejects.toThrow('invalid');
    await expect(api.post('/costs', { amount: 10 })).rejects.toThrow('lost');
    advanceApiSession();
    await api.post('/costs', { amount: 10 });
    expect(new Set(fetch.mock.calls.map((_, i) => sent(i).headers['Idempotency-Key'])).size).toBe(4);
});

it('uses a separate intent when editable fields change', async () => {
    fetch.mockRejectedValueOnce(new Error('lost')).mockResolvedValueOnce(success());
    await expect(api.post('/costs', { amount: 10 })).rejects.toThrow();
    await api.post('/costs', { amount: 20 });
    expect(sent(1).headers['Idempotency-Key']).not.toBe(sent(0).headers['Idempotency-Key']);
});

it('coalesces concurrent submissions of the same intent', async () => {
    let resolve;
    fetch.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const first = api.post('/rentals/r1/applications', { name: 'Alex' });
    const second = api.post('/rentals/r1/applications', { name: 'Alex' });
    expect(fetch).toHaveBeenCalledTimes(1);
    resolve(success());
    expect(await first).toEqual(await second);
});

it('restores the original body and key after a reload, then removes the completed intent', async () => {
    const firstPage = await reloadApi();
    fetch.mockRejectedValueOnce(new Error('lost')).mockResolvedValueOnce(success()).mockResolvedValueOnce(success());
    const original = { id: 'first', createdAt: 'first-date', name: 'Water', amount: 10 };
    await expect(firstPage.api.post('/costs', original)).rejects.toThrow('lost');
    const secondPage = await reloadApi();
    await secondPage.api.post('/costs', { ...original, id: 'new-id', createdAt: 'new-date' });
    expect(sent(1)).toEqual(sent(0));
    expect(sessionStorage.getItem('domus:pending-creations:v1')).toBeNull();
    const thirdPage = await reloadApi();
    await thirdPage.api.post('/costs', original);
    expect(sent(2).headers['Idempotency-Key']).not.toBe(sent(0).headers['Idempotency-Key']);
});

it('persists before sending so reload during an outstanding request is protected', async () => {
    const firstPage = await reloadApi();
    fetch.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce(success());
    firstPage.api.post('/contacts', { name: 'Alex' });
    const secondPage = await reloadApi();
    await secondPage.api.post('/contacts', { name: 'Alex' });
    expect(sent(1)).toEqual(sent(0));
});

it.each([['user-b', 'account-a'], ['user-a', 'account-b']])('discards saved requests for a different identity (%s, %s)', async (user, account) => {
    const firstPage = await reloadApi();
    fetch.mockRejectedValueOnce(new Error('lost')).mockResolvedValueOnce(success());
    await expect(firstPage.api.post('/costs', { id: 'private-original', amount: 10 })).rejects.toThrow();
    const secondPage = await reloadApi(user, account);
    await secondPage.api.post('/costs', { id: 'new-user-id', amount: 10 });
    expect(sent(1).headers['Idempotency-Key']).not.toBe(sent(0).headers['Idempotency-Key']);
    expect(JSON.parse(sent(1).body).id).toBe('new-user-id');
});

it('does not resurrect requests after logout, even if an old response arrives late', async () => {
    const page = await reloadApi();
    let resolve;
    fetch.mockReturnValueOnce(new Promise(done => { resolve = done; })).mockResolvedValueOnce(success());
    const oldRequest = page.api.post('/costs', { amount: 10 });
    page.advanceApiSession();
    expect(sessionStorage.getItem('domus:pending-creations:v1')).toBeNull();
    resolve(success());
    await oldRequest;
    const nextPage = await reloadApi();
    await nextPage.api.post('/costs', { amount: 10 });
    expect(sent(1).headers['Idempotency-Key']).not.toBe(sent(0).headers['Idempotency-Key']);
});

it('keeps same-page protection when browser storage is unavailable', async () => {
    const page = await reloadApi();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    fetch.mockRejectedValueOnce(new Error('lost')).mockResolvedValueOnce(success());
    await expect(page.api.post('/costs', { amount: 10 })).rejects.toThrow('lost');
    await page.api.post('/costs', { amount: 10 });
    expect(sent(1)).toEqual(sent(0));
});
