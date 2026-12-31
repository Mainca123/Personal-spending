ALTER TABLE users
  ADD COLUMN IF NOT EXISTS google_sub varchar(128),
  ADD COLUMN IF NOT EXISTS handle varchar(64),
  ADD COLUMN IF NOT EXISTS avatar_url text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_google_sub
  ON users (google_sub)
  WHERE google_sub IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_handle
  ON users (handle)
  WHERE handle IS NOT NULL;

CREATE TABLE IF NOT EXISTS groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(120) NOT NULL,
  description varchar(300) NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role varchar(16) NOT NULL CHECK (role IN ('owner', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_group_members_user
  ON group_members (user_id);

CREATE TABLE IF NOT EXISTS group_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  invited_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type varchar(16) NOT NULL CHECK (type IN ('link', 'user', 'email')),
  target_user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  target_email varchar(255),
  token_hash varchar(64),
  status varchar(24) NOT NULL CHECK (status IN ('pending', 'pending_approval', 'accepted', 'declined', 'revoked')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_group_invites_token_hash
  ON group_invites (token_hash)
  WHERE token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_group_invites_group_status
  ON group_invites (group_id, status);

CREATE INDEX IF NOT EXISTS idx_group_invites_target_user
  ON group_invites (target_user_id, status);

CREATE INDEX IF NOT EXISTS idx_group_invites_target_email
  ON group_invites (target_email, status);

CREATE TABLE IF NOT EXISTS group_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  expense_date date NOT NULL,
  period varchar(16) NOT NULL CHECK (period IN ('morning', 'noon', 'afternoon', 'evening')),
  paid_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  content varchar(200) NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0 AND amount <= 1000000000),
  split_label varchar(255) NOT NULL,
  notes varchar(500) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_expenses_group_date
  ON group_expenses (group_id, expense_date DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS group_expense_splits (
  expense_id uuid NOT NULL REFERENCES group_expenses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  share_amount bigint NOT NULL CHECK (share_amount >= 0),
  PRIMARY KEY (expense_id, user_id)
);

CREATE TABLE IF NOT EXISTS group_month_settlements (
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  month_key varchar(7) NOT NULL,
  status varchar(16) NOT NULL CHECK (status IN ('OPEN', 'PENDING', 'CLOSED')) DEFAULT 'OPEN',
  revision integer NOT NULL DEFAULT 0,
  fingerprint varchar(64) NOT NULL DEFAULT '',
  confirmations jsonb NOT NULL DEFAULT '{}'::jsonb,
  snapshot jsonb,
  closed_at timestamptz,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, month_key)
);

CREATE TABLE IF NOT EXISTS group_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action varchar(32) NOT NULL,
  target_id varchar(120) NOT NULL DEFAULT '',
  before_snapshot jsonb,
  after_snapshot jsonb,
  note varchar(500) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_audit_logs_group_time
  ON group_audit_logs (group_id, created_at DESC);
