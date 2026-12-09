'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const email = String(process.argv[2] || '').trim().toLowerCase();
if (!email || !email.includes('@')) { console.error('Usage: node data\\recover-admin-password.cjs admin@example.com'); process.exit(2); }
if (!process.stdin.isTTY || !process.stdout.isTTY) { console.error('Run in an interactive PowerShell terminal.'); process.exit(2); }
const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname));
const dbPath = path.join(dataDir, '630-motions.sqlite');
if (!fs.existsSync(dbPath)) { console.error('Database not found: ' + dbPath); process.exit(1); }
function hidden(prompt) {
  return new Promise((resolve, reject) => {
    const input = process.stdin; let value = '';
    process.stdout.write(prompt); input.setRawMode(true); input.resume();
    const done = () => { input.removeListener('data', onData); input.setRawMode(false); process.stdout.write('\\n'); };
    const onData = chunk => {
      for (const ch of chunk.toString('utf8')) {
        if (ch === '\\u0003') { done(); reject(Error('Cancelled; no changes made.')); return; }
        if (ch === '\\r' || ch === '\\n') { done(); resolve(value); return; }
        if (ch === '\\u0008' || ch === '\\u007f') value = value.slice(0, -1);
        else if (ch >= ' ') value += ch;
      }
    };
    input.on('data', onData);
  });
}
(async () => {
  const db = new DatabaseSync(dbPath);
  try {
    const user = db.prepare('SELECT id,email,role,active FROM users WHERE lower(email)=?').get(email);
    if (!user || user.role !== 'company_admin' || user.active !== 1) throw Error('No active company administrator matches that email; no changes made.');
    console.log('Verified active company administrator: ' + user.email);
    const dir = path.join(dataDir, 'backups'); fs.mkdirSync(dir, {recursive:true});
    const stamp = new Date().toISOString().replace(/[:.]/g,'-');
    const backup = path.join(dir, '630-motions-before-admin-recovery-' + stamp + '.sqlite');
    db.exec("VACUUM INTO '" + backup.replaceAll("'", "''") + "'");
    console.log('Database backup created: ' + backup);
    // PowerShell wrapper supplies values collected with Read-Host -AsSecureString.
    // Keep terminal prompting as a fallback for other interactive terminals.
    const a = process.env.ADMIN_RECOVERY_PASSWORD || await hidden('Enter a new password (at least 12 characters; input is hidden): ');
    const b = process.env.ADMIN_RECOVERY_PASSWORD_CONFIRM || await hidden('Re-enter the new password: ');
    if (a.length < 12) throw Error('Password must be at least 12 characters; no changes made.');
    if (a !== b) throw Error('Passwords did not match; no changes made.');
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = salt + ':' + crypto.scryptSync(a, salt, 64).toString('hex');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE users SET password_hash=? WHERE id=? AND role=? AND active=1').run(hash,user.id,'company_admin');
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
      db.prepare('INSERT INTO audit_events(id,actor_id,action,entity_type,entity_id,project_id,detail,occurred_at) VALUES(?,?,?,?,?,?,?,?)')
        .run('AUD-'+crypto.randomUUID(),user.id,'admin_password_recovery','user',user.id,null,JSON.stringify({email:user.email,method:'local_recovery_utility'}),new Date().toISOString());
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    console.log('Password updated; existing sessions revoked. Account role and production data unchanged.');
  } finally { db.close(); }
})().catch(e => { if (process.stdin.isTTY && process.stdin.isRaw) process.stdin.setRawMode(false); console.error(e.message); process.exitCode=1; });

