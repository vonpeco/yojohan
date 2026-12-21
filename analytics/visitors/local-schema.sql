CREATE TABLE IF NOT EXISTS visitor_local_counts (
 day TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('total','page','hour','country','source','device','measured')),
 label TEXT NOT NULL,
 requests INTEGER NOT NULL CHECK(requests>=0),
 PRIMARY KEY(day,kind,label)
);
CREATE TABLE IF NOT EXISTS visitor_local_slots (
 day TEXT NOT NULL,
 slot INTEGER NOT NULL CHECK(slot>=0 AND slot<4096),
 PRIMARY KEY(day,slot)
);
CREATE TABLE IF NOT EXISTS visitor_local_migration (
 id TEXT PRIMARY KEY,
 legacy_requests INTEGER NOT NULL
);
