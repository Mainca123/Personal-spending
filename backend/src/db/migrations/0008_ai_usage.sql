CREATE TABLE ai_usage (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  usage_day date NOT NULL,
  used smallint NOT NULL DEFAULT 0 CHECK (used BETWEEN 0 AND 5),
  lease uuid,
  lease_until timestamptz
);

CREATE TABLE ai_reports (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  fingerprint text NOT NULL,
  result jsonb NOT NULL,
  PRIMARY KEY (user_id, subject)
);
