-- Apply only to a NEW dedicated visitor database, never account or anime storage.
CREATE TABLE IF NOT EXISTS visitor_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 at TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 page TEXT NOT NULL CHECK(page IN ('feed','challenges','schedule','seasonal-planner','stacks','ask-peco','statistics','history','favorites-by-year')),
 ip TEXT,
 country TEXT CHECK(country IS NULL OR length(country)=2),
 source TEXT,
 device TEXT NOT NULL CHECK(device IN ('bot','mobile','desktop','unknown')),
 CHECK(expires_at > at)
);
CREATE INDEX IF NOT EXISTS visitor_requests_at ON visitor_requests(at);
CREATE INDEX IF NOT EXISTS visitor_requests_expiry ON visitor_requests(expires_at);
-- No addresses or address-derived IDs in long-term aggregates.
CREATE TABLE IF NOT EXISTS visitor_daily_counts (
 day TEXT NOT NULL,
 page TEXT NOT NULL,
 country TEXT NOT NULL DEFAULT '',
 requests INTEGER NOT NULL DEFAULT 0 CHECK(requests>=0),
 PRIMARY KEY(day,page,country)
);
-- Ingestion and aggregation must be atomic. Daily counts are not unique visitors.
CREATE TRIGGER IF NOT EXISTS visitor_daily_count AFTER INSERT ON visitor_requests
WHEN NEW.device <> 'bot'
BEGIN
 INSERT INTO visitor_daily_counts(day,page,country,requests)
 VALUES(substr(NEW.at,1,10),NEW.page,coalesce(NEW.country,''),1)
 ON CONFLICT(day,page,country) DO UPDATE SET requests=requests+1;
END;
-- Scheduled retention job required before activation:
-- DELETE FROM visitor_requests WHERE expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now');
