-- Dedicated staging database ONLY; never apply to the legacy database.
CREATE TABLE account_export_challenges (
 nonce TEXT PRIMARY KEY NOT NULL CHECK(length(nonce)=64),
 user_id TEXT NOT NULL,
 workspace_id TEXT NOT NULL CHECK(length(workspace_id)=32),
 expires_at INTEGER NOT NULL,
 consumed_at INTEGER
);
CREATE INDEX account_export_challenges_expiry ON account_export_challenges(expires_at);
