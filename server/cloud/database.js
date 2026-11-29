import pg from 'pg';
import { STATEMENT_TIMEOUT_MS } from './limits.js';

// Hyperdrive owns the shared connection pool. Connections live within one request.
export async function withDatabase(env, action) {
    const connectionString = env.HYPERDRIVE?.connectionString || env.DATABASE_URL;
    if (!connectionString) throw new Error('PostgreSQL is not configured');
    const client = new pg.Client({ connectionString, connectionTimeoutMillis: 5000, query_timeout: 5000 });
    try {
        await client.connect();
        return await action(client);
    } finally {
        await client.end();
    }
}

export async function withAccountTransaction(client, accountId, action, { readOnly = false } = {}) {
    if (typeof accountId !== 'string' || !accountId.trim()) throw new Error('Account ID is required');
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
    try {
        // Transaction-local settings work with Hyperdrive's pooling and stop runaway queries on the shared database.
        await client.query("SELECT set_config('app.account_id', $1, true), set_config('statement_timeout', $2, true)", [accountId, String(STATEMENT_TIMEOUT_MS)]);
        const result = await action(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
}

// Tenant isolation relies on row-level security, which a superuser or BYPASSRLS role silently skips.
// Deployed environments must run as the restricted runtime role; checked once per isolate.
let runtimeRoleVerified = false;
export async function assertRuntimeRole(db, env) {
    if (runtimeRoleVerified || !['production', 'preview'].includes(env.DOMUS_ENV)) return;
    const { rows } = await db.query('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user');
    if (!rows[0] || rows[0].rolsuper || rows[0].rolbypassrls) {
        console.error('Refusing to serve: database role bypasses row-level security');
        throw Object.assign(new Error('Unsafe database role'), { code: 'UNSAFE_DB_ROLE' });
    }
    runtimeRoleVerified = true;
}
export function resetRuntimeRoleCheck() { runtimeRoleVerified = false; }
