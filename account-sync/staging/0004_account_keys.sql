-- Staging only: store the wrapped account key, never the recovery code or raw key.
CREATE TABLE account_key_envelopes (
 user_id TEXT PRIMARY KEY NOT NULL REFERENCES account_users(user_id) ON DELETE RESTRICT,
 wrapped_key TEXT NOT NULL CHECK(json_valid(wrapped_key) AND json_type(wrapped_key)='object'),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER account_key_no_update BEFORE UPDATE ON account_key_envelopes
BEGIN SELECT RAISE(ABORT,'account key rotation not implemented'); END;
CREATE TRIGGER account_key_no_delete BEFORE DELETE ON account_key_envelopes
BEGIN SELECT RAISE(ABORT,'account key deletion disabled'); END;
