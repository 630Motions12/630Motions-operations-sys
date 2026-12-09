import type { Knex } from 'knex';

const CHARSET = 'utf8mb4';
const COLLATE = 'utf8mb4_unicode_ci';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('clients', (t) => {
    t.bigIncrements('id');
    t.string('client_code', 30).nullable().unique();
    t.string('name', 190).notNullable();
    t.string('contact_name', 150).nullable();
    t.string('email', 190).nullable();
    t.string('phone', 50).nullable();
    t.string('address', 255).nullable();
    t.text('notes').nullable();
    t.enu('status', ['Active', 'Inactive']).notNullable().defaultTo('Active');
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['name'], 'idx_clients_name');
    t.index(['status'], 'idx_clients_status');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('projects', (t) => {
    t.bigIncrements('id');
    t.string('project_code', 30).nullable().unique();
    t.string('name', 190).notNullable();
    t.bigInteger('client_id').unsigned().nullable();
    t.string('service_id', 30).nullable();
    t.bigInteger('owner_user_id').unsigned().nullable();
    t.decimal('budget', 15, 2).notNullable().defaultTo(0);
    t.date('start_date').nullable();
    t.date('due_date').nullable();
    t.enu('status', ['Planning', 'In Progress', 'On Hold', 'Completed', 'Cancelled']).notNullable().defaultTo('Planning');
    t.text('description').nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['status'], 'idx_projects_status');
    t.index(['client_id'], 'idx_projects_client');
    t.index(['service_id'], 'idx_projects_service');
    t.foreign('client_id').references('id').inTable('clients').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('service_id').references('id').inTable('services').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('owner_user_id').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('tasks', (t) => {
    t.bigIncrements('id');
    t.string('title', 190).notNullable();
    t.text('description').nullable();
    t.bigInteger('assignee_user_id').unsigned().nullable();
    t.string('service_id', 30).nullable();
    t.bigInteger('project_id').unsigned().nullable();
    t.enu('priority', ['Low', 'Medium', 'High', 'Critical']).notNullable().defaultTo('Medium');
    t.enu('status', ['Pending', 'In Progress', 'Completed', 'Blocked']).notNullable().defaultTo('Pending');
    t.date('due_date').nullable();
    t.datetime('completed_at').nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['assignee_user_id', 'status'], 'idx_tasks_assignee_status');
    t.index(['due_date'], 'idx_tasks_due');
    t.index(['project_id'], 'idx_tasks_project');
    t.foreign('assignee_user_id').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('service_id').references('id').inTable('services').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('project_id').references('id').inTable('projects').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('finance_transactions', (t) => {
    t.bigIncrements('id');
    t.enu('txn_type', ['Income', 'Expense']).notNullable();
    t.string('reference', 60).nullable();
    t.string('description', 255).notNullable();
    t.string('category', 80).nullable();
    t.decimal('amount', 15, 2).notNullable();
    t.string('currency', 3).notNullable().defaultTo('UGX');
    t.date('txn_date').notNullable();
    t.date('due_date').nullable();
    t.enu('status', ['Pending', 'Part-paid', 'Paid', 'Overdue', 'Void']).notNullable().defaultTo('Pending');
    t.string('counterparty', 190).nullable();
    t.bigInteger('project_id').unsigned().nullable();
    t.bigInteger('client_id').unsigned().nullable();
    t.enu('approval_status', ['Pending', 'Approved', 'Rejected']).notNullable().defaultTo('Pending');
    t.bigInteger('approved_by').unsigned().nullable();
    t.datetime('approved_at').nullable();
    t.string('approval_note', 1000).nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['approval_status'], 'idx_finance_approval');
    t.index(['txn_type', 'txn_date'], 'idx_finance_type_date');
    t.index(['project_id'], 'idx_finance_project');
    t.index(['status'], 'idx_finance_status');
    t.foreign('project_id').references('id').inTable('projects').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('client_id').references('id').inTable('clients').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('approved_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('inventory_items', (t) => {
    t.bigIncrements('id');
    t.string('name', 190).notNullable();
    t.string('category', 80).nullable();
    t.string('asset_code', 60).nullable().unique();
    t.integer('quantity').unsigned().notNullable().defaultTo(1);
    t.decimal('unit_cost', 15, 2).nullable();
    t.enu('asset_condition', ['New', 'Good', 'Fair', 'Needs repair', 'Damaged']).notNullable().defaultTo('Good');
    t.string('location', 190).nullable();
    t.enu('status', ['Available', 'In Use', 'Reserved', 'Under Repair', 'Retired']).notNullable().defaultTo('Available');
    t.text('notes').nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['status'], 'idx_inventory_status');
    t.index(['category'], 'idx_inventory_category');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('equipment_hires', (t) => {
    t.bigIncrements('id');
    t.string('hire_number', 30).notNullable().unique();
    t.bigInteger('asset_id').unsigned().notNullable();
    t.bigInteger('client_id').unsigned().nullable();
    t.string('client_name', 190).notNullable();
    t.bigInteger('project_id').unsigned().nullable();
    t.integer('quantity').unsigned().notNullable();
    t.date('start_date').notNullable();
    t.date('end_date').notNullable();
    t.decimal('daily_rate', 15, 2).notNullable();
    t.decimal('total_amount', 15, 2).notNullable().defaultTo(0);
    t.enu('status', ['Reserved', 'Issued', 'Returned', 'Cancelled']).notNullable().defaultTo('Reserved');
    t.date('issued_at').nullable();
    t.date('returned_at').nullable();
    t.text('notes').nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['asset_id', 'status'], 'idx_hires_asset_status');
    t.index(['start_date', 'end_date'], 'idx_hires_dates');
    t.foreign('asset_id').references('id').inTable('inventory_items').onDelete('RESTRICT').onUpdate('CASCADE');
    t.foreign('client_id').references('id').inTable('clients').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('project_id').references('id').inTable('projects').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('employees', (t) => {
    t.bigIncrements('id');
    t.string('employee_no', 30).nullable().unique();
    t.bigInteger('user_id').unsigned().nullable().unique();
    t.string('full_name', 150).notNullable();
    t.string('position', 120).nullable();
    t.string('service_id', 30).nullable();
    t.string('email', 190).nullable();
    t.string('phone', 50).nullable();
    t.enu('employment_status', ['Active', 'On Leave', 'Contract', 'Inactive']).notNullable().defaultTo('Active');
    t.date('hire_date').nullable();
    t.string('nssf_number', 40).nullable();
    t.string('tin_number', 40).nullable();
    t.string('bank_account', 80).nullable();
    t.decimal('base_salary', 15, 2).nullable();
    t.text('notes').nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['employment_status'], 'idx_employees_status');
    t.index(['service_id'], 'idx_employees_service');
    t.foreign('user_id').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('service_id').references('id').inTable('services').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('attendance_records', (t) => {
    t.bigIncrements('id');
    t.bigInteger('employee_id').unsigned().notNullable();
    t.bigInteger('user_id').unsigned().nullable();
    t.date('attendance_date').notNullable();
    t.enu('status', ['Present', 'Late', 'Absent', 'Remote']).notNullable();
    t.time('check_in').nullable();
    t.time('check_out').nullable();
    t.string('notes', 500).nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.unique(['employee_id', 'attendance_date'], 'uq_attendance_employee_date');
    t.index(['attendance_date'], 'idx_attendance_date');
    t.foreign('employee_id').references('id').inTable('employees').onDelete('RESTRICT').onUpdate('CASCADE');
    t.foreign('user_id').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('leave_requests', (t) => {
    t.bigIncrements('id');
    t.bigInteger('employee_id').unsigned().notNullable();
    t.bigInteger('user_id').unsigned().nullable();
    t.date('start_date').notNullable();
    t.date('end_date').notNullable();
    t.enu('leave_type', ['Annual', 'Sick', 'Personal', 'Maternity', 'Paternity', 'Unpaid', 'Other']).notNullable();
    t.text('reason').notNullable();
    t.enu('status', ['Pending', 'Approved', 'Rejected']).notNullable().defaultTo('Pending');
    t.bigInteger('decided_by').unsigned().nullable();
    t.datetime('decided_at').nullable();
    t.string('decision_note', 1000).nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['status'], 'idx_leave_status');
    t.index(['employee_id'], 'idx_leave_employee');
    t.foreign('employee_id').references('id').inTable('employees').onDelete('RESTRICT').onUpdate('CASCADE');
    t.foreign('user_id').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('decided_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('quotations', (t) => {
    t.bigIncrements('id');
    t.string('quote_number', 30).notNullable().unique();
    t.bigInteger('client_id').unsigned().nullable();
    t.string('client_name', 190).notNullable();
    t.bigInteger('project_id').unsigned().nullable();
    t.date('issue_date').notNullable();
    t.date('valid_until').nullable();
    t.text('description').notNullable();
    t.decimal('amount', 15, 2).notNullable();
    t.enu('status', ['Draft', 'Sent', 'Accepted', 'Rejected', 'Expired', 'Converted']).notNullable().defaultTo('Draft');
    t.text('notes').nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['status'], 'idx_quotations_status');
    t.index(['client_id'], 'idx_quotations_client');
    t.foreign('client_id').references('id').inTable('clients').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('project_id').references('id').inTable('projects').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('invoices', (t) => {
    t.bigIncrements('id');
    t.string('invoice_number', 30).notNullable().unique();
    t.bigInteger('quotation_id').unsigned().nullable();
    t.bigInteger('client_id').unsigned().nullable();
    t.string('client_name', 190).notNullable();
    t.bigInteger('project_id').unsigned().nullable();
    t.date('issue_date').notNullable();
    t.date('due_date').notNullable();
    t.text('description').notNullable();
    t.decimal('amount', 15, 2).notNullable();
    t.decimal('amount_received', 15, 2).notNullable().defaultTo(0);
    t.specificType('balance_due', 'DECIMAL(15,2) GENERATED ALWAYS AS (GREATEST(amount - amount_received, 0)) STORED');
    t.enu('status', ['Draft', 'Sent', 'Part-paid', 'Paid', 'Overdue', 'Void']).notNullable().defaultTo('Draft');
    t.text('notes').nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['status'], 'idx_invoices_status');
    t.index(['client_id'], 'idx_invoices_client');
    t.index(['invoice_number'], 'idx_invoices_number');
    t.foreign('quotation_id').references('id').inTable('quotations').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('client_id').references('id').inTable('clients').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('project_id').references('id').inTable('projects').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.schema.createTable('receipts', (t) => {
    t.bigIncrements('id');
    t.string('receipt_number', 30).notNullable().unique();
    t.bigInteger('invoice_id').unsigned().notNullable();
    t.date('receipt_date').notNullable();
    t.decimal('amount', 15, 2).notNullable();
    t.enu('method', ['Cash', 'Bank transfer', 'Mobile money', 'Card', 'Cheque', 'Other']).notNullable().defaultTo('Bank transfer');
    t.string('payment_reference', 80).nullable();
    t.string('notes', 500).nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['invoice_id'], 'idx_receipts_invoice');
    t.index(['receipt_date'], 'idx_receipts_date');
    t.foreign('invoice_id').references('id').inTable('invoices').onDelete('RESTRICT').onUpdate('CASCADE');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
  });

  await knex.raw('ALTER TABLE finance_transactions ADD CONSTRAINT chk_finance_amount CHECK (amount >= 0)');
  await knex.raw('ALTER TABLE inventory_items ADD CONSTRAINT chk_inventory_quantity CHECK (quantity >= 0)');
  await knex.raw('ALTER TABLE equipment_hires ADD CONSTRAINT chk_hire_quantity CHECK (quantity > 0)');
  await knex.raw('ALTER TABLE equipment_hires ADD CONSTRAINT chk_hire_dates CHECK (end_date >= start_date)');
  await knex.raw('ALTER TABLE projects ADD CONSTRAINT chk_project_budget CHECK (budget >= 0)');
  await knex.raw('ALTER TABLE quotations ADD CONSTRAINT chk_quotation_amount CHECK (amount > 0)');
  await knex.raw('ALTER TABLE invoices ADD CONSTRAINT chk_invoice_amount CHECK (amount > 0 AND amount_received >= 0)');
  await knex.raw('ALTER TABLE receipts ADD CONSTRAINT chk_receipt_amount CHECK (amount > 0)');
  await knex.raw('ALTER TABLE leave_requests ADD CONSTRAINT chk_leave_dates CHECK (end_date >= start_date)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('receipts');
  await knex.schema.dropTableIfExists('invoices');
  await knex.schema.dropTableIfExists('quotations');
  await knex.schema.dropTableIfExists('leave_requests');
  await knex.schema.dropTableIfExists('attendance_records');
  await knex.schema.dropTableIfExists('employees');
  await knex.schema.dropTableIfExists('equipment_hires');
  await knex.schema.dropTableIfExists('inventory_items');
  await knex.schema.dropTableIfExists('finance_transactions');
  await knex.schema.dropTableIfExists('tasks');
  await knex.schema.dropTableIfExists('projects');
  await knex.schema.dropTableIfExists('clients');
}
