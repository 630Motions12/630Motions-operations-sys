-- Historical PostgreSQL starter schema; it is not used by the active application.
-- The current film workspace tables are created by server/src/db/migrations/20261207000000_film_workspace.ts.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  genre_format TEXT,
  director_name TEXT,
  producer_name TEXT,
  current_stage TEXT NOT NULL CHECK (current_stage IN
    ('development','pre_production','production','post_production','marketing_distribution')),
  status TEXT NOT NULL DEFAULT 'development',
  target_release_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE project_members (
  project_id UUID NOT NULL REFERENCES projects(id),
  user_id UUID NOT NULL REFERENCES users(id),
  project_role TEXT NOT NULL,
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY(project_id,user_id)
);

CREATE TABLE cast_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE crew_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  department TEXT,
  position TEXT,
  phone TEXT,
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE project_cast (
  project_id UUID NOT NULL REFERENCES projects(id),
  cast_member_id UUID NOT NULL REFERENCES cast_members(id),
  character_name TEXT,
  daily_rate NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK(daily_rate >= 0),
  availability_status TEXT NOT NULL DEFAULT 'available',
  PRIMARY KEY(project_id,cast_member_id,character_name)
);

CREATE TABLE project_crew (
  project_id UUID NOT NULL REFERENCES projects(id),
  crew_member_id UUID NOT NULL REFERENCES crew_members(id),
  department TEXT,
  position TEXT,
  daily_rate NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK(daily_rate >= 0),
  PRIMARY KEY(project_id,crew_member_id)
);

CREATE TABLE equipment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_code TEXT UNIQUE NOT NULL,
  item_name TEXT NOT NULL,
  category TEXT,
  make_model_serial TEXT,
  ownership_type TEXT CHECK(ownership_type IN ('owned','hired')),
  condition_status TEXT,
  current_holder TEXT,
  status TEXT NOT NULL DEFAULT 'available'
);

CREATE TABLE locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_code TEXT UNIQUE NOT NULL,
  location_name TEXT NOT NULL,
  address TEXT,
  owner_contact TEXT,
  fee NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK(fee >= 0),
  permit_status TEXT
);

CREATE TABLE shoot_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id),
  shoot_date DATE NOT NULL,
  shoot_day_number INTEGER,
  location_id UUID REFERENCES locations(id),
  call_time TIME,
  wrap_time TIME,
  scenes TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
);

CREATE TABLE project_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id),
  version_number INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('draft','submitted','approved','superseded')),
  approved_by UUID REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  UNIQUE(project_id,version_number)
);

CREATE TABLE budget_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_id UUID NOT NULL REFERENCES project_budgets(id),
  category TEXT NOT NULL,
  description TEXT,
  approved_amount NUMERIC(18,2) NOT NULL CHECK(approved_amount >= 0)
);

CREATE TABLE commitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id),
  budget_line_id UUID REFERENCES budget_lines(id),
  reference_code TEXT UNIQUE NOT NULL,
  supplier_or_party TEXT NOT NULL,
  amount NUMERIC(18,2) NOT NULL CHECK(amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE financial_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id),
  document_type TEXT NOT NULL CHECK(document_type IN ('supplier_invoice','expense_claim','customer_invoice','receipt')),
  reference_code TEXT NOT NULL,
  counterparty TEXT,
  document_date DATE NOT NULL,
  due_date DATE,
  amount NUMERIC(18,2) NOT NULL CHECK(amount >= 0),
  status TEXT NOT NULL DEFAULT 'draft',
  created_by UUID REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  UNIQUE(project_id,document_type,reference_code)
);

CREATE TABLE financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id),
  transaction_type TEXT NOT NULL CHECK(transaction_type IN ('payment','receipt','refund','reversal')),
  reference_code TEXT NOT NULL UNIQUE,
  transaction_date DATE NOT NULL,
  amount NUMERIC(18,2) NOT NULL CHECK(amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'UGX',
  payment_method TEXT,
  account_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_by UUID REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE transaction_allocations (
  transaction_id UUID NOT NULL REFERENCES financial_transactions(id),
  financial_document_id UUID NOT NULL REFERENCES financial_documents(id),
  allocated_amount NUMERIC(18,2) NOT NULL CHECK(allocated_amount > 0),
  PRIMARY KEY(transaction_id,financial_document_id)
);

CREATE TABLE production_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shoot_day_id UUID NOT NULL REFERENCES shoot_days(id),
  planned_scenes INTEGER NOT NULL DEFAULT 0,
  completed_scenes INTEGER NOT NULL DEFAULT 0,
  pages_or_minutes NUMERIC(10,2) NOT NULL DEFAULT 0,
  overtime_hours NUMERIC(8,2) NOT NULL DEFAULT 0,
  incident_notes TEXT,
  submitted_by UUID REFERENCES users(id),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor_user_id UUID REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_data JSONB,
  after_data JSONB,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_shoot_days_project_date ON shoot_days(project_id,shoot_date);
CREATE INDEX idx_financial_documents_project_date ON financial_documents(project_id,document_date);
CREATE INDEX idx_transactions_project_date ON financial_transactions(project_id,transaction_date);
CREATE INDEX idx_audit_entity ON audit_log(entity_type,entity_id);
