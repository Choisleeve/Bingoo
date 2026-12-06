CREATE TABLE coborder.guided_visits (
  owner uuid PRIMARY KEY REFERENCES coborder.users ON DELETE CASCADE,
  workspace_id uuid NOT NULL UNIQUE REFERENCES coborder.workspaces ON DELETE CASCADE,
  reviewer uuid NOT NULL REFERENCES coborder.users ON DELETE CASCADE,
  sender uuid NOT NULL REFERENCES coborder.users ON DELETE CASCADE,
  run_id uuid NOT NULL DEFAULT gen_random_uuid(),
  day date NOT NULL,
  step integer NOT NULL DEFAULT 0 CHECK(step BETWEEN 0 AND 5),
  state jsonb NOT NULL DEFAULT '{}',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '8 hours')
);
ALTER TABLE coborder.guided_visits ENABLE ROW LEVEL SECURITY;
