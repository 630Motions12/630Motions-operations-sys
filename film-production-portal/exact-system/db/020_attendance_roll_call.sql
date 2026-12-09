BEGIN IMMEDIATE;

CREATE TABLE attendance_sessions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  production_stage TEXT NOT NULL CHECK(production_stage IN ('Development','Pre-production','Production','Post-production')),
  session_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  venue TEXT NOT NULL DEFAULT '',
  location_id TEXT REFERENCES resources(id),
  attendance_mode TEXT NOT NULL DEFAULT 'in_person' CHECK(attendance_mode IN ('in_person','remote','hybrid')),
  meeting_link TEXT NOT NULL DEFAULT '',
  organizer_id TEXT NOT NULL REFERENCES users(id),
  call_sheet_id TEXT REFERENCES call_sheets(id),
  booking_id TEXT REFERENCES bookings(id),
  instructions TEXT NOT NULL DEFAULT '',
  grace_minutes INTEGER NOT NULL DEFAULT 10 CHECK(grace_minutes BETWEEN 0 AND 240),
  status TEXT NOT NULL DEFAULT 'Scheduled' CHECK(status IN ('Draft','Scheduled','In Progress','Completed','Cancelled')),
  recurring_group_id TEXT,
  occurrence_number INTEGER NOT NULL DEFAULT 1 CHECK(occurrence_number > 0),
  locked_at TEXT,
  archived_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  updated_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(ends_at > starts_at)
);
CREATE INDEX attendance_sessions_project_time ON attendance_sessions(project_id, starts_at, status);
CREATE INDEX attendance_sessions_call_sheet ON attendance_sessions(call_sheet_id) WHERE call_sheet_id IS NOT NULL;

CREATE TABLE attendance_participants (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES attendance_sessions(id),
  assignment_id TEXT NOT NULL REFERENCES project_cast_crew_assignments(id),
  linked_user_id TEXT REFERENCES users(id),
  person_name_snapshot TEXT NOT NULL,
  person_type_snapshot TEXT NOT NULL CHECK(person_type_snapshot IN ('Cast','Crew')),
  role_snapshot TEXT NOT NULL DEFAULT '',
  department_snapshot TEXT NOT NULL DEFAULT '',
  expected INTEGER NOT NULL DEFAULT 1 CHECK(expected IN (0,1)),
  scheduled_call_at TEXT,
  status TEXT NOT NULL DEFAULT 'Unmarked' CHECK(status IN ('Unmarked','Present','Late','Absent','Excused','Left early','Remote','Not required')),
  actual_arrival_at TEXT,
  departure_at TEXT,
  confidential_note TEXT NOT NULL DEFAULT '',
  recorded_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(session_id, assignment_id)
);
CREATE INDEX attendance_participants_session ON attendance_participants(session_id, expected, status);
CREATE INDEX attendance_participants_assignment ON attendance_participants(assignment_id, session_id);

CREATE TABLE attendance_events (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  session_id TEXT NOT NULL REFERENCES attendance_sessions(id),
  participant_id TEXT REFERENCES attendance_participants(id),
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  old_value_json TEXT,
  new_value_json TEXT,
  reason TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL
);
CREATE INDEX attendance_events_session ON attendance_events(session_id, occurred_at);
CREATE INDEX attendance_events_project ON attendance_events(project_id, occurred_at);

PRAGMA user_version=20;
COMMIT;
