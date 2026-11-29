-- Existing tenant data is deliberately untouched. No acceptance is backfilled.
CREATE TABLE privacy_acceptances (
 account_id text NOT NULL REFERENCES domus_accounts(id) ON DELETE CASCADE,
 version text NOT NULL, user_id text NOT NULL,
 accepted_at timestamptz NOT NULL DEFAULT now(),
 snapshot text NOT NULL, sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
 controller jsonb NOT NULL,
 PRIMARY KEY(account_id,version)
);
CREATE TABLE privacy_templates (
 account_id text PRIMARY KEY REFERENCES domus_accounts(id) ON DELETE CASCADE,
 data jsonb NOT NULL, updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['privacy_acceptances','privacy_templates'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('CREATE POLICY account_isolation ON %I USING (account_id = nullif(current_setting(''app.account_id'',true),'''')) WITH CHECK (account_id = nullif(current_setting(''app.account_id'',true),''''))', t);
 END LOOP;
END $$;
-- Contract evidence is append-only to the runtime. Account deletion cascades.
REVOKE UPDATE, DELETE, TRUNCATE ON privacy_acceptances FROM domus_runtime;
GRANT SELECT, INSERT ON privacy_acceptances TO domus_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON privacy_templates TO domus_runtime;
