CREATE TABLE coborder.handoff_template_versions (
  workspace_id uuid NOT NULL REFERENCES coborder.workspaces ON DELETE CASCADE,
  team_id uuid NOT NULL,
  version integer NOT NULL CHECK(version>0),
  protocol jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,team_id,version),
  FOREIGN KEY(workspace_id,team_id) REFERENCES coborder.records(workspace_id,id) ON DELETE CASCADE
);
ALTER TABLE coborder.handoff_template_versions ENABLE ROW LEVEL SECURITY;

CREATE TABLE coborder.handoff_translations (
  workspace_id uuid NOT NULL REFERENCES coborder.workspaces ON DELETE CASCADE,
  key text NOT NULL,
  translation text NOT NULL,
  PRIMARY KEY(workspace_id,key)
);
ALTER TABLE coborder.handoff_translations ENABLE ROW LEVEL SECURITY;
