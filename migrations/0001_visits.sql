-- Daily site-wide visit counts keyed by Asia/Shanghai calendar date (YYYY-MM-DD)
CREATE TABLE IF NOT EXISTS daily_visits (
  day TEXT PRIMARY KEY NOT NULL,
  views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS visit_totals (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  total_views INTEGER NOT NULL DEFAULT 0 CHECK (total_views >= 0),
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO visit_totals (id, total_views, updated_at)
VALUES (1, 0, '2026-12-10T00:00:00Z');
