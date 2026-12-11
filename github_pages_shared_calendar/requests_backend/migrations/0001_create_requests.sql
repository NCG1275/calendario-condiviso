CREATE TABLE requests (
  id TEXT PRIMARY KEY NOT NULL,
  google_event_id TEXT UNIQUE,
  owner_email TEXT,
  owner_name TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL CHECK (length(trim(summary)) > 0),
  request_type_key TEXT NOT NULL CHECK (length(trim(request_type_key)) > 0),
  description TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL CHECK (date(start_date, '+0 days') IS start_date),
  end_date_exclusive TEXT NOT NULL CHECK (date(end_date_exclusive, '+0 days') IS end_date_exclusive),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK (end_date_exclusive > start_date),
  CHECK (owner_email IS NULL OR (length(owner_email) > 0 AND owner_email = lower(trim(owner_email)))),
  CHECK (owner_email IS NOT NULL OR google_event_id IS NOT NULL)
) STRICT;

CREATE INDEX requests_active_dates
  ON requests (start_date, end_date_exclusive)
  WHERE deleted_at IS NULL;

CREATE INDEX requests_active_owner_type_dates
  ON requests (owner_email, request_type_key, start_date, end_date_exclusive)
  WHERE deleted_at IS NULL;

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
  );
END;

CREATE TRIGGER requests_prevent_overlap_on_update
BEFORE UPDATE OF owner_email, request_type_key, start_date, end_date_exclusive, deleted_at ON requests
WHEN NEW.deleted_at IS NULL AND NEW.owner_email IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'Overlapping request for this owner and type')
  WHERE EXISTS (
    SELECT 1 FROM requests AS existing
    WHERE existing.id <> OLD.id
      AND existing.deleted_at IS NULL
      AND existing.owner_email = NEW.owner_email
      AND existing.request_type_key = NEW.request_type_key
      AND existing.start_date < NEW.end_date_exclusive
      AND NEW.start_date < existing.end_date_exclusive
  );
END;
