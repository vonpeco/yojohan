-- All existing UTC traffic was collected during the first 3 hours of UTC.
-- Abort rather than invent local-date facet splits if that is not true.
CREATE TRIGGER IF NOT EXISTS visitor_local_import_initial_utc
AFTER INSERT ON visitor_local_migration
WHEN NEW.id='utc-to-ar-v1'
BEGIN
 SELECT CASE WHEN EXISTS (
  SELECT 1 FROM visitor_aggregate_counts
  WHERE kind='hour' AND label NOT IN ('00','01','02')
 ) THEN RAISE(ABORT,'Legacy UTC traffic crosses Argentine days; preserve source') END;
 SELECT CASE WHEN EXISTS (
  SELECT day FROM visitor_aggregate_counts GROUP BY day
  HAVING SUM(CASE WHEN kind='hour' THEN requests ELSE 0 END)<>SUM(CASE WHEN kind='total' THEN requests ELSE 0 END)
 ) THEN RAISE(ABORT,'Legacy aggregate totals inconsistent') END;
 SELECT CASE WHEN NEW.legacy_requests<>(SELECT COALESCE(SUM(requests),0) FROM visitor_aggregate_counts WHERE kind='total')
 THEN RAISE(ABORT,'Legacy totals changed; retry after rollout') END;
 INSERT INTO visitor_local_counts(day,kind,label,requests)
 SELECT date(day,'-1 day'),kind,CASE WHEN kind='hour' THEN printf('%02d',CAST(label AS INTEGER)+21) ELSE label END,requests
 FROM visitor_aggregate_counts WHERE 1
 ON CONFLICT(day,kind,label) DO UPDATE SET requests=requests+excluded.requests;
 INSERT OR IGNORE INTO visitor_local_slots(day,slot)
 SELECT date(day,'-1 day'),slot FROM visitor_daily_slots;
END;
