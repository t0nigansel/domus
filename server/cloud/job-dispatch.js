import { withAccountTransaction, withDatabase } from './database.js';

export const JOB_RECOVERY_CRON = '*/5 * * * *';

// Workflow IDs are unique. A lost create response must not start another AI run.
// https://developers.cloudflare.com/workflows/build/workers-api/
export async function ensureWorkflowStarted(binding, params) {
    const existing = async () => {
        const instance = await binding.get(params.jobId);
        await instance.status();
        return instance;
    };
    try { return await existing(); }
    catch { /* Not created yet, or status lookup was temporarily unavailable. */ }
    try { return await binding.create({ id: params.jobId, params }); }
    catch (error) {
        // Creation may have succeeded despite a lost response, or another caller won.
        try { return await existing(); }
        catch { throw error; }
    }
}

export async function recoverQueuedJobs(env) {
    if (!env.ASSISTANT_WORKFLOW) return;
    await withDatabase(env, async client => {
        // ponytail: reuse the pilot owner scan; paginate it if recovery outgrows one scheduled run.
        const owners = await client.query('SELECT id FROM "user"');
        for (const owner of owners.rows) {
            const accountId = `domus-${owner.id}`;
            await withAccountTransaction(client, accountId, () => client.query("UPDATE creation_receipts SET response=NULL WHERE account_id=$1 AND response IS NOT NULL AND created_at < now()-interval '24 hours'", [accountId]));
            const jobs = await withAccountTransaction(client, accountId, async () => (
                await client.query("SELECT id FROM assistant_jobs WHERE account_id=$1 AND status='queued' AND updated_at < now()-interval '5 minutes'", [accountId])
            ).rows);
            for (const job of jobs) {
                try { await ensureWorkflowStarted(env.ASSISTANT_WORKFLOW, { accountId, jobId: job.id }); }
                catch { console.error('Queued job dispatch pending'); }
            }
        }
    });
}
