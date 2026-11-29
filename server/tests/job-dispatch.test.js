// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { ensureWorkflowStarted } from '../cloud/job-dispatch.js';
import { assistantRequest } from '../cloud/assistant-api.js';

const params = { accountId: 'a1', jobId: 'j1' };
it('starts an orphaned database job using its existing ID', async () => {
    const binding = { get: vi.fn().mockRejectedValue(new Error('missing')), create: vi.fn().mockResolvedValue({ id: 'j1' }) };
    await ensureWorkflowStarted(binding, params);
    expect(binding.create).toHaveBeenCalledExactlyOnceWith({ id: 'j1', params });
});
it('never restarts an existing running or terminal workflow', async () => {
    for (const state of ['running', 'complete', 'errored']) {
        const instance = { status: vi.fn().mockResolvedValue({ status: state }), restart: vi.fn() };
        const binding = { get: vi.fn().mockResolvedValue(instance), create: vi.fn() };
        await ensureWorkflowStarted(binding, params);
        expect(binding.create).not.toHaveBeenCalled();
        expect(instance.restart).not.toHaveBeenCalled();
    }
});
it('recognizes a concurrent start or lost create response without duplicating work', async () => {
    const instance = { status: vi.fn().mockResolvedValue({ status: 'running' }) };
    const binding = { get: vi.fn().mockRejectedValueOnce(new Error('missing')).mockResolvedValueOnce(instance), create: vi.fn().mockRejectedValue(new Error('already created')) };
    expect(await ensureWorkflowStarted(binding, params)).toBe(instance);
    expect(binding.create).toHaveBeenCalledOnce();
});
it('reports an unavailable service so the durable queued job can be retried', async () => {
    const failure = new Error('unavailable');
    const binding = { get: vi.fn().mockRejectedValue(failure), create: vi.fn().mockRejectedValue(failure) };
    await expect(ensureWorkflowStarted(binding, params)).rejects.toBe(failure);
});

it('retries dispatch for an existing queued request without inserting a second job', async () => {
    const client = { query: vi.fn(async sql => {
        if (sql.startsWith('SELECT deleting')) return { rows: [{ deleting: false }] };
        if (sql.startsWith('SELECT role FROM member')) return { rows: [{ role: 'owner' }] };
        if (sql.startsWith('SELECT id,status FROM assistant_jobs')) return { rows: [{ id: 'j1', status: 'queued' }] };
        return { rows: [] };
    }) };
    const binding = { get: vi.fn().mockRejectedValue(new Error('not started')), create: vi.fn().mockResolvedValue({ id: 'j1' }) };
    const request = new Request('https://example.invalid/api/account/export', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestKey: 'original-request' }),
    });
    const response = await assistantRequest(request, { ASSISTANT_WORKFLOW: binding }, client, { id: 'u1' }, { id: 'a1' });
    expect(response.status).toBe(202);
    expect(binding.create).toHaveBeenCalledExactlyOnceWith({ id: 'j1', params: { accountId: 'a1', jobId: 'j1' } });
    expect(client.query.mock.calls.some(([sql]) => sql.startsWith('INSERT INTO assistant_jobs'))).toBe(false);
    binding.create.mockRejectedValueOnce(new Error('temporarily unavailable'));
    const retry = new Request('https://example.invalid/api/account/export', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestKey: 'original-request' }),
    });
    const pending = await assistantRequest(retry, { ASSISTANT_WORKFLOW: binding }, client, { id: 'u1' }, { id: 'a1' });
    expect(pending.status).toBe(202);
    expect((await pending.json()).id).toBe('j1');
    expect(client.query.mock.calls.some(([sql]) => sql.includes("SET status='failed'"))).toBe(false);
});
