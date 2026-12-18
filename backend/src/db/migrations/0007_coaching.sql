CREATE TABLE goal_reviews (
  goal_id uuid PRIMARY KEY REFERENCES goals(id) ON DELETE CASCADE,
  fingerprint text NOT NULL,
  result jsonb NOT NULL
);

CREATE TABLE reminder_settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  send_time time NOT NULL DEFAULT '20:00',
  frequency text NOT NULL DEFAULT 'weekly' CHECK (frequency IN ('off','daily','weekly','monthly')),
  verified_address text,
  code_hash text,
  requested_at timestamptz,
  attempts smallint NOT NULL DEFAULT 0,
  changed_at timestamptz NOT NULL DEFAULT now(),
  last_day date,
  next_attempt timestamptz,
  delivery_key text,
  delivery_body text
);
CREATE INDEX reminder_due ON reminder_settings(send_time) WHERE enabled;
