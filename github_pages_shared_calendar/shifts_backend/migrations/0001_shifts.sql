CREATE TABLE shift_weeks (
    monday TEXT PRIMARY KEY NOT NULL,
    roster TEXT NOT NULL CHECK(json_valid(roster)),
    published_at TEXT NOT NULL
);
CREATE TABLE shift_history (
    revision INTEGER PRIMARY KEY,
    monday TEXT NOT NULL,
    roster TEXT NOT NULL,
    published_at TEXT NOT NULL
);
CREATE TRIGGER archive_shift_week BEFORE UPDATE ON shift_weeks
BEGIN
    INSERT INTO shift_history(monday, roster, published_at)
    VALUES (OLD.monday, OLD.roster, OLD.published_at);
END;
