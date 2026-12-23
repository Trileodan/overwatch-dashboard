'use strict';
const $=(s,base=document)=>base.querySelector(s);
let calendarCapturedAt='', todayOrderRows=[], cancelTodayGesture=null;
const DEMO='ow.demo.v2', SAMPLES='ow.demo.events', CFG='ow.config.v1', MODE='ow.mode.v1';
const OUTBOX='ow.pending.v1.', TAB_SESSION='ow.tab-session.v1', REQUEST_MS=12000;
const CALENDAR_WRITE='https://www.googleapis.com/auth/calendar.events.owned';
let ownCalendarEvents=[], calendarWriteAllowed=false, copyingCalendarEvent='';
const SCOPE='https://www.googleapis.com/auth/spreadsheets', CAL=['https://www.googleapis.com/auth/calendar.calendarlist.readonly','https://www.googleapis.com/auth/calendar.events.readonly'];
const FMT=(options)=>new Intl.DateTimeFormat('en-GB',{timeZone:OW.TZ,...options});
const detailDate=FMT({day:'numeric',month:'short'}), clock=FMT({hour:'2-digit',minute:'2-digit'}), weekday=FMT({weekday:'short'}), longDate=FMT({weekday:'long',day:'numeric',month:'long'});
function get(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function put(key,v){localStorage.setItem(key,JSON.stringify(v));}
function elm(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
function btn(cls,txt,action){const b=elm('button',cls,txt);b.type='button';b.addEventListener('click',action);return b;}
function dateAt(d){return new Date(d+'T12:00:00Z');}
function nextDay(day){return new Date(+dateAt(day)+864e5).toISOString().slice(0,10);}
function label(s){return {work:'Work',home:'Home',personal:'Personal',wfh:'Work from home',open:'To do',waiting:'Blocked',delegated:'Delegated',review:'Needs a check',done:'Completed'}[s]||s;}
function route(){const [raw,id,group]=location.hash.slice(1).split('/');const view=['today','archive','calendar','inbox','blocked','recurring','habits','manage-habits','manage-tags','recent','tags','debrief','purchases',...OW.AREAS].includes(raw)?raw:'today';if(view==='purchases')return {view,id:OW.AREAS.includes(id)?id:'work',group:/^[A-Za-z0-9_-]{1,100}$/.test(group||'')?group:''};if(view==='tags'){try{return {view,id:OW.tagKey(decodeURIComponent(id||''))};}catch{return {view,id:''};}}return {view,id:OW.AREAS.includes(view)&&/^[A-Za-z0-9_-]{1,100}$/.test(id||'')?id:''};}
function go(view,id=''){const hash='#'+view+(id?'/'+id:'');if(location.hash!==hash)location.hash=hash;else render();}
function projectList(area){return tasks.filter(t=>t.kind==='project'&&!t.purchaseFolder&&t.area===area&&t.status!=='dismissed').sort(OW.compare);}
const UNASSIGNED_PROJECTS=new Map(OW.AREAS.map(area=>[area,Object.freeze({id:area+'-unassigned',kind:'project',area,title:'Unassigned',urgency:1})]));
function isUnassignedProject(project){return !!project&&UNASSIGNED_PROJECTS.get(project.area)===project;}
function projectsFor(area){return projectList(area);}
function projectContains(task,project,activeProjectIds){
  if(task.area!==project.area)return false;
  return isUnassignedProject(project)?!activeProjectIds.has(task.project):task.project===project.id;
}
function projectFor(t){return t.project&&tasks.find(p=>p.id===t.project&&p.kind==='project'&&p.area===t.area);}
function jobs(){return tasks.filter(t=>t.kind!=='project'&&!OW.isPurchase(t));}
let config=get(CFG,{}), mode=get(MODE,'demo')==='live'?'live':'demo', tasks=[], events=[], calendars=[], token='', deadline=0, calendarAllowed=false, loading=false, syncing=false, stale=false, seenAt=null, generation=0, selectionVersion=0, pendingRefresh=false, editBase=null, gis=null;
const requests=new Map();
let savedMessage='', lastSavedMs=0;
let habitOffset=0, habitLog=[], habitConfig=[], habitManageDraft='', habitEdit=null, recentJobs=[];
const TIMER_KEY='ow.habit-timer.v1.';
let tagConfig=OW.tagSettings([OW.HEADER]);
const HABIT_STARTERS=['Gaming','TV','Gym','Exercise'];
let inboxCategory='all', banner='', level='', timelineOffset=0, lastRows=null, editTimer=null;
let peopleNames=[...OW.DEFAULT_PEOPLE], week=OW.schedule([]), renderedFocus='';
function applySetupLink(){
  const params=new URLSearchParams(location.hash.slice(1));
  if(!params.has('connect'))return;
  const [client,sheet,...extra]=params.get('connect').split(',');
  history.replaceState(null,'',location.pathname+location.search+'#today');
  if(extra.length||!/^[\w-]+\.apps\.googleusercontent\.com$/.test(client)||!/^[-\w]{15,150}$/.test(sheet||''))return;
  if(config.client!==client||config.sheet!==sheet){config={client,sheet,useCalendar:false,calendars:{}};put(CFG,config);}
  mode='live';put(MODE,mode);
}
applySetupLink();
const expanded=new Set(), selected=new Set(), pickedToday=new Set();let projectArea='work', projectEditId='', undoTimer=null;
const blocksDialog=$('#blockEditor'), blockForm=$('#blockForm');
const chatImport=$('#chatImport'), chatImportForm=$('#chatImportForm');
const habitEditor=$('#habitEditor'), habitForm=$('#habitForm');
const peopleEditor=$('#peopleEditor'), peopleForm=$('#peopleForm');
const editor=$('#editor'), form=$('#taskForm'), setup=$('#setup'), setupForm=$('#setupForm'), projectEditor=$('#projectEditor'), projectForm=$('#projectForm');
function status(text='',type=''){banner=text;level=type;const n=$('#notice');n.className='notice '+type;n.textContent=text;}
function demoData(){
  const day=OW.dateKey(),stamp=new Date().toISOString();
  const sample=[
    {id:'p-policies',kind:'project',area:'work',title:'Policies'},
    {id:'p-room',kind:'project',area:'work',title:'Christmas room'},
    {id:'p-work',kind:'project',area:'work',title:'Day to day'},
    {id:'p-holidays',kind:'project',area:'home',title:'Holidays'},
    {id:'p-repairs',kind:'project',area:'home',title:'Home repairs'},
    {id:'p-writing',kind:'project',area:'personal',title:'Writing'},
    {id:'p-music',kind:'project',area:'personal',title:'Music'},
    {id:'t1',area:'work',project:'p-room',title:'Run the Christmas room playtest',plan:day,urgency:5},
    {id:'t2',area:'home',title:'Pick up the food shop',plan:day,urgency:4},
    {id:'t3',area:'work',project:'p-policies',title:'Review the lone worker policy',plan:day,urgency:3},
    {id:'t4',area:'personal',project:'p-writing',title:'Write the opening scene',plan:day,urgency:2},
    {id:'t5',area:'work',project:'p-work',title:'Send the morning handover',status:'done',doneOn:day},
    {id:'t6',area:'work',project:'p-work',title:'Confirm the signage delivery date',status:'suggested',urgency:4,notes:'Overwatch brief'},
    {id:'t7',area:'home',project:'p-holidays',title:'Compare trains for the family trip',status:'suggested',urgency:2,notes:'Captured in chat'},
    {id:'t8',area:'home',project:'p-repairs',title:'Measure the hall for shelves',urgency:2},
    {id:'t9',area:'personal',project:'p-music',title:'Sketch a new chorus',urgency:1},
  ];
  return [OW.HEADER,...sample.map(x=>['demo-'+x.id,x.id,stamp,JSON.stringify(x)])];
}
function demoEvents(){
  const day=OW.dateKey(), mid=OW.startOfDay();
  const at=(h,m)=>new Date(+mid+(h*60+m)*60000).toISOString();
  return [
    {id:'e1',area:'work',title:'Team check-in',start:at(9,30),end:at(10,15),allDay:false,calendar:'Work'},
    {id:'e2',area:'home',title:'Family lunch',start:at(12,30),end:at(14,0),allDay:false,calendar:'Home'},
    {id:'e3',area:'personal',title:'Writing time',start:at(19,30),end:at(21,0),allDay:false,calendar:'Personal'},
    {id:'e4',area:'home',title:'Birthday',start:day,allDay:true,calendar:'Home'}
  ];
}
function isLive(){return mode==='live'&&token&&Date.now()<deadline;}
function clearTabSession(){try{sessionStorage.removeItem(TAB_SESSION);}catch{}}
function retainTabSession(){
  try{sessionStorage.setItem(TAB_SESSION,JSON.stringify({client:config.client,sheet:config.sheet,useCalendar:!!config.useCalendar,copyCalendar:!!config.copyCalendar,token,deadline,calendarAllowed,calendarWriteAllowed}));}catch{}
}
function restoreTabSession(){
  try{
    const stored=JSON.parse(sessionStorage.getItem(TAB_SESSION));
    if(stored?.token&&stored.client===config.client&&stored.sheet===config.sheet&&stored.useCalendar===!!config.useCalendar&&!!stored.copyCalendar===!!config.copyCalendar&&Number.isFinite(stored.deadline)&&Date.now()<stored.deadline){
      ({token,deadline,calendarAllowed}=stored);calendarWriteAllowed=stored.calendarWriteAllowed===true;return true;
    }
  }catch{}
  clearTabSession();return false;
}
function cancelRequests(overdueOnly=false){
  for(const [controller,started] of requests)if(!overdueOnly||Date.now()-started>=REQUEST_MS)controller.abort();
}
function clearLive(){
  ownCalendarEvents=[];calendarWriteAllowed=false;copyingCalendarEvent='';
  cancelRequests();clearTabSession();savedMessage='';syncing=false;clearUndo();generation++; selectionVersion++; pendingRefresh=false; selected.clear(); pickedToday.clear(); lastRows=null;week=OW.schedule([]);peopleNames=[...OW.DEFAULT_PEOPLE];token=''; deadline=0;calendarAllowed=false;calendars=[];tasks=[];events=[];todayOrderRows=[];habitLog=[];habitConfig=[];habitManageDraft='';tagConfig=OW.tagSettings([OW.HEADER]);tagEdit=null;tagManageDraft='';habitOffset=0;habitEdit=null;if(habitEditor.open)habitEditor.close();calendarCapturedAt='';seenAt=null;stale=false;loading=false;
}
function showDemo(){
  clearLive(); mode='demo';put(MODE,mode);
  displayRows(get(DEMO,demoData()),false);events=get(SAMPLES,false)?demoEvents():[];
  status('');render();
}
async function googleRequest(url,options={}){
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),REQUEST_MS);
  requests.set(controller,Date.now());
  try{
    const r=await fetch(url,{...options,cache:'no-store',credentials:'omit',signal:controller.signal,headers:{...options.headers,Authorization:'Bearer '+token}});
    if(!r.ok){const e=new Error(r.status===401?'Google connection expired.':r.status===403?'Google denied access. Check the selected account and permissions.':r.status===404?'Google could not find the selected file or calendar.':r.status===429?'Google is rate limiting requests.':'Google request failed ('+r.status+').');e.status=r.status;throw e;}
    return await r.json();
  }catch(e){
    if(controller.signal.aborted)throw new Error('Google didn’t respond in time.');
    throw e;
  }finally{clearTimeout(timer);requests.delete(controller);}
}
function rangeUrl(){return 'https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(config.sheet)+'/values/'+encodeURIComponent('TaskLog!A:D');}
async function pages(url,query,field){
  const out=[];let pageToken;
  do {
    const p=new URLSearchParams(query);if(pageToken)p.set('pageToken',pageToken);
    const data=await googleRequest(url+'?'+p);out.push(...(data[field]||[]));pageToken=data.nextPageToken;
  }while(pageToken);
  return out;
}
async function pullEvents(selected){
  const from=OW.startOfDay(), until=new Date(+from+14*864e5);
  const groups=await Promise.all(Object.entries(selected).filter(([,area])=>OW.AREAS.includes(area)).map(async ([id,area])=>{
    const items=await pages('https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(id)+'/events',{
      timeMin:from.toISOString(),timeMax:until.toISOString(),singleEvents:'true',showDeleted:'false',orderBy:'startTime',maxResults:'250',timeZone:OW.TZ,
      fields:'nextPageToken,items(id,iCalUID,summary,start,end,htmlLink,status,attendees(self,responseStatus))'
    },'items');
    return items.filter(e=>e.status!=='cancelled'&&!e.attendees?.some(a=>a.self&&a.responseStatus==='declined')&&(e.start?.date||e.start?.dateTime))
      .map(e=>({id:id+':'+e.id,area,googleEventId:e.id,uid:e.iCalUID,title:e.summary||'Busy',start:e.start.date||e.start.dateTime,end:e.end?.date||e.end?.dateTime,allDay:!!e.start.date,url:e.htmlLink,calendar:calendars.find(c=>c.id===id)?.summary||''}));
  }));
  const unique=new Map();for(const e of groups.flat()){const key=[e.uid||e.title,e.start,e.end].join('|');if(!unique.has(key))unique.set(key,e);}
  return [...unique.values()].sort((a,b)=>a.start.slice(0,10).localeCompare(b.start.slice(0,10))||(+new Date(a.start))-(+new Date(b.start)));
}
function sessionExpired(){
  token='';deadline=0;calendarAllowed=false;calendarWriteAllowed=false;clearTabSession();stale=true;
  status(seenAt?'Google disconnected. Keep working here; changes will sync after you reconnect.':'Reconnect to Google to load your dashboard.','error');render();
}
const CALENDAR_SNAPSHOT='overwatch-calendar-snapshot-v1';
function calendarSnapshot(rows){
  let stamp='', snapshot=[];
  for(const row of rows||[]){
    if(row[1]!==CALENDAR_SNAPSHOT||typeof row[3]!=='string'||row[3].length>48000) continue;
    let payload;try{payload=JSON.parse(row[3]);}catch{continue;}
    const time=typeof payload?.capturedAt==='string'?Date.parse(payload.capturedAt):NaN;
    if(!Number.isFinite(time)||time>Date.now()+300000||!Array.isArray(payload.events))continue;
    const iso=new Date(time).toISOString();if(stamp&&iso<stamp)continue;
    stamp=iso;
    snapshot=payload.events.slice(0,200).flatMap((e,i)=>{
      if(!e||!OW.AREAS.includes(e.area)||typeof e.title!=='string'||!e.title.trim())return [];
      const clean=(v)=>e.allDay?(OW.validDate(v)?v:''):(typeof v==='string'&&v.includes('T')&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():'');
      const start=clean(e.start),end=clean(e.end);
      if(!start||(e.end&&(!end||end<start)))return [];
      return [{id:'calendar-brief-'+i,title:e.title.trim().slice(0,200),area:e.area,start,end,allDay:!!e.allDay,calendar:'Overwatch morning brief'}];
    });
  }
  return {stamp,events:snapshot.sort((a,b)=>a.start.localeCompare(b.start))};
}
function pendingRows(){
  if(!config.sheet)return [];
  const prefix=OUTBOX+config.sheet+'.', rows=[];
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i); if(!key?.startsWith(prefix))continue;
    const batch=get(key,[]);
    if(Array.isArray(batch)&&batch.length&&batch.every(row=>Array.isArray(row)&&row.length===4))rows.push({key,batch});
  }
  return rows.sort((a,b)=>a.batch[0][2].localeCompare(b.batch[0][2]));
}
function displayRows(rows,mergePending=true){
  const all=mergePending?[...rows,...pendingRows().flatMap(p=>p.batch)]:rows;
  ownCalendarEvents=OWCalendar.rows(all);
  todayOrderRows=all.filter(row=>String(row[1]).startsWith(OW.ORDER_ID));
  const taskRows=all.filter(row=>row[1]!==CALENDAR_SNAPSHOT&&!String(row[1]).startsWith(OWCalendar.PREFIX)&&row[1]!==OW.PEOPLE_ID&&!String(row[1]).startsWith(OW.HABIT_ID)&&!String(row[1]).startsWith(OW.BLOCK_ID)&&!String(row[1]).startsWith(OW.ORDER_ID));
  tasks=OW.fold(taskRows);tagConfig=OW.tagSettings(taskRows);recentJobs=OW.recent(taskRows,tasks.filter(t=>!OW.isPurchase(t)));
  week=OW.schedule(all);
  habitLog=OW.habits(all);habitConfig=OW.habitOptions(all);
  const names=OW.people(all);
  if(JSON.stringify(names)!==JSON.stringify(peopleNames)){
    peopleNames=names;
    if(peopleEditor.open)renderPeople();
    if(editor.open&&form.elements.status.value==='delegated')ownerOptions(form.elements.assignee.value,editBase?.assignee);
  }
}
function syncLabel(){
  const el=$('#syncState'), pending=mode==='live'&&pendingRows().length;
  const next=pending?(!isLive()?'Not synced · reconnect':syncing?'Syncing…':'Not synced · retrying'):
    mode==='live'&&isLive()&&seenAt&&!stale?'Synced':'';
  if(el.textContent!==next)el.textContent=next;
}
async function flush(rows,rev){
  const known=new Set(rows.map(r=>r[0]));
  for(const {key,batch} of pendingRows()){
    if(rev!==generation||!isLive())return;
    const unsent=batch.filter(r=>!known.has(r[0]));
    if(unsent.length){
      const checked=await googleRequest(rangeUrl()+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS&includeValuesInResponse=false',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({values:unsent})});
      if(rev!==generation)return;
      if(checked.updates?.updatedRows!==unsent.length)throw new Error('Google has not yet confirmed the save.');
      for(const row of unsent){rows.push(row);known.add(row[0]);}
    }
    localStorage.removeItem(key);
  }
}
async function refresh(withCalendars=true){
  if(mode!=='live')return;
  if(!isLive()){if(token)sessionExpired();return;}
  if(loading){pendingRefresh=true;return;}
  const rev=generation, selection=selectionVersion;loading=true;
  const before=JSON.stringify([tasks,events,ownCalendarEvents,calendarCapturedAt,week,habitLog,habitConfig,tagConfig,recentJobs,todayOrderRows]), previouslySeen=!!seenAt;
  try{
    const body=await googleRequest(rangeUrl()+'?valueRenderOption=UNFORMATTED_VALUE');
    if(rev!==generation||!isLive())return;
    let rows=Array.isArray(body.values)?body.values:[];
    if(OW.HEADER.some((key,i)=>rows[0]?.[i]!==key))throw new Error('Check the TaskLog headers in the connected Sheet.');
    displayRows(rows);lastRows=rows;seenAt=new Date();stale=false;
    const pending=pendingRows().length;
    if(!config.useCalendar||!calendarAllowed){const snap=calendarSnapshot(rows);events=snap.events;calendarCapturedAt=snap.stamp;}
    if(!previouslySeen||before!==JSON.stringify([tasks,events,ownCalendarEvents,calendarCapturedAt,week,habitLog,habitConfig,tagConfig,recentJobs,todayOrderRows])||$('#mode').textContent!=='Live')render();
    if(pending){
      syncing=true;syncLabel();
      const send=async()=>{
        if(rev!==generation||!isLive()||!pendingRows().length)return;
        // Another dashboard tab can have synced since our initial read.
        const current=await googleRequest(rangeUrl()+'?valueRenderOption=UNFORMATTED_VALUE');
        if(rev!==generation||!isLive())return;
        if(OW.HEADER.some((key,i)=>current.values?.[0]?.[i]!==key))throw new Error('Check the TaskLog headers in the connected Sheet.');
        rows=current.values;lastRows=rows;
        await flush(rows,rev);
      };
      if(navigator.locks)await navigator.locks.request('overwatch-sheet:'+config.sheet,{ifAvailable:true},lock=>lock?send():undefined);
      else await send();
      if(rev!==generation||!isLive())return;
      const beforeWrite=JSON.stringify([tasks,ownCalendarEvents,week,habitLog,habitConfig,tagConfig,todayOrderRows]);displayRows(rows);
      if(beforeWrite!==JSON.stringify([tasks,ownCalendarEvents,week,habitLog,habitConfig,tagConfig,todayOrderRows]))render();
      if(!pendingRows().length){status(savedMessage||'Changes synced.');savedMessage='';}
    }else if(level==='error'||banner==='Connecting…'){status('');}
    syncing=false;syncLabel();
    if(withCalendars&&config.useCalendar&&calendarAllowed){
      try{
        const incoming=await pullEvents(config.calendars||{});
        if(rev!==generation||selection!==selectionVersion||!isLive())return;
        if(JSON.stringify(events)!==JSON.stringify(incoming)){events=incoming;calendarCapturedAt='';render();}
      }catch(e){
        if(rev!==generation)return;
        if(e.status===401){sessionExpired();return;}
        status('Tasks synced. Calendar unavailable: '+e.message,'error');syncLabel();
      }
    }
  }catch(e){
    if(rev!==generation)return;
    if(e.status===401){sessionExpired();return;}
    stale=true;status(pendingRows().length?'Changes are saved on this device. Sync will retry.':'Couldn’t refresh tasks. '+e.message,'error');render();
  }finally{
    if(rev===generation){loading=false;syncing=false;syncLabel();if(pendingRefresh){pendingRefresh=false;void refresh();}}
  }
}
function writable(){if(mode==='demo'||(seenAt&&lastRows))return true;openSetup();return false;}
function save(changes,setError=msg=>status(msg,'error'),message='Saved.',timerOnly=false){
  if(!changes.length)return false;
  lastSavedMs=Math.max(Date.now(),lastSavedMs+1);
  const now=new Date(lastSavedMs).toISOString(), rows=changes.map(({id,patch})=>[crypto.randomUUID(),id,now,JSON.stringify({via:'app',...patch})]);
  if(mode==='demo'){
    const data=get(DEMO,demoData());data.push(...rows);put(DEMO,data);displayRows(data,false);status(message+' In this browser only.');render();return true;
  }
  if((!seenAt||!lastRows)&&!(timerOnly&&config.sheet&&changes.every(c=>c.id.startsWith(OW.HABIT_ID)))){setError('Reconnect to Google before editing.');return false;}
  const key=OUTBOX+config.sheet+'.'+rows[0][0];
  try{put(key,rows);}catch{setError('This browser couldn’t save the change. Please try again.');return false;}
  if(lastRows)displayRows(lastRows);savedMessage=message;
  status(isLive()?'Saved on this device. Syncing…':'Saved on this device. Reconnect to sync.');
  render();return true;
}
function optionsFor(area,chosen=''){
  const sel=form.elements.project;sel.replaceChildren();
  const choices=[['','No project'],...projectsFor(area).map(p=>[p.id,p.title])];
  const removed=projectFor({area,project:chosen});
  if(removed?.status==='dismissed')choices.push([removed.id,removed.title+' (removed)']);
  for(const [id,title] of choices){const option=elm('option','',title);option.value=id;sel.append(option);}
  sel.value=[...sel.options].some(o=>o.value===chosen)?chosen:'';
}
form.elements.area.addEventListener('change',()=>optionsFor(form.elements.area.value));
function ownerOptions(chosen='',previous=''){
  const menu=form.elements.assignee;menu.replaceChildren();
  const option=(value,text)=>{const o=elm('option','',text);o.value=value;menu.append(o);};
  option('','Choose a person');
  for(const n of peopleNames)option(n,n);
  if(previous&&!peopleNames.includes(previous))option(previous,previous+' (removed from list)');
  menu.value=Array.from(menu.options).some(o=>o.value===chosen)?chosen:'';
}
function showStatusFields(focus=false){
  const state=form.elements.status.value, delegated=state==='delegated';
  $('#assignment').hidden=!delegated;
  drawEditBlocker();
  if(delegated&&focus){ownerOptions(form.elements.assignee.value,editBase?.assignee);form.elements.assignee.focus();}
  const help={suggested:'New and not accepted yet. Review it in Task inbox.',review:'Older or unverified. Check if it still needs doing.',delegated:'Check-ins and deadlines show on your dashboard. No message is sent.'}[state]||'';
  const hint=$('#statusHelp');hint.textContent=help;hint.hidden=!help;
}
function showRepeatFields(){
  const repeating=!!form.elements.frequency.value;
  $('#repeatFields').hidden=!repeating;$('#oneOffPlan').hidden=repeating;
  const anchored=['daily','monthly','annual'].includes(form.elements.frequency.value);
  $('#repeatDays').hidden=anchored;$('#repeatDaysHelp').hidden=anchored;$('#repeatLegend').textContent=anchored?'Repeat schedule':'On these days';
  const option=form.elements.status.querySelector('[value=done]');
  option.disabled=repeating;
  if(repeating&&form.elements.status.value==='done')form.elements.status.value='open';
  if(repeating&&!form.elements.repeatStart.value)form.elements.repeatStart.value=OW.dateKey();
}
form.elements.status.addEventListener('change',()=>showStatusFields(true));
form.elements.frequency.addEventListener('change',()=>{showRepeatFields();showStatusFields();});
form.elements.addToday.addEventListener('change',()=>{form.elements.plan.disabled=form.elements.addToday.checked;});
form.elements.plan.addEventListener('change',()=>{
  if(form.elements.plan.value===OW.dateKey()){
    form.elements.addToday.checked=true;form.elements.plan.value='';form.elements.plan.disabled=true;
  }
});
function availableTags(extra=[]){
  return OW.cleanTags([...tagConfig.names,...[...jobs(),...purchases()].flatMap(t=>t.tags||[]),...extra],500).sort((a,b)=>a.localeCompare(b,'en-GB'));
}
function openTag(tag){go('tags',encodeURIComponent(OW.tagKey(tag)));}
function tagFields(values,onChange,{open=false}={}){
  let current=OW.cleanTags(values);const panel=elm('details','task-tags-picker'),summary=elm('summary',''),choices=elm('div','task-tags-choices'),entry=elm('div','task-tags-entry'),input=elm('input'),msg=elm('p','subtle');
  panel.open=open;input.type='text';input.setAttribute('aria-label','New tag');input.placeholder='New tag';input.autocomplete='off';input.maxLength=32;msg.setAttribute('role','status');
  function update(){
    summary.textContent=current.length?'Tags · '+current.join(', '):'Tags (optional)';
    choices.replaceChildren();
    for(const tag of availableTags(current)){
      const key=OW.tagKey(tag),selected=current.some(t=>OW.tagKey(t)===key);
      const selectable=btn('task-tag-chip',tag,()=>{
        if(!selected&&current.length>=12){msg.textContent='Use up to 12 tags per task.';return;}
        set(selected?current.filter(t=>OW.tagKey(t)!==key):[...current,tag]);
        [...choices.children].find(b=>b.dataset.key===key)?.focus();
      });
      selectable.dataset.key=key;selectable.setAttribute('aria-pressed',String(selected));choices.append(selectable);
    }
  }
  function set(next){current=OW.cleanTags(next);msg.textContent='';update();onChange(current);}
  function add(){
    const name=OW.tagName(input.value),key=OW.tagKey(name);if(!name)return;
    if(current.some(t=>OW.tagKey(t)===key)){input.value='';return;}
    if(current.length>=12){msg.textContent='Use up to 12 tags per task.';return;}
    const existing=availableTags().find(t=>OW.tagKey(t)===key);
    input.value='';set([...current,existing||name]);input.focus();
  }
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();add();}});
  entry.append(input,btn('muted-button','Add tag',add));panel.append(summary,choices,entry,msg);update();return panel;
}
let editTags=[], editBlocker='', editBlockerBatch=[];
const activeBlockerStates=['open','waiting','delegated','review'];
function setupBlockerValid(parentId,id,staged=[]){
  if(!id||id===parentId)return false;
  const byId=new Map([...jobs(),...purchases(),...staged.map(c=>({...c.patch,id:c.id}))].map(t=>[t.id,t]));
  const target=byId.get(id);
  if(!target||target.repeat||!(OW.isPurchase(target)?!target.purchaseBought:activeBlockerStates.includes(target.status)))return false;
  const seen=new Set([parentId]);
  for(let t=target;t; t=t.status==='waiting'?byId.get(t.blockedBy):null){
    if(seen.has(t.id))return false;
    seen.add(t.id);
  }
  return true;
}
function batchBlockerValid(parentId,id,staged){
  return setupBlockerValid(parentId,id,staged)&&staged.every(c=>c.patch.status!=='waiting'||setupBlockerValid(c.id,c.patch.blockedBy,staged));
}
function blockerLabel(task){
  const purchase=purchases().find(t=>t.id===task.blockedBy);
  if(purchase)return {blocker:{...purchase,status:purchase.purchaseBought?'done':'open'},caption:(purchase.purchaseBought?'Purchased: ':'Awaiting purchase: ')+purchase.title};
  const blocker=jobs().find(t=>t.id===task.blockedBy);
  if(!task.blockedBy)return {caption:'Link a blocker'};
  if(!blocker||blocker.status==='dismissed'||blocker.repeat)return {caption:'Blocker unavailable · relink'};
  return {blocker,caption:(blocker.status==='done'?'Blocker complete: ':'Waiting on: ')+blocker.title};
}
function blockerPicker(parentIds,choose,create,caption='',createPurchase=null){
  const panel=elm('div','blocker-picker'), search=elm('input'), results=elm('div','blocker-results');
  search.type='search';search.placeholder='Search tasks or purchases';search.setAttribute('aria-label','Search tasks or purchases');
  results.setAttribute('aria-label','Matching tasks');
  function draw(){
    const words=search.value.trim().toLocaleLowerCase('en-GB').split(/\s+/);
    const matches=[...jobs(),...purchases()].filter(t=>parentIds.every(id=>setupBlockerValid(id,t.id))&&words.every(w=>(t.title+' '+label(t.area)+' '+(projectFor(t)?.title||'')).toLocaleLowerCase('en-GB').includes(w))).sort(OW.compare);
    results.replaceChildren();
    for(const t of matches.slice(0,24)){
      const pick=btn('muted-button blocker-result','',()=>choose(t));
      pick.append(elm('span','',t.title),elm('small','subtle',label(t.area)+(OW.isPurchase(t)?' · Purchase'+(purchaseGroup(t)?' · '+purchaseGroup(t).title:''):(projectFor(t)?' · '+projectFor(t).title:''))));
      results.append(pick);
    }
    if(!matches.length)results.append(elm('p','subtle','No matching one-off tasks.'));
    else if(matches.length>24)results.append(elm('p','subtle','Search for more matches.'));
  }
  search.addEventListener('input',draw);search.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();});
  if(caption)panel.append(elm('p','blocker-caption',caption));
  panel.append(btn('primary blocker-new','＋ Create blocker task',create));if(createPurchase)panel.append(btn('muted-button blocker-new','＋ Create purchase',createPurchase));panel.append(search,results);draw();return panel;
}
function drawEditBlocker(){
  const panel=$('#blockerEditor');panel.hidden=form.elements.status.value!=='waiting';panel.replaceChildren();
  if(panel.hidden||!editBase)return;
  const pending=editBlockerBatch.find(c=>c.id===editBlocker);
  const linked=pending?'Waiting on: '+pending.patch.title:editBlocker?blockerLabel({blockedBy:editBlocker}).caption:'';
  function showPicker(){
    panel.replaceChildren(blockerPicker([editBase.id],t=>{
      editBlocker=t.id;editBlockerBatch=[];drawEditBlocker();queueTaskEdit();
    },()=>{
      const parent=editBase.id, rev=generation;
      startBlockerWizard({area:form.elements.area.value,project:form.elements.project.value},(id,batch)=>{
        if(editor.open&&editBase?.id===parent&&generation===rev){editBlocker=id;editBlockerBatch=batch;drawEditBlocker();queueTaskEdit();}
      });
    },linked,()=>openPurchase(null,{area:form.elements.area.value},(id,batch)=>{editBlocker=id;editBlockerBatch=batch;drawEditBlocker();queueTaskEdit();})));
  }
  if(!editBlocker){showPicker();return;}
  panel.append(elm('p','blocker-caption',linked),btn('muted-button','Change blocker',showPicker));
}

