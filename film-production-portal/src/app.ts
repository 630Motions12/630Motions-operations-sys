declare global {
  interface Window { FPMS_SHARED_SYSTEM_URL: string; }
}

window.FPMS_SHARED_SYSTEM_URL = import.meta.env.VITE_SHARED_SYSTEM_URL
  || `${window.location.protocol}//${window.location.hostname}:4100`;

const STORAGE_KEY = "fpms_demo_v1";
const today = new Date();
const iso = d => new Date(d).toISOString().slice(0,10);
const money = n => "UGX " + Number(n||0).toLocaleString("en-UG");
const fmt = d => d ? new Date(d+"T00:00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}) : "—";
const seed = {
 projects:[
  {id:"PRJ-001",title:"UNKNOWN",genre:"Campus thriller series",director:"Waiswa Jonathan",producer:"630 Motions",stage:"Production",start:iso(today),release:"2027-03-15",budget:100000000,status:"Active",progress:58},
  {id:"PRJ-002",title:"Bibanda Stories",genre:"Documentary",director:"Production Unit",producer:"630 Motions",stage:"Development",start:iso(today),release:"2027-08-30",budget:45000000,status:"Development",progress:18},
  {id:"PRJ-003",title:"Uplift Season Campaign",genre:"Sports content",director:"Creative Team",producer:"630 Motions",stage:"Marketing",start:iso(today),release:"2026-12-20",budget:12000000,status:"Active",progress:82}
 ],
 cast:[{id:"CST-001",name:"Sherlyn A.",role:"Sherlyn",project:"PRJ-001",phone:"+256 700 000 001",email:"cast@example.com",rate:250000,availability:"Available",contract:"CON-001"}],
 crew:[{id:"CRW-001",name:"Kevin B.",department:"Camera",position:"Camera Assistant",project:"PRJ-001",phone:"+256 700 000 002",rate:180000,availability:"Available",contract:"CON-002"}],
 equipment:[{id:"EQP-001",name:"Cinema Camera Kit",category:"Camera",model:"4K Cinema",ownership:"Owned",dailyCost:0,condition:"Good",holder:"Equipment Store",status:"Available"},{id:"EQP-002",name:"LED Light Kit",category:"Lighting",model:"3-point kit",ownership:"Hired",dailyCost:150000,condition:"Good",holder:"Production Unit",status:"Booked"}],
 locations:[{id:"LOC-001",name:"Makerere Campus",address:"Kampala, Uganda",contact:"Location Office",fee:500000,permit:"Required",status:"Pending"}],
 contracts:[{id:"CON-001",party:"Sherlyn A.",type:"Cast agreement",project:"PRJ-001",value:2500000,status:"Signed",date:iso(today)}],
 schedules:[{id:"SCH-001",project:"PRJ-001",date:iso(today),shootDay:4,location:"Makerere Campus",call:"07:00",wrap:"18:00",scenes:"2, 4, 6",status:"Planned"}],
 production:[{id:"DPR-001",schedule:"SCH-001",project:"PRJ-001",date:iso(today),planned:8,completed:6,pages:9,overtime:1,cost:3400000,incidents:"None",notes:"Two scenes moved to next shoot day."}],
 sceneLogs:[], mediaLogs:[],
 budgets:[
  {id:"BUD-001",project:"PRJ-001",category:"Cast",approved:15000000},
  {id:"BUD-002",project:"PRJ-001",category:"Crew",approved:25000000},
  {id:"BUD-003",project:"PRJ-001",category:"Equipment",approved:12000000},
  {id:"BUD-004",project:"PRJ-001",category:"Locations & permits",approved:8000000},
  {id:"BUD-005",project:"PRJ-001",category:"Transport & catering",approved:10000000},
  {id:"BUD-006",project:"PRJ-001",category:"Post-production",approved:15000000},
  {id:"BUD-007",project:"PRJ-001",category:"Marketing & distribution",approved:10000000},
  {id:"BUD-008",project:"PRJ-001",category:"Contingency",approved:5000000}
 ],
 commitments:[{id:"COM-001",project:"PRJ-001",category:"Cast",party:"Cast agreements",amount:2500000,status:"Approved",date:iso(today)}],
 expenses:[{id:"EXP-001",project:"PRJ-001",category:"Production",description:"Location and transport advance",amount:1200000,date:iso(today),status:"Approved",submittedBy:"Production Manager"}],
 payments:[{id:"PAY-001",project:"PRJ-001",type:"Outgoing",party:"Location supplier",amount:1200000,date:iso(today),method:"Mobile Money",status:"Paid",reference:"MM-001"}],
 receipts:[], invoices:[],
 post:[{id:"PST-001",project:"PRJ-001",task:"Footage ingest and backup",owner:"Editor",start:iso(today),due:iso(today),status:"Approved",version:"v1.0"},{id:"PST-002",project:"PRJ-001",task:"Rough cut",owner:"Editor",start:iso(today),due:iso(new Date(Date.now()+7*86400000)),status:"In progress",version:"v0.3"}],
 campaigns:[{id:"MKT-001",project:"PRJ-003",name:"Season launch campaign",channel:"Social media",budget:1500000,spent:650000,reach:24000,status:"Running"}],
 deliverables:[{id:"DEL-001",project:"PRJ-001",name:"Rough cut v1",type:"Video",owner:"Editor",due:iso(new Date(Date.now()+7*86400000)),version:"v1",status:"In review",notes:"Internal review copy"}],
 festivals:[{id:"FST-001",project:"PRJ-002",festival:"Kampala Film Festival",deadline:iso(new Date(Date.now()+30*86400000)),fee:150000,status:"Researching",submissionRef:"",notes:"Check eligibility and submission requirements"}],
 distribution:[{id:"DST-001",project:"PRJ-001",partner:"Local distributor shortlist",territory:"Uganda",platform:"Cinema / streaming",dealType:"Under discussion",startDate:"",endDate:"",status:"Prospecting",notes:"Initial outreach"}],
 revenue:[{id:"REV-001",project:"PRJ-003",source:"Campaign partnership",description:"Sample projected revenue",date:iso(today),amount:0,status:"Forecast",reference:""}],
 issues:[{id:"ISS-001",project:"PRJ-001",date:iso(today),issue:"Location permit awaiting confirmation",raisedBy:"Production Coordinator",impact:"Schedule risk",owner:"Production Manager",due:iso(new Date(Date.now()+2*86400000)),status:"Open"}],
 audit:[{date:new Date().toISOString(),user:"Demo user",action:"Demo workspace initialised",record:"SYSTEM"}]
};
let db = loadDB(), currentView="overview", editing=null, activeTable=null;
const sharedSystemLink = document.getElementById("sharedSystemLink");
if(sharedSystemLink)sharedSystemLink.href=window.FPMS_SHARED_SYSTEM_URL||`${window.location.protocol}//${window.location.hostname}:4100`;
db.sceneLogs ||= []; db.mediaLogs ||= []; db.invoices ||= []; db.deliverables ||= []; db.festivals ||= []; db.distribution ||= []; db.revenue ||= [];
function loadDB(){try{return JSON.parse(localStorage.getItem(STORAGE_KEY))||structuredClone(seed)}catch(e){return structuredClone(seed)}}
let apiToken=null,apiRole='local',syncTimer=null;
function saveDB(){localStorage.setItem(STORAGE_KEY,JSON.stringify(db));if(apiToken){clearTimeout(syncTimer);syncTimer=setTimeout(()=>apiSave(),500)}}
async function apiSave(){try{const r=await fetch('/api/film/workspace',{method:'PUT',headers:{'Content-Type':'application/json','Authorization':'Bearer '+apiToken},body:JSON.stringify({workspace:db})});if(!r.ok){let detail='API save failed ('+r.status+')';try{const data=await r.json();detail=data.error||detail}catch(e){};throw new Error(detail)}setConnectionBadge('Connected · '+apiRole)}catch(e){setConnectionBadge('Sync error · local backup kept');console.warn(e)}}
function setConnectionBadge(label){const el=document.querySelector('.offline-note');if(el)el.innerHTML='<i></i> '+esc(label)}
async function initBackendAuth(){
 document.documentElement.style.visibility='hidden';
 try{
  const crm=await fetch('/api/auth/refresh',{method:'POST',credentials:'include'});
  if(!crm.ok){window.location.replace('/login?next='+encodeURIComponent('/film-production/'));return}
  const session=await crm.json(),accessToken=session.data?.accessToken;
  if(!accessToken)throw new Error('CRM session could not be refreshed.');
  const exchange=await fetch('/api/film/crm-session',{method:'POST',headers:{Authorization:'Bearer '+accessToken}});
  const identity=await exchange.json();
  if(!exchange.ok){
   document.documentElement.style.visibility='visible';
   document.querySelector('.content').innerHTML='<section class="panel"><h2>Film workspace access unavailable</h2><p>'+esc(identity.error||'Your CRM account is not assigned to this team.')+'</p><a href="/">Return to CRM</a></section>';
   return;
  }
  apiToken=identity.token;apiRole=identity.role;
  const response=await fetch('/api/film/workspace',{headers:{Authorization:'Bearer '+apiToken}});
  const workspace=await response.json();
  if(!response.ok)throw new Error(workspace.error||'Could not load the film workspace.');
  const localCopy=loadDB(),serverCopy=workspace.workspace||{};
  try{localStorage.setItem('fpms_local_backup_before_server_sync',JSON.stringify(localCopy))}catch(e){}
  db=serverCopy;
  for(const key of ['sceneLogs','mediaLogs','invoices','deliverables','festivals','distribution','revenue'])db[key] ||= [];
  localStorage.setItem(STORAGE_KEY,JSON.stringify(db));
  setConnectionBadge('Connected · '+apiRole);render();
  document.documentElement.style.visibility='visible';
 }catch(error){
  document.documentElement.style.visibility='visible';
  document.querySelector('.content').innerHTML='<section class="panel"><h2>Film workspace unavailable</h2><p>'+esc(error.message||'Check that the CRM server is running, then reload.')+'</p><a href="/">Return to CRM</a></section>';
 }
}function log(action,record){db.audit.unshift({date:new Date().toISOString(),user:"Production Manager",action,record});saveDB()}
const $ = s=>document.querySelector(s);
const esc = s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const projectName=id=>db.projects.find(p=>p.id===id)?.title||id||"—";
const sum=(arr,key)=>arr.reduce((a,x)=>a+Number(x[key]||0),0);
function financial(projectId){
 const budgets=db.budgets.filter(x=>!projectId||x.project===projectId);
 const approved=sum(budgets,"approved");
 const commitments=db.commitments.filter(x=>(!projectId||x.project===projectId)&&x.status!=="Cancelled");
 const committed=sum(commitments,"amount");
 const expenses=db.expenses.filter(x=>(!projectId||x.project===projectId)&&x.status==="Approved");
 const spent=sum(expenses,"amount");
 const payments=db.payments.filter(x=>(!projectId||x.project===projectId)&&x.status==="Paid");
 const paid=sum(payments.filter(x=>x.type==="Outgoing"),"amount");
 const receipts=db.receipts.filter(x=>(!projectId||x.project===projectId)&&x.status==="Received");
 const received=sum(receipts,"amount");
 return {approved,committed,spent,paid,received,uncommitted:approved-committed,util:approved?spent/approved*100:0};
}
const pageMeta={
 overview:["Overview","A live operational snapshot of your production workspace."],projects:["Projects","Manage film projects, production stages and delivery targets."],
 development:["Development","Track concepts, scripts, rights, financing and development approvals."],cast:["Cast Register","Manage performers, character roles, contracts and availability."],
 crew:["Crew Register","Manage production personnel, departments, rates and assignments."],equipment:["Equipment Register","Track assets, condition, custody, bookings and maintenance."],
 locations:["Locations & Contracts","Manage locations, permits, agreements and contract obligations."],scheduling:["Scheduling & Availability","Coordinate shoot days, call sheets and resource availability."],
 production:["Production Reports","Record actual shooting progress, overtime, incidents and daily costs."],
 finance:["Financial Management","Manage approved budgets, commitments, expenditure, payments and receipts."],
 post:["Post-production","Track editorial, sound, colour, VFX and delivery milestones."],
 marketing:["Marketing & Distribution","Manage campaigns, festivals, release plans and performance."],
 milestone4:["Milestone 4 — Post-production & Distribution","Manage deliverables, festivals, distribution deals, revenue and marketing in one connected workspace."],
 issues:["Issues & Audit","Track production issues, changes and accountable activity history."],
 reports:["Reports & PDF","Generate printable management, production and financial reports."],
 settings:["Settings & Data","Manage demo data, export records and understand deployment requirements."]
};
const tableConfig={
 projects:{title:"Project register",key:"projects",fields:[["title","Film / project title","text",true],["genre","Genre / format","text",true],["director","Director","text"],["producer","Producer","text"],["stage","Current stage","select",true,["Development","Pre-production","Production","Post-production","Marketing & distribution"]],["start","Start date","date"],["release","Target release","date"],["budget","Approved budget (UGX)","number"],["status","Status","select",true,["Active","Development","On hold","Completed","Cancelled"]],["progress","Progress (%)","number"]],cols:["ID","Project","Genre","Stage","Budget","Progress","Status"]},
 cast:{title:"Cast register",key:"cast",fields:[["name","Full name","text",true],["role","Character / role","text",true],["project","Project","project",true],["phone","Phone","text"],["email","Email","email"],["rate","Daily rate (UGX)","number"],["availability","Availability","select",true,["Available","Booked","On hold","Leave","Unavailable"]],["contract","Contract ID","text"]],cols:["ID","Name","Character","Project","Daily rate","Availability"]},
 crew:{title:"Crew register",key:"crew",fields:[["name","Full name","text",true],["department","Department","select",true,["Direction","Production","Camera","Lighting & Grip","Sound","Art","Costume","Make-up","Editing","VFX","Music","Marketing","Transport","Catering"]],["position","Position","text",true],["project","Project","project",true],["phone","Phone","text"],["rate","Daily rate (UGX)","number"],["availability","Availability","select",true,["Available","Booked","On hold","Leave","Unavailable"]],["contract","Contract ID","text"]],cols:["ID","Name","Department","Position","Project","Daily rate","Availability"]},
 equipment:{title:"Equipment register",key:"equipment",fields:[["name","Equipment item","text",true],["category","Category","text",true],["model","Make / model / serial","text"],["ownership","Owned or hired","select",true,["Owned","Hired"]],["dailyCost","Hire cost per day (UGX)","number"],["condition","Condition","select",true,["Good","Fair","Damaged","Under repair"]],["holder","Current holder / location","text"],["status","Status","select",true,["Available","Booked","Maintenance","Returned"]]],cols:["ID","Item","Category","Ownership","Daily cost","Condition","Status"]},
 locations:{title:"Locations register",key:"locations",fields:[["name","Location name","text",true],["address","Address / GPS","text",true],["contact","Owner / contact","text"],["fee","Location fee (UGX)","number"],["permit","Permit requirement","select",true,["Required","Not required","Pending confirmation"]],["status","Status","select",true,["Available","Booked","Pending","Cleared"]]],cols:["ID","Location","Address","Fee","Permit","Status"]},
 schedules:{title:"Schedule & call sheets",key:"schedules",fields:[["project","Project","project",true],["date","Shoot date","date",true],["shootDay","Shoot day number","number"],["location","Location","text"],["call","Crew call time","time"],["wrap","Expected wrap time","time"],["scenes","Scenes to shoot","text"],["status","Status","select",true,["Draft","Planned","Confirmed","Completed","Cancelled"]]],cols:["ID","Project","Date","Shoot day","Location","Call / wrap","Status"]},
 production:{title:"Daily production reports",key:"production",fields:[["project","Project","project",true],["date","Production date","date",true],["planned","Scenes planned","number"],["completed","Scenes completed","number"],["pages","Pages / minutes shot","number"],["overtime","Overtime hours","number"],["cost","Cost today (UGX)","number"],["incidents","Injuries / incidents","text"],["notes","Delays and production notes","textarea"]],cols:["ID","Project","Date","Scenes planned","Completed","Overtime","Cost today"]},
 post:{title:"Post-production tracker",key:"post",fields:[["project","Project","project",true],["task","Task / deliverable","text",true],["owner","Owner","text"],["start","Start date","date"],["due","Due date","date"],["status","Status","select",true,["Not started","In progress","In review","Approved","Delivered","Blocked"]],["version","Version / file reference","text"]],cols:["ID","Project","Task","Owner","Due","Status","Version"]},
 campaigns:{title:"Marketing campaigns",key:"campaigns",fields:[["project","Project","project",true],["name","Campaign name","text",true],["channel","Channel","text"],["budget","Campaign budget (UGX)","number"],["spent","Actual spend (UGX)","number"],["reach","Reach / views","number"],["status","Status","select",true,["Planned","Running","Paused","Completed"]]],cols:["ID","Project","Campaign","Channel","Budget","Spent","Reach","Status"]},
 issues:{title:"Issue register",key:"issues",fields:[["project","Project","project",true],["date","Date raised","date"],["issue","Issue description","text",true],["raisedBy","Raised by","text"],["impact","Impact","text"],["owner","Action owner","text"],["due","Due date","date"],["status","Status","select",true,["Open","In progress","Resolved","Closed"]]],cols:["ID","Project","Date","Issue","Impact","Owner","Due","Status"]}
};
function render(){
 $("#pageName").textContent=pageMeta[currentView][0];
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===currentView));
 const c=$("#content"); c.innerHTML="";
 if(currentView==="overview") c.innerHTML=overviewHTML();
 else if(tableConfig[currentView]) c.innerHTML=tableHTML(currentView);
 else if(currentView==="finance") c.innerHTML=financeHTML();
 else if(currentView==="development") c.innerHTML=developmentHTML();
 else if(currentView==="scheduling") c.innerHTML=schedulingHTML();
 else if(currentView==="reports") c.innerHTML=reportsHTML();
 else if(currentView==="milestone4") c.innerHTML=milestone4HTML();
 else if(currentView==="settings") c.innerHTML=settingsHTML();
 else if(currentView==="issues") c.innerHTML=tableHTML("issues")+auditHTML();
 bindView();
}
function head(k,actions=""){return `<div class="page-head"><div><p class="eyebrow">FILM PRODUCTION MANAGEMENT</p><h1>${pageMeta[k][0]}</h1><p>${pageMeta[k][1]}</p></div><div class="head-actions">${actions}</div></div>`}
function stat(label,value,foot,icon){return `<div class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon">${icon}</span></div><div class="stat-value">${value}</div><div class="stat-foot">${foot}</div></div>`}
function overviewHTML(){
 const f=financial(), active=db.projects.filter(p=>p.status==="Active").length, upcoming=db.schedules.filter(s=>s.date>=iso(today)&&s.status!=="Cancelled").length;
 const activeIssues=db.issues.filter(x=>x.status==="Open"||x.status==="In progress").length;
 return head("overview",`<button class="btn btn-ghost" data-action="print-overview">Print overview</button><button class="btn btn-primary" data-add="projects">＋ New project</button>`)+
 `<div class="stats-grid">${stat("Active projects",active,"Across the workspace","▣")}${stat("Approved project budgets",money(f.approved),`${db.budgets.length} budget lines recorded`,"＄")}${stat("Approved expenditure",money(f.spent),`${f.util.toFixed(1)}% of approved budget`,"↘")}${stat("Upcoming shoot days",upcoming,`${activeIssues} open production issues`,"▦")}</div>
 <div class="dashboard-grid"><section class="panel"><div class="panel-head"><div><h3>Project portfolio</h3><p>Progress across active productions</p></div><button class="text-btn" data-view="projects">View all →</button></div>
 ${db.projects.map(p=>`<div class="project-row"><div><div class="project-title">${esc(p.title)}</div><div class="project-meta">${esc(p.id)} · ${esc(p.genre)} · ${esc(p.stage)}</div></div><div><div class="progress"><span style="width:${Math.min(100,Number(p.progress)||0)}%"></span></div><div class="progress-label">${p.progress||0}%</div></div><div><span class="pill ${p.status==="Active"?"green":"gold"}">${esc(p.status)}</span></div></div>`).join("")}
 </section><section class="panel"><div class="panel-head"><div><h3>Attention required</h3><p>Open issues and upcoming deadlines</p></div><button class="text-btn" data-view="issues">Issue log →</button></div>
 ${db.issues.slice(0,4).map(i=>`<div class="activity"><i class="activity-dot"></i><div><strong>${esc(i.issue)}</strong><small>${esc(projectName(i.project))} · Due ${fmt(i.due)} · ${esc(i.status)}</small></div></div>`).join("")||`<div class="empty">No open issues recorded.</div>`}
 </section></div>
 <div class="dashboard-grid"><section class="panel"><div class="panel-head"><div><h3>Financial position</h3><p>Workspace totals · UGX</p></div><button class="text-btn" data-view="finance">Open finance →</button></div>
 <div class="metric-line"><span>Approved budgets</span><strong>${money(f.approved)}</strong></div><div class="metric-line"><span>Commitments</span><strong>${money(f.committed)}</strong></div><div class="metric-line"><span>Approved expenditure</span><strong>${money(f.spent)}</strong></div><div class="metric-line"><span>Cash paid</span><strong>${money(f.paid)}</strong></div><div class="metric-line"><span>Uncommitted budget</span><strong class="gold-text">${money(f.uncommitted)}</strong></div></section>
 <section class="panel"><div class="panel-head"><div><h3>Recent activity</h3><p>Latest changes in this workspace</p></div></div>${db.audit.slice(0,5).map(a=>`<div class="activity"><i class="activity-dot"></i><div><strong>${esc(a.action)}</strong><small>${esc(a.record)} · ${new Date(a.date).toLocaleString()}</small></div></div>`).join("")}</section></div>`;
}
function tableHTML(key){
 const cfg=tableConfig[key], rows=db[cfg.key]||[];
 const add=`<button class="btn btn-primary" data-add="${key}">＋ Add ${key==="projects"?"project":key==="cast"?"cast member":key==="crew"?"crew member":key==="schedules"?"shoot day":"record"}</button>`;
 return head(key,add)+`<div class="table-panel"><div class="table-toolbar"><input class="search" id="tableSearch" placeholder="Search records..." /><div class="filters"><span class="muted">${rows.length} records</span><button class="btn btn-ghost btn-sm" data-action="export-csv" data-key="${key}">Export CSV</button></div></div><div class="table-wrap"><table><thead><tr>${cfg.cols.map(x=>`<th>${x}</th>`).join("")}<th>Actions</th></tr></thead><tbody id="tableBody">${rows.map(r=>rowHTML(key,r)).join("")||`<tr><td colspan="${cfg.cols.length+1}" class="empty">No records yet. Add your first record.</td></tr>`}</tbody></table></div></div>`;
}
function rowHTML(key,r){
 let cells=[];
 switch(key){
 case "projects":cells=[r.id,`<strong>${esc(r.title)}</strong>`,esc(r.genre),esc(r.stage),money(r.budget),`${r.progress||0}%`,`<span class="pill ${r.status==="Active"?"green":"gold"}">${esc(r.status)}</span>`];break;
 case "cast":cells=[r.id,`<strong>${esc(r.name)}</strong>`,esc(r.role),esc(projectName(r.project)),money(r.rate),`<span class="pill">${esc(r.availability)}</span>`];break;
 case "crew":cells=[r.id,`<strong>${esc(r.name)}</strong>`,esc(r.department),esc(r.position),esc(projectName(r.project)),money(r.rate),`<span class="pill">${esc(r.availability)}</span>`];break;
 case "equipment":cells=[r.id,`<strong>${esc(r.name)}</strong>`,esc(r.category),esc(r.ownership),money(r.dailyCost),esc(r.condition),`<span class="pill ${r.status==="Available"?"green":"gold"}">${esc(r.status)}</span>`];break;
 case "locations":cells=[r.id,`<strong>${esc(r.name)}</strong>`,esc(r.address),money(r.fee),esc(r.permit),esc(r.status)];break;
 case "schedules":cells=[r.id,esc(projectName(r.project)),fmt(r.date),r.shootDay||"—",esc(r.location),`${esc(r.call||"—")} / ${esc(r.wrap||"—")}`,`<span class="pill blue">${esc(r.status)}</span>`];break;
 case "production":cells=[r.id,esc(projectName(r.project)),fmt(r.date),r.planned,r.completed,r.overtime,money(r.cost)];break;
 case "post":cells=[r.id,esc(projectName(r.project)),`<strong>${esc(r.task)}</strong>`,esc(r.owner),fmt(r.due),`<span class="pill ${r.status==="Approved"||r.status==="Delivered"?"green":"gold"}">${esc(r.status)}</span>`,esc(r.version)];break;
 case "campaigns":cells=[r.id,esc(projectName(r.project)),`<strong>${esc(r.name)}</strong>`,esc(r.channel),money(r.budget),money(r.spent),Number(r.reach||0).toLocaleString(),esc(r.status)];break;
 case "issues":cells=[r.id,esc(projectName(r.project)),fmt(r.date),`<strong>${esc(r.issue)}</strong>`,esc(r.impact),esc(r.owner),fmt(r.due),`<span class="pill ${r.status==="Open"?"red":"gold"}">${esc(r.status)}</span>`];break;
 }
 return `<tr>${cells.map(v=>`<td>${v??"—"}</td>`).join("")}<td><div class="table-actions"><button class="text-btn" data-edit="${key}" data-id="${r.id}">Edit</button><button class="text-btn" data-delete="${key}" data-id="${r.id}">Close</button></div></td></tr>`;
}
function financeHTML(){
 const f=financial(), cats=[...new Set(db.budgets.map(b=>b.category))];
 return head("finance",`<button class="btn btn-ghost" data-action="finance-report">Print financial report</button><button class="btn btn-primary" data-add="finance-expense">＋ Record expense</button>`)+
 `<div class="notice">Demo finance workspace. Figures are calculated from the sample records in this browser. For production use, financial posting, approvals, double-entry accounting and reconciliation must be implemented and secured on the server.</div>
 <div class="stats-grid">${stat("Approved budget",money(f.approved),"Current approved budget lines","＄")}${stat("Commitments",money(f.committed),"Signed obligations / orders","▣")}${stat("Approved expenditure",money(f.spent),`${f.util.toFixed(1)}% budget utilisation`,"↘")}${stat("Uncommitted balance",money(f.uncommitted),"Approved budget less commitments","◈")}</div>
 <div class="dashboard-grid"><section class="panel"><div class="panel-head"><div><h3>Budget by category</h3><p>Approved amounts and verified expenditure</p></div><button class="btn btn-ghost btn-sm" data-add="finance-budget">＋ Budget line</button></div>
 ${cats.map(cat=>{let b=sum(db.budgets.filter(x=>x.category===cat),"approved"),s=sum(db.expenses.filter(x=>x.category===cat&&x.status==="Approved"),"amount");return `<div class="bar-row"><div class="bar-label"><span>${esc(cat)}</span><strong>${money(s)} / ${money(b)}</strong></div><div class="bar"><span style="width:${b?Math.min(100,s/b*100):0}%"></span></div></div>`}).join("")}
 </section><section class="panel"><div class="panel-head"><div><h3>Cash movement</h3><p>Actual payments and receipts</p></div></div><div class="metric-line"><span>Outgoing payments made</span><strong>${money(f.paid)}</strong></div><div class="metric-line"><span>Receipts received</span><strong>${money(f.received)}</strong></div><div class="metric-line"><span>Net cash movement</span><strong>${money(f.received-f.paid)}</strong></div><div class="metric-line"><span>Unpaid approved commitments*</span><strong>${money(Math.max(0,f.committed-f.paid))}</strong></div><p class="footer-note">*Indicative only. Accurate payable balances require invoice-level payment allocations.</p></section></div>
 <div class="two-col"><section class="table-panel"><div class="table-toolbar"><strong>Expenses · approval queue</strong><button class="btn btn-primary btn-sm" data-add="finance-expense">＋ Add</button></div><div class="table-wrap"><table><thead><tr><th>ID</th><th>Description</th><th>Amount</th><th>Status</th><th>Review</th></tr></thead><tbody>${db.expenses.map(x=>`<tr><td>${x.id}</td><td>${esc(x.description)}</td><td>${money(x.amount)}</td><td><span class="pill ${x.status==="Approved"?"green":"gold"}">${esc(x.status)}</span></td><td>${x.status==="Pending"?`<button class="text-btn" data-finance-review="approve" data-id="${x.id}">Approve</button> <button class="text-btn" data-finance-review="reject" data-id="${x.id}">Reject</button>`:"—"}</td></tr>`).join("")}</tbody></table></div></section>
 <section class="table-panel"><div class="table-toolbar"><strong>Payments</strong><button class="btn btn-primary btn-sm" data-add="finance-payment">＋ Add</button></div><div class="table-wrap"><table><thead><tr><th>ID</th><th>Party</th><th>Amount</th><th>Status</th></tr></thead><tbody>${db.payments.map(x=>`<tr><td>${x.id}</td><td>${esc(x.party)}</td><td>${money(x.amount)}</td><td>${esc(x.status)}</td></tr>`).join("")||`<tr><td colspan="4" class="empty">No payments</td></tr>`}</tbody></table></div></section></div>
 <div class="table-panel"><div class="table-toolbar"><strong>Budget commitments</strong><button class="btn btn-primary btn-sm" data-add="finance-commitment">＋ Add commitment</button></div><div class="table-wrap"><table><thead><tr><th>ID</th><th>Party / description</th><th>Category</th><th>Amount</th><th>Status</th><th>Review</th></tr></thead><tbody>${db.commitments.map(x=>`<tr><td>${x.id}</td><td>${esc(x.party)}</td><td>${esc(x.category)}</td><td>${money(x.amount)}</td><td>${esc(x.status)}</td><td>${x.status==="Pending"?`<button class="text-btn" data-finance-commit="approve" data-id="${x.id}">Approve</button> <button class="text-btn" data-finance-commit="cancel" data-id="${x.id}">Cancel</button>`:"—"}</td></tr>`).join("")}</tbody></table></div></div><div class="table-panel"><div class="table-toolbar"><strong>Supplier invoices</strong><button class="btn btn-primary btn-sm" data-add="finance-invoice">＋ Add invoice</button></div><div class="table-wrap"><table><thead><tr><th>Invoice ID</th><th>Project</th><th>Supplier</th><th>Due date</th><th>Amount</th><th>Status</th><th>Review</th></tr></thead><tbody>${(db.invoices||[]).map(x=>`<tr><td>${esc(x.id)}</td><td>${esc(projectName(x.project))}</td><td>${esc(x.supplier)}</td><td>${fmt(x.due)}</td><td>${money(x.amount)}</td><td><span class="pill ${x.status==="Paid"?"green":"gold"}">${esc(x.status)}</span></td><td>${["Pending","Verified"].includes(x.status)?`<button class="text-btn" data-finance-invoice="approve" data-id="${x.id}">Approve</button> <button class="text-btn" data-finance-invoice="reject" data-id="${x.id}">Reject</button>`:"—"}</td></tr>` ).join("")||`<tr><td colspan="7" class="empty">No invoices recorded.</td></tr>`}</tbody></table></div></div>`;
}
function developmentHTML(){return head("development",`<button class="btn btn-primary" data-add="projects">＋ Create project</button>`)+`<div class="two-col"><section class="panel"><div class="panel-head"><h3>Development checklist</h3></div>${["Idea, logline and synopsis approved","Script written and registered / copyright secured","Rights and ownership documents signed","Initial budget and financing plan","Project master record opened"].map((x,i)=>`<div class="metric-line"><span>${x}</span><input type="checkbox" aria-label="${x}" /></div>`).join("")}<p class="footer-note">Checklist state in this starter is a visual guide. Persistent gate approvals are planned for the next backend milestone.</p></section><section class="panel"><div class="panel-head"><h3>Projects in development</h3></div>${db.projects.filter(p=>p.stage==="Development").map(p=>`<div class="activity"><i class="activity-dot"></i><div><strong>${esc(p.title)}</strong><small>${esc(p.id)} · ${p.progress}% complete</small></div></div>`).join("")||`<div class="empty">No projects in development.</div>`}</section></div>`}
function schedulingHTML(){
 const sceneRows=db.sceneLogs||[], mediaRows=db.mediaLogs||[];
 const actions=(kind,id)=>`<button class="text-btn" data-edit="${kind}" data-id="${id}">Edit</button><button class="text-btn" data-remove="${kind}" data-id="${id}">Delete</button>`;
 return head("scheduling",`<button class="btn btn-ghost" data-add="scene-log">＋ Scene log</button><button class="btn btn-ghost" data-add="media-log">＋ Media log</button><button class="btn btn-primary" data-add="schedules">＋ Add shoot day</button>`)+
 `<div class="notice info">Shoot-day records sync to the shared workspace when signed in. The server rejects overlapping bookings at the same location and time. Cast, crew and equipment resource conflicts still require dedicated assignment records and are not yet automatically enforced.</div>
 <div class="stats-grid">${stat("Shoot days",db.schedules.length,"Saved production dates","▦")}${stat("Confirmed call sheets",db.schedules.filter(s=>s.status==="Confirmed").length,"Ready for distribution","◉")}${stat("Scenes logged",sceneRows.length,"Scene tracking records","▣")}${stat("Media records",mediaRows.length,"Footage / media tracking","▤")}</div>
 <section class="panel" style="margin-bottom:15px"><div class="panel-head"><div><h3>Production calendar</h3><p>Scheduled shoot days · cards are generated from saved schedule records</p></div><span class="pill blue">${db.schedules.length} bookings</span></div><div class="schedule-board">${[...db.schedules].sort((a,b)=>(a.date||'').localeCompare(b.date||'')).map(s=>`<article class="shoot-card"><div class="shoot-card-top"><strong>SHOOT DAY ${esc(s.shootDay||'—')}</strong><span class="pill ${s.status==='Confirmed'?'green':s.status==='Cancelled'?'red':'gold'}">${esc(s.status)}</span></div><div class="shoot-date">${fmt(s.date)}</div><small>${esc(projectName(s.project))} · ${esc(s.call||'Call TBC')} – ${esc(s.wrap||'Wrap TBC')}</small><div class="shoot-location">⌖ ${esc(s.location||'Location TBC')}</div><small>Scenes: ${esc(s.scenes||'Not listed')}</small></article>`).join('')||`<div class="shoot-card empty-slot"><div><strong>No shoot days scheduled</strong><small>Add a shoot day to populate the production calendar.</small></div></div>`}</div></section>
 <div class="table-panel"><div class="table-toolbar"><strong>Shooting schedule & call sheets</strong><span class="muted">${db.schedules.length} shoot days</span></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Project</th><th>Day</th><th>Location</th><th>Call / wrap</th><th>Scenes</th><th>Status</th><th>Actions</th></tr></thead><tbody>${db.schedules.map(s=>`<tr><td>${fmt(s.date)}</td><td>${esc(projectName(s.project))}</td><td>${s.shootDay||"—"}</td><td>${esc(s.location)}</td><td>${esc(s.call||"—")} / ${esc(s.wrap||"—")}</td><td>${esc(s.scenes)}</td><td><span class="pill ${s.status==="Confirmed"?"green":"gold"}">${esc(s.status)}</span></td><td>${actions("schedules",s.id)}</td></tr>`).join("")||`<tr><td colspan="8" class="empty">No shoot days scheduled.</td></tr>`}</tbody></table></div></div>
 <div class="two-col"><section class="panel"><h3>Resource availability</h3>${[["Cast",db.cast],["Crew",db.crew],["Equipment",db.equipment]].map(([name,arr])=>`<div class="metric-line"><span>${name} available</span><strong>${arr.filter(x=>x.availability==="Available"||x.status==="Available").length} / ${arr.length}</strong></div>`).join("")}<p class="footer-note">Availability labels are a current register summary, not yet an automated cross-production calendar.</p></section><section class="panel"><h3>Call sheet checklist</h3>${["Project and shoot-day reference","Location and permit confirmation","Call and expected wrap times","Scene list and cast requirements","Crew assignments and contact list","Equipment needs and safety notes"].map(x=>`<div class="metric-line"><span>${x}</span><span class="pill">Check</span></div>`).join("")}</section></div>
 <div class="two-col"><section class="table-panel"><div class="table-toolbar"><strong>Scene logs</strong><button class="btn btn-primary btn-sm" data-add="scene-log">＋ Add</button></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Project</th><th>Scene</th><th>Location</th><th>Status</th><th>Notes</th><th>Actions</th></tr></thead><tbody>${sceneRows.map(x=>`<tr><td>${fmt(x.date)}</td><td>${esc(projectName(x.project))}</td><td>${esc(x.scene)}</td><td>${esc(x.location)}</td><td>${esc(x.status)}</td><td>${esc(x.notes)}</td><td>${actions("scene-log",x.id)}</td></tr>`).join("")||`<tr><td colspan="7" class="empty">No scene logs yet.</td></tr>`}</tbody></table></div></section><section class="table-panel"><div class="table-toolbar"><strong>Media logs</strong><button class="btn btn-primary btn-sm" data-add="media-log">＋ Add</button></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Project</th><th>Media / clip</th><th>Card / file</th><th>Duration</th><th>Backup</th><th>Actions</th></tr></thead><tbody>${mediaRows.map(x=>`<tr><td>${fmt(x.date)}</td><td>${esc(projectName(x.project))}</td><td>${esc(x.description)}</td><td>${esc(x.reference)}</td><td>${esc(x.duration)}</td><td>${esc(x.backup)}</td><td>${actions("media-log",x.id)}</td></tr>`).join("")||`<tr><td colspan="7" class="empty">No media logs yet.</td></tr>`}</tbody></table></div></section></div>
 <div class="table-panel"><div class="table-toolbar"><strong>Daily production reports</strong><button class="btn btn-primary btn-sm" data-add="production">＋ Add report</button></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Project</th><th>Planned scenes</th><th>Completed</th><th>Pages/min</th><th>OT hrs</th><th>Cost</th><th>Notes</th><th>Actions</th></tr></thead><tbody>${db.production.map(x=>`<tr><td>${fmt(x.date)}</td><td>${esc(projectName(x.project))}</td><td>${x.planned}</td><td>${x.completed}</td><td>${x.pages}</td><td>${x.overtime}</td><td>${money(x.cost)}</td><td>${esc(x.notes)}</td><td>${actions("production",x.id)}</td></tr>`).join("")||`<tr><td colspan="9" class="empty">No daily reports.</td></tr>`}</tbody></table></div></div>`
}
function milestone4HTML(){
 const ds=db.deliverables||[], fs=db.festivals||[], dist=db.distribution||[], rev=db.revenue||[];
 const revenueReceived=sum(rev.filter(x=>x.status==="Received"),"amount"), revenueForecast=sum(rev.filter(x=>x.status==="Forecast"),"amount");
 const table=(rows,headers,kind)=>`<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join("")}<th>Actions</th></tr></thead><tbody>${rows.map(x=>`<tr>${headers.map(h=>{const map={Project:projectName(x.project),Name:x.name,Type:x.type,Owner:x.owner,Due:fmt(x.due),Version:x.version,Status:x.status,Notes:x.notes,Festival:x.festival,Deadline:fmt(x.deadline),Fee:money(x.fee),Reference:x.submissionRef,Partner:x.partner,Territory:x.territory,Platform:x.platform,Deal:x.dealType,Start:fmt(x.startDate),End:fmt(x.endDate),Source:x.source,Date:fmt(x.date),Amount:money(x.amount),Description:x.description};return `<td>${esc(map[h]??"")}</td>`}).join("")}<td><button class="text-btn" data-edit="${kind}" data-id="${x.id}">Edit</button><button class="text-btn" data-remove="${kind}" data-id="${x.id}">Delete</button></td></tr>`).join("")||`<tr><td colspan="${headers.length+1}" class="empty">No records yet.</td></tr>`}</tbody></table></div>`;
 return head("milestone4",`<button class="btn btn-ghost" data-add="deliverable">＋ Deliverable</button><button class="btn btn-ghost" data-add="festival">＋ Festival</button><button class="btn btn-ghost" data-add="distribution">＋ Distribution</button><button class="btn btn-primary" data-add="revenue">＋ Revenue</button>`)+
 `<div class="notice info"><strong>Milestone 4:</strong> Post-production deliverables, review/version tracking, festival submissions, distribution pipeline and income tracking. This module is integrated with project records and local demo storage.</div><div class="stats-grid">${stat("Deliverables",ds.length,"Editorial and delivery items","▧")}${stat("Festival entries",fs.length,"Submission pipeline","★")}${stat("Distribution leads",dist.length,"Partners and deal tracking","↗")}${stat("Revenue received",money(revenueReceived),`Forecast: ${money(revenueForecast)}`,"＄")}</div>
 <section class="table-panel"><div class="table-toolbar"><strong>Post-production deliverables</strong><button class="btn btn-primary btn-sm" data-add="deliverable">＋ Add deliverable</button></div>${table(ds,["Project","Name","Type","Owner","Due","Version","Status","Notes"],"deliverable")}</section>
 <section class="table-panel"><div class="table-toolbar"><strong>Film festivals & submissions</strong><button class="btn btn-primary btn-sm" data-add="festival">＋ Add festival</button></div>${table(fs,["Project","Festival","Deadline","Fee","Status","Reference","Notes"],"festival")}</section>
 <section class="table-panel"><div class="table-toolbar"><strong>Distribution pipeline</strong><button class="btn btn-primary btn-sm" data-add="distribution">＋ Add partner / deal</button></div>${table(dist,["Project","Partner","Territory","Platform","Deal","Start","End","Status","Notes"],"distribution")}</section>
 <section class="table-panel"><div class="table-toolbar"><strong>Revenue tracking</strong><button class="btn btn-primary btn-sm" data-add="revenue">＋ Record revenue</button></div>${table(rev,["Project","Source","Description","Date","Amount","Status","Reference"],"revenue")}</section>`;
}
function auditHTML(){return `<div class="table-panel"><div class="table-toolbar"><strong>Recent audit activity</strong><span class="muted">${db.audit.length} events</span></div><div class="table-wrap"><table><thead><tr><th>Date/time</th><th>User</th><th>Action</th><th>Record</th></tr></thead><tbody>${db.audit.slice(0,30).map(a=>`<tr><td>${new Date(a.date).toLocaleString()}</td><td>${esc(a.user)}</td><td>${esc(a.action)}</td><td>${esc(a.record)}</td></tr>`).join("")}</tbody></table></div></div>`}
function reportsHTML(){return head("reports")+`<div class="notice">Reports use the active workspace. Use Print for browser Save as PDF, CSV for data exports, or Server PDF for an authenticated summary PDF with a stored report snapshot.</div><div class="report-grid">${[
 ["Executive project report","Project portfolio, stage, progress, risks and key indicators","▣","executive"],
 ["Financial summary","Approved budget, commitments, expenditure and cash movement","＄","finance"],
 ["Daily production report","Shoot progress, scenes, pages, overtime and daily costs","◉","production"],
 ["Cast & crew register","Personnel, roles, departments, rates and availability","♟","people"],
 ["Equipment & locations","Inventory, condition, custody and location bookings","⌖","assets"],
 ["Post-production status","Task owners, deadlines, versions and approvals","▧","post"],
 ["Marketing performance","Campaign budget, expenditure and reach","↗","marketing"],
 ["Milestone 4 portfolio","Deliverables, festival submissions, distribution leads and revenue","🎬","milestone4"],
 ["Issues & audit log","Open issues, responsible owners and recorded actions","⚑","audit"]
].map(r=>`<div class="report-card"><div class="report-icon">${r[2]}</div><h3>${r[0]}</h3><p>${r[1]}</p><button class="btn btn-ghost btn-sm" data-report="${r[3]}">Print / Save PDF →</button><button class="btn btn-ghost btn-sm" data-report-csv="${r[3]}">Export CSV</button><button class="btn btn-primary btn-sm" data-report-server="${r[3]}">Server PDF</button></div>`).join("")}</div>`}
function settingsHTML(){return head("settings")+`<div class="settings-grid"><section class="panel"><h3>Workspace information</h3><div class="field"><label>Company / production label</label><input value="Film Production Management System" id="companyName"></div><div class="field"><label>Default currency</label><select><option>UGX — Ugandan Shilling</option></select></div><div class="field"><label>Report footer</label><input value="Confidential — authorised production personnel only"></div><button class="btn btn-primary" id="saveSettings">Save settings</button></section><section class="panel"><h3>Data management</h3><p class="muted">Workspace records are kept in this browser until you sign in. After sign-in, the shared SQLite server is the saved workspace; JSON backup and restore are available here.</p><button class="btn btn-ghost" id="exportJson">Download backup (JSON)</button> <button class="btn btn-ghost" id="importJson">Import backup</button><input type="file" id="importFile" accept=".json" hidden><hr style="border:0;border-top:1px solid #eee;margin:18px 0"><button class="btn btn-ghost" id="resetDemo">Restore sample data</button><p class="footer-note">For production: configure a unique admin password, HTTPS reverse proxy, encrypted backups, private media storage, user provisioning, and security review.</p></section></div><section class="panel" style="margin-top:16px"><h3>Implementation status</h3><div class="metric-line"><span>Milestone 1 — Foundation & workspace registers</span><span class="pill green">Available</span></div><div class="metric-line"><span>Milestone 2 — Shoot-day schedule & location conflict check</span><span class="pill gold">Partial</span></div><div class="metric-line"><span>Milestone 3 — Finance registers, ledger & reconciliation</span><span class="pill gold">Partial</span></div><div class="metric-line"><span>Milestone 4 — Post-production & distribution registers</span><span class="pill gold">Partial</span></div><div class="metric-line"><span>Milestone 5 — Reports, PDF snapshots & CSV exports</span><span class="pill gold">Basic</span></div><div class="metric-line"><span>Milestone 6 — API, authentication, roles & tests</span><span class="pill green">Core available</span></div></section>`}
function bindView(){
 document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.view)));
 document.querySelectorAll("[data-add]").forEach(b=>b.addEventListener("click",()=>openForm(b.dataset.add)));
 document.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>openForm(b.dataset.edit,b.dataset.id)));
 document.querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>closeRecord(b.dataset.delete,b.dataset.id)));
 document.querySelectorAll("[data-remove]").forEach(b=>b.addEventListener("click",()=>removeRecord(b.dataset.remove,b.dataset.id)));
 document.querySelectorAll("[data-action]").forEach(b=>b.addEventListener("click",()=>action(b.dataset.action,b.dataset.key)));
 document.querySelectorAll("[data-report]").forEach(b=>b.addEventListener("click",()=>printReport(b.dataset.report)));
 document.querySelectorAll("[data-report-csv]").forEach(b=>b.addEventListener("click",()=>exportReportCSV(b.dataset.report)));
 document.querySelectorAll("[data-report-server]").forEach(b=>b.addEventListener("click",async()=>{
  if(!apiToken){toast("Sign in to the FPMS server to generate a server report.");return}
  try{const r=await fetch("/api/film/reports/"+encodeURIComponent(b.dataset.report),{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+apiToken},body:JSON.stringify({filters:{scope:"current workspace"}})});
   if(!r.ok){const e=await r.json();throw new Error(e.error||"Report generation failed")}
   const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="fpms-"+b.dataset.report+"-report.pdf";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);toast("Server PDF report generated.");
  }catch(e){toast(e.message)}
 }));
 document.querySelectorAll("[data-finance-review]").forEach(b=>b.addEventListener("click",()=>{const rec=db.expenses.find(x=>x.id===b.dataset.id);if(rec){rec.status=b.dataset.financeReview==="approve"?"Approved":"Rejected";log(`Expense ${rec.status.toLowerCase()}`,rec.id);saveDB();render();toast(`Expense ${rec.status.toLowerCase()}.`)}}));
 document.querySelectorAll("[data-finance-commit]").forEach(b=>b.addEventListener("click",()=>{const rec=db.commitments.find(x=>x.id===b.dataset.id);if(rec){rec.status=b.dataset.financeCommit==="approve"?"Approved":"Cancelled";log(`Commitment ${rec.status.toLowerCase()}`,rec.id);saveDB();render();toast(`Commitment ${rec.status.toLowerCase()}.`)}}));
 document.querySelectorAll("[data-finance-invoice]").forEach(b=>b.addEventListener("click",()=>{const rec=db.invoices.find(x=>x.id===b.dataset.id);if(rec){rec.status=b.dataset.financeInvoice==="approve"?"Approved":"Rejected";log(`Invoice ${rec.status.toLowerCase()}`,rec.id);saveDB();render();toast(`Invoice ${rec.status.toLowerCase()}.`)}}));
 const search=$("#tableSearch");if(search)search.addEventListener("input",()=>{const q=search.value.toLowerCase();document.querySelectorAll("#tableBody tr").forEach(r=>r.style.display=r.innerText.toLowerCase().includes(q)?"":"none")});
 if($("#saveSettings"))$("#saveSettings").onclick=()=>toast("Settings saved for this session.");
 if($("#exportJson"))$("#exportJson").onclick=exportBackup;
 if($("#importJson"))$("#importJson").onclick=()=>$("#importFile").click();
 if($("#importFile"))$("#importFile").onchange=importBackup;
 if($("#resetDemo"))$("#resetDemo").onclick=()=>{if(confirm("Restore the original sample records? This replaces current browser data.")){db=structuredClone(seed);saveDB();render();toast("Sample data restored.")}};
}
function go(view){currentView=view;render();$("#sidebar").classList.remove("open");window.scrollTo(0,0)}
function nextId(prefix,key){const nums=(db[key]||[]).map(x=>parseInt((x.id||"").split("-").pop(),10)||0);return prefix+"-"+String(Math.max(0,...nums)+1).padStart(3,"0")}
function openForm(kind,id){
 editing=id?{kind,id}:null;activeTable=kind;let cfg=tableConfig[kind];let title="",fields=[];
 if(cfg){title=cfg.title;fields=cfg.fields}
 else if(kind==="scene-log"){title="Add scene log";fields=[["project","Project","project",true],["date","Shoot date","date",true],["scene","Scene number / title","text",true],["location","Location","text"],["status","Scene status","select",true,["Planned","Shot","Partial","Moved","Not shot"]],["notes","Production notes","textarea"]]}
 else if(kind==="media-log"){title="Add media log";fields=[["project","Project","project",true],["date","Recording date","date",true],["description","Clip / media description","text",true],["reference","Card / file reference","text"],["duration","Duration","text"],["backup","Backup status","select",true,["Not backed up","Primary copy","Backed up","Verified backup"]]]}
 else if(kind==="production"){title="Daily production report";fields=tableConfig.production.fields}
 else if(kind==="finance-expense"){title="Record expense";fields=[["project","Project","project",true],["category","Category","text",true],["description","Description","text",true],["amount","Amount (UGX)","number",true],["date","Expense date","date",true],["status","Approval status","select",true,["Pending","Approved","Rejected"]],["submittedBy","Submitted by","text"]]}
 else if(kind==="finance-budget"){title="Add budget line";fields=[["project","Project","project",true],["category","Budget category","text",true],["approved","Approved amount (UGX)","number",true]]}
 else if(kind==="finance-commitment"){title="Add commitment";fields=[["project","Project","project",true],["category","Budget category","text",true],["party","Supplier / description","text",true],["amount","Committed amount (UGX)","number",true],["status","Status","select",true,["Pending","Approved","Cancelled"]],["date","Date","date"]]}
 else if(kind==="finance-invoice"){title="Add supplier invoice";fields=[["project","Project","project",true],["supplier","Supplier","text",true],["invoiceRef","Invoice number","text",true],["date","Invoice date","date",true],["due","Due date","date"],["amount","Invoice amount (UGX)","number",true],["status","Status","select",true,["Pending","Verified","Approved","Paid","Rejected"]]]}
 else if(kind==="deliverable"){title="Post-production deliverable";fields=[["project","Project","project",true],["name","Deliverable name","text",true],["type","Type","select",true,["Video","Audio","Subtitle","Artwork","Trailer","Poster","Press kit","Other"]],["owner","Responsible person","text"],["due","Due date","date"],["version","Version","text"],["status","Status","select",true,["Not started","In progress","In review","Approved","Delivered","Blocked"]],["notes","Notes / file link","textarea"]]}
 else if(kind==="festival"){title="Festival submission";fields=[["project","Project","project",true],["festival","Festival / event","text",true],["deadline","Submission deadline","date"],["fee","Submission fee (UGX)","number"],["status","Status","select",true,["Researching","Ready","Submitted","Selected","Rejected","Withdrawn"]],["submissionRef","Submission reference / URL","text"],["notes","Notes","textarea"]]}
 else if(kind==="distribution"){title="Distribution deal / lead";fields=[["project","Project","project",true],["partner","Distributor / platform","text",true],["territory","Territory","text"],["platform","Channel / platform","text"],["dealType","Deal type","select",true,["Prospecting","License","Revenue share","Buyout","Under discussion","Other"]],["startDate","Start date","date"],["endDate","End date","date"],["status","Status","select",true,["Prospecting","Negotiation","Contract review","Signed","Active","Closed"]],["notes","Terms / notes","textarea"]]}
 else if(kind==="revenue"){title="Revenue / income record";fields=[["project","Project","project",true],["source","Revenue source","text",true],["description","Description","text"],["date","Date","date",true],["amount","Amount (UGX)","number",true],["status","Status","select",true,["Forecast","Invoiced","Received","Cancelled"]],["reference","Invoice / reference","text"]]}
 else if(kind==="finance-payment"){title="Record payment";fields=[["project","Project","project",true],["type","Payment type","select",true,["Outgoing","Incoming"]],["party","Payee / payer","text",true],["amount","Amount (UGX)","number",true],["date","Payment date","date",true],["method","Payment method","select",true,["Bank","Cash","Mobile Money","Other"]],["status","Status","select",true,["Pending","Paid","Failed","Reversed"]],["reference","Transaction reference","text"]]}
 else return;
 $("#modalTitle").textContent=(id?"Edit ":"Add ")+title.toLowerCase();$("#modalEyebrow").textContent=title.toUpperCase();
 const record=id?(db[cfg?.key||financeKey(kind)]||[]).find(x=>x.id===id)||{}:{};
 $("#formFields").innerHTML=fields.map(([name,label,type,required,opts])=>{let val=record[name]??(type==="date"?iso(today):"");let input="";
 if(type==="select")input=`<select name="${name}" ${required?"required":""}>${(opts||[]).map(o=>`<option ${o===val?"selected":""}>${esc(o)}</option>`).join("")}</select>`;
 else if(type==="project")input=`<select name="${name}" ${required?"required":""}>${db.projects.map(p=>`<option value="${p.id}" ${p.id===val?"selected":""}>${esc(p.title)} (${p.id})</option>`).join("")}</select>`;
 else if(type==="textarea")input=`<textarea name="${name}">${esc(val)}</textarea>`;
 else input=`<input name="${name}" type="${type}" value="${esc(val)}" ${required?"required":""} ${type==="number"?'min="0" step="1"':""}>`;
 return `<div class="field ${type==="textarea"?"span-2":""}"><label>${label}${required?" *":""}</label>${input}</div>`}).join("");
 $("#modalBackdrop").classList.add("open");
}
function financeKey(kind){return kind==="scene-log"?"sceneLogs":kind==="media-log"?"mediaLogs":kind==="finance-expense"?"expenses":kind==="finance-budget"?"budgets":kind==="finance-commitment"?"commitments":kind==="finance-invoice"?"invoices":kind==="deliverable"?"deliverables":kind==="festival"?"festivals":kind==="distribution"?"distribution":kind==="revenue"?"revenue":"payments"}
function prefixFor(kind){return ({projects:"PRJ",cast:"CST",crew:"CRW",equipment:"EQP",locations:"LOC",schedules:"SCH",production:"DPR",post:"PST",campaigns:"MKT",issues:"ISS","finance-expense":"EXP","finance-budget":"BUD","finance-commitment":"COM","finance-payment":"PAY","finance-invoice":"INV","scene-log":"SCN","media-log":"MED",deliverable:"DEL",festival:"FST",distribution:"DST",revenue:"REV"})[kind]||"REC"}
$("#recordForm").addEventListener("submit",e=>{
 e.preventDefault();let kind=activeTable,key=tableConfig[kind]?.key||financeKey(kind),data=Object.fromEntries(new FormData(e.target).entries());
 for(const k of Object.keys(data)){if(["rate","dailyCost","fee","budget","progress","planned","completed","pages","overtime","cost","amount","approved","spent","reach","fee"].includes(k))data[k]=Number(data[k]||0)}
 if(editing){let arr=db[key],idx=arr.findIndex(x=>x.id===editing.id);if(idx>=0)arr[idx]={...arr[idx],...data};log("Updated record",editing.id)}
 else{data.id=nextId(prefixFor(kind),key);db[key].unshift(data);log("Created record",data.id)}
 saveDB();closeModal();render();toast("Record saved successfully.");
});
function closeRecord(kind,id){if(!confirm("Close this record? It will be marked closed rather than deleted."))return;let key=tableConfig[kind].key,rec=db[key].find(x=>x.id===id);if(rec){if("status"in rec)rec.status="Closed";else rec.closed=true;log("Closed record",id);saveDB();render();toast("Record marked closed.")}}
function removeRecord(kind,id){const key=tableConfig[kind]?.key||financeKey(kind);if(!confirm(`Delete record ${id}?`))return;const arr=db[key]||[],idx=arr.findIndex(x=>x.id===id);if(idx>=0){arr.splice(idx,1);log("Deleted record",id);saveDB();render();toast("Record deleted.")}}
function closeModal(){$("#modalBackdrop").classList.remove("open");$("#recordForm").reset();editing=null}
$("#closeModal").onclick=closeModal;$("#cancelModal").onclick=closeModal;$("#modalBackdrop").addEventListener("click",e=>{if(e.target.id==="modalBackdrop")closeModal()});
function action(name,key){if(name==="export-csv")exportCSV(key);if(name==="finance-report")printReport("finance");if(name==="print-overview")printReport("executive")}
function exportCSV(key){const cfg=tableConfig[key],rows=db[cfg.key];if(!rows.length){toast("No records to export.");return}const headers=Object.keys(rows[0]);const csv=[headers.join(","),...rows.map(r=>headers.map(h=>`"${String(r[h]??"").replace(/"/g,'""')}"`).join(","))].join("\n");download(csv,`${key}-register.csv`,"text/csv");}
function download(content,name,type){const a=document.createElement("a"),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}
function exportBackup(){download(JSON.stringify(db,null,2),"fpms-backup-"+iso(today)+".json","application/json");toast("Backup downloaded.")}
function importBackup(e){const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{try{const parsed=JSON.parse(r.result);if(!parsed.projects||!parsed.budgets)throw Error();db=parsed;saveDB();render();toast("Backup imported.")}catch(err){alert("This file is not a valid FPMS backup.")}};r.readAsText(f)}
function exportReportCSV(type){const configs={executive:{name:'executive-project-report',rows:db.projects,headers:['ID','Title','Genre','Stage','Director','Producer','Budget','Progress','Status'],map:x=>[x.id,x.title,x.genre,x.stage,x.director,x.producer,x.budget,x.progress,x.status]},finance:{name:'financial-summary',rows:[...db.budgets,...db.expenses,...db.payments,...db.receipts],headers:['Record ID','Project','Type','Category/Description','Amount','Status','Date'],map:x=>[x.id,x.project,x.category||x.type||'Record',x.description||x.party||'',x.approved||x.amount,x.status||'',x.date||'']},production:{name:'daily-production',rows:db.production,headers:['ID','Project','Date','Planned scenes','Completed scenes','Pages/minutes','Overtime hours','Cost','Notes'],map:x=>[x.id,x.project,x.date,x.planned,x.completed,x.pages,x.overtime,x.cost,x.notes]},people:{name:'cast-crew-register',rows:[...db.cast.map(x=>({...x,group:'Cast'})),...db.crew.map(x=>({...x,group:'Crew'}))],headers:['Group','ID','Name','Role/Position','Department','Project','Rate','Availability'],map:x=>[x.group,x.id,x.name,x.role||x.position,x.department,x.project,x.rate,x.availability]},assets:{name:'equipment-locations',rows:[...db.equipment.map(x=>({...x,group:'Equipment'})),...db.locations.map(x=>({...x,group:'Location'}))],headers:['Group','ID','Name','Category/Address','Condition/Permit','Holder/Status','Fee'],map:x=>[x.group,x.id,x.name,x.category||x.address,x.condition||x.permit,x.holder||x.status,x.fee||x.dailyCost]},post:{name:'post-production-status',rows:db.post,headers:['ID','Project','Task','Owner','Due','Status','Version'],map:x=>[x.id,x.project,x.task,x.owner,x.due,x.status,x.version]},marketing:{name:'marketing-performance',rows:db.campaigns,headers:['ID','Project','Campaign','Channel','Budget','Spent','Reach','Status'],map:x=>[x.id,x.project,x.name,x.channel,x.budget,x.spent,x.reach,x.status]},milestone4:{name:'milestone4-portfolio',rows:[...db.deliverables,...db.festivals,...db.distribution,...db.revenue],headers:['ID','Project','Type','Name/Description','Amount','Status','Date'],map:x=>[x.id,x.project,x.type||x.dealType||x.source||'',x.name||x.festival||x.partner||x.description||'',x.amount||x.fee||'',x.status||'',x.due||x.deadline||x.date||'']},audit:{name:'issues-audit',rows:db.issues,headers:['ID','Project','Issue','Owner','Due','Status'],map:x=>[x.id,x.project,x.issue,x.owner,x.due,x.status]}};const cfg=configs[type];if(!cfg){toast('CSV export not available for this report.');return}const lines=[cfg.headers,...cfg.rows.map(r=>cfg.map(r))].map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(','));download(lines.join('\r\n'),cfg.name+'.csv','text/csv');toast('CSV report downloaded.');}
function reportHeader(title){return `<div class="rpt-head"><div class="rpt-logo">FP</div><div><h1>FILM PRODUCTION MANAGEMENT SYSTEM</h1><h2>${title}</h2><p>Generated ${new Date().toLocaleString()} · Confidential</p></div></div>`}
function printReport(type){
 let title="",body="";
 if(type==="finance"){
  title="FINANCIAL SUMMARY";const f=financial();
  body=`<h3>Financial position · UGX</h3><table><tbody>${[["Approved budget",f.approved],["Commitments",f.committed],["Approved expenditure",f.spent],["Cash paid",f.paid],["Receipts received",f.received],["Uncommitted budget",f.uncommitted]].map(x=>`<tr><th>${x[0]}</th><td>${money(x[1])}</td></tr>`).join("")}</tbody></table><h3>Budget lines</h3><table><thead><tr><th>Project</th><th>Category</th><th>Approved</th></tr></thead><tbody>${db.budgets.map(x=>`<tr><td>${esc(projectName(x.project))}</td><td>${esc(x.category)}</td><td>${money(x.approved)}</td></tr>`).join("")}</tbody></table><h3>Approved expenses</h3><table><thead><tr><th>Date</th><th>Project</th><th>Description</th><th>Amount</th></tr></thead><tbody>${db.expenses.filter(x=>x.status==="Approved").map(x=>`<tr><td>${fmt(x.date)}</td><td>${esc(projectName(x.project))}</td><td>${esc(x.description)}</td><td>${money(x.amount)}</td></tr>`).join("")}</tbody></table>`;
 }else if(type==="production"){
  title="DAILY PRODUCTION REPORT";body=`<table><thead><tr><th>Date</th><th>Project</th><th>Planned scenes</th><th>Completed</th><th>Pages</th><th>Overtime</th><th>Cost</th></tr></thead><tbody>${db.production.map(x=>`<tr><td>${fmt(x.date)}</td><td>${esc(projectName(x.project))}</td><td>${x.planned}</td><td>${x.completed}</td><td>${x.pages}</td><td>${x.overtime}</td><td>${money(x.cost)}</td></tr>`).join("")}</tbody></table>`;
 }else if(type==="people"){
  title="CAST & CREW REGISTER";body=`<h3>Cast</h3>${printTable(["ID","Name","Role","Project","Rate","Availability"],db.cast,x=>[x.id,x.name,x.role,projectName(x.project),money(x.rate),x.availability])}<h3>Crew</h3>${printTable(["ID","Name","Department","Position","Project","Rate"],db.crew,x=>[x.id,x.name,x.department,x.position,projectName(x.project),money(x.rate)])}`;
 }else if(type==="assets"){
  title="EQUIPMENT & LOCATIONS";body=`<h3>Equipment</h3>${printTable(["ID","Item","Category","Condition","Holder","Status"],db.equipment,x=>[x.id,x.name,x.category,x.condition,x.holder,x.status])}<h3>Locations</h3>${printTable(["ID","Location","Address","Fee","Permit","Status"],db.locations,x=>[x.id,x.name,x.address,money(x.fee),x.permit,x.status])}`;
 }else if(type==="post"){
  title="POST-PRODUCTION STATUS";body=printTable(["Project","Task","Owner","Due","Status","Version"],db.post,x=>[projectName(x.project),x.task,x.owner,fmt(x.due),x.status,x.version]);
 }else if(type==="marketing"){
  title="MARKETING PERFORMANCE";body=printTable(["Project","Campaign","Channel","Budget","Spent","Reach","Status"],db.campaigns,x=>[projectName(x.project),x.name,x.channel,money(x.budget),money(x.spent),x.reach,x.status]);
 }else if(type==="audit"){
  title="ISSUES & AUDIT LOG";body=`<h3>Issues</h3>${printTable(["Project","Issue","Owner","Due","Status"],db.issues,x=>[projectName(x.project),x.issue,x.owner,fmt(x.due),x.status])}<h3>Audit trail</h3>${printTable(["Date/time","User","Action","Record"],db.audit,x=>[new Date(x.date).toLocaleString(),x.user,x.action,x.record])}`;
 }else{
  title="EXECUTIVE PROJECT REPORT";const f=financial();
  body=`<h3>Portfolio overview</h3><table><tbody><tr><th>Projects</th><td>${db.projects.length}</td></tr><tr><th>Active projects</th><td>${db.projects.filter(p=>p.status==="Active").length}</td></tr><tr><th>Approved budgets</th><td>${money(f.approved)}</td></tr><tr><th>Approved expenditure</th><td>${money(f.spent)}</td></tr><tr><th>Open issues</th><td>${db.issues.filter(x=>x.status==="Open").length}</td></tr></tbody></table><h3>Project portfolio</h3>${printTable(["Project ID","Title","Stage","Director","Budget","Progress","Status"],db.projects,x=>[x.id,x.title,x.stage,x.director,money(x.budget),x.progress+"%",x.status])}<h3>Open issues</h3>${printTable(["Project","Issue","Owner","Due","Status"],db.issues,x=>[projectName(x.project),x.issue,x.owner,fmt(x.due),x.status])}`;
 }
 const w=window.open("","_blank");if(!w){toast("Allow pop-ups to generate the PDF print view.");return}
 w.document.write(`<!doctype html><html><head><title>${title}</title><style>
 body{font:11px Arial,sans-serif;color:#222;padding:28px}h1{font-size:15px;letter-spacing:1px;margin:0}h2{font-size:17px;margin:8px 0 3px;color:#94722c}p{color:#777;font-size:9px}.rpt-head{display:flex;gap:14px;align-items:center;border-bottom:2px solid #c9a34a;padding-bottom:14px;margin-bottom:22px}.rpt-logo{width:42px;height:42px;border:2px solid #c9a34a;display:grid;place-items:center;font-weight:bold;font-size:15px}h3{font-size:12px;margin:20px 0 8px}table{width:100%;border-collapse:collapse;margin-bottom:16px}td,th{border:1px solid #ddd;padding:8px;text-align:left;font-size:9px}th{background:#f5f3ee}td{white-space:normal}.signature{margin-top:35px;display:flex;gap:70px}.signature div{border-top:1px solid #888;width:180px;padding-top:6px;font-size:9px;color:#777}.foot{margin-top:35px;border-top:1px solid #ddd;padding-top:8px;font-size:8px;color:#888}@page{size:A4;margin:15mm}@media print{body{padding:0}}</style></head><body>${reportHeader(title)}${body}<div class="signature"><div>Prepared by</div><div>Reviewed / approved by</div></div><div class="foot">Film Production Management System · Confidential · Generated ${new Date().toLocaleString()} · Page numbers are managed by the print engine.</div><script>window.onload=()=>setTimeout(()=>window.print(),350)<\/script></body></html>`);
 w.document.close();
}
function printTable(headers,rows,map){return `<table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${map(r).map(v=>`<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>`}
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)}
$("#mobileMenu").onclick=()=>$("#sidebar").classList.toggle("open");
$("#notifyBtn").onclick=()=>toast(`${db.issues.filter(x=>x.status==="Open").length} open issue(s) in this workspace.`);
$("#todayLabel").textContent=today.toLocaleDateString("en-GB",{weekday:"short",day:"2-digit",month:"short",year:"numeric"});
render();
initBackendAuth();
