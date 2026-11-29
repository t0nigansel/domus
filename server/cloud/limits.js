import { rentalError } from '../../src/domain/rentals.js';

// Every domain request loads the whole account into Worker memory (128 MB) and runs against a
// shared Postgres, so per-account growth must be bounded to protect other tenants.
// The limits are far above realistic private-landlord portfolios.
export const ENTITY_LIMITS = {
    properties: 2000, tenants: 5000, documents: 20000, rentals: 2000,
    leases: 5000, issues: 10000, costs: 50000, contacts: 5000,
};
export const PER_RENTAL_LIMITS = { applications: 500, viewings: 500 };
export const ACCOUNT_DATA_BYTES = 10 * 1024 * 1024;
export const WRITES_PER_HOUR = 1000;
export const ASSISTANT_RECORDS_PER_KIND = 500;
export const STATEMENT_TIMEOUT_MS = 10000;

const tooLarge = message => rentalError(message, 413);

// Only growth is rejected, so accounts that are already above a limit can still edit and clean up.
export function assertAccountLimits(before, after) {
    for (const [name, limit] of Object.entries(ENTITY_LIMITS)) {
        const count = after[name]?.length || 0;
        if (count > limit && count > (before[name]?.length || 0)) throw tooLarge(`Maximal ${limit} Einträge dieser Art pro Konto.`);
    }
    const previous = new Map((before.rentals || []).map(rental => [rental.id, rental]));
    for (const rental of after.rentals || []) {
        for (const [field, limit] of Object.entries(PER_RENTAL_LIMITS)) {
            const count = rental[field]?.length || 0;
            if (count > limit && count > (previous.get(rental.id)?.[field]?.length || 0)) throw tooLarge(`Maximal ${limit} Einträge pro Vermietung.`);
        }
    }
    const size = dataBytes(after);
    if (size > ACCOUNT_DATA_BYTES && size > dataBytes(before)) throw tooLarge('Das Datenvolumen dieses Kontos ist erreicht. Bitte nicht mehr benötigte Einträge löschen.');
}

function dataBytes(data) {
    // Buildings are attached for validation only and are stored (and limited) as assistant records.
    const { buildings: _buildings, ...stored } = data;
    return Buffer.byteLength(JSON.stringify(stored));
}

export async function assertWriteRate(client, accountId) {
    const recent = await client.query("SELECT count(*)::int AS count FROM audit_log WHERE account_id = $1 AND created_at > now() - interval '1 hour'", [accountId]);
    if ((recent.rows[0]?.count ?? 0) >= WRITES_PER_HOUR) throw rentalError('Zu viele Änderungen in kurzer Zeit. Bitte später erneut versuchen.', 429);
}

export async function assertAssistantRecordLimit(client, accountId, kind) {
    const result = await client.query('SELECT count(*)::int AS count FROM assistant_records WHERE account_id = $1 AND kind = $2', [accountId, kind]);
    if ((result.rows[0]?.count ?? 0) >= ASSISTANT_RECORDS_PER_KIND) throw tooLarge(`Maximal ${ASSISTANT_RECORDS_PER_KIND} Einträge dieser Art pro Konto.`);
}