const quick=$('#quickTask'), quickBody=$('#quickBody'), quickTitle=$('#quickTitle'), quickBack=$('#quickBack'), quickProgress=$('#quickProgress');
let quickDraft=null, quickStack=[], quickStep='', quickSaving=false, quickMonth='', quickParents=[];
function startBlockerWizard(parent,onDone){
  if(!writable())return;
  if(quick.open)quickParents.push({draft:quickDraft,stack:quickStack,step:quickStep,month:quickMonth});
  quickDraft={id:crypto.randomUUID(),baseView:parent.area,baseProject:parent.project,title:'',notes:'',due:'',area:parent.area,project:parent.project,urgency:3,status:'open',assignee:'',tags:[],plan:'',freq:'',days:[],repeatStart:OW.dateKey(),onBlockerDone:onDone};
  quickStack=[];quickStep='details';quickMonth='';drawQuick(false);
  if(!quick.open)quick.showModal();
  $('#quickTaskName').focus();
}
function restoreQuickParent(){
  const p=quickParents.pop();
  if(!p){quick.close();quickDraft=null;return;}
  quickDraft=p.draft;quickStack=p.stack;quickStep=p.step;quickMonth=p.month;drawQuick();
}
function cancelQuick(){
  if(quickSaving)return;
  if(quickParents.length)restoreQuickParent();else quick.close();
}

