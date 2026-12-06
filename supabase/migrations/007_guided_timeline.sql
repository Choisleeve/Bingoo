ALTER TABLE coborder.guided_visits ADD COLUMN view_day date;
ALTER TABLE coborder.guided_visits ADD COLUMN view_phase text NOT NULL DEFAULT 'morning'
  CHECK (view_phase IN ('morning','daytime','evening'));

CREATE TABLE coborder.guided_record_history (
  workspace_id uuid NOT NULL REFERENCES coborder.guided_visits(workspace_id) ON DELETE CASCADE,
  record_id uuid NOT NULL,
  version integer NOT NULL,
  effective_at timestamptz NOT NULL,
  payload jsonb,
  PRIMARY KEY (workspace_id, record_id, version)
);
ALTER TABLE coborder.guided_record_history ENABLE ROW LEVEL SECURITY;

CREATE TABLE coborder.guided_agent_history (
  workspace_id uuid NOT NULL REFERENCES coborder.guided_visits(workspace_id) ON DELETE CASCADE,
  owner uuid NOT NULL REFERENCES coborder.users ON DELETE CASCADE,
  run_id uuid NOT NULL,
  version integer NOT NULL,
  effective_at timestamptz NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (workspace_id, owner, run_id, version)
);
ALTER TABLE coborder.guided_agent_history ENABLE ROW LEVEL SECURITY;
