-- Privacy-first, zero-PII daily aggregate growth telemetry (Asia/Shanghai calendar dates)
CREATE TABLE IF NOT EXISTS page_daily_views (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (day, path)
);

CREATE INDEX IF NOT EXISTS idx_page_daily_views_day
  ON page_daily_views (day, views DESC);

CREATE TABLE IF NOT EXISTS referrer_daily_hits (
  day TEXT NOT NULL,
  ref_host TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0 CHECK (views >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (day, ref_host)
);

CREATE INDEX IF NOT EXISTS idx_referrer_daily_hits_day
  ON referrer_daily_hits (day, views DESC);

CREATE TABLE IF NOT EXISTS event_daily_counts (
  day TEXT NOT NULL,
  event_name TEXT NOT NULL,
  target TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (day, event_name, target)
);

CREATE INDEX IF NOT EXISTS idx_event_daily_counts_day
  ON event_daily_counts (day, count DESC);