function openQuickTask(suggestion=null){
  if(!writable()||quick.open)return;
  const {view,id}=route();
  quickDraft={id:crypto.randomUUID(),baseView:view,baseProject:id===UNASSIGNED_PROJECTS.get(view)?.id?'':id,title:'',notes:'',due:'',area:'',project:'',urgency:3,status:'open',assignee:'',tags:[],plan:'',freq:'',days:[],repeatStart:OW.dateKey()};
  if(suggestion){
    const current=jobs().find(t=>t.id===suggestion.id&&t.status==='suggested');
    if(!current)return;
    Object.assign(quickDraft,{id:current.id,suggestion:true,generation,updated:current.updated,title:current.title,notes:current.notes,due:current.due,area:current.area,
      project:projectList(current.area).some(p=>p.id===current.project)?current.project:'',urgency:OW.urgency(current),tags:OW.cleanTags(current.tags)});
  }
  quickParents=[];quickStack=[];quickMonth='';quickStep='details';drawQuick(false);quick.showModal();$('#quickTaskName').focus();
}
function quickNext(step){
  quickStack.push(quickStep);quickStep=step;quickMonth='';
  drawQuick();
}
function quickChoices(choices,handler,grid=''){
  const list=elm('div','quick-choices '+grid);
  for(const [value,text,selected,tone] of choices){
    const button=btn('muted-button quick-choice'+(tone?' '+tone:''),text,()=>{if(!quickSaving)handler(value);});
    if(selected)button.classList.add('quick-selected');
    list.append(button);
  }
  quickBody.append(list);
}
function quickHelp(text){quickBody.append(elm('p','subtle',text));}
function quickDate(value,select,{min='',caption='Pick a day'}={}){
  let current=quickMonth||((OW.validDate(value)?value:OW.dateKey()).slice(0,7)+'-01');
  const month=root=>new Date(root+'T12:00:00Z'), d=month(current);
  const m=d.getUTCMonth();
  const move=delta=>{const a=month(current);a.setUTCMonth(m+delta);quickMonth=a.toISOString().slice(0,10);drawQuick(false);$('#quickMonth').focus();};
  const head=elm('div','quick-month'), monthTitle=elm('strong','',FMT({month:'long',year:'numeric'}).format(d));
  monthTitle.id='quickMonth';monthTitle.tabIndex=-1;
  const prev=btn('quiet','‹',()=>move(-1)),next=btn('quiet','›',()=>move(1));
  prev.setAttribute('aria-label','Previous month');next.setAttribute('aria-label','Next month');
  if(min)prev.disabled=current.slice(0,7)<=min.slice(0,7);
  head.append(prev,monthTitle,next);quickBody.append(head);
  const dateGrid=elm('div','quick-calendar');dateGrid.setAttribute('aria-label',caption);
  for(const short of ['M','T','W','T','F','S','S'])dateGrid.append(elm('span','quick-day-label',short));
  for(let i=0;i<(d.getUTCDay()+6)%7;i++)dateGrid.append(elm('span'));
  const last=month(current);last.setUTCMonth(m+1,0);
  for(let i=1;i<=last.getUTCDate();i++){
    const key=current.slice(0,8)+String(i).padStart(2,'0');
    const b=btn('muted-button quick-day',String(i),()=>{if(!quickSaving)select(key);});
    b.setAttribute('aria-label',FMT({weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(dateAt(key)));
    b.disabled=!!min&&key<min;
    if(key===value)b.classList.add('quick-selected');
    if(key===OW.dateKey())b.setAttribute('aria-current','date');
    dateGrid.append(b);
  }
  quickBody.append(dateGrid);
}
function quickStatus(state){
  quickDraft.status=state;
  if(state==='waiting')quickNext('blocker');
  else if(state==='delegated')quickNext('person');
  else if(state==='done')quickNext('finishDone');
  else quickNext(quickDraft.onBlockerDone?'today':'repeat');
}
async function finishQuick(){
  const d=quickDraft;if(!d||quickSaving)return;
  const repeat=d.freq&&OW.repeatRule({weeks:Number(d.freq),frequency:d.freq,days:d.days,start:d.repeatStart});
  if(d.freq&&!repeat){$('#quickError').textContent='Choose a repeat day.';return;}
  const current=d.suggestion&&jobs().find(t=>t.id===d.id&&t.status==='suggested');
  if(d.suggestion&&(!current||d.generation!==generation||d.updated!==current.updated)){$('#quickError').textContent='This suggestion changed. Close and reopen it to continue.';return;}
  if(d.status==='delegated'&&!OW.validDate(d.checkIn)&&!OW.validDate(d.due)){
    quickNext('checkIn');return;
  }
  const source=current&&sourceFrom(current.notes||'');
  let notes=d.notes;
  if(source&&sourceFrom(notes)?.url!==source.url){
    const citation='Source: '+source.url;
    notes=notes.slice(0,Math.max(0,1398-citation.length)).trimEnd()+'\n\n'+citation;
  }
  const patch=OW.clean({title:d.title,notes,due:d.due,area:d.area,project:d.project,urgency:d.urgency,status:d.status,tags:d.tags,assignee:d.status==='delegated'?d.assignee:'',...(d.status==='delegated'?{checkIn:d.checkIn||'',checkedThrough:''}:{}),plan:repeat?'':d.plan,...(repeat?{repeat}:current?.repeat?{repeat:null}:{}),...(d.status==='done'?{doneOn:OW.dateKey(),doneFrom:'open'}:{})});
  if(d.project&&!projectList(d.area).some(p=>p.id===d.project)){d.project='';quickNext('project');$('#quickError').textContent='That project is no longer available.';return;}
  const batch=d.status==='waiting'?[...(d.blockerBatch||[])]:[];
  if(d.status==='waiting'){
    if(!batchBlockerValid(d.id,d.blockedBy,batch)){
      quickNext('blocker');$('#quickError').textContent='Choose an unfinished one-off blocker task.';return;
    }
    patch.blockedBy=d.blockedBy;
  }
  batch.push({id:d.id,patch});
  if(d.onBlockerDone){
    const done=d.onBlockerDone;restoreQuickParent();done(d.id,batch);return;
  }
  quickSaving=true;
  const error=$('#quickError');
  try{
    const ok=await save(batch,msg=>error.textContent=msg,d.suggestion?'Task kept.':'Task added.');
    if(ok){if(d.suggestion){selected.delete(d.id);updateSubmission();}quick.close();quickDraft=null;if(mode==='live')void refresh(false);}
  }catch{error.textContent='Couldn’t save the task. Try again.';}
  finally{quickSaving=false;}
}
function drawQuick(focus=true){
  const d=quickDraft,s=quickStep;quickBody.replaceChildren();$('#quickError').textContent='';
  const names={details:d.onBlockerDone?'Create blocker task':d.suggestion?'Keep task':'Add task',profile:'Profile',project:'Project',urgency:'Urgency',status:'Status',blocker:'What’s blocking it?',person:'Delegated to',checkIn:'Set a check-in date?',checkInDate:'Check-in date',repeat:'Repeat?',frequency:'How often?',repeatDays:'Which days?',repeatStart:'First date',today:'Add to today’s to-do list?',plan:'Plan for a specific day?',planDate:'Pick a day',finishDone:'Add as completed?'};
  quickTitle.textContent=names[s];quickProgress.textContent=s==='details'?'':d.title;
  quickBack.hidden=s==='details';
  if(s==='details'){
    const f=elm('form','quick-details');
    const field=(labelText,tag,name,value,type)=>{const l=elm('label','',labelText),el=elm(tag);el.name=name;el.value=value;if(type){el.type=type;el.value=value;}l.append(el);f.append(l);return el;};
    const title=field('Task title','input','title',d.title,'text');title.id='quickTaskName';title.required=true;title.maxLength=180;title.enterKeyHint='next';
    const notes=field('Notes (optional)','textarea','notes',d.notes);notes.maxLength=1400;notes.rows=3;
    const due=field('Deadline (optional)','input','due',d.due,'date');
    f.append(tagFields(d.tags,tags=>{d.tags=tags;},{open:!!d.tags.length}));
    const next=elm('button','primary quick-continue','Continue');next.type='submit';f.append(next);
    if(!d.onBlockerDone)f.append(btn('muted-button','Save as purchase',()=>{
      if(!title.value.trim()){title.focus();$('#quickError').textContent='Give the purchase a name.';return;}
      const source=d.suggestion&&jobs().find(t=>t.id===d.id);
      const seed={id:d.id,title:title.value.trim(),notes:notes.value,area:d.area||(OW.AREAS.includes(d.baseView)?d.baseView:'work'),project:d.project||'',urgency:d.urgency,tags:d.tags};
      if(source&&sourceFrom(source.notes||'')&&!sourceFrom(seed.notes||''))seed.notes=(seed.notes+'\n\nSource: '+sourceFrom(source.notes).url).slice(0,1400);
      quick.close();openPurchase(null,seed);
    }));
    f.addEventListener('submit',e=>{e.preventDefault();d.title=title.value.trim();if(!d.title){title.focus();$('#quickError').textContent='Give the task a title.';return;}d.notes=notes.value;d.due=due.value;document.activeElement?.blur();quickNext('profile');});
    quickBody.append(f);
  }else if(s==='profile'){
    quickChoices(OW.AREAS.map(a=>[a,label(a),d.area===a||(!d.area&&d.baseView===a),'quick-profile-'+a]),a=>{if(d.area!==a)d.project=d.baseView===a?d.baseProject:'';d.area=a;quickNext('project');});
  }else if(s==='project'){
    quickChoices([...projectList(d.area).map(p=>[p.id,p.title,d.project===p.id]),['','No project',false]],v=>{d.project=v;quickNext('urgency');});
  }else if(s==='urgency'){
    quickChoices([1,2,3,4,5].map(n=>[n,String(n),d.urgency===n,'tag '+urgencyTone(n)]),v=>{d.urgency=v;quickNext('status');},'quick-five');
  }else if(s==='status'){
    quickChoices([['open','To do'],['waiting','Blocked'],['delegated','Delegated'],['review','To check'],...(!d.suggestion?[['suggested','Suggestion']]:[]),['done','Completed']].filter(([v])=>!d.onBlockerDone||!['suggested','done'].includes(v)).map(([v,t])=>[v,t,d.status===v]),quickStatus);
  }else if(s==='blocker'){
    const linked=d.blockedBy&&(d.blockerBatch?.find(c=>c.id===d.blockedBy)?.patch.title||[...jobs(),...purchases()].find(t=>t.id===d.blockedBy)?.title);
    const next=()=>quickNext(d.onBlockerDone?'today':'repeat');
    if(linked)quickBody.append(btn('muted-button','Keep blocker: '+linked,next));
    const choose=(id,batch)=>{d.blockedBy=id;d.blockerBatch=batch;next();};
    quickBody.append(blockerPicker([d.id,...quickParents.map(p=>p.draft.id),...(editor.open&&editBase?[editBase.id]:[])],t=>choose(t.id,[]),()=>startBlockerWizard(d,choose),'',()=>openPurchase(null,{area:d.area},choose)));
  }else if(s==='person'){
    if(!peopleNames.length)quickHelp('No names saved. You can add names in Settings → Delegation names, or assign someone later.');
    quickChoices([...peopleNames.map(n=>[n,n,d.assignee===n]),['','Assign later',false]],n=>{d.assignee=n;quickNext('checkIn');});
  }else if(s==='checkIn'){
    quickHelp(d.due?'Separate from the deadline. Either date can prompt you to check progress.':'Give it a check-in date so it doesn’t get missed.');
    quickChoices([[true,d.checkIn?'Change check-in date':'Choose check-in date'],...(d.due?[[false,'Use deadline only']]:[]),...(d.checkIn?[['keep','Keep '+detailDate.format(dateAt(d.checkIn))]]:[])],v=>{
      if(v===true){quickNext('checkInDate');return;}
      if(v===false)d.checkIn='';
      quickNext(d.onBlockerDone?'today':'repeat');
    });
  }else if(s==='checkInDate'){
    quickDate(d.checkIn,key=>{d.checkIn=key;quickNext(d.onBlockerDone?'today':'repeat');},{min:OW.dateKey(),caption:'Check-in date'});
  }else if(s==='repeat'){
    quickChoices([[true,'Yes'],[false,'No']],yes=>{if(!yes){d.freq='';d.plan='';}quickNext(yes?'frequency':'today');});
  }else if(s==='frequency'){
    quickChoices([['daily','Daily'],['1','Weekly'],['2','Every other week'],['monthly','Monthly'],['annual','Annually']].map(([v,t])=>[v,t,d.freq===v]),v=>{d.freq=v;d.plan='';quickNext(v==='1'||v==='2'?'repeatDays':'repeatStart');});
  }else if(s==='repeatDays'){
    const group=elm('div','quick-week');
    for(const i of [1,2,3,4,5,6,0]){
      const toggle=btn('muted-button quick-choice',DAYS[i].slice(0,3),()=>{d.days=d.days.includes(i)?d.days.filter(n=>n!==i):[...d.days,i];toggle.setAttribute('aria-pressed',String(d.days.includes(i)));continueButton.disabled=!d.days.length;});
      toggle.setAttribute('aria-label',DAYS[i]);toggle.setAttribute('aria-pressed',String(d.days.includes(i)));group.append(toggle);
    }
    const continueButton=btn('primary quick-continue','Continue',()=>quickNext('repeatStart'));continueButton.disabled=!d.days.length;
    quickBody.append(group,continueButton);
  }else if(s==='repeatStart'){
    quickHelp(d.freq==='1'||d.freq==='2'?'Choose the date to start the schedule. It will run on the weekdays you picked.':d.freq==='monthly'?'Repeats on this day each month, or the last day if the month is shorter.':d.freq==='annual'?'Repeats on this date each year. 29 February becomes 28 February in other years.':'Choose the first day. It repeats every day from then on.');
    quickDate(d.repeatStart,key=>{d.repeatStart=key;d.plan='';void finishQuick();},{min:OW.dateKey(),caption:'First repeat date'});
  }else if(s==='today'){
    quickChoices([[true,d.suggestion?'Yes · Keep task':'Yes · Add task'],[false,'No']],yes=>{if(yes){d.plan=OW.dateKey();void finishQuick();}else quickNext('plan');});
  }else if(s==='plan'){
    quickChoices([[true,'Yes · Pick a day'],[false,d.suggestion?'No · Keep task':'No · Add task']],yes=>{if(yes)quickNext('planDate');else{d.plan='';void finishQuick();}});
  }else if(s==='planDate'){
    quickDate(d.plan,key=>{d.plan=key;void finishQuick();},{min:OW.dateKey(),caption:'Planned day'});
  }else if(s==='finishDone'){
    quickChoices([[true,'Add task']],()=>{d.plan='';d.freq='';void finishQuick();});
  }
  if(focus)quickTitle.focus();
}
quickBack.addEventListener('click',()=>{if(quickStack.length&&!quickSaving){quickStep=quickStack.pop();quickMonth='';drawQuick();}});
$('#quickClose').addEventListener('click',cancelQuick);
quick.addEventListener('cancel',e=>{e.preventDefault();cancelQuick();});
quick.addEventListener('close',()=>{if(!quick.open){quickDraft=null;quickParents=[];}});

function openTask(task=null){
  if(!task){openQuickTask();return;}
  if(!writable())return;
  if(OW.isPurchase(task)){openPurchase(task);return;}
  const {view,id}=route();
  $('#moveToPurchases').hidden=!!task.repeat||!['open','review','suggested'].includes(task.status);
  clearTimeout(editTimer);editBase=task;form.reset();editTags=OW.cleanTags(task.tags);editBlocker=task.blockedBy||'';editBlockerBatch=[];
  $('#editTaskTags').replaceChildren(tagFields(editTags,tags=>{editTags=tags;queueTaskEdit();},{open:!!editTags.length}));
  $('#taskSubmit').textContent=task?'Done':'Add task';$('#taskHint').textContent=task?'Changes save automatically.':'';$('.editor-close-text',form).textContent=task?'Close':'Cancel';$('#formError').textContent='';$('#formHeadline').textContent=task?'Edit task':'Add task';
  const info={area:OW.AREAS.includes(view)?view:'work',project:id,urgency:3,status:'open',plan:'',...task};
  if(task)info.urgency=OW.urgency(task);
  for(const k of ['title','area','urgency','status','plan','due','notes','checkIn'])if(info[k]!=null)form.elements[k].value=info[k];
  form.elements.frequency.value=info.repeat?(info.repeat.frequency||String(info.repeat.weeks)):'';
  form.elements.repeatStart.value=info.repeat?.start||OW.dateKey();
  for(const cb of form.querySelectorAll('[name=repeatDay]'))cb.checked=!!info.repeat?.days?.includes(Number(cb.value));
  ownerOptions(info.assignee||'',info.assignee||'');showRepeatFields();showStatusFields();
  form.elements.addToday.checked=info.plan===OW.dateKey();
  if(form.elements.addToday.checked)form.elements.plan.value='';
  form.elements.plan.disabled=form.elements.addToday.checked;
  optionsFor(info.area,info.project);if(task)editBase={...task,urgency:info.urgency};editor.showModal();form.elements.title.focus();
}
async function saveTask(close=false){
  if(!editor.open)return false;
  const desired=Object.fromEntries(new FormData(form));desired.urgency=Number(desired.urgency);desired.tags=editTags;
  desired.plan=desired.addToday?OW.dateKey():(desired.plan||'');
  if(!desired.title.trim()){$('#formError').textContent='Give the task a name.';return false;}
  $('#formError').textContent='';
  const base=editBase;
  if(desired.status==='delegated'&&!desired.assignee&&base?.status!=='delegated'){$('#formError').textContent='Choose who this is delegated to.';return false;}
  if(desired.status==='delegated'&&!OW.validDate(desired.due)&&!OW.validDate(desired.checkIn)&&(base?.status!=='delegated'||base.due||base.checkIn)){
    $('#formError').textContent='Set a deadline or a check-in date.';return false;
  }
  if(desired.status!=='delegated'){delete desired.assignee;delete desired.checkIn;}
  else if(desired.checkIn!==(base?.checkIn||'')||desired.due!==(base?.due||'')||base?.status!=='delegated')desired.checkedThrough='';
  if(desired.status==='delegated'&&!desired.assignee&&base?.status==='delegated')delete desired.assignee;
  if(desired.frequency){
    const rule=OW.repeatRule({weeks:Number(desired.frequency),frequency:desired.frequency,days:new FormData(form).getAll('repeatDay').map(Number),start:desired.repeatStart});
    if(!rule){$('#formError').textContent='Choose at least one repeat day and a start date.';return false;}
    desired.repeat=rule;desired.plan='';
    if(desired.status==='done')desired.status='open';
  }else if(base?.repeat)desired.repeat=null;
  const id=base?.id||crypto.randomUUID();
  const staged=desired.status==='waiting'?editBlockerBatch:[];
  if(desired.status==='waiting'&&(base?.status!=='waiting'||editBlocker!==(base?.blockedBy||''))){
    if(!batchBlockerValid(id,editBlocker,staged)){$('#formError').textContent='Create or link a blocker before saving as Blocked.';return false;}
    desired.blockedBy=editBlocker;
  }
  const delta=OW.patchFor(base,desired);
  if(Object.keys(delta).length){
    if(desired.status==='done'&&base?.status!=='done'){delta.doneOn=OW.dateKey();delta.doneFrom=base?.status||'open';}
    if(!await save([...staged,{id,patch:delta}],msg=>$('#formError').textContent=msg))return false;
    editBlockerBatch=[];
    editBase={...base,...OW.clean(desired),id};
    if(mode==='live')void refresh(false);
  }
  if(close){clearTimeout(editTimer);editor.close();}
  return true;
}
form.addEventListener('submit',e=>{e.preventDefault();clearTimeout(editTimer);void saveTask(true);});
function queueTaskEdit(){
  if(!editBase)return;
  clearTimeout(editTimer);
  editTimer=setTimeout(()=>{void saveTask();},550);
}
form.addEventListener('input',queueTaskEdit);
form.addEventListener('change',queueTaskEdit);
$('#moveToPurchases').addEventListener('click',async()=>{
  if(!editBase||editBase.repeat||!['open','review','suggested'].includes(editBase.status))return;
  clearTimeout(editTimer);if(!await saveTask(true))return;
  const task=tasks.find(t=>t.id===editBase.id);
  if(task)openPurchase(task);
});
function openProject(area,project=null){
  if(!writable())return;
  projectArea=area;projectEditId=project?.id||'';projectForm.reset();
  $('#projectError').textContent='';$('#projectHeading').textContent=project?'Edit project':'New project';
  $('#projectSave').textContent=project?'Save project':'Create project';
  $('#deleteProject').hidden=!project;$('#projectDeleteConfirm').hidden=true;
  if(project){projectForm.elements.title.value=project.title;projectForm.elements.urgency.value=OW.urgency(project);}
  projectEditor.showModal();projectForm.elements.title.focus();
}
projectForm.addEventListener('submit',async e=>{
  e.preventDefault();
  const title=projectForm.elements.title.value.trim(),area=projectArea,urgency=Number(projectForm.elements.urgency.value),editing=!!projectEditId;
  if(!title){$('#projectError').textContent='Give the project a name.';return;}
  if(projectsFor(area).some(p=>p.id!==projectEditId&&p.title.toLowerCase()===title.toLowerCase())){$('#projectError').textContent='This section already has that project.';return;}
  const id=projectEditId||crypto.randomUUID(), patch=editing?{title,urgency}:{kind:'project',area,title,urgency};
  if(await save([{id,patch}],msg=>$('#projectError').textContent=msg,editing?'Project saved.':'Project created.')){
    projectEditor.close();go(area,id);if(mode==='live')void refresh(false);
  }
});
$('#deleteProject').addEventListener('click',()=>{
  if(!projectEditId)return;
  const n=jobs().filter(t=>t.project===projectEditId&&t.area===projectArea&&!['done','dismissed'].includes(t.status)).length;
  $('#projectDeleteText').textContent=(n?(n===1?'1 unfinished task stays ':n+' unfinished tasks stay ')+'in '+label(projectArea)+'. ':'')+'Completed tasks stay in Archive. You can restore the project there.';
  $('#projectDeleteConfirm').hidden=false;$('#cancelProjectDelete').focus();
});
$('#cancelProjectDelete').addEventListener('click',()=>{$('#projectDeleteConfirm').hidden=true;$('#deleteProject').focus();});
$('#confirmProjectDelete').addEventListener('click',async()=>{
  const project=projectsFor(projectArea).find(p=>p.id===projectEditId);if(!project)return;
  if(await save([{id:project.id,patch:{status:'dismissed'}}],msg=>$('#projectError').textContent=msg,'Project removed.')){
    projectEditor.close();go(project.area);
    if(mode==='live')void refresh(false);
  }
});
function clearUndo(){
  clearTimeout(undoTimer);const box=$('#undoBar');box.hidden=true;$('#undoAction').onclick=null;
}
function offerUndo(text,action){
  clearUndo();
  const box=$('#undoBar');$('#undoText').textContent=text;box.hidden=false;
  $('#undoAction').onclick=async()=>{const ok=await action();if(ok)clearUndo();};
  undoTimer=setTimeout(clearUndo,12000);
}
$('#undoClose').addEventListener('click',clearUndo);
async function change(t,patch,message){
  if(!writable())return false;
  const ok=await save([{id:t.id,patch}],undefined,message);
  if(ok&&mode==='live')void refresh(false);
  return ok;
}
async function toggle(t){
  if(t.occurrence){await change(t,{repeatDone:{[t.occurrence]:false}},'Occurrence reopened.');return;}
  if(t.repeat&&t.status!=='done'){
    const day=OW.dateKey();if(!OW.isRepeatOccurrence(t,day))return;
    const reset=t.status==='open'?{}:{status:'open'};
    if(await change(t,{...reset,repeatDone:{[day]:true}},'Completed for today.')){
      offerUndo('Occurrence completed.',()=>change(t,{...('status' in reset?{status:t.status}:{}),repeatDone:{[day]:false}},'Completion undone.'));
    }
    return;
  }
  if(t.status==='done'){
    await change(t,{status:t.doneFrom||'open',doneOn:'',doneFrom:''},'Reopened.');return;
  }
  if(await change(t,{status:'done',doneOn:OW.dateKey(),doneFrom:t.status},'Completed.')){
    selected.delete(t.id);pickedToday.delete(t.id);updateSubmission();updatePlanBar(route().view);
    offerUndo('Task completed.',()=>{
      const current=tasks.find(x=>x.id===t.id);
      return current?.status==='done'?change(current,{status:t.status,doneOn:'',doneFrom:''},'Completion undone.'):true;
    });
  }
}
async function submitSuggestions(){
  if(!writable())return;
  const chosen=jobs().filter(t=>t.status==='suggested'&&selected.has(t.id));
  if(!chosen.length)return;
  const today=OW.dateKey();
  if(await save(chosen.map(t=>({id:t.id,patch:{status:'open',plan:today}})),undefined,chosen.length===1?'1 task added to Today.':chosen.length+' tasks added to Today.')){
    for(const t of chosen)selected.delete(t.id);
    render();if(mode==='live')void refresh(false);
  }
}
const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
for(const i of [1,2,3,4,5,6,0]){
  const l=elm('label','repeat-day'), c=elm('input','');c.type='checkbox';c.name='repeatDay';c.value=String(i);
  c.setAttribute('aria-label',DAYS[i]);l.append(c,elm('span','',DAYS[i].slice(0,3)));$('#repeatDays').append(l);
}
function renderPeople(){
  const box=$('#peopleList');box.replaceChildren();
  for(const name of peopleNames){
    const row=elm('div','people-row'), remove=btn('quiet','Remove',()=>savePeople(peopleNames.filter(n=>n!==name)));
    remove.setAttribute('aria-label','Remove '+name);
    row.append(elm('span','',name),remove);box.append(row);
  }
  if(!peopleNames.length)box.append(elm('p','subtle','No names yet.'));
}
function savePeople(names){
  if(!writable())return false;
  const ok=save([{id:OW.PEOPLE_ID,patch:{names}}],m=>$('#peopleError').textContent=m,'Delegation names saved.');
  if(ok&&mode==='live')void refresh(false);
  return ok;
}
function openPeople(){
  if(!writable())return;
  peopleForm.reset();$('#peopleError').textContent='';renderPeople();peopleEditor.showModal();
}
peopleForm.addEventListener('submit',e=>{
  e.preventDefault();const name=OW.cleanPerson(peopleForm.elements.newPerson.value), er=$('#peopleError');er.textContent='';
  if(!name){er.textContent='Enter a name.';return;}
  if(peopleNames.some(n=>n.toLowerCase()===name.toLowerCase())){er.textContent='That name is already on the list.';return;}
  if(peopleNames.length>=40){er.textContent='Remove a name before adding another.';return;}
  if(savePeople([...peopleNames,name]))peopleForm.reset();
});
$('#editTaskNames').addEventListener('click',openPeople);
let draftDays=new Map(), blockDay=0;
function minuteText(n){return String(Math.floor(n/60)%24).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
function minuteValue(s){return /^([01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):NaN;}
function editBlockDay(day){
  blockDay=day;
  blockForm.elements.weekday.value=String(day);
  const entries=$('#blockEntries');entries.replaceChildren();
  const draft=draftDays.get(day)||week[day].map(b=>({area:b.focus||b.area,start:minuteText(b.start),end:minuteText(b.end)}));
  function remember(){draftDays.set(day,draft);}
  if(!draft.length)entries.append(elm('p','subtle','No blocks for '+DAYS[day]+'.'));
  draft.forEach((block,i)=>{
    const row=elm('div','block-input-row');
    function field(name,tag,prop){
      const l=elm('label','',name),input=elm(tag,'');
      input.setAttribute('aria-label',name+' for block '+(i+1));
      if(tag==='input')input.type='time';
      else for(const a of ['work','wfh','home','personal']){const o=elm('option','',label(a));o.value=a;input.append(o);}
      input.value=block[prop];input.addEventListener('input',()=>{block[prop]=input.value;remember();$('#blockError').textContent='';});
      l.append(input);row.append(l);
    }
    field('Area','select','area');field('Start','input','start');field('End','input','end');
    const del=btn('quiet remove-block','×',()=>{draft.splice(i,1);remember();editBlockDay(day);});
    del.setAttribute('aria-label','Remove block '+(i+1));row.append(del);entries.append(row);
  });
  const add=$('#addBlock');add.disabled=draft.length>=24;
  add.onclick=()=>{
    const end=draft.length?draft.at(-1).end:'';
    draft.push({area:'home',start:end,end:''});remember();editBlockDay(day);
    $('#blockEntries .block-input-row:last-child input')?.focus();
  };
}
function openBlocks(day){
  if(!writable())return;
  draftDays=new Map();$('#blockError').textContent='';editBlockDay(OW.dayIndex(day));blocksDialog.showModal();
}
for(const index of [1,2,3,4,5,6,0]){
  const o=elm('option','',DAYS[index]);o.value=String(index);blockForm.elements.weekday.append(o);
}
blockForm.elements.weekday.addEventListener('change',()=>{const day=Number(blockForm.elements.weekday.value);$('#blockError').textContent='';editBlockDay(day);});
blockForm.addEventListener('submit',async e=>{
  e.preventDefault();
  const changes=[];
  for(const [day,draft] of draftDays){
    const blocks=OW.cleanBlocks(draft.map(b=>({area:b.area==='wfh'?'work':b.area,...(b.area==='wfh'?{focus:'wfh'}:{}),start:minuteValue(b.start),end:b.end==='00:00'?1440:minuteValue(b.end)})));
    if(!blocks){editBlockDay(day);$('#blockError').textContent=DAYS[day]+': enter a start and end for every block, with no overlaps.';return;}
    if(JSON.stringify(blocks)!==JSON.stringify(week[day]))changes.push({id:OW.BLOCK_ID+day,patch:{blocks}});
  }
  if(!changes.length||await save(changes,msg=>$('#blockError').textContent=msg,'Time blocks saved.')){
    blocksDialog.close();if(mode==='live')void refresh(false);
  }
});
function blockRail(day,track){
  const blocks=week[OW.dayIndex(day)]||[];
  if(!blocks.length)return null;
  const active=day===OW.dateKey()?OW.activeArea(blocks,new Date()):'';
  const rail=elm('div','focus-rail'), details=elm('details','focus-details'), entries=elm('ul','focus-entries');
  rail.setAttribute('aria-hidden','true');
  for(const b of blocks){
    const span=elm('span','focus-segment '+(b.focus||b.area));
    span.style.setProperty('--block-left',b.start/1440*100+'%');span.style.setProperty('--block-width',(b.end-b.start)/1440*100+'%');
    const description=label(b.focus||b.area)+' · '+minuteText(b.start)+' to '+(b.end===1440?'midnight':minuteText(b.end));
    rail.append(span);entries.append(elm('li','',description));
  }
  track.prepend(rail);
  details.append(elm('summary','',active?'Now · '+label(active):'Time blocks'),entries);return details;
}
function updateDayView(){
  if(document.hidden)return;
  const now=new Date(), day=OW.dateKey(now), focus=OW.activeArea(week[OW.dayIndex(day)],now);
  if(renderedDay!==day){
    if(mode==='demo')events=get(SAMPLES,false)?demoEvents():[];
    if(renderedDay)timelineOffset=0;
    render();
  }else if(route().view==='today'&&focus!==renderedFocus)render();
  else updateClock();
}
let renderedDay='';
function updateClock(){
  const grid=$('.time-grid'), time=$('#currentTime');if(!grid||!time)return;
  const now=new Date();time.textContent=clock.format(now);
  grid.style.setProperty('--now',Math.min(100,OW.minuteOfDay(now)/1439*100)+'%');
}
function eventsOnDay(today){
  const midnight=+OW.startOfDay(dateAt(today));
  return OWCalendar.merge(events,ownCalendarEvents).filter(e=>e.allDay?e.start<=today&&(!e.end?e.start===today:e.end>today):
    OW.dateKey(new Date(e.start))<=today&&OW.dateKey(new Date(e.end||e.start))>=today&&
    (!e.end||+new Date(e.end)>midnight)).sort((a,b)=>Number(b.allDay)-Number(a.allDay)||new Date(a.start)-new Date(b.start));
}
function dayTimeline(today,isTomorrow=false){
  const p=elm('section','timeline'),head=elm('div','timeline-head'),left=elm('div',''),right=elm('div','now');
  left.append(elm('div','eyebrow',longDate.format(dateAt(today))),elm('h1','',isTomorrow?'Tomorrow':'Today'));
  const switchDay=btn('quiet timeline-switch',isTomorrow?'← Today':'Tomorrow →',()=>{timelineOffset=Number(!isTomorrow);render();$('.timeline-switch')?.focus();});
  if(!isTomorrow){const time=elm('strong','','');time.id='currentTime';right.append(time,elm('span','micro','UK time'));}right.append(switchDay);
  head.append(left,right);p.append(head);
  const allday=elm('div','allday'),grid=elm('div','time-grid'),tick=elm('div','ticks'),rules=elm('div','grid-ticks'),track=elm('div','track');
  const tooltip=elm('div','event-card');tooltip.id='eventInfo';tooltip.hidden=true;
  let pin=null, shown=null;const markers=[];
  function show(button,event){
    shown=button;
    markers.forEach(x=>x.setAttribute('aria-expanded',String(x===button)));
    const time=event.allDay?'All day':clock.format(new Date(event.start))+(event.end?' to '+clock.format(new Date(event.end)):'');
    tooltip.replaceChildren(elm('strong','',event.title),elm('small','',time+' · '+label(event.area)));
    tooltip.hidden=false;
    const bounds=p.getBoundingClientRect(),b=button.getBoundingClientRect(),w=tooltip.offsetWidth;
    tooltip.style.setProperty('--ex',Math.max(8,Math.min(bounds.width-w-8,b.left-bounds.left+b.width/2-w/2))+'px');
    tooltip.style.setProperty('--ey',(b.bottom-bounds.top+6)+'px');
  }
  function close(){shown=null;tooltip.hidden=true;markers.forEach(x=>x.setAttribute('aria-expanded','false'));}
  function wire(b,e){
    markers.push(b);b.setAttribute('aria-label',e.title+', '+(e.allDay?'all day':clock.format(new Date(e.start))));
    b.setAttribute('aria-controls',tooltip.id);b.setAttribute('aria-expanded','false');
    b.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch'&&!pin)show(b,e);});
    b.addEventListener('pointerleave',()=>{if(!pin&&shown===b&&document.activeElement!==b)close();});
    b.addEventListener('focus',()=>{if(!pin)show(b,e);});
    b.addEventListener('blur',()=>{if(!pin&&shown===b)close();});
    b.addEventListener('click',()=>{if(pin===b){pin=null;close();}else{pin=b;show(b,e);}});
    b.addEventListener('keydown',event=>{if(event.key==='Escape'){pin=null;close();event.stopPropagation();}});
  }
  p.addEventListener('click',e=>{if(!markers.some(b=>b.contains(e.target))){pin=null;close();}});
  const current=eventsOnDay(today);
  const times=current.filter(e=>!e.allDay).map(e=>{
    const st=new Date(e.start),en=e.end?new Date(e.end):null;
    const start=OW.dateKey(st)<today?0:OW.minuteOfDay(st),stop=en?(OW.dateKey(en)>today?1439:OW.minuteOfDay(en)):start+22;
    return {e,start,stop:Math.max(start,stop)};
  }).sort((a,b)=>a.start-b.start||a.stop-b.stop);
  for(const e of current.filter(e=>e.allDay)){
    const b=elm('button','pill '+e.area,'All day');b.type='button';wire(b,e);allday.append(b);
  }
  const laneEnds=[];
  for(const {e,start,stop} of times){
    const edge=Math.min(start,1413), end=Math.min(1439,Math.max(stop,edge+30));
    let lane=laneEnds.findIndex(x=>x+15<=edge);if(lane<0)lane=laneEnds.length;
    laneEnds[lane]=end;
    const b=elm('button','event-marker '+e.area+(end-edge<85?' short':''));b.type='button';
    b.style.setProperty('--start',(edge/1439*100)+'%');
    b.style.setProperty('--length',((end-edge)/1439*100)+'%');
    b.style.setProperty('--lane',lane);
    wire(b,e);grid.append(b);
  }
  for(const [i,t] of ['00:00','04:00','08:00','12:00','16:00','20:00','23:59'].entries()){
    tick.append(elm('span',[1,2,4,5].includes(i)?'minor':'',t));rules.append(elm('i',''));
  }
  grid.style.setProperty('--lanes',Math.max(1,laneEnds.length));
  grid.append(rules,track);if(!isTomorrow){track.append(elm('span','time-fill'));grid.append(elm('div','cursor'));}grid.append(tick);const timesHelp=blockRail(today,track);p.append(allday,grid,tooltip);if(timesHelp)p.append(timesHelp);
  return p;
}
function taskMetric(title,value,tone){
  const card=elm('div','task-metric task-metric--'+tone);
  card.append(elm('p','task-metric-label',title),elm('strong','task-metric-value',String(value)));
  return card;
}
function sections(counts){
  const n=elm('nav','section-buttons');n.setAttribute('aria-label','Open a section');
  const icons={home:'⌂',personal:'✦'};
  for(const area of OW.AREAS){
    const b=btn('section-button '+area,'',()=>go(area)),icon=elm('span','section-icon',icons[area]);
    icon.setAttribute('aria-hidden','true');
    if(area==='work'){
      const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),shape=document.createElementNS(ns,'path');
      svg.setAttribute('viewBox','0 0 24 24');shape.setAttribute('d','M3 7h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm5 0V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M2 12l10 3 10-3m-10 1v3');svg.append(shape);icon.append(svg);
    }
    const count=counts[area],desc=count+' '+(count===1?'job':'jobs');
    const words=elm('span','section-label');words.append(elm('span','',label(area)),elm('small','section-count',desc));
    b.setAttribute('aria-label',label(area)+', '+desc);
    const arrow=elm('span','arrow','›');arrow.setAttribute('aria-hidden','true');
    b.append(icon,words,arrow);n.append(b);
  }
  return n;
}
const urgencyNames={1:'Whenever',2:'Low',3:'Normal',4:'High',5:'Urgent'};
function urgencyTone(u){return 'urgency-'+u;}
function urgencyTag(item,compact=false){
  const u=OW.effectiveUrgency(item),tag=elm('span','tag '+urgencyTone(u));
  const name='Urgency '+u+' of 5, '+urgencyNames[u];tag.setAttribute('aria-label',name);tag.title=name;
  tag.append(elm('b','',String(u)));if(!compact)tag.append(document.createTextNode(' · '+urgencyNames[u]));
  return tag;
}
function sourceFrom(notes){
  for(const match of notes.matchAll(/https:\/\/[^\s<>\)\]]+/g)){
    try {
      const u=new URL(match[0].replace(/[.,;]+$/,''));
      if(u.protocol!=='https:'||u.port||u.username||u.password)continue;
      const slack=(u.hostname==='slack.com'||u.hostname.endsWith('.slack.com'))&&/^\/archives\/[A-Z0-9]+\/p\d+$/i.test(u.pathname);
      const chat=u.hostname==='chatgpt.com'&&/^\/c\/[a-f0-9-]+$/i.test(u.pathname)&&u.searchParams.has('messageId');
      if(slack||chat)return {raw:match[0],url:u.href};
    }catch{}
  }
  return null;
}
async function resolveInbox(t,keep){
  if(!writable())return;
  if(keep&&t.status==='suggested'){openQuickTask(t);return;}
  selected.delete(t.id);pickedToday.delete(t.id);
  const ok=await change(t,{status:keep?'open':'dismissed',plan:''},keep?'Kept in '+label(t.area)+'. Not added to Today.':'Dismissed. Not added to your jobs.');
  if(ok&&!keep)offerUndo('Task dismissed.',()=>change(t,{status:t.status,plan:t.plan||''},'Restored to the inbox.'));
}
function delegationReminders(all,day,today){
  return all.flatMap(t=>{
    const date=OW.delegationCheck(t,day,day===today);
    return date?[{...t,title:'Check progress: '+t.title,delegatedTask:t,reminderDate:date,urgency:t.due===day?5:OW.urgency(t)}]:[];
  });
}
async function acknowledgeCheckIn(t){
  const task=jobs().find(x=>x.id===t.id),day=OW.dateKey();
  if(!task||!OW.delegationCheck(task,day,true))return;
  const patch={checkedThrough:day};
  if(task.checkIn&&task.checkIn<=day)patch.checkIn='';
  if(await change(task,patch,'Check-in marked done. Task is still delegated.')){
    offerUndo('Check-in marked done.',()=>{
      const current=jobs().find(x=>x.id===t.id);
      return current?.status==='delegated'&&current.checkedThrough===day&&current.checkIn===(patch.checkIn??task.checkIn)
        ?change(current,{checkedThrough:task.checkedThrough||'',checkIn:task.checkIn||''},'Check-in restored.'):true;
    });
  }
}
function taskRow(t,{candidate=false,historical=false,scheduled=false,planning=false,scope='today',today=OW.dateKey(),sortable=false,manageRepeat=false}={}){
  const row=elm('div','row '+t.area+(t.status==='done'?' done':''));row.dataset.task=t.id;if(candidate||historical)row.classList.add('inbox-row');
  if(candidate){
    const b=elm('input','');b.type='checkbox';b.checked=selected.has(t.id);b.setAttribute('aria-label','Select '+t.title);
    b.addEventListener('change',()=>{if(b.checked)selected.add(t.id);else selected.delete(t.id);updateSubmission();});row.append(b);
  }else if(planning&&canPlan(t,scope)){
    const onToday=OW.isToday(t,today);
    const b=elm('input',''); b.type='checkbox'; b.checked=onToday||pickedToday.has(t.id);
    b.disabled=onToday;
    b.setAttribute('aria-label',(onToday?'Already on Today: ':'Select for Today: ')+t.title);
    row.classList.toggle('picked',pickedToday.has(t.id));
    b.addEventListener('change',()=>{if(b.checked)pickedToday.add(t.id);else pickedToday.delete(t.id);row.classList.toggle('picked',b.checked);updatePlanBar(scope);});row.append(b);
  }
  const body=elm('div','row-body'),meta=elm('div','row-meta');
  body.append(btn('row-title',t.title,()=>openTask(t.delegatedTask||(t.occurrence?tasks.find(x=>x.id===t.id):t))));
  if(!OW.AREAS.includes(scope))meta.append(elm('span','tag area',label(t.area)));
  const project=projectFor(t);if(project)meta.append(elm('span','',project.title+(project.status==='dismissed'?' (removed)':'')));
  if(t.status==='done'&&OW.validDate(t.doneOn))meta.append(elm('span','',detailDate.format(dateAt(t.doneOn))));
  else if(t.repeat){
    const next=OW.nextRepeat(t,today), msg=!next?'Repeats':t.status!=='open'?'Repeat paused':next===today?'Repeats':'Next · '+weekday.format(dateAt(next))+' '+detailDate.format(dateAt(next));
    meta.append(elm('span','tag repeat-tag',msg));
  }
  if(t.status!=='done'&&t.due)meta.append(elm('span','',(t.due<today?'Overdue · ':t.due===today?'Due today':'Due ')+(t.due===today?'':detailDate.format(dateAt(t.due)))));
  else if(t.status!=='done'&&!t.repeat&&t.plan&&t.plan!==today&&!candidate)meta.append(elm('span','','Do '+detailDate.format(dateAt(t.plan))));
  if(t.status==='waiting'){
    const {blocker,caption}=blockerLabel(t);
    const link=btn('blocker-link'+(blocker?.status==='done'?' blocker-ready':''),caption,()=>{const purchase=purchases().find(x=>x.id===t.blockedBy);if(purchase)openPurchase(purchase);else openTask(blocker||t);});
    meta.append(link);
    if(blocker?.status==='done')meta.append(btn('muted-button blocker-resume','Move to To do',()=>{
      const current=jobs().find(x=>x.id===t.id);
      if(current?.status==='waiting'&&blockerLabel(current).blocker?.status==='done')void change(current,{status:'open'},'Task unblocked.');
    }));
  }
  const dependents=jobs().filter(x=>x.status==='waiting'&&x.blockedBy===t.id).length;
  if(dependents)meta.append(elm('span','tag repeat-tag','Unblocks '+dependents+(dependents===1?' task':' tasks')));
  if(t.status==='delegated'){
    meta.append(elm('span','tag owner-tag',t.assignee||'No person selected'));
    if(t.reminderDate&&t.reminderDate<today)meta.append(elm('span','','Check-in overdue'));
    else if(!t.reminderDate&&t.checkIn)meta.append(elm('span','','Check in '+detailDate.format(dateAt(t.checkIn))));
  }
  if(planning&&canPlan(t,scope)&&OW.isToday(t,today))meta.append(elm('span','tag planned','On Today'));
  if(meta.childElementCount)body.append(meta);
  if(t.tags?.length){const tags=elm('div','task-row-tags');for(const tag of t.tags){const chip=btn('task-tag-chip',tag,()=>openTag(tag));chip.setAttribute('aria-label','Filter by '+tag);tags.append(chip);}body.append(tags);}
  if(candidate||historical){
    const source=sourceFrom(t.notes||''), context=source?t.notes.replace(source.raw,'').replace(/Source:\s*$/i,'').trim():t.notes;
    if(context)body.append(elm('div','row-note',context));
    if(source){const link=elm('a','task-source','View source');link.href=source.url;link.target='_blank';link.rel='noopener noreferrer';body.append(link);}
    if(historical&&/^OW\d+$/.test(t.id))body.append(elm('small','record-ref','Original record '+t.id));
    const actions=elm('div','inbox-decisions'),keep=btn('muted-button','Keep task',()=>resolveInbox(t,true)), dismiss=btn('quiet','Dismiss',()=>resolveInbox(t,false));
    keep.setAttribute('aria-label','Keep task: '+t.title);dismiss.setAttribute('aria-label','Dismiss: '+t.title);
    actions.append(keep,dismiss);
    if(historical){const done=btn('quiet','Already done',()=>toggle(t));done.setAttribute('aria-label','Already done: '+t.title);actions.append(done);}
    body.append(actions);
  }
  row.append(body);
  const end=elm('div','row-end');
  if(t.status!=='done')end.append(urgencyTag(t));
  const hasOccurrence=!t.repeat||t.status==='done'||OW.isRepeatOccurrence(t,today);
  if(t.delegatedTask&&!scheduled){
    const checked=btn('quiet finish','✓',()=>acknowledgeCheckIn(t));checked.title='Mark check-in done';checked.setAttribute('aria-label','Mark check-in done: '+t.delegatedTask.title);end.append(checked);
  }
  if(!t.delegatedTask&&!candidate&&!historical&&!scheduled&&t.status!=='waiting'&&hasOccurrence){
    const done=btn('quiet finish',t.status==='done'?'↶':'✓',()=>toggle(t));
    done.setAttribute('aria-label',(t.status==='done'?'Reopen ':'Complete ')+t.title+(t.occurrence?' · '+detailDate.format(dateAt(t.occurrence)):''));
    done.title=t.status==='done'?'Reopen':'Complete';end.append(done);
  }
  if(manageRepeat&&t.repeat){
    const controls=elm('div','repeat-controls');
    const remove=btn('muted-button repeat-delete','Delete repeat',()=>{
      controls.replaceChildren(elm('span','subtle','Stop the whole series?'),confirm,cancel);confirm.focus();
    });
    const confirm=btn('muted-button repeat-delete','Delete',async()=>{
      const current=jobs().find(x=>x.id===t.id);
      if(!current?.repeat||current.status==='dismissed'){render();return;}
      confirm.disabled=true;
      const ok=await change(current,{status:'dismissed'},'Recurring task deleted.');
      if(ok)offerUndo('Recurring task deleted.',()=>{
        const latest=jobs().find(x=>x.id===t.id);
        return latest?.status==='dismissed'?change(latest,{status:current.status,...(current.status==='done'?{doneOn:current.doneOn,doneFrom:current.doneFrom||''}:{})},'Recurring task restored.'):true;
      });
      else confirm.disabled=false;
    });
    const cancel=btn('quiet','Cancel',()=>{controls.replaceChildren(remove);remove.focus();});
    remove.setAttribute('aria-label','Delete recurring task: '+t.title);controls.append(remove);body.append(controls);
  }
  if(end.childElementCount)row.append(end);
  if(sortable){const handle=btn('reorder-handle','⠿',()=>{});handle.setAttribute('aria-label','Reorder '+t.title+' (Up or Down arrow)');handle.title='Hold and drag to reorder';row.prepend(handle);}
  return row;
}
function list(title,items,options={}){
  const n=elm('section','list'+(options.candidate?' review':'')),head=elm('div','list-head'),info=elm('div','');
  info.append(elm('h2','',title),elm('span','count',String(items.length)));head.append(info);
  if(options.button)head.append(options.button);
  n.append(head);
  if(!items.length)n.append(elm('p','empty',options.empty||'Nothing here.'));
  else if(items.length){
    if(options.sortable&&items.length>1&&items.length<=300){
      const group=elm('div','today-sortable');
      for(const task of items)group.append(taskRow(task,options));
      n.append(group);wireTodayDrag(group,options.today);
    }else for(const task of items)n.append(taskRow(task,{...options,sortable:false}));
  }
  return n;
}
function wireTodayDrag(group,day){
  let start=null,hold=0,raf=0,suppress=0;
  const rows=()=>[...group.children], ids=()=>rows().map(r=>r.dataset.task);
  const parentRow=target=>target instanceof Element&&target.closest('.row[data-task]');
  function stop(){
    clearTimeout(hold);cancelAnimationFrame(raf);
    if(start?.active){start.row.classList.remove('is-reordering');group.classList.remove('is-reordering');suppress=Date.now()+650;}
    if(start?.type==='pointer'&&group.hasPointerCapture(start.id))group.releasePointerCapture(start.id);
    start=null;cancelTodayGesture=null;
  }
  function saveOrder(order,message='Today’s order saved.'){
    if(OW.dateKey()!==day){render();return false;}
    const saved=save([{id:OW.ORDER_ID+day,patch:{todayOrder:order}}],undefined,message);
    if(saved&&mode==='live'&&isLive())void refresh(false);
    return saved;
  }
  function move(y){
    const row=start.row, r=row.getBoundingClientRect();
    if(y<r.top+5){
      let prev=row.previousElementSibling;
      while(prev){const b=prev.getBoundingClientRect();if(y>b.top+b.height/2)break;group.insertBefore(row,prev);prev=row.previousElementSibling;}
    }else if(y>r.bottom-5){
      let next=row.nextElementSibling;
      while(next){const b=next.getBoundingClientRect();if(y<b.top+b.height/2)break;group.insertBefore(next,row);next=row.nextElementSibling;}
    }
  }
  function edge(){
    if(!start?.active||!group.isConnected)return;
    const y=start.y, bounds=group.getBoundingClientRect();
    const d=y<63&&bounds.top<20?-11:y>innerHeight-63&&bounds.bottom>innerHeight-20?11:0;
    if(d){const y0=window.scrollY;window.scrollBy(0,d);if(window.scrollY!==y0)move(y);}
    raf=requestAnimationFrame(edge);
  }
  function begin(target,id,x,y,type){
    if(start)return;
    const row=parentRow(target);
    if(!row||row.parentElement!==group||target.closest('input,a,button:not(.row-title):not(.reorder-handle)'))return;
    start={row,id,x,initialY:y,y,type,active:false,original:ids()};
    cancelTodayGesture=stop;
    hold=setTimeout(()=>{
      if(!start||!group.isConnected)return stop();
      start.active=true;start.row.classList.add('is-reordering');group.classList.add('is-reordering');
      if(type==='pointer')try{group.setPointerCapture(id);}catch{}
      raf=requestAnimationFrame(edge);
    },350);
  }
  function drag(id,x,y,event){
    if(!start||start.id!==id)return;
    if(!start.active){if(Math.abs(start.x-x)>9||Math.abs(start.initialY-y)>9)stop();return;}
    if(event.cancelable)event.preventDefault();
    start.y=y;move(y);
  }
  function finish(id,event,commit){
    if(!start||start.id!==id)return;
    const active=start.active, order=ids();
    const changed=active&&start.original.some((v,i)=>order[i]!==v);
    if(active&&event.cancelable)event.preventDefault();
    stop();
    if(!changed)return;
    if(!commit||!saveOrder(order))render();
  }
  group.addEventListener('touchstart',e=>{if(e.touches.length!==1){if(start)finish(start.id,e,false);return;}const t=e.changedTouches[0];begin(e.target,t.identifier,t.clientX,t.clientY,'touch');},{passive:true});
  group.addEventListener('touchmove',e=>{if(start?.type!=='touch')return;const t=[...e.changedTouches].find(x=>x.identifier===start.id);if(t)drag(t.identifier,t.clientX,t.clientY,e);},{passive:false});
  for(const kind of ['touchend','touchcancel'])group.addEventListener(kind,e=>{if(start?.type==='touch'&&[...e.changedTouches].some(t=>t.identifier===start.id))finish(start.id,e,kind==='touchend');},{passive:false});
  group.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'&&e.button===0)begin(e.target,e.pointerId,e.clientX,e.clientY,'pointer');});
  group.addEventListener('pointermove',e=>{if(start?.type==='pointer')drag(e.pointerId,e.clientX,e.clientY,e);});
  for(const kind of ['pointerup','pointercancel'])group.addEventListener(kind,e=>{if(start?.type==='pointer')finish(e.pointerId,e,kind==='pointerup');});
  group.addEventListener('pointerleave',()=>{if(start?.type==='pointer'&&!start.active)stop();});
  group.addEventListener('contextmenu',e=>{if(start||Date.now()<suppress)e.preventDefault();});
  group.addEventListener('dragstart',e=>e.preventDefault());
  group.addEventListener('click',e=>{if(start?.active||Date.now()<suppress){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
  group.addEventListener('keydown',e=>{
    if(!e.target.closest('.reorder-handle')||!['ArrowUp','ArrowDown'].includes(e.key))return;
    const row=parentRow(e.target),order=ids(), old=order.indexOf(row.dataset.task), next=old+(e.key==='ArrowUp'?-1:1);
    e.preventDefault();if(next<0||next>=order.length)return;
    [order[old],order[next]]=[order[next],order[old]];
    if(saveOrder(order,'Moved to position '+(next+1)+'.'))$('.today-sortable').children[next]?.querySelector('.reorder-handle')?.focus();
  });
}
function updateSubmission(){
  const b=$('#submitSelected'), count=$('#selectionCount');
  if(!b||!count)return;
  const n=jobs().filter(t=>t.status==='suggested'&&selected.has(t.id)).length;
  b.disabled=!n;count.textContent=n+' selected';
}
function canPlan(t,area){return !t.repeat&&t.status===(area==='inbox'?'review':'open');}
function pendingPlans(area,today=OW.dateKey()){
  const {id}=route();
  return jobs().filter(t=>(area==='tags'
    ?id&&t.tags?.some(tag=>OW.tagKey(tag)===id)
    :area==='inbox'?inboxCategory==='all'||t.area===inboxCategory:t.area===area)&&canPlan(t,area)&&!OW.isToday(t,today)&&pickedToday.has(t.id));
}
function updatePlanBar(area){
  const button=$('#submitPlan'), count=$('#planCount');if(!button||!count)return;
  const n=pendingPlans(area).length;
  button.disabled=!n;count.textContent=n?n+' selected':'Select jobs for Today';
}
async function submitPlan(area){
  if(!writable())return;const today=OW.dateKey(), batch=pendingPlans(area,today);
  if(!batch.length)return;
  if(await save(batch.map(t=>({id:t.id,patch:{plan:today,...(area==='inbox'?{status:'open'}:{})}})),undefined,batch.length===1?'1 task added to Today.':batch.length+' tasks added to Today.')){
    for(const t of batch)pickedToday.delete(t.id);
    timelineOffset=0;go('today');if(mode==='live')void refresh(false);
  }
}
function planBar(area){
  const bar=elm('div','plan-bar '+area),label=elm('span','count','');label.id='planCount';
  const button=btn('primary','Add selected to Today',()=>submitPlan(area));button.id='submitPlan';
  bar.append(label,button);return bar;
}
function suggestionReview(candidates,today){
  const n=list('New suggestions',candidates,{candidate:true,today,empty:'No suggestions to review.'});
  if(candidates.length){
    n.querySelector('.list-head').append(elm('p','subtle','Keep a job for later, dismiss it, or select jobs you want on Today.'));
    const footer=elm('div','review-foot'),text=elm('span','count','');text.id='selectionCount';
    const submit=btn('primary','Add selected to Today',submitSuggestions);submit.id='submitSelected';footer.append(text,submit);n.append(footer);
  }
  return n;
}
let importSignature='';
function openChatImport(){
  if(!writable())return;
  chatImportForm.reset();importSignature='';$('#chatImportPreview').hidden=true;$('#chatImportError').textContent='';$('#chatImportSubmit').textContent='Preview jobs';chatImport.showModal();
}
chatImportForm.addEventListener('input',()=>{
  importSignature='';$('#chatImportPreview').hidden=true;$('#chatImportError').textContent='';$('#chatImportSubmit').textContent='Preview jobs';
});
chatImportForm.addEventListener('submit',e=>{
  e.preventDefault();
  const f=chatImportForm.elements, area=f.area.value;
  if(!OW.AREAS.includes(area))return;
  const norm=t=>t.trim().replace(/\s+/g,' ').toLowerCase(), seen=new Set(jobs().filter(t=>t.area===area).map(t=>norm(t.title)));
  const titles=[];let duplicates=0;
  for(const row of f.jobs.value.split(/\r?\n/)){
    const title=row.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)(?:\[[ xX]\]\s*)?/,'').trim();
    if(!title)continue;
    if(title.length>180||titles.length>=20){$('#chatImportError').textContent='Use up to 20 jobs, no more than 180 characters each.';return;}
    if(seen.has(norm(title))){duplicates++;continue;}
    seen.add(norm(title));titles.push(title);
  }
  if(!titles.length){$('#chatImportError').textContent=duplicates?'Those jobs already have a record in this section.':'Paste at least one job.';return;}
  const signature=JSON.stringify([area,titles]);
  if(importSignature!==signature){
    importSignature=signature;const list=$('#chatImportPreview');list.replaceChildren(...titles.map(t=>elm('li','',t)));list.hidden=false;
    $('#chatImportError').textContent=duplicates?duplicates+' duplicate '+(duplicates===1?'skipped.':'lines skipped.'):'';
    $('#chatImportSubmit').textContent='Send '+titles.length+' to inbox';return;
  }
  if(save(titles.map(title=>({id:crypto.randomUUID(),patch:{title,area,status:'suggested',urgency:3,notes:'Pasted from Overwatch chat for you to review.',via:'chat'}})),m=>$('#chatImportError').textContent=m,'Added to the Task inbox.')){
    chatImport.close();if(mode==='live'&&isLive())void refresh(false);
  }
});
function inboxView(all,today){
  const newJobs=all.filter(t=>t.status==='suggested').sort(OW.compare), older=all.filter(t=>t.status==='review').sort(OW.compare);
  const root=elm('div','inbox-content');
  root.append(header('','Task inbox','today','← Today',btn('muted-button','Recent changes',()=>go('recent'))),btn('quiet inbox-import','Paste jobs from chat',openChatImport),elm('p','subtle inbox-intro','Brief suggestions stay here until you keep them or add them to Today.'),suggestionReview(newJobs,today));
  const matched=older.filter(t=>inboxCategory==='all'||t.area===inboxCategory);
  const section=list('Older jobs to check',matched,{today,scope:'inbox',historical:true,planning:true,empty:older.length?'None in this section.':'No older jobs to check.'});
  const head=section.querySelector('.list-head');
  if(older.length){
    head.append(elm('p','subtle','Missed or older jobs. Tick the ones you want back on Today, then tap Add selected to Today.'));
    const filter=elm('label','inbox-filter','Show '), select=elm('select','');
    for(const id of ['all',...OW.AREAS]){const option=elm('option','',id==='all'?'All sections':label(id));option.value=id;select.append(option);}
    select.value=inboxCategory;
    select.addEventListener('change',()=>{inboxCategory=select.value;render();$('.inbox-filter select')?.focus();});
    filter.append(select);head.append(filter);
  }
  root.append(section);if(matched.some(t=>canPlan(t,'inbox')))root.append(planBar('inbox'));return root;
}
function header(view,title,back='today',backText='← Today',button=null){
  const h=elm('section','subhead '+view),row=elm('div','section-head');
  h.append(btn('quiet',backText,()=>go(back)));row.append(elm('h1','',title));if(button)row.append(button);h.append(row);return h;
}
function periodForHabits(today=OW.dateKey()){
  const start=OW.addDays(OW.weekStart(today),habitOffset*7);
  return {start,end:OW.addDays(start,6)};
}
function minutesLabel(minutes){
  const h=Math.floor(minutes/60), m=minutes%60;
  return h?(m?h+'h '+m+'m':h+'h'):m+' min';
}
function openHabits(){
  habitOffset=0;go('habits');
}
function habitNames(){
  const names=new Map();
  for(const value of [...HABIT_STARTERS,...habitLog.map(x=>x.activity)]){
    const name=OW.habitName(value);if(name&&!names.has(name.toLowerCase()))names.set(name.toLowerCase(),name);
  }
  for(const {activity,active} of habitConfig){const key=activity.toLowerCase();if(active)names.set(key,activity);else names.delete(key);}
  return [...names.values()];
}
function setHabitOption(activity,active){
  const message=active?'Habit added.':'Habit removed from your list. Logged time is kept.';
  const saved=save([{id:OW.HABIT_OPTIONS_ID,patch:{habitOption:{activity,active}}}],undefined,message);
  if(saved&&mode==='live'&&isLive())void refresh(false);
  return saved;
}
function manageHabits(){
  const section=elm('section','list habit-manage');
  const panel=elm('div','habit-manage-panel'), form=elm('form','habit-add-form'), input=elm('input','');
  input.type='text';input.maxLength=42;input.required=true;input.placeholder='e.g. Reading';input.id='newHabitName';input.value=habitManageDraft;
  input.addEventListener('input',()=>{habitManageDraft=input.value;input.setCustomValidity('');});
  const label=elm('label','','Habit name');label.htmlFor=input.id;
  const add=elm('button','muted-button','Add habit');add.type='submit';
  form.append(label,input,add);
  form.addEventListener('submit',e=>{
    e.preventDefault();
    const activity=OW.habitName(input.value);
    if(!activity||habitNames().some(x=>x.toLowerCase()===activity.toLowerCase())){
      input.setCustomValidity(activity?'That habit is already on your list.':'Enter a habit name.');input.reportValidity();return;
    }
    const old=habitManageDraft;habitManageDraft='';
    if(!setHabitOption(activity,true))habitManageDraft=old;else $('#newHabitName')?.focus();
  });
  panel.append(form,elm('p','subtle','Removing a habit keeps all the time you’ve logged.'));
  const current=runningTimer();
  for(const name of habitNames()){
    const row=elm('div','habit-manage-row'), remove=btn('muted-button','Remove',()=>{
      
      if(setHabitOption(name,false)){
        offerUndo('Habit removed. Logged time kept.',()=>setHabitOption(name,true));
        $('#newHabitName')?.focus();
      }
    });
    remove.setAttribute('aria-label','Remove '+name+' habit');
    if(current?.activity.toLowerCase()===name.toLowerCase()){remove.disabled=true;remove.title='Stop or cancel the timer first';}
    row.append(elm('span','',name),remove);panel.append(row);
  }
  section.append(panel);return section;
}
function showCustomHabit(){
  const custom=habitForm.elements.activity.value===':other';$('#customHabit').hidden=!custom;habitForm.elements.custom.required=custom;
}
function openHabit(entry=null){
  if(!writable())return;
  habitEdit=entry;habitForm.reset();$('#habitError').textContent='';
  $('#habitHeading').textContent=entry?'Edit time entry':'Log time';
  $('#removeHabit').hidden=!entry;
  const today=OW.dateKey(), menu=habitForm.elements.activity, names=habitNames();menu.replaceChildren();
  if(entry&&!names.some(n=>n.toLowerCase()===entry.activity.toLowerCase()))names.push(entry.activity);
  for(const [v,n] of [['','Choose an activity'],...names.map(n=>[n,n]),[':other','New activity…']]){
    const o=elm('option','',n);o.value=v;menu.append(o);
  }
  menu.required=true;menu.value=entry?names.find(n=>n.toLowerCase()===entry.activity.toLowerCase())||'':'';
  habitForm.elements.day.max=today;
  habitForm.elements.day.value=entry?.day||(habitOffset?periodForHabits().start:today);
  habitForm.elements.minutes.value=entry?.minutes||'';
  showCustomHabit();habitEditor.showModal();
}
habitForm.elements.activity.addEventListener('change',()=>{showCustomHabit();if(!$('#customHabit').hidden)habitForm.elements.custom.focus();});
for(const b of habitForm.querySelectorAll('[data-minutes]'))b.addEventListener('click',()=>{habitForm.elements.minutes.value=b.dataset.minutes;});
function saveHabit(id,patch,message){
  const ok=save([{id,patch}],m=>{if(habitEditor.open)$('#habitError').textContent=m;else status(m,'error');},message);
  if(ok&&mode==='live')void refresh(false);
  return ok;
}
habitForm.addEventListener('submit',e=>{
  e.preventDefault();
  const f=habitForm.elements, raw=f.activity.value===':other'?f.custom.value:f.activity.value;
  if(raw.trim()===':other'){$('#habitError').textContent='Choose another activity name.';return;}
  const chosen=habitNames().find(n=>n.toLowerCase()===raw.trim().toLowerCase())||raw;
  const habit=OW.habitEntry({activity:chosen,day:f.day.value,minutes:Number(f.minutes.value)});
  if(!habit||habit.day>OW.dateKey()){$('#habitError').textContent='Choose an activity, a date up to today, and 1 to 1,440 minutes.';return;}
  const id=habitEdit?.id||OW.HABIT_ID+crypto.randomUUID();
  const current=OW.weekStart(OW.dateKey()), nextOffset=(Date.parse(OW.weekStart(habit.day))-Date.parse(current))/(7*864e5);
  if(saveHabit(id,{habit},'Time logged.')){habitEditor.close();habitEdit=null;habitOffset=nextOffset;render();}
});
$('#removeHabit').addEventListener('click',()=>{
  const entry=habitEdit;if(!entry)return;
  if(saveHabit(entry.id,{habitDeleted:true},'Time entry removed.')){
    habitEditor.close();habitEdit=null;
    offerUndo('Time entry removed.',()=>saveHabit(entry.id,{habit:OW.habitEntry(entry)},'Time entry restored.'));
  }
});
function timerKey(){return TIMER_KEY+(mode==='demo'?'demo':'sheet.'+config.sheet);}
function runningTimer(){
  const saved=get(timerKey(),null);
  return saved&&typeof saved.activity==='string'&&Number.isFinite(saved.start)&&saved.start>0?saved:null;
}
function storeTimer(value){
  try{put(timerKey(),value);return true;}
  catch{status('This browser couldn’t update the timer. Try again.','error');return false;}
}
function elapsedTimer(t){
  const seconds=Math.floor(Math.max(0,Date.now()-t.start)/1000);
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function updateHabitClock(){
  const timer=runningTimer(), el=$('[data-habit-elapsed]');
  if(timer&&el)el.textContent=elapsedTimer(timer);
}
function touchHabit(name,shownRunning=false){
  const current=runningTimer();
  if(current){
    if(!shownRunning||current.activity!==name)return;
    const started=OW.dateKey(new Date(current.start)), ended=OW.dateKey();
    const habit=OW.habitEntry({activity:current.activity,day:started>ended?ended:started,minutes:Math.max(1,Math.min(1440,Math.round((Date.now()-current.start)/60000)))});
    if(!habit||!storeTimer(null))return;
    const id=OW.HABIT_ID+crypto.randomUUID();
    if(!save([{id,patch:{habit}}],undefined,'Time logged.',true)){storeTimer(current);render();return;}
    const currentWeek=OW.weekStart(OW.dateKey()), loggedWeek=OW.weekStart(habit.day);
    habitOffset=(Date.parse(loggedWeek)-Date.parse(currentWeek))/(7*864e5);
    render();
    offerUndo('Time logged.',()=>{
      if(runningTimer()){status('Cancel or stop the current timer before undoing.','error');return false;}
      if(!storeTimer(current))return false;
      if(save([{id,patch:{habitDeleted:true}}],undefined,'Time log undone. Timer resumed.',true))return true;
      storeTimer(null);render();return false;
    });
    if(mode==='live'&&isLive())void refresh(false);
    return;
  }
  if(shownRunning||!writable())return;
  if(storeTimer({activity:name,start:Date.now()})){clearUndo();render();$('.habit-card.running')?.focus();}
}
function cancelHabit(current){
  const value=runningTimer();if(!value||value.start!==current.start||value.activity!==current.activity||!storeTimer(null))return;
  render();
  offerUndo('Timer cancelled. No time logged.',()=>{
    if(runningTimer()){status('Cancel or stop the current timer before undoing.','error');return false;}
    if(!storeTimer(current))return false;
    render();return true;
  });
}
function timerCards(today,entries,locked=false){
  const current=runningTimer(), names=locked?(current?[current.activity]:[]):habitNames();
  const groups=new Map(names.map(n=>[n.toLowerCase(),{name:n,minutes:0}]));
  if(current&&!groups.has(current.activity.toLowerCase()))groups.set(current.activity.toLowerCase(),{name:current.activity,minutes:0});
  for(const entry of entries){const g=groups.get(entry.activity.toLowerCase());if(g)g.minutes+=entry.minutes;}
  const wrap=elm('div','habit-timer-wrap'),grid=elm('div','habit-grid');
  wrap.append(elm('p','subtle habit-timer-help',current?'Tap again to stop and log.':'Tap an activity to start a timer.'));
  for(const {name,minutes} of groups.values()){
    const active=current?.activity.toLowerCase()===name.toLowerCase();
    const card=btn('habit-card'+(active?' running':''),'',()=>touchHabit(active?current.activity:name,active));
    card.disabled=!!current&&!active;card.setAttribute('aria-label',(active?'Stop and log ':'Start ')+name+' timer');
    const duration=elm('strong','',active?elapsedTimer(current):minutesLabel(minutes));
    if(active)duration.dataset.habitElapsed='';
    card.append(elm('span','',name),duration);grid.append(card);
  }
  wrap.append(grid);
  if(current)wrap.append(btn('quiet habit-cancel','Cancel timer',()=>cancelHabit(current)));
  else if(!groups.size)wrap.append(elm('p','empty','No habits yet. Add one in Settings → Manage habits.'));
  return wrap;
}
function recentView(){
  const root=elm('div','inbox-content'),box=elm('section','list');
  root.append(header('','Recent changes','inbox','← Task inbox'),box);
  if(!recentJobs.length)box.append(elm('p','empty','No task changes recorded yet.'));
  for(const event of recentJobs){
    const row=elm('div','row '+event.area),body=elm('div','row-body'),d=new Date(event.at);
    body.append(elm('strong','',event.title),elm('div','row-meta',event.action+' · '+event.via+' · '+detailDate.format(d)+' '+clock.format(d)));
    const source=sourceFrom(event.notes);
    if(source){const a=elm('a','task-source','View source');a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';body.append(a);}
    row.append(body);box.append(row);
  }
  return root;
}
function habitsView(today){
  const {start,end}=periodForHabits(today), entries=habitLog.filter(x=>start<=x.day&&x.day<=end);
  const total=entries.reduce((n,e)=>n+e.minutes,0), root=elm('div','habits-content');
  root.append(header('personal','Habits','today','← Today',btn('primary','＋ Log time',()=>openHabit())));
  const box=elm('section','list habit-overview'), nav=elm('div','habit-week-nav'), range=elm('div','habit-range');
  const earlier=btn('quiet','‹',()=>{habitOffset--;render();$('#habitPrevious')?.focus();});earlier.id='habitPrevious';earlier.setAttribute('aria-label','Previous week');
  const later=btn('quiet','›',()=>{habitOffset++;render();($('#habitNext:not(:disabled)')||$('#habitPrevious'))?.focus();});later.id='habitNext';later.setAttribute('aria-label','Next week');later.disabled=habitOffset>=0;
  range.append(elm('h2','',habitOffset===0?'This week':habitOffset===-1?'Last week':'Week of '+detailDate.format(dateAt(start))),elm('span','',detailDate.format(dateAt(start))+' to '+detailDate.format(dateAt(end))));
  nav.append(earlier,range,later);
  const totals=elm('div','habit-total');totals.append(elm('strong','',minutesLabel(total)),elm('span','','Total time logged'));
  box.append(nav,totals);
  box.append(timerCards(today,entries));root.append(box);
  const log=elm('section','list'), heading=elm('div','list-head');heading.append(elm('h2','','Time entries'));log.append(heading);
  if(!entries.length)log.append(elm('p','empty','No time logged for this week.'));
  for(const entry of entries){
    const row=elm('div','row personal'),body=elm('div','row-body'),edit=btn('muted-button','Edit',()=>openHabit(entry));
    edit.setAttribute('aria-label','Edit '+entry.activity+' on '+detailDate.format(dateAt(entry.day))+' for '+minutesLabel(entry.minutes));
    body.append(elm('strong','',entry.activity),elm('div','row-meta',detailDate.format(dateAt(entry.day))+' · '+minutesLabel(entry.minutes)));
    row.append(body,edit);log.append(row);
  }
  root.append(log);return root;
}
let tagManageDraft='', tagEdit=null;
function saveTagOption(from,to,message){
  const saved=save([{id:OW.TAGS_ID,patch:{tagOption:{from,to}}}],undefined,message);
  if(saved&&mode==='live'&&isLive())void refresh(false);
  return saved;
}
function manageTags(){
  const section=elm('section','list habit-manage');
  const panel=elm('div','habit-manage-panel'), form=elm('form','habit-add-form'), input=elm('input');
  const names=availableTags();
  function prepare(el,id,value,placeholder){
    el.id=id;el.type='text';el.value=value;el.required=true;el.maxLength=32;el.placeholder=placeholder;el.autocomplete='off';
  }
  function validate(el,original=''){
    const name=OW.tagName(el.value),key=OW.tagKey(name);
    const clash=names.some(n=>OW.tagKey(n)===key&&key!==original);
    el.setCustomValidity(!name?'Enter a tag name.':clash?'That tag already exists.':'');
    if(!el.reportValidity())return '';
    return name;
  }
  prepare(input,'newTagName',tagManageDraft,'e.g. Errands');
  input.addEventListener('input',()=>{tagManageDraft=input.value;input.setCustomValidity('');});
  const label=elm('label','','Tag name');label.htmlFor=input.id;
  const add=elm('button','muted-button','Add tag');add.type='submit';
  form.append(label,input,add);panel.append(form,elm('p','subtle','Renaming or removing a tag updates tasks and purchases that use it. No items are deleted.'));
  form.addEventListener('submit',e=>{
    e.preventDefault();const name=validate(input);if(!name)return;
    const old=tagManageDraft;tagManageDraft='';
    if(!saveTagOption('',name,'Tag added.'))tagManageDraft=old;else $('#newTagName')?.focus();
  });
  for(const name of names){
    const key=OW.tagKey(name), matches=t=>t.tags?.some(tag=>OW.tagKey(tag)===key), count=jobs().filter(matches).length, purchaseCount=purchases().filter(matches).length;
    const entry=elm('div','tag-manage-entry'), row=elm('div','tag-manage-row'), title=elm('div','tag-manage-label');
    title.append(elm('strong','',name),elm('span','subtle',count+(count===1?' task':' tasks')+' · '+purchaseCount+(purchaseCount===1?' purchase':' purchases')+(key===tagConfig.wfh?' · Work-from-home priority':'')));
    const rename=btn('muted-button','Rename',()=>{tagEdit={key,mode:'rename',value:name};render();$('#renameTagName')?.focus();$('#renameTagName')?.select();});
    const remove=btn('muted-button','Remove',()=>{tagEdit={key,mode:'remove'};render();$('#cancelTagChange')?.focus();});
    rename.setAttribute('aria-label','Rename '+name);remove.setAttribute('aria-label','Remove '+name);
    row.append(title,rename,remove);entry.append(row);
    if(tagEdit?.key===key){
      const cancel=btn('quiet','Cancel',()=>{tagEdit=null;render();$('#newTagName')?.focus();});cancel.id='cancelTagChange';
      if(tagEdit.mode==='rename'){
        const editor=elm('form','habit-add-form tag-rename-form'), field=elm('input');
        prepare(field,'renameTagName',tagEdit.value,'New name');
        field.addEventListener('input',()=>{tagEdit.value=field.value;field.setCustomValidity('');});
        const nameLabel=elm('label','','New name for '+name);nameLabel.htmlFor=field.id;
        const submit=elm('button','primary','Save name');submit.type='submit';
        editor.append(nameLabel,field,submit,cancel);entry.append(editor);
        editor.addEventListener('submit',e=>{
          e.preventDefault();const target=validate(field,key);if(!target)return;
          const old=tagEdit;tagEdit=null;
          if(target===name){render();return;}
          if(!saveTagOption(name,target,'Tag renamed.'))tagEdit=old;else $('#newTagName')?.focus();
        });
      }else{
        const box=elm('div','tag-remove-confirm');
        const msg='Remove '+name+' from '+count+(count===1?' task':' tasks')+' and '+purchaseCount+(purchaseCount===1?' purchase?':' purchases?')+(key===tagConfig.wfh?' Work-from-home blocks will still work, but won’t boost tagged tasks.':'');
        box.append(elm('p','subtle',msg),btn('muted-button','Remove tag',()=>{
          const old=tagEdit;tagEdit=null;
          if(!saveTagOption(name,'','Tag removed. Tasks kept.'))tagEdit=old;else $('#newTagName')?.focus();
        }),cancel);entry.append(box);
      }
    }
    panel.append(entry);
  }
  if(!names.length)panel.append(elm('p','subtle','No tags yet.'));
  section.append(panel);return section;
}
function tagsView(all,today,key,add){
  const root=elm('div'),visible=all.filter(t=>['open','waiting','delegated'].includes(t.status));
  const choices=elm('nav','tag-filter');choices.setAttribute('aria-label','Filter tasks by tag');
  root.append(header('','Tags','today','← Today',add));
  const names=availableTags();
  for(const tag of names){
    const n=visible.filter(t=>t.tags?.some(v=>OW.tagKey(v)===OW.tagKey(tag))).length;
    const b=btn('muted-button tag-filter-button',tag+' · '+n,()=>openTag(tag));
    if(OW.tagKey(tag)===key)b.setAttribute('aria-current','true');
    choices.append(b);
  }
  root.append(choices);
  const name=names.find(n=>OW.tagKey(n)===key);
  if(!name){root.append(elm('p','empty','Pick a tag to see matching tasks across Work, Home and Personal.'));return root;}
  const matches=visible.filter(t=>t.tags?.some(v=>OW.tagKey(v)===key));let appended=false;
  for(const [state,title] of [['open','To do'],['waiting','Blocked'],['delegated','Delegated']]){
    const items=matches.filter(t=>t.status===state).sort(OW.compare);
    if(items.length){root.append(list(title,items,{today,scope:'tags',planning:state==='open'}));appended=true;}
  }
  if(!appended)root.append(list(name,[],{empty:'No unfinished tasks with this tag.'}));
  if(matches.some(t=>t.status==='open'&&!t.repeat))root.append(planBar('tags'));
  return root;
}
function renderDebrief(root,all,today){
  const tomorrow=nextDay(today);
  const completed=OW.archiveRows(all,today).filter(t=>t.doneOn===today&&(!t.occurrence||t.status==='done'&&all.find(x=>x.id===t.id)?.status!=='dismissed')).sort((a,b)=>String(b.updated).localeCompare(String(a.updated))||a.title.localeCompare(b.title));
  const planned=(day,focus)=>OW.orderToday([...all.filter(t=>OW.isToday(t,day)),...delegationReminders(all,day,today)],focus,OW.dayOrders([OW.HEADER,...todayOrderRows],day),today,tagConfig.wfh);
  const heading=header('debrief-heading','End-of-day debrief','today','← Today',taskMetric('Completed today',completed.length,'complete'));
  heading.append(elm('p','subtle',longDate.format(dateAt(today))));
  root.append(heading,
    list('Completed today',completed,{today,scheduled:true,empty:'No tasks completed today.'}),
    list('Unfinished today',planned(today,renderedFocus),{today,scheduled:true,empty:'Nothing left on Today.'}),
    list('To do tomorrow',planned(tomorrow,''),{today,scheduled:true,empty:'Nothing planned tomorrow.'}));
}
const purchaseEditor=$('#purchaseEditor'), purchaseForm=$('#purchaseForm'), purchaseProjectEditor=$('#purchaseProjectEditor'), purchaseProjectForm=$('#purchaseProjectForm');
let purchaseEdit=null,purchaseDraft=null,purchaseCallback=null,purchaseProjectEdit=null,purchaseArea='work',purchaseSearch='',purchaseTag='',purchaseEditTags=[];
const purchases=()=>tasks.filter(OW.isPurchase);
const purchaseGroups=area=>OW.purchaseFolders(tasks,area);
const purchaseGroup=t=>purchaseGroups(t.area).find(p=>p.id===t.purchaseGroup);
function purchaseRoute(area='work',group=''){purchaseSearch='';purchaseTag='';go('purchases',area+(group?'/'+group:''));}
function purchaseOptions(area,selected=''){
  const select=purchaseForm.elements.group;select.replaceChildren();
  for(const [id,title] of [['','Unassigned'],...purchaseGroups(area).map(p=>[p.id,p.title])]){
    const o=elm('option','',title);o.value=id;select.append(o);
  }
  select.value=[...select.options].some(o=>o.value===selected)?selected:'';
}
function openPurchase(item=null,defaults={},callback=null){
  if(!writable()||purchaseEditor.open)return;
  purchaseEdit=item;purchaseDraft={...defaults,...item};purchaseCallback=callback;
  const {view,id,group}=route(),area=purchaseDraft.area||(OW.AREAS.includes(view)?view:OW.AREAS.includes(id)?id:'work');
  purchaseForm.reset();$('#purchaseHeading').textContent=item&&!OW.isPurchase(item)?'Move to Purchases':item?'Edit purchase':'Add purchase';$('#purchaseError').textContent='';
  purchaseForm.elements.title.value=purchaseDraft.title||'';purchaseForm.elements.notes.value=purchaseDraft.notes||'';
  purchaseForm.elements.area.value=area;purchaseForm.elements.price.value=purchaseDraft.purchasePrice??'';
  purchaseOptions(area,purchaseDraft.purchaseGroup??(view==='purchases'&&group!=='unassigned'?group:''));
  purchaseEditTags=OW.cleanTags(purchaseDraft.tags);$('#editPurchaseTags').replaceChildren(tagFields(purchaseEditTags,tags=>{purchaseEditTags=tags;},{open:true}));
  $('#purchaseHelp').textContent=item&&!OW.isPurchase(item)?'Moves this task out of your to-do list and clears its plan and deadline.':'Saved separately from your tasks until you choose to buy it.';purchaseEditor.showModal();purchaseForm.elements.title.focus();
}
purchaseForm.elements.area.addEventListener('change',()=>purchaseOptions(purchaseForm.elements.area.value));
purchaseForm.addEventListener('submit',e=>{
  e.preventDefault();
  const f=purchaseForm.elements,title=f.title.value.trim(),area=f.area.value,group=f.group.value;
  if(!title||!OW.AREAS.includes(area))return;
  if(group&&!purchaseGroups(area).some(p=>p.id===group)){$('#purchaseError').textContent='Choose an available project.';return;}
  const id=purchaseEdit?.id||purchaseDraft.id||crypto.randomUUID();
  const old=tasks.find(t=>t.id===id);
  if(purchaseEdit&&(!old||old.updated!==purchaseEdit.updated)){$('#purchaseError').textContent='This item changed. Close and reopen it.';return;}
  const patch=OW.clean({title,area,notes:f.notes.value,purchaseGroup:group,purchasePrice:f.price.value===''?null:Number(f.price.value),
    purchase:true,purchaseBought:purchaseEdit?.purchaseBought===true,status:'dismissed',plan:'',due:'',checkIn:'',assignee:'',blockedBy:'',repeat:null,
    project:purchaseDraft.area===area?purchaseDraft.project||'':'',urgency:purchaseDraft.urgency||3,tags:purchaseEditTags});
  if(purchaseCallback){const done=purchaseCallback;purchaseEditor.close();done(id,[{id,patch}]);return;}
  if(save([{id,patch}],m=>$('#purchaseError').textContent=m,'Purchase saved.')){purchaseEditor.close();if(mode==='live')void refresh(false);}
});
function openPurchaseProject(area,item=null){
  if(!writable())return;
  purchaseArea=area;purchaseProjectEdit=item;purchaseProjectForm.reset();
  $('#purchaseProjectHeading').textContent=item?'Edit purchase project':'New purchase project';$('#purchaseProjectError').textContent='';
  $('#removePurchaseProject').hidden=!item;purchaseProjectForm.elements.title.value=item?.title||'';purchaseProjectEditor.showModal();
  purchaseProjectForm.elements.title.focus();
}
purchaseProjectForm.addEventListener('submit',e=>{
  e.preventDefault();const t=purchaseProjectForm.elements.title.value.trim();if(!t)return;
  if(purchaseGroups(purchaseArea).some(p=>p.id!==purchaseProjectEdit?.id&&p.title.toLowerCase()===t.toLowerCase())){$('#purchaseProjectError').textContent='That project already exists.';return;}
  const id=purchaseProjectEdit?.id||crypto.randomUUID();
  if(save([{id,patch:{kind:'project',title:t,area:purchaseArea,status:'dismissed',purchaseFolder:true,purchaseRemoved:false}}],m=>$('#purchaseProjectError').textContent=m,'Purchase project saved.')){
    purchaseProjectEditor.close();purchaseRoute(purchaseArea,id);if(mode==='live')void refresh(false);
  }
});
$('#removePurchaseProject').addEventListener('click',async()=>{
  const p=purchaseProjectEdit;if(!p)return;
  // Items remain in Unassigned; restore the folder to restore their grouping.
  if(await change(p,{purchaseRemoved:true},'Project removed; purchases kept.')){
    purchaseProjectEditor.close();purchaseRoute(p.area);offerUndo('Purchase project removed.',()=>change(p,{purchaseRemoved:false},'Project restored.'));
  }
});
function purchaseRow(t){
  const row=elm('article','row '+t.area+(t.purchaseBought?' done':'')),body=elm('div','row-body'),meta=elm('div','row-meta'),end=elm('div','purchase-row-actions');
  row.dataset.purchase=t.id;body.append(btn('row-title',t.title,()=>openPurchase(t)));
  if(t.purchasePrice!=null)meta.append(elm('span','','£'+t.purchasePrice.toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})));
  const group=purchaseGroup(t);if(group)meta.append(elm('span','',group.title));
  const linked=jobs().filter(x=>x.status==='waiting'&&x.blockedBy===t.id);
  if(linked.length)meta.append(elm('span','tag repeat-tag',(t.purchaseBought?'Ready to unblock ':'Blocks ')+linked.length+(linked.length===1?' task':' tasks')));
  if(meta.childElementCount)body.append(meta);
  if(t.tags?.length){const chips=elm('div','task-row-tags');for(const tag of t.tags){const chip=btn('task-tag-chip',tag,()=>{purchaseTag=OW.tagKey(tag);render();});chip.setAttribute('aria-label','Filter purchases by '+tag);chips.append(chip);}body.append(chips);}
  if(t.notes)body.append(elm('div','row-note',t.notes));
  if(t.purchaseBought)end.append(btn('muted-button','Reopen',()=>change(t,{purchaseBought:false},'Purchase reopened.')));
  else{
    const buy=btn('muted-button','Bought ✓',async()=>{if(await change(t,{purchaseBought:true},'Marked bought.'))offerUndo('Purchase marked bought.',()=>change(t,{purchaseBought:false},'Purchase reopened.'));});
    const today=btn('muted-button','Add to Today',async()=>{
      if(await change(t,{purchase:false,purchaseBought:false,status:'open',plan:OW.dateKey(),tags:OW.cleanTags([...(t.tags||[]),'Purchase'])},'Purchase moved to Today.')){
        timelineOffset=0;go('today');offerUndo('Purchase moved to Today.',()=>change(t,{purchase:true,status:'dismissed',plan:''},'Returned to Purchases.'));
      }
    });
    end.append(buy,today);
  }
  const remove=btn('quiet','Remove',async()=>{
    if(linked.length){status('This purchase is linked to a blocked task. Unlink that task first.','error');return;}
    if(await change(t,{purchase:false},'Purchase removed.'))offerUndo('Purchase removed.',()=>change(t,{purchase:true},'Purchase restored.'));
  });end.append(remove);row.append(body,end);return row;
}
function purchasesView(area,group){
  const root=elm('div','purchases-view'),scope=OW.AREAS.includes(area)?area:'work',groups=purchaseGroups(scope);
  const chosen=groups.find(p=>p.id===group),unassigned=group==='unassigned';
  const heading=header(scope,chosen?chosen.title:unassigned?'Unassigned':'Purchases',chosen||unassigned?'purchases/'+scope:'today',chosen||unassigned?'← Purchases':'← Today',btn('primary','＋ Add purchase',()=>openPurchase(null,{area:scope,purchaseGroup:chosen?.id||''})));
  root.append(heading);
  const filters=elm('div','purchase-profiles');
  for(const a of OW.AREAS){
    const count=purchases().filter(t=>t.area===a&&!t.purchaseBought).length;
    const b=btn('muted-button quick-profile-'+a,label(a)+' · '+count,()=>purchaseRoute(a));b.setAttribute('aria-pressed',String(a===scope));filters.append(b);
  }root.append(filters);
  if(chosen)root.append(btn('muted-button','Edit project',()=>openPurchaseProject(scope,chosen)));
  if(!chosen&&!unassigned){
    const h=elm('div','section-head');h.append(elm('h2','','Purchase projects'),btn('muted-button','＋ New project',()=>openPurchaseProject(scope)));root.append(h);
    const grid=elm('div','project-grid');
    for(const g of [...groups,{id:'unassigned',title:'Unassigned'}]){
      const n=purchases().filter(t=>t.area===scope&&!t.purchaseBought&&(g.id==='unassigned'?!purchaseGroup(t):t.purchaseGroup===g.id)).length;
      const b=btn('project '+scope+' '+ 'purchase-project','',()=>purchaseRoute(scope,g.id));
      b.append(elm('span','project-name',g.title),elm('span','count',String(n)));grid.append(b);
    }root.append(grid);
  }
  const search=elm('input','purchase-search');search.type='search';search.placeholder='Search purchases';search.setAttribute('aria-label','Search purchases');search.value=purchaseSearch;
  const content=elm('div'), filter=elm('select','purchase-tag-filter');filter.setAttribute('aria-label','Filter purchases by tag');
  const scoped=purchases().filter(t=>t.area===scope&&(!chosen&&!unassigned||chosen&&t.purchaseGroup===chosen.id||unassigned&&!purchaseGroup(t)));
  const tags=OW.cleanTags(scoped.flatMap(t=>t.tags||[]),500).sort((a,b)=>a.localeCompare(b,'en-GB'));
  if(purchaseTag&&!tags.some(t=>OW.tagKey(t)===purchaseTag))purchaseTag='';
  for(const [value,label] of [['','All tags'],...tags.map(t=>[OW.tagKey(t),t])]){const option=elm('option','',label);option.value=value;filter.append(option);}
  filter.value=purchaseTag;filter.disabled=!tags.length;
  function draw(){
    content.replaceChildren();
    const matches=scoped.filter(t=>(!purchaseTag||t.tags?.some(tag=>OW.tagKey(tag)===purchaseTag))&&[t.title,t.notes,purchaseGroup(t)?.title,...(t.tags||[])].join(' ').toLowerCase().includes(purchaseSearch.toLowerCase())).sort(OW.compare);
    const list=elm('section','list');const head=elm('div','list-head');head.append(elm('h2','','To buy'));list.append(head);
    for(const t of matches.filter(t=>!t.purchaseBought))list.append(purchaseRow(t));
    if(!matches.some(t=>!t.purchaseBought))list.append(elm('p','empty','Nothing to buy here yet.'));content.append(list);
    const bought=matches.filter(t=>t.purchaseBought);if(bought.length){const details=elm('details','disclosure');details.append(elm('summary','','Bought · '+bought.length));for(const t of bought)details.append(purchaseRow(t));content.append(details);}
  }
  search.addEventListener('input',()=>{purchaseSearch=search.value;draw();});filter.addEventListener('change',()=>{purchaseTag=filter.value;draw();});const searchFilters=elm('div','purchase-search-filters');searchFilters.append(search,filter);root.append(searchFilters,content);draw();return root;
}

function render(){
  cancelTodayGesture?.();
  const {view,id}=route(),today=OW.dateKey(),root=$('#views');renderedDay=today;renderedFocus=OW.activeArea(week[OW.dayIndex(today)],new Date());root.replaceChildren();
  const isConnected=!!isLive();
  $('#mode').textContent=mode==='demo'?'Demo':isConnected?(seenAt?(stale?'Sync paused':'Live'):'Connecting'):seenAt?'Sync paused':'Locked';
  syncLabel();$('#refresh').hidden=mode==='demo';$('#archive').hidden=view==='archive';$('#calendar').hidden=view==='calendar';$('#tags').hidden=view==='tags';$('#purchases').hidden=view==='purchases'||(mode==='live'&&!seenAt);
  $('#reconnect').hidden=mode!=='live'||isConnected||!seenAt;
  $('#mode').hidden=!$('#reconnect').hidden;
  if(mode==='live'&&!seenAt){
    if(runningTimer()&&view==='habits')root.append(header('personal','Habits','today','← Today'),timerCards(today,[],true));
    if(runningTimer()&&view!=='habits')root.append(btn('muted-button','Habit timer running',openHabits));
    root.append(header('','Overwatch'),list(isLive()?'Waiting for sync':'Private dashboard',[],{empty:isLive()?'Check your TaskLog or refresh.':'Sign in to view your list.',button:btn('primary',config.client&&config.sheet?'Connect to Google':'Settings',connectSaved)}));return;
  }
  const add=btn('primary','＋ Add task',()=>openTask(null));
  const all=jobs();
  if(view==='purchases'){root.append(purchasesView(id,route().group));return;}
  if(view==='debrief'){renderDebrief(root,all,today);return;}
  if(view==='today'){
    const actions=elm('div','today-actions');
    const incoming=all.filter(t=>t.status==='suggested').length, older=all.filter(t=>t.status==='review').length;
    const inbox=btn('muted-button inbox-link',incoming?'Task inbox · '+incoming+' new':older?'Task inbox · '+older+' to check':'Task inbox',()=>go('inbox'));
    const counts=OW.sectionJobCounts(all.filter(t=>!t.repeat));
    const total=Object.values(counts).reduce((sum,n)=>sum+n,0);
    actions.append(inbox,taskMetric('Total Tasks',total,'backlog'),add);
    const tomorrow=!!timelineOffset, shownDay=tomorrow?nextDay(today):today;
    const order=OW.dayOrders([OW.HEADER,...todayOrderRows],shownDay);
    const planned=OW.orderToday([...all.filter(t=>OW.isToday(t,shownDay)),...delegationReminders(all,shownDay,today)],tomorrow?'':renderedFocus,order,today,tagConfig.wfh);
    root.append(dayTimeline(shownDay,tomorrow),actions,sections(counts),list(tomorrow?'To do tomorrow':'To do today',planned,
      {today,sortable:!tomorrow,scheduled:tomorrow,button:!tomorrow?btn('muted-button','Debrief',()=>go('debrief')):null,empty:tomorrow?'Nothing planned tomorrow.':'Nothing planned today.'}));
    const blocked=all.filter(t=>t.status==='waiting');
    const ready=blocked.filter(t=>blockerLabel(t).blocker?.status==='done').length;
    if(!tomorrow&&blocked.length)root.append(btn('muted-button blocked-overview'+(ready?' blocker-ready':''),'Blocked · '+blocked.length+(ready?' · '+ready+' ready':''),()=>go('blocked')));
    updateClock();return;
  }
  if(view==='blocked'){
    const blocked=all.filter(t=>t.status==='waiting');
    const ready=t=>blockerLabel(t).blocker?.status==='done';
    root.append(header('','Blocked'));
    if(blocked.some(ready))root.append(list('Ready to unblock',blocked.filter(ready).sort(OW.compare),{today,scheduled:true}));
    root.append(list('Waiting',blocked.filter(t=>!ready(t)).sort(OW.compare),{today,scheduled:true,empty:'No tasks waiting on a blocker.'}));return;
  }
  if(view==='manage-tags'){root.append(header('','Manage tags','today','← Settings'),manageTags());root.querySelector('.subhead > button')?.addEventListener('click',openSetup);return;}
  if(view==='tags'){root.append(tagsView(all,today,id,add));updatePlanBar('tags');return;}
  if(view==='habits'){root.append(habitsView(today));return;}
  if(view==='manage-habits'){root.append(header('personal','Manage habits','habits','← Habits'),manageHabits());return;}
  if(view==='recent'){root.append(recentView());return;}
  if(view==='inbox'){root.append(inboxView(all,today));updateSubmission();updatePlanBar('inbox');return;}
  if(view==='recurring'){
    root.append(header('','Recurring tasks'),list('Repeat schedules',all.filter(t=>t.repeat&&t.status!=='dismissed').sort(OW.compare),{today,scheduled:true,manageRepeat:true,empty:'No recurring tasks. Use Add task to make one.'}));return;
  }
  if(view==='calendar'){
    root.append(header('','Calendar'));
    const calendar=elm('section','list'),h=elm('div','list-head calendar-list-head');
    h.append(elm('h2','','Upcoming'),btn('primary','＋ Add event',openCalendarEditor));calendar.append(h);
    const ordered=OWCalendar.merge(events,ownCalendarEvents).filter(e=>e.allDay?(e.end?e.end>today:e.start>=today):OW.dateKey(new Date(e.end||e.start))>=today);
    for(const e of ordered){
      const d=e.allDay?dateAt(e.start):new Date(e.start),n=elm('article','row '+e.area),body=elm('div','row-body'),meta=elm('p','row-meta');
      body.append(elm('h3','row-title',e.title));meta.append(elm('span','tag area',label(e.area)),elm('span','',detailDate.format(d)+' · '+(e.allDay?'All day':clock.format(d))));body.append(meta);n.append(body);
      if(e.id.startsWith(OWCalendar.PREFIX)){
        if(e.google)meta.append(elm('span','','On Google Calendar'));
        else if(mode==='live'){
          const b=btn('muted-button calendar-copy',copyingCalendarEvent===e.id?'Copying…':'Copy to Google',()=>copyCalendarEvent(e));
          b.disabled=!!copyingCalendarEvent;n.append(b);
        }
      }
      calendar.append(n);
    }
    if(calendarCapturedAt){
      const captured=new Date(calendarCapturedAt), age=Date.now()-+captured;
      calendar.insertBefore(elm('p','subtle',(age>32*3600000?'Last calendar snapshot (out of date): ':'Morning brief snapshot: ')+detailDate.format(captured)+' at '+clock.format(captured)),h.nextSibling);
    }
    if(!ordered.length)calendar.append(elm('p','empty',calendarCapturedAt||config.useCalendar?'No upcoming events.':'No morning calendar snapshot yet.'));
    root.append(calendar);return;
  }
  if(view==='archive'){
    const done=OW.archiveRows(all,today).sort((a,b)=>b.doneOn.localeCompare(a.doneOn)||String(b.updated).localeCompare(String(a.updated)));
    root.append(header('','Archive'),list('Completed · last 30 days',done,{today,scope:'archive',empty:'No recent completions.'}));
    const removed=tasks.filter(t=>t.kind==='project'&&!t.purchaseFolder&&t.status==='dismissed').sort(OW.compare);
    if(removed.length){
      const n=elm('section','list removed-projects'), title=elm('div','list-head');title.append(elm('h2','','Removed projects'));n.append(title);
      for(const p of removed){
        const row=elm('div','row '+p.area),body=elm('div','row-body'),restore=btn('quiet restore-project','Restore',()=>change(p,{status:'open'},'Project restored.'));
        body.append(elm('strong','',p.title),elm('div','row-meta',label(p.area)));restore.setAttribute('aria-label','Restore '+p.title);row.append(body,restore);n.append(row);
      }
      root.append(n);
    }
    return;
  }
  const activeProjects=projectsFor(view),activeProjectIds=new Set(activeProjects.map(p=>p.id));
  const unassigned=UNASSIGNED_PROJECTS.get(view);
  const projects=unassigned?[...activeProjects,unassigned]:activeProjects;
  const current=projects.find(x=>x.id===id), name=current?.title||label(view);
  root.append(header(view,name,current?view:'today',current?'← '+label(view):'← Today',add));
  if(current){
    const manage=elm('div','project-manage');
    manage.append(urgencyTag(current));
    if(!isUnassignedProject(current))manage.append(btn('muted-button','Edit project',()=>openProject(view,current)));
    root.append(manage);
  }else{
    root.append(btn('muted-button profile-purchases','Purchases · '+purchases().filter(t=>t.area===view&&!t.purchaseBought).length,()=>purchaseRoute(view)));
    const heading=elm('div','section-head');heading.append(elm('h2','','Projects'),btn('muted-button','＋ New project',()=>openProject(view)));root.append(heading);
    const grid=elm('div','project-grid');
    for(const pr of projects){
      const u=OW.urgency(pr),states=isUnassignedProject(pr)?['open','waiting','delegated','review']:['open','waiting','delegated'];
      const count=all.filter(t=>states.includes(t.status)&&projectContains(t,pr,activeProjectIds)).length;
      const b=btn('project '+view+' '+urgencyTone(u),'',()=>go(view,pr.id)), stats=elm('span','project-stats');
      b.setAttribute('aria-label',pr.title+', '+count+(count===1?' job':' jobs')+', urgency '+u+' of 5');
      b.title='Urgency '+u+' of 5 · '+urgencyNames[u];
      stats.append(elm('span','count',String(count)));
      const arrow=elm('span','project-arrow','›');arrow.setAttribute('aria-hidden','true');stats.append(arrow);
      b.append(elm('span','project-name',pr.title),stats);grid.append(b);
    }
    if(projects.length)root.append(grid);else root.append(elm('p','empty','No projects yet.'));
  }
  const here=all.filter(t=>t.area===view&&(!current||projectContains(t,current,activeProjectIds)));
  root.append(list(current?'Tasks':'All '+label(view).toLowerCase()+' tasks',here.filter(t=>t.status==='open'&&(isUnassignedProject(current)||!t.repeat||OW.isToday(t,today))).sort(OW.compare),{today,scope:view,planning:true,empty:'No open tasks.'}));
  root.append(planBar(view));updatePlanBar(view);
  for(const [state,help] of [
    ['waiting','Something needs to happen before you can continue.'],
    ['delegated','Someone else owns the next step.'],
    ['review','Check whether these still need doing before moving them to To do.']
  ]){
    const items=here.filter(t=>t.status===state).sort(OW.compare);if(!items.length)continue;
    const d=elm('details','disclosure status-group status-'+state),key=view+'/'+(current?.id||'general')+'/'+state;d.open=expanded.has(key);
    d.addEventListener('toggle',()=>{if(d.isConnected){if(d.open)expanded.add(key);else expanded.delete(key);}});
    const content=elm('div','status-content');content.append(elm('p','subtle',help));
    for(const t of items)content.append(taskRow(t,{today,scope:view,historical:state==='review'}));
    d.append(elm('summary','',label(state)+' · '+items.length),content);root.append(d);
  }
}
function picker(){
  const box=$('#calendarPicker');box.replaceChildren();
  if(!calendars.length||!isLive()||!config.useCalendar)return;
  box.append(elm('p','subtle','Choose which calendars appear and where. Unselected calendars aren’t read.'));
  for(const c of calendars){
    const row=elm('label','calendar-row'),sel=elm('select');row.append(elm('span','',c.summaryOverride||c.summary||'Calendar'));
    for(const [v,n] of [['','Don’t show'],...OW.AREAS.map(a=>[a,label(a)])]){const o=elm('option','',n);o.value=v;sel.append(o);}
    sel.value=config.calendars?.[c.id]||'';
    sel.addEventListener('change',()=>{const selected={...(config.calendars||{})};if(sel.value)selected[c.id]=sel.value;else delete selected[c.id];config={...config,calendars:selected};selectionVersion++;put(CFG,config);events=[];render();void refresh();});
    row.append(sel);box.append(row);
  }
}
function openSetup(){
  $('#settingsTools').hidden=mode==='live'&&!seenAt;
  $('#sampleSetting').hidden=mode!=='demo';
  setupForm.elements.showDemoEvents.checked=get(SAMPLES,false);
  setupForm.elements.client.value=config.client||'';setupForm.elements.sheet.value=config.sheet||'';
  setupForm.elements.copyCalendar.checked=!!config.copyCalendar;
  setupForm.elements.useCalendar.checked=!!config.useCalendar;$('#setupError').textContent='';
  $('#logout').hidden=mode!=='live';picker();if(!setup.open)setup.showModal();
}
function connectSaved(){openSetup();if(config.client&&config.sheet)setupForm.requestSubmit();}
$('#reconnect').addEventListener('click',connectSaved);
function loadGis(){
  if(window.google?.accounts?.oauth2)return Promise.resolve();
  if(!gis)gis=new Promise((ok,no)=>{
    const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
    const fail=()=>{clearTimeout(timer);gis=null;script.remove();no(new Error('Google sign-in could not load. Try again.'));};
    const timer=setTimeout(fail,10000);
    script.onload=()=>{clearTimeout(timer);ok();};script.onerror=fail;document.head.append(script);
  });
  return gis;
}
setupForm.addEventListener('submit',async e=>{
  e.preventDefault();const er=$('#setupError');er.textContent='';
  const next=Object.fromEntries(new FormData(setupForm)), client=next.client.trim(), sheet=next.sheet.trim().match(/\/spreadsheets\/d\/([\w-]+)/)?.[1]||next.sheet.trim();
  if(!/^[\w-]+\.apps\.googleusercontent\.com$/.test(client)||!/^[-\w]{15,150}$/.test(sheet)){er.textContent='Enter a valid OAuth web client ID and Google Sheets ID or URL.';return;}
  if(location.protocol!=='https:'&&location.hostname!=='localhost'&&location.hostname!=='127.0.0.1'){er.textContent='Google sign-in requires GitHub Pages (HTTPS) or localhost.';return;}
  const useCalendar=!!next.useCalendar, copyCalendar=!!next.copyCalendar, button=$('button[type=submit]',setupForm);
  const same=mode==='live'&&config.client===client&&config.sheet===sheet, revAtStart=generation;
  if(button.disabled)return;
  let active=true, promptTimer;
  const finish=()=>{if(!active)return false;active=false;clearTimeout(promptTimer);button.disabled=false;return revAtStart===generation;};
  button.disabled=true;
  try{
    await loadGis();
    const oauth=google.accounts.oauth2.initTokenClient({client_id:client,scope:[SCOPE,...(useCalendar?CAL:[]),...(copyCalendar?[CALENDAR_WRITE]:[])].join(' '),include_granted_scopes:false,
      callback:async result=>{
        if(!finish())return;
        if(result.error){er.textContent='Google did not grant access. Check the OAuth origin and test-user settings.';return;}
        if(!google.accounts.oauth2.hasGrantedAllScopes(result,SCOPE)){er.textContent='Sheets permission is needed for live tasks.';return;}
        const previous=config.client===client&&config.sheet===sheet?config.calendars:{};
        if(!same)clearLive();
        else {cancelRequests();generation++;loading=false;syncing=false;pendingRefresh=false;}
        mode='live';put(MODE,mode);token=result.access_token;
        deadline=Date.now()+Math.max(0,Math.min(3600,Number(result.expires_in)||0)-20)*1000;
        calendarAllowed=useCalendar&&google.accounts.oauth2.hasGrantedAllScopes(result,...CAL);
        calendarWriteAllowed=copyCalendar&&google.accounts.oauth2.hasGrantedAllScopes(result,CALENDAR_WRITE);
        config={client,sheet,useCalendar,copyCalendar,calendars:previous||{}};put(CFG,config);retainTabSession();
        $('#logout').hidden=false;status('Connecting…');render();const rev=generation;
        if(calendarAllowed){
          try{
            const items=await pages('https://www.googleapis.com/calendar/v3/users/me/calendarList',{maxResults:'250',fields:'nextPageToken,items(id,summary,summaryOverride,primary)'},'items');
            if(rev!==generation)return;calendars=items;picker();
          }catch(err){if(rev===generation)er.textContent='Calendar list unavailable: '+err.message;}
        }else if(useCalendar)er.textContent='Calendar permission wasn’t granted. Task sync can still work.';
        if(copyCalendar&&!calendarWriteAllowed&&!er.textContent)er.textContent='Google Calendar write permission wasn’t granted. Overwatch events and tasks still work.';
        if(rev!==generation)return;await refresh();
        if(rev===generation&&isLive()&&seenAt&&!stale&&!er.textContent&&(!useCalendar||Object.keys(config.calendars||{}).length))setup.close();
        else if(rev===generation&&!er.textContent&&(!isLive()||!seenAt||stale))er.textContent=banner;
      },
      error_callback:()=>{if(!finish())return;er.textContent='The Google sign-in window did not finish. Allow pop-ups and try again.';}
    });
    if(revAtStart!==generation){finish();return;}
    promptTimer=setTimeout(()=>{if(finish())er.textContent='Google sign-in timed out. Try again.';},120000);
    oauth.requestAccessToken({prompt:same?'':'select_account'});
  }catch(err){if(finish())er.textContent=err.message;}
});

const calendarEditor=$('#calendarEditor'), calendarForm=$('#calendarForm');
function calendarTimeFields(){
  const allDay=calendarForm.elements.allDay.checked;
  $('#calendarTimeFields').hidden=allDay;
  for(const key of ['startTime','endTime','endDay'])calendarForm.elements[key].required=!allDay;
}
function openCalendarEditor(){
  if(!writable())return;
  calendarForm.reset();$('#calendarError').textContent='';
  const day=timelineOffset?nextDay(OW.dateKey()):OW.dateKey();
  calendarForm.elements.startDay.value=day;calendarForm.elements.endDay.value=day;
  calendarTimeFields();calendarEditor.showModal();
}
calendarForm.elements.allDay.addEventListener('change',calendarTimeFields);
calendarForm.elements.startDay.addEventListener('change',()=>{
  if(!calendarForm.elements.endDay.value||calendarForm.elements.endDay.value<calendarForm.elements.startDay.value)
    calendarForm.elements.endDay.value=calendarForm.elements.startDay.value;
});
calendarForm.addEventListener('submit',event=>{
  event.preventDefault();
  const v=calendarForm.elements, error=$('#calendarError'), allDay=v.allDay.checked;
  const start=allDay?v.startDay.value:OWCalendar.fromLondon(v.startDay.value,v.startTime.value);
  const end=allDay?(OW.validDate(start)?nextDay(start):''):OWCalendar.fromLondon(v.endDay.value,v.endTime.value);
  const calendarEvent=OWCalendar.clean({title:v.title.value,area:v.area.value,start,end,allDay});
  if(!calendarEvent){error.textContent=!start||!end?'Choose a valid date and UK time.':'Enter a title and make sure the event ends after it starts.';return;}
  const id=OWCalendar.PREFIX+crypto.randomUUID().replace(/-/g,'');
  if(save([{id,patch:{calendarEvent}}],msg=>{error.textContent=msg;},'Event saved in Overwatch.')){
    calendarEditor.close();void refresh(false);
  }
});
async function copyCalendarEvent(event){
  if(mode!=='live'||copyingCalendarEvent)return;
  if(!isLive()||!calendarWriteAllowed){
    openSetup();
    setupForm.elements.copyCalendar.checked=true;
    $('#setupError').textContent='Connect with Google Calendar copying enabled, then tap Copy to Google again. The event stays saved in Overwatch.';
    return;
  }
  const pending=pendingRows().some(x=>x.batch.some(r=>r[1]===event.id));
  if(pending){status('Wait for the Overwatch event to sync before copying it to Google.');void refresh(false);return;}
  if(!ownCalendarEvents.some(e=>e.id===event.id&&!e.google))return;
  const rev=generation,payload=OWCalendar.payload(event);
  if(!payload.id)return;
  copyingCalendarEvent=event.id;render();
  const url='https://www.googleapis.com/calendar/v3/calendars/primary/events';
  try{
    let result;
    try{result=await googleRequest(url+'?sendUpdates=none',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});}
    catch(e){if(e.status!==409||rev!==generation)throw e;result=await googleRequest(url+'/'+encodeURIComponent(payload.id));}
    if(rev!==generation)return;
    if(result.id!==payload.id||result.status==='cancelled')throw new Error('Google didn’t confirm an active event.');
    if(save([{id:event.id,patch:{calendarGoogle:true}}],()=>status('Copied to Google. Overwatch couldn’t record the confirmation on this device.','error'),'Copied to your primary Google Calendar.'))void refresh();
  }catch(e){
    if(rev!==generation)return;
    if(e.status===401){sessionExpired();status('Your event is saved in Overwatch. Reconnect to Google and retry the copy.','error');}
    else status('Your event is saved in Overwatch. The Google copy couldn’t be confirmed. '+e.message,'error');
  }finally{
    if(rev===generation){copyingCalendarEvent='';render();}
  }
}

$('#brand').addEventListener('click',()=>{timelineOffset=0;go('today');});
$('#archive').addEventListener('click',()=>go('archive'));
$('#calendar').addEventListener('click',()=>go('calendar'));
$('#purchases').addEventListener('click',()=>purchaseRoute(OW.AREAS.includes(route().view)?route().view:'work'));
$('#tags').addEventListener('click',()=>go('tags'));
$('#settings').addEventListener('click',openSetup);
$('#settingsBlocks').addEventListener('click',()=>{setup.close();openBlocks(timelineOffset&&route().view==='today'?nextDay(OW.dateKey()):OW.dateKey());});
$('#settingsPeople').addEventListener('click',()=>{setup.close();openPeople();});
$('#settingsTags').addEventListener('click',()=>{if(!writable())return;setup.close();tagEdit=null;tagManageDraft='';go('manage-tags');});
$('#settingsHabits').addEventListener('click',()=>{if(!writable())return;setup.close();habitOffset=0;go('habits');});
$('#settingsRepeat').addEventListener('click',()=>{setup.close();go('recurring');});
setupForm.elements.showDemoEvents.addEventListener('change',()=>{
  if(mode!=='demo')return;
  put(SAMPLES,setupForm.elements.showDemoEvents.checked);
  events=get(SAMPLES,false)?demoEvents():[];render();
});
$('#refresh').addEventListener('click',()=>isLive()?resume():connectSaved());
$('#demo').addEventListener('click',()=>{setup.close();showDemo();});
$('#logout').addEventListener('click',()=>{clearLive();form.reset();config={};localStorage.removeItem(CFG);setup.close();status('Disconnected. Reopen your private setup link to sync again.');render();});
function closeDialog(d){
  
  if(d===editor&&editBase){
    clearTimeout(editTimer);
    if(!form.elements.title.value.trim())form.elements.title.value=editBase.title;
    const incompleteOwner=form.elements.status.value==='delegated'&&!form.elements.assignee.value&&editBase.status!=='delegated';
    const incompleteRule=form.elements.frequency.value&&!OW.repeatRule({weeks:Number(form.elements.frequency.value),frequency:form.elements.frequency.value,days:new FormData(form).getAll('repeatDay').map(Number),start:form.elements.repeatStart.value});
    const incompleteBlocker=form.elements.status.value==='waiting'&&(editBase.status!=='waiting'||editBlocker!==(editBase.blockedBy||''))&&!batchBlockerValid(editBase.id,editBlocker,editBlockerBatch);
    const incompleteCheckIn=form.elements.status.value==='delegated'&&!form.elements.due.value&&!form.elements.checkIn.value&&(editBase.status!=='delegated'||editBase.due||editBase.checkIn);
    if(incompleteOwner||incompleteRule||incompleteBlocker||incompleteCheckIn){editor.close();return;}
    void saveTask(true);
  }else d.close();
}
for(const d of [editor,setup,projectEditor,blocksDialog,peopleEditor,habitEditor,chatImport,calendarEditor,purchaseEditor,purchaseProjectEditor])for(const b of d.querySelectorAll('.close'))b.addEventListener('click',()=>closeDialog(d));
for(const d of [editor,projectEditor,blocksDialog])d.addEventListener('cancel',e=>{e.preventDefault();closeDialog(d);});
window.addEventListener('hashchange',render);
function resume(){
  updateDayView();updateHabitClock();if(mode!=='live')return;
  cancelRequests(true);void refresh();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume();});
window.addEventListener('pageshow',e=>{if(e.persisted)resume();});
window.addEventListener('focus',resume);
window.addEventListener('online',resume);
window.addEventListener('storage',e=>{
  if(e.key===timerKey()){render();return;}
  if(mode!=='live')return;
  if(e.key===CFG){
    const other=get(CFG,{});
    if(other.sheet!==config.sheet||other.client!==config.client){
      clearLive();config=other;status('Connection changed in another tab. Reconnect to continue.');render();return;
    }
  }
  if(e.key?.startsWith(OUTBOX+config.sheet+'.'))void refresh(false);
});
setInterval(()=>{if(!document.hidden)resume();},20000);
setInterval(updateDayView,5000);
setInterval(()=>{if(!document.hidden)updateHabitClock();},1000);
if(mode==='demo')showDemo();
else{const restored=restoreTabSession();render();if(restored)void refresh();if(config.client)void loadGis().catch(()=>{});}
