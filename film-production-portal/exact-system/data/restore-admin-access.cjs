'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const email = String(process.argv[2] || '').trim().toLowerCase();
if (!email || !email.includes('@')) {
  console.error('Usage: node data\\restore-admin-access.cjs administrator@example.com');
  process.exit(2);
}
const dataDir = path.resolve(process.env.DATA_DIR || __dirname);
const database = path.join(dataDir, '630-motions.sqlite');
if (!fs.existsSync(database)) {
  console.error('Database not found: ' + database);
  process.exit(1);
}
const db = new DatabaseSync(database);
try {
  db.exec('PRAGMA busy_timeout=5000');
  const user = db.prepare('SELECT id,email,role,active FROM users WHERE lower(email)=?').get(email);
  if (!user || user.role !== 'company_admin' || user.active !== 1) {
    throw Error('No active company administrator matches that email. No changes made.');
  }
  const allow = db.prepare("SELECT id FROM permission_grants WHERE subject_type='user' AND subject_id=? AND action='permissions.manage' AND resource_type='permission_grant' AND scope_type='company' AND scope_id='630-motions' AND effect='allow' AND revoked_at IS NULL").get(user.id);
  if (allow) {
    console.log('This account already has company permission-management access. No changes made.');
    console.log('Next inspect its workspace selection and current grants at /api/session.');
    process.exitCode = 2;
  } else {
    const deny = db.prepare("SELECT id FROM permission_grants WHERE subject_type='user' AND subject_id=? AND action='permissions.manage' AND scope_type='company' AND scope_id='630-motions' AND effect='deny' AND revoked_at IS NULL").get(user.id);
    if (deny) throw Error('A company-level deny rule exists for this account. It was left unchanged; no grant was added.');
    const backupDir = path.join(dataDir, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backup = path.join(backupDir, '630-motions-before-admin-access-recovery-' + stamp + '.sqlite');
    db.exec("VACUUM INTO '" + backup.replaceAll("'", "''") + "'");
    db.exec('BEGIN IMMEDIATE');
    try {
      const grantId = 'GRANT-' + crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare('INSERT INTO permission_grants(id,subject_type,subject_id,action,resource_type,scope_type,scope_id,effect,granted_by,reason,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(grantId, 'user', user.id, 'permissions.manage', 'permission_grant', 'company', '630-motions', 'allow', user.id, 'Restore initial company administrator access', now);
      db.prepare('INSERT INTO audit_events(id,actor_id,action,entity_type,entity_id,project_id,detail,occurred_at) VALUES(?,?,?,?,?,?,?,?)')
        .run('AUD-' + crypto.randomUUID(), user.id, 'admin_access_recovery', 'permission_grant', grantId, null, JSON.stringify({ email: user.email, action: 'permissions.manage', scope: 'company' }), now);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    console.log('Database backup created: ' + backup);
    console.log('Restored company-level permission-management access for ' + user.email + '.');
    console.log('No project, finance, resource, or other production permissions were added.');
    console.log('Sign out and sign back in, then open Administration to assign the specific access you need.');
  }
} catch (error) {
  console.error(error.message || 'Recovery failed.');
  process.exitCode = 1;
} finally {
  db.close();
}
