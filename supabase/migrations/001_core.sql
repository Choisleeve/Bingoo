CREATE SCHEMA coborder;
REVOKE ALL ON SCHEMA coborder FROM PUBLIC;
SET search_path TO coborder, pg_catalog;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE,
  name text NOT NULL,
  password text,
  settings jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE external_identities (
  provider text NOT NULL,
  subject text NOT NULL,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (provider,subject), UNIQUE (provider,user_id)
);
CREATE TABLE sessions (
  hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner uuid NOT NULL REFERENCES users,
  name text NOT NULL,
  personal boolean NOT NULL DEFAULT false,
  demo boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX personal_space ON workspaces(owner) WHERE personal;
CREATE TABLE memberships (
  workspace_id uuid REFERENCES workspaces ON DELETE CASCADE,
  user_id uuid REFERENCES users ON DELETE CASCADE,
  role text NOT NULL CHECK(role IN ('admin','lead','member')),
  PRIMARY KEY (workspace_id,user_id)
);
CREATE TABLE records (
  workspace_id uuid REFERENCES workspaces ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK(kind IN ('event','task','handover','project','team','person','rule','memory','feedback','proposal','draft','audit','notification')),
  owner uuid NOT NULL REFERENCES users,
  project_id uuid,
  visibility text NOT NULL DEFAULT 'shared' CHECK(visibility IN ('shared','busy','private')),
  version integer NOT NULL DEFAULT 1,
  source text NOT NULL DEFAULT 'manual',
  data jsonb NOT NULL,
  starts_at timestamptz,
  ends_at timestamptz,
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id,id),
  FOREIGN KEY(workspace_id,project_id) REFERENCES records(workspace_id,id)
);
CREATE INDEX records_lookup ON records(workspace_id,kind,project_id);
CREATE TABLE links (
  hash text PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('invite','guest')),
  target uuid,
  email text,
  role text,
  expires_at timestamptz NOT NULL,
  revoked boolean NOT NULL DEFAULT false,
  FOREIGN KEY(workspace_id,target) REFERENCES records(workspace_id,id) ON DELETE CASCADE
);
CREATE TABLE guest_updates (
  hash text REFERENCES links ON DELETE CASCADE,
  request_id uuid,
  payload text NOT NULL,
  result jsonb NOT NULL,
  PRIMARY KEY(hash,request_id)
);
CREATE TABLE rate_limits (key text, bucket bigint, count integer NOT NULL DEFAULT 1, PRIMARY KEY(key,bucket));
CREATE TABLE subscriptions (
  endpoint text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  body jsonb NOT NULL
);
CREATE TABLE deliveries (
  workspace_id uuid NOT NULL,
  notice uuid NOT NULL,
  endpoint text NOT NULL REFERENCES subscriptions ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  retry_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,notice,endpoint),
  FOREIGN KEY(workspace_id,notice) REFERENCES records(workspace_id,id) ON DELETE CASCADE
);
CREATE TABLE followups (workspace_id uuid REFERENCES workspaces ON DELETE CASCADE, dedupe text, PRIMARY KEY(workspace_id,dedupe));
DO $$
DECLARE object_name text;
BEGIN
  FOR object_name IN SELECT tablename FROM pg_tables WHERE schemaname = 'coborder' LOOP
    EXECUTE format('ALTER TABLE coborder.%I ENABLE ROW LEVEL SECURITY',object_name);
  END LOOP;
END $$;
-- Browser and Supabase anon/authenticated roles have no grants or policies.
-- The server connects with the owner role and scopes reads and mutations explicitly.
