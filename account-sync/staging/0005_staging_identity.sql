-- Explicit database identity marker. Never insert a marker into legacy/production.
-- A fresh remote staging database must be provisioned independently.
CREATE TABLE account_staging_identity (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 instance_id TEXT NOT NULL CHECK(length(instance_id)=36),
 purpose TEXT NOT NULL CHECK(purpose='disposable-account-fixture')
);
