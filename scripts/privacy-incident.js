// Operator tool for the internal breach register. Uses the migration (owner) connection,
// because the runtime role has no access to these tables. It never sends notifications.
//
//   node --env-file-if-exists=.env scripts/privacy-incident.js create  '<json>'
//   node --env-file-if-exists=.env scripts/privacy-incident.js account <incidentId> <accountId>
//   node --env-file-if-exists=.env scripts/privacy-incident.js notify  <incidentId> <accountId> '<json>'
//   node --env-file-if-exists=.env scripts/privacy-incident.js measure <incidentId> '<json>'
//   node --env-file-if-exists=.env scripts/privacy-incident.js status  <incidentId> open|contained|closed
//   node --env-file-if-exists=.env scripts/privacy-incident.js report  <incidentId>
import pg from 'pg';
import { incidentInput, incidentReport, measureInput, notificationInput } from '../server/incidents.js';

const [command, ...args] = process.argv.slice(2);
const url = process.env.DOMUS_MIGRATION_DATABASE_URL;
if (!url) { console.error('DOMUS_MIGRATION_DATABASE_URL is required.'); process.exit(1); }
const parse = value => { try { return JSON.parse(value); } catch { throw new Error('JSON-Argument ist ungültig.'); } };
const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10000 });
try {
    await client.connect();
    if (command === 'create') {
        const value = incidentInput(parse(args[0]));
        await client.query('INSERT INTO privacy_incidents(id,became_aware_at,recorded_by,summary,data_categories,known_effects) VALUES($1,$2,$3,$4,$5,$6)',
            [value.id, value.becameAwareAt, value.recordedBy, value.summary, value.dataCategories, value.knownEffects]);
        console.log(value.id);
    } else if (command === 'account') {
        // domus_accounts uses FORCE RLS, which also applies to a non-superuser owner.
        await client.query("SELECT set_config('app.account_id', $1, false)", [args[1]]);
        const exists = await client.query('SELECT id FROM domus_accounts WHERE id=$1', [args[1]]);
        if (!exists.rows.length) throw new Error('Vermieterkonto nicht gefunden.');
        await client.query('INSERT INTO privacy_incident_accounts(incident_id,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [args[0], args[1]]);
    } else if (command === 'notify') {
        const value = notificationInput(parse(args[2]));
        const result = await client.query('UPDATE privacy_incident_accounts SET notification_status=$3,notified_at=$4,notified_via=$5,notification_note=$6 WHERE incident_id=$1 AND account_id=$2',
            [args[0], args[1], value.status, value.notifiedAt, value.notifiedVia, value.note]);
        if (!result.rowCount) throw new Error('Konto ist diesem Vorfall nicht zugeordnet.');
    } else if (command === 'measure') {
        const value = measureInput(parse(args[1]));
        await client.query("UPDATE privacy_incidents SET measures=measures || $2::jsonb WHERE id=$1", [args[0], JSON.stringify([value])]);
    } else if (command === 'status') {
        if (!['open', 'contained', 'closed'].includes(args[1])) throw new Error('Status: open, contained oder closed.');
        if (args[1] === 'closed') {
            const pending = await client.query("SELECT count(*)::int AS count FROM privacy_incident_accounts WHERE incident_id=$1 AND notification_status='pending'", [args[0]]);
            if (pending.rows[0].count) throw new Error('Vor dem Abschluss alle betroffenen Verantwortlichen informieren oder als nicht betroffen begründen.');
        }
        await client.query("UPDATE privacy_incidents SET status=$2, closed_at=CASE WHEN $2='closed' THEN now() ELSE NULL END WHERE id=$1", [args[0], args[1]]);
    } else if (command === 'report') {
        const incident = (await client.query('SELECT * FROM privacy_incidents WHERE id=$1', [args[0]])).rows[0];
        if (!incident) throw new Error('Vorfall nicht gefunden.');
        const accounts = (await client.query('SELECT * FROM privacy_incident_accounts WHERE incident_id=$1 ORDER BY account_id', [args[0]])).rows;
        console.log(incidentReport({ id: incident.id, status: incident.status, becameAwareAt: incident.became_aware_at.toISOString(), recordedBy: incident.recorded_by, summary: incident.summary,
            dataCategories: incident.data_categories, knownEffects: incident.known_effects, measures: incident.measures },
            accounts.map(row => ({ accountId: row.account_id, status: row.notification_status, notifiedAt: row.notified_at?.toISOString() || null, notifiedVia: row.notified_via, note: row.notification_note }))).text);
    } else {
        console.error('Befehle: create, account, notify, measure, status, report');
        process.exitCode = 1;
    }
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
} finally {
    await client.end();
}
