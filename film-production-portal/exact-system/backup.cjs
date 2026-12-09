'use strict';
const fs=require('node:fs');const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const dataDir=path.resolve(process.env.DATA_DIR||path.join(__dirname,'data'));
const source=path.join(dataDir,'630-motions.sqlite');
const target=path.resolve(process.argv[2]||'');
if(!process.argv[2]){console.error('Usage: node backup.cjs <new-backup-file.sqlite>');process.exit(2);}
if(!fs.existsSync(source)){console.error(`Database not found: ${source}`);process.exit(1);}
if(path.resolve(target)===path.resolve(source)){console.error('Backup target must be different from the live database.');process.exit(1);}
const companions=[['private-project-files',target+'.private-project-files'],['private-production-files',target+'.private-production-files'],['upload-temp',target+'.upload-temp']].map(([sourceName,backupPath])=>({source:path.join(dataDir,sourceName),backup:backupPath}));
if(fs.existsSync(target)||companions.some(item=>fs.existsSync(item.backup))){console.error('Backup target or private-file companion already exists. Choose a new filename.');process.exit(1);}
fs.mkdirSync(path.dirname(target),{recursive:true});
const db=new DatabaseSync(source);
try{
  db.exec(`VACUUM INTO '${target.replaceAll("'","''")}'`);
  for(const item of companions)if(fs.existsSync(item.source))fs.cpSync(item.source,item.backup,{recursive:true,errorOnExist:true,force:false});
  console.log(`Database backup created: ${target}`);
  for(const item of companions)if(fs.existsSync(item.backup))console.log(`Private files copied to: ${item.backup}`);
}catch(error){
  try{if(fs.existsSync(target))fs.unlinkSync(target);for(const item of companions)if(fs.existsSync(item.backup))fs.rmSync(item.backup,{recursive:true,force:true});}catch{}
  throw error;
}finally{db.close();}