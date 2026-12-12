-- Only the importer registers exceptions. New requests never supply a Google ID.
CREATE TABLE historical_overlaps (
  google_event_id TEXT PRIMARY KEY NOT NULL,
  owner_email TEXT NOT NULL,
  request_type_key TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date_exclusive TEXT NOT NULL
) STRICT;

DROP TRIGGER requests_prevent_overlap_on_insert;
CREATE TRIGGER requests_prevent_overlap_on_insert
BEFORE INSERT ON requests
WHEN NEW.deleted_at IS NULL AND NEW.owner_email IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'Overlapping request for this owner and type')
  WHERE EXISTS (
    SELECT 1 FROM requests AS existing
    WHERE existing.id <> NEW.id
      AND existing.deleted_at IS NULL
      AND existing.owner_email = NEW.owner_email
      AND existing.request_type_key = NEW.request_type_key
      AND existing.start_date < NEW.end_date_exclusive
      AND NEW.start_date < existing.end_date_exclusive
      AND NOT EXISTS (
        SELECT 1 FROM historical_overlaps AS incoming
        JOIN historical_overlaps AS prior ON prior.google_event_id = existing.google_event_id
        WHERE incoming.google_event_id = NEW.google_event_id
          AND incoming.owner_email = NEW.owner_email
          AND incoming.request_type_key = NEW.request_type_key
          AND incoming.start_date = NEW.start_date
          AND incoming.end_date_exclusive = NEW.end_date_exclusive
          AND prior.owner_email = existing.owner_email
          AND prior.request_type_key = existing.request_type_key
          AND prior.start_date = existing.start_date
          AND prior.end_date_exclusive = existing.end_date_exclusive
      )
  );
END;
