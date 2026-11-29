-- External AI providers: the landlord confirms the shown data flow per connection.
-- Existing connections keep working only after a fresh confirmation (NULL = not confirmed).
ALTER TABLE llm_connections ADD COLUMN disclosure_version text;
ALTER TABLE llm_connections ADD COLUMN disclosure_confirmed_at timestamptz;

-- Internal register of personal data breaches. Operator-only: no RLS policy and no grant to
-- the runtime role, so neither the web application nor a tenant account can read or write it.
CREATE TABLE privacy_incidents (
    id text PRIMARY KEY,
    became_aware_at timestamptz NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    recorded_by text NOT NULL,
    summary text NOT NULL CHECK (length(summary) BETWEEN 10 AND 4000),
    data_categories text NOT NULL DEFAULT '',
    known_effects text NOT NULL DEFAULT '',
    measures jsonb NOT NULL DEFAULT '[]',
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'contained', 'closed')),
    closed_at timestamptz
);
CREATE TABLE privacy_incident_accounts (
    incident_id text NOT NULL REFERENCES privacy_incidents(id),
    account_id text NOT NULL,
    notification_status text NOT NULL DEFAULT 'pending' CHECK (notification_status IN ('pending', 'notified', 'not_affected')),
    notified_at timestamptz,
    notified_via text,
    notification_note text NOT NULL DEFAULT '',
    PRIMARY KEY (incident_id, account_id),
    CHECK (notification_status <> 'notified' OR (notified_at IS NOT NULL AND notified_via IS NOT NULL))
);
REVOKE ALL ON privacy_incidents, privacy_incident_accounts FROM domus_runtime;
-- Defense in depth: RLS without any policy denies every role except the table owner and
-- superusers, even after an accidental broad GRANT. Not FORCEd, so the operator (owner) keeps access.
ALTER TABLE privacy_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE privacy_incident_accounts ENABLE ROW LEVEL SECURITY;
