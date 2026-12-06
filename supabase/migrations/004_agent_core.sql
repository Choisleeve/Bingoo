SET LOCAL search_path TO coborder, pg_catalog;

CREATE TABLE agent_runs (
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  status text NOT NULL,
  goal text NOT NULL,
  config jsonb NOT NULL,
  state jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, owner, id)
);
CREATE INDEX agent_run_schedule ON agent_runs(status, updated_at);
ALTER TABLE agent_runs ENABLE ROW LEVEL SECURITY;

CREATE TABLE agent_preferences (
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  policy jsonb NOT NULL,
  PRIMARY KEY (workspace_id, owner)
);
ALTER TABLE agent_preferences ENABLE ROW LEVEL SECURITY;

CREATE TABLE agent_briefs (
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  day date NOT NULL,
  phase text NOT NULL CHECK (phase IN ('morning','evening')),
  data jsonb NOT NULL,
  PRIMARY KEY (workspace_id, owner, day, phase)
);
ALTER TABLE agent_briefs ENABLE ROW LEVEL SECURITY;

CREATE TABLE agent_research_cache (
  topic text PRIMARY KEY,
  sources jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
ALTER TABLE agent_research_cache ENABLE ROW LEVEL SECURITY;

CREATE TABLE agent_choices (
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  proposal uuid NOT NULL,
  option text NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approve','reject','apply')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, owner, proposal)
);
ALTER TABLE agent_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_preferences ADD COLUMN dismissed jsonb NOT NULL DEFAULT '[]';
