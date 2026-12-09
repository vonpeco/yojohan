-- Account sync v2 foundation. Apply ONLY to a new dedicated owner account database.
-- This file intentionally lives outside the existing production migration directory.
CREATE TABLE account_users (
  user_id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE account_records (
  user_id TEXT NOT NULL REFERENCES account_users(user_id) ON DELETE RESTRICT,
  collection TEXT NOT NULL CHECK(collection IN (
    'challenges','categories','missions','criteriaPacks','feedPosts','favorites',
    'stacks','seasonalPlanner','settings','profiles','commands','dateOverrides',
    'ruleTemplates','activityLog','externalEntries','media','askPeco',
    'askSettings','feedLikes','feedComments','feedCommentSettings','publications'
  )),
  record_id TEXT NOT NULL CHECK(length(record_id) BETWEEN 1 AND 200),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  payload TEXT NOT NULL CHECK(json_valid(payload) AND json_type(payload) = 'object'),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at TEXT,
  PRIMARY KEY(user_id,collection,record_id)
);
CREATE INDEX account_records_changes ON account_records(user_id,collection,updated_at,record_id);

CREATE TABLE account_record_history (
  user_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  record_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY(user_id,collection,record_id,revision),
  FOREIGN KEY(user_id,collection,record_id)
    REFERENCES account_records(user_id,collection,record_id) ON DELETE RESTRICT
);

-- Every mutation must be an explicit per-record revision, not a workspace replacement.
CREATE TRIGGER account_record_insert_revision
BEFORE INSERT ON account_records
WHEN NEW.revision <> 1
BEGIN SELECT RAISE(ABORT,'new record must start at revision 1'); END;

CREATE TRIGGER account_record_update_revision
BEFORE UPDATE ON account_records
WHEN NEW.user_id <> OLD.user_id OR NEW.collection <> OLD.collection
 OR NEW.record_id <> OLD.record_id OR NEW.revision <> OLD.revision + 1
BEGIN SELECT RAISE(ABORT,'invalid record identity or revision'); END;

CREATE TRIGGER account_record_save_history
AFTER UPDATE ON account_records
BEGIN
  INSERT INTO account_record_history(user_id,collection,record_id,revision,payload,updated_at,deleted_at)
  VALUES(OLD.user_id,OLD.collection,OLD.record_id,OLD.revision,OLD.payload,OLD.updated_at,OLD.deleted_at);
END;

CREATE TRIGGER account_record_no_delete
BEFORE DELETE ON account_records
BEGIN SELECT RAISE(ABORT,'use a versioned soft delete'); END;

-- Dedicated account destination only. Monotonic change journal, populated atomically with each revision.
-- Store identities rather than duplicate encrypted payloads; record history retains revisions.
CREATE TABLE account_change_journal (
 sequence INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id TEXT NOT NULL,
 collection TEXT NOT NULL,
 record_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1),
 UNIQUE(user_id,collection,record_id,revision),
 FOREIGN KEY(user_id,collection,record_id)
 REFERENCES account_records(user_id,collection,record_id) ON DELETE RESTRICT
);
CREATE INDEX account_change_journal_owner ON account_change_journal(user_id,sequence);
-- Initial baseline for existing account records. Old history remains queryable separately.
INSERT INTO account_change_journal(user_id,collection,record_id,revision)
SELECT user_id,collection,record_id,revision FROM account_records ORDER BY user_id,collection,record_id;
CREATE TRIGGER account_record_journal_insert AFTER INSERT ON account_records BEGIN
 INSERT INTO account_change_journal(user_id,collection,record_id,revision)
 VALUES(NEW.user_id,NEW.collection,NEW.record_id,NEW.revision);
END;
CREATE TRIGGER account_record_journal_update AFTER UPDATE ON account_records BEGIN
 INSERT INTO account_change_journal(user_id,collection,record_id,revision)
 VALUES(NEW.user_id,NEW.collection,NEW.record_id,NEW.revision);
END;
CREATE TRIGGER account_change_journal_no_update BEFORE UPDATE ON account_change_journal
BEGIN SELECT RAISE(ABORT,'immutable journal'); END;
CREATE TRIGGER account_change_journal_no_delete BEFORE DELETE ON account_change_journal
BEGIN SELECT RAISE(ABORT,'immutable journal'); END;
-- Dedicated account destination only: store the wrapped account key, never the recovery code or raw key.
CREATE TABLE account_key_envelopes (
 user_id TEXT PRIMARY KEY NOT NULL REFERENCES account_users(user_id) ON DELETE RESTRICT,
 wrapped_key TEXT NOT NULL CHECK(json_valid(wrapped_key) AND json_type(wrapped_key)='object'),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER account_key_no_update BEFORE UPDATE ON account_key_envelopes
BEGIN SELECT RAISE(ABORT,'account key rotation not implemented'); END;
CREATE TRIGGER account_key_no_delete BEFORE DELETE ON account_key_envelopes
BEGIN SELECT RAISE(ABORT,'account key deletion disabled'); END;

-- Use ONLY on a new empty dedicated D1 database named yojohan-account.
CREATE TABLE account_destination_identity (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 instance_id TEXT NOT NULL CHECK(length(instance_id)=36),
 purpose TEXT NOT NULL CHECK(purpose='owner-account-destination-v1')
);
INSERT INTO account_destination_identity VALUES(1,'d7b493dc-29c9-4c89-a973-5c17f68f73aa','owner-account-destination-v1');
-- No encrypted record may exist before its owner has a wrapped key.
CREATE TRIGGER account_record_requires_key BEFORE INSERT ON account_records
WHEN NOT EXISTS(SELECT 1 FROM account_key_envelopes WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'account key required'); END;
