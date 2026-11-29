CREATE TABLE creation_receipts (
    account_id text NOT NULL REFERENCES domus_accounts(id) ON DELETE CASCADE,
    user_id text NOT NULL,
    request_key text NOT NULL,
    request_hash text NOT NULL,
    resource text NOT NULL,
    target_id text,
    status integer NOT NULL CHECK (status BETWEEN 200 AND 299),
    response jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id, user_id, request_key)
);
CREATE INDEX creation_receipts_target ON creation_receipts(account_id,resource,target_id);
ALTER TABLE creation_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE creation_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY account_isolation ON creation_receipts
    USING (account_id = nullif(current_setting('app.account_id', true), ''))
    WITH CHECK (account_id = nullif(current_setting('app.account_id', true), ''));
GRANT SELECT, INSERT, UPDATE, DELETE ON creation_receipts TO domus_runtime;
