ALTER TABLE coborder.workspaces ADD COLUMN strategy text NOT NULL DEFAULT 'balanced'
  CHECK (strategy IN ('balanced','delivery','workload','stability','life'));
ALTER TABLE coborder.users ADD COLUMN email_verified_at timestamptz;
CREATE TABLE coborder.email_verifications (
  hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES coborder.users ON DELETE CASCADE,
  session_hash text NOT NULL REFERENCES coborder.sessions ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX email_verifications_user ON coborder.email_verifications(user_id);
ALTER TABLE coborder.email_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE coborder.records DROP CONSTRAINT records_kind_check;
ALTER TABLE coborder.records ADD CONSTRAINT records_kind_check
  CHECK(kind IN ('event','task','handover','project','team','person','rule','memory','feedback','proposal','draft','audit','notification','negotiation','followup'));
