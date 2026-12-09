BEGIN IMMEDIATE;

CREATE TABLE project_cast_crew_assignments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  resource_id TEXT NOT NULL REFERENCES resources(id),
  linked_user_id TEXT REFERENCES users(id),
  category TEXT NOT NULL DEFAULT '',
  preferred_name TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  production_role TEXT NOT NULL DEFAULT '',
  additional_roles TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(additional_roles)),
  character_name TEXT NOT NULL DEFAULT '',
  character_description TEXT NOT NULL DEFAULT '',
  character_type TEXT NOT NULL DEFAULT '',
  responsibilities TEXT NOT NULL DEFAULT '',
  supervisor_assignment_id TEXT REFERENCES project_cast_crew_assignments(id),
  assignment_status TEXT NOT NULL DEFAULT 'Awaiting Confirmation'
    CHECK(assignment_status IN ('Proposed','Auditioning','Selected','Awaiting Confirmation','Confirmed','On Hold','Withdrawn','Completed')),
  assigned_scenes TEXT NOT NULL DEFAULT '',
  script_references TEXT NOT NULL DEFAULT '',
  availability_notes TEXT NOT NULL DEFAULT '',
  contract_status TEXT NOT NULL DEFAULT 'Not recorded'
    CHECK(contract_status IN ('Not recorded','Pending','Offered','Signed','Declined','Completed')),
  agreed_fee INTEGER CHECK(agreed_fee IS NULL OR agreed_fee >= 0),
  assignment_start TEXT,
  assignment_end TEXT,
  ended_at TEXT,
  is_hidden INTEGER NOT NULL DEFAULT 0 CHECK(is_hidden IN (0,1)),
  archived_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  updated_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(assignment_end IS NULL OR assignment_start IS NULL OR assignment_end >= assignment_start)
);
CREATE INDEX project_cast_crew_project ON project_cast_crew_assignments(project_id, archived_at, assignment_status);
CREATE INDEX project_cast_crew_resource ON project_cast_crew_assignments(resource_id, project_id);

CREATE TABLE project_cast_crew_documents (
  assignment_id TEXT NOT NULL REFERENCES project_cast_crew_assignments(id),
  project_file_id TEXT NOT NULL REFERENCES project_files(id),
  document_role TEXT NOT NULL DEFAULT 'Production document',
  linked_by TEXT NOT NULL REFERENCES users(id),
  linked_at TEXT NOT NULL,
  PRIMARY KEY(assignment_id, project_file_id)
);

ALTER TABLE transactions ADD COLUMN cast_crew_assignment_id TEXT REFERENCES project_cast_crew_assignments(id);
CREATE INDEX transactions_cast_crew_assignment ON transactions(cast_crew_assignment_id) WHERE cast_crew_assignment_id IS NOT NULL;

PRAGMA user_version=19;
COMMIT;
