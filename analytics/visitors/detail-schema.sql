CREATE TABLE IF NOT EXISTS visitor_detail_counts (
 day TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('referrer','browser')),
 label TEXT NOT NULL,
 requests INTEGER NOT NULL CHECK(requests>=0),
 PRIMARY KEY(day,kind,label)
);
