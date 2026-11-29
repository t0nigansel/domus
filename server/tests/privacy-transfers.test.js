// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { runAssistant } from '../cloud/assistant-runner.js';

const { client, gate, generate, renderer } = vi.hoisted(() => ({
    client: { query: vi.fn(async () => ({ rows: [] })) },
    gate: vi.fn(), generate: vi.fn(), renderer: vi.fn(),
}));
vi.mock('../cloud/database.js', () => ({ withDatabase: async (_env, action) => action(client), withAccountTransaction: async (_client, _account, action) => action() }));
vi.mock('../cloud/privacy-policy.js', () => ({ assertAvvInTransaction: gate }));
vi.mock('../cloud/assistant-store.js', async importOriginal => ({ ...await importOriginal(), jobAction: async (_client, _account, _job, action) => action({ kind: 'analysis', input: {}, user_id: 'a' }) }));
vi.mock('../cloud/llm.js', async importOriginal => ({ ...await importOriginal(), generate }));
beforeEach(() => { vi.clearAllMocks(); gate.mockRejectedValue(Object.assign(new Error('AVV erforderlich'), { status: 403 })); });

it.each([false, true])('checks AVV before processing a queued/resumed assistant job (start cached: %s)', async cachedStart => {
    const step = { do: vi.fn(async (name, _options, action) => name === 'start' && cachedStart ? 'analysis' : action()) };
    await expect(runAssistant({}, { accountId: 'domus-a', jobId: 'job-a' }, step, renderer)).rejects.toMatchObject({ status: 403 });
    expect(gate).toHaveBeenCalledWith(client, 'domus-a');
    expect(generate).not.toHaveBeenCalled();
    expect(renderer).not.toHaveBeenCalled();
    expect(client.query.mock.calls.some(([sql]) => sql.includes("status='failed'"))).toBe(true);
});
