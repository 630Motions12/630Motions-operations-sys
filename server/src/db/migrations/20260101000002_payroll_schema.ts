import type { Knex } from 'knex';

const CHARSET = 'utf8mb4';
const COLLATE = 'utf8mb4_unicode_ci';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('payroll_runs', (t) => {
    t.bigIncrements('id');
    t.string('period', 7).notNullable().unique();
    t.enu('status', ['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Paid', 'Cancelled'])
      .notNullable()
      .defaultTo('Draft');
    t.string('notes', 1000).nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.bigInteger('submitted_by').unsigned().nullable();
    t.datetime('submitted_at').nullable();
    t.bigInteger('approved_by').unsigned().nullable();
    t.datetime('approved_at').nullable();
    t.string('approval_note', 1000).nullable();
    t.date('payment_date').nullable();
    t.string('payment_reference', 80).nullable();
    t.timestamps(true, true);
    t.index(['status'], 'idx_payroll_runs_status');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('submitted_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.foreign('approved_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('payroll_records', (t) => {
    t.bigIncrements('id');
    t.bigInteger('run_id').unsigned().notNullable();
    t.bigInteger('employee_id').unsigned().notNullable();
    t.decimal('basic_salary', 15, 2).notNullable().defaultTo(0);
    t.decimal('allowances', 15, 2).notNullable().defaultTo(0);
    t.decimal('paye', 15, 2).notNullable().defaultTo(0);
    t.decimal('employee_nssf', 15, 2).notNullable().defaultTo(0);
    t.decimal('other_deductions', 15, 2).notNullable().defaultTo(0);
    t.decimal('employer_nssf', 15, 2).notNullable().defaultTo(0);
    t.decimal('gross_pay', 15, 2).notNullable().defaultTo(0);
    t.decimal('total_deductions', 15, 2).notNullable().defaultTo(0);
    t.decimal('net_pay', 15, 2).notNullable().defaultTo(0);
    t.string('notes', 500).nullable();
    t.timestamps(true, true);
    t.unique(['run_id', 'employee_id'], 'uq_payroll_run_employee');
    t.index(['employee_id'], 'idx_payroll_records_employee');
    t.foreign('run_id').references('id').inTable('payroll_runs').onDelete('CASCADE').onUpdate('CASCADE');
    t.foreign('employee_id').references('id').inTable('employees').onDelete('RESTRICT').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.schema.createTable('tax_settings', (t) => {
    t.bigIncrements('id');
    t.string('tax_name', 120).notNullable();
    t.enu('tax_type', ['PAYE', 'NSSF', 'VAT', 'Withholding', 'Other']).notNullable();
    t.decimal('rate_percent', 6, 3).notNullable();
    t.date('effective_from').notNullable();
    t.date('effective_to').nullable();
    t.boolean('active').notNullable().defaultTo(true);
    t.string('notes', 1000).nullable();
    t.bigInteger('created_by').unsigned().nullable();
    t.timestamps(true, true);
    t.index(['tax_type', 'effective_from'], 'idx_tax_type_effective');
    t.foreign('created_by').references('id').inTable('users').onDelete('SET NULL').onUpdate('CASCADE');
    t.engine('InnoDB');
    t.charset(CHARSET);
    t.collate(COLLATE);
  });

  await knex.raw(
    'ALTER TABLE payroll_records ADD CONSTRAINT chk_payroll_amounts CHECK (basic_salary >= 0 AND allowances >= 0 AND paye >= 0 AND employee_nssf >= 0 AND other_deductions >= 0 AND employer_nssf >= 0 AND gross_pay >= 0 AND total_deductions >= 0 AND net_pay >= 0)',
  );
  await knex.raw('ALTER TABLE payroll_records ADD CONSTRAINT chk_payroll_net CHECK (total_deductions <= gross_pay)');
  await knex.raw('ALTER TABLE tax_settings ADD CONSTRAINT chk_tax_rate CHECK (rate_percent >= 0 AND rate_percent <= 100)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('tax_settings');
  await knex.schema.dropTableIfExists('payroll_records');
  await knex.schema.dropTableIfExists('payroll_runs');
}
