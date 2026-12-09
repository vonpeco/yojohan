-- Account sync v2 foundation. Apply ONLY to a dedicated staging database.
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

-- Claiming legacy data is a separate, authenticated migration process.
-- A claim is not complete until a verified manifest is recorded.
CREATE TABLE account_legacy_claims (
  legacy_workspace_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES account_users(user_id) ON DELETE RESTRICT,
  state TEXT NOT NULL CHECK(state IN ('prepared','verified','completed')),
  source_manifest TEXT NOT NULL CHECK(json_valid(source_manifest)),
  verified_manifest TEXT CHECK(verified_manifest IS NULL OR json_valid(verified_manifest)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK(state = 'prepared' OR verified_manifest IS NOT NULL)
);
