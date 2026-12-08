CREATE TABLE IF NOT EXISTS email_subscribers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  locale TEXT NOT NULL DEFAULT 'zh',
  frequency TEXT NOT NULL DEFAULT 'daily',
  region TEXT NOT NULL DEFAULT 'all',
  status TEXT NOT NULL DEFAULT 'pending',
  confirm_token TEXT NOT NULL,
  unsubscribe_token TEXT NOT NULL UNIQUE,
  last_sent_date TEXT,
  created_at TEXT NOT NULL,
  confirmed_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_active_dispatch
  ON email_subscribers(status, frequency, last_sent_date);

CREATE INDEX IF NOT EXISTS idx_email_confirm_token
  ON email_subscribers(confirm_token);

CREATE TABLE IF NOT EXISTS webhook_subscribers (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  webhook_url TEXT NOT NULL UNIQUE,
  signing_secret TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  frequency TEXT NOT NULL DEFAULT 'daily',
  region TEXT NOT NULL DEFAULT 'all',
  status TEXT NOT NULL DEFAULT 'active',
  manage_token TEXT NOT NULL UNIQUE,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_sent_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_webhook_active_dispatch
  ON webhook_subscribers(status, frequency, last_sent_date);

CREATE TABLE IF NOT EXISTS dispatch_logs (
  id TEXT PRIMARY KEY,
  dispatch_date TEXT NOT NULL,
  channel TEXT NOT NULL,
  sent_count INTEGER NOT NULL,
  failed_count INTEGER NOT NULL,
  skipped_cap_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dispatch_date_channel
  ON dispatch_logs(dispatch_date, channel);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
