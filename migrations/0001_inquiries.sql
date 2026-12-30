CREATE TABLE inquiries (
  reference TEXT PRIMARY KEY,
  digest TEXT NOT NULL,
  payload TEXT NOT NULL,
  client_key TEXT,
  created_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued', 'sending', 'retry', 'notified', 'uncertain', 'review')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  lease_until INTEGER NOT NULL DEFAULT 0,
  notified_at INTEGER
);
CREATE INDEX inquiries_rate ON inquiries (client_key, created_at);
CREATE INDEX inquiries_outbox ON inquiries (state, next_attempt_at);
CREATE INDEX inquiries_retention ON inquiries (created_at);
