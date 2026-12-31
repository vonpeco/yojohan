CREATE TABLE IF NOT EXISTS visitor_region_counts (
 day TEXT NOT NULL,
 label TEXT NOT NULL,
 requests INTEGER NOT NULL CHECK(requests>=0),
 PRIMARY KEY(day,label)
);
