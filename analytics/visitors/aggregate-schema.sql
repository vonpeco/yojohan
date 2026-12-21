-- Only the dedicated yojohan-visitors database. No raw requests or address fields.
CREATE TABLE IF NOT EXISTS visitor_aggregate_counts (
 day TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('total','page','hour','country','source','device','measured')),
 label TEXT NOT NULL,
 requests INTEGER NOT NULL CHECK(requests>=0),
 PRIMARY KEY(day,kind,label)
);
-- Standalone daily occupancy sketch. No linkage to any facet, event or person.
CREATE TABLE IF NOT EXISTS visitor_daily_slots (
 day TEXT NOT NULL,
 slot INTEGER NOT NULL CHECK(slot>=0 AND slot<4096),
 PRIMARY KEY(day,slot)
);
-- Signed request nonce only, for short-lived deduplication; never attached to a visit.
CREATE TABLE IF NOT EXISTS visitor_aggregate_nonces (
 nonce TEXT PRIMARY KEY,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS visitor_aggregate_nonces_expiry ON visitor_aggregate_nonces(expires_at);
