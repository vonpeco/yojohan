-- Staging only. Monotonic change journal, populated atomically with each revision.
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
-- Initial baseline for existing staging records. Old history remains queryable separately.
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
