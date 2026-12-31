-- One row for each thing that happened on a tray. Rows are added and, after a day, deleted. Never changed.
CREATE TABLE changes (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT, -- the order in which the server received them
  id         TEXT    NOT NULL UNIQUE,           -- made by the tray, so sending it twice stores it once
  shop       TEXT    NOT NULL,
  body       TEXT    NOT NULL,                  -- the change itself, as JSON
  created_at INTEGER NOT NULL
);

CREATE INDEX changes_by_shop ON changes (shop, seq);
