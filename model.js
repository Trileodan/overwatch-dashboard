'use strict';
const OW = (() => {
  const HEADER=['operation_id','task_id','recorded_at','patch_json'];
  const AREAS=['work','home','personal'], STATUSES=['open','waiting','delegated','review','suggested','done','dismissed'], PRIORITIES=['normal','top'];
  const REOPEN=['open','waiting','delegated','review','suggested'];
  const TZ='Europe/London', has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const keyRE=/^[A-Za-z0-9_-]{1,100}$/;
  function dateKey(d=new Date()) {
    return new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
  }
  function validDate(x) {
    if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
    const d=new Date(x+'T12:00:00Z'); return Number.isFinite(+d)&&d.toISOString().slice(0,10)===x;
  }
  const PEOPLE_ID='overwatch-delegation-names', DEFAULT_PEOPLE=[];
  function cleanPerson(value){
    return typeof value==='string'?value.trim().replace(/\s+/g,' ').slice(0,50):'';
  }
  function people(rows){
    let names=[...DEFAULT_PEOPLE];const seen=new Set();
    for(const [op,id,,value] of rows.slice(1)){
      if(id!==PEOPLE_ID||seen.has(op))continue;
      let list;try{list=JSON.parse(value).names;}catch{continue;}
      if(!Array.isArray(list)||list.length>40||!list.every(x=>typeof x==='string'&&cleanPerson(x)))continue;
      names=[...new Map(list.map(cleanPerson).map(n=>[n.toLowerCase(),n])).values()];seen.add(op);
    }
    return names;
  }
  function repeatRule(input){
    if(!input||!validDate(input.start))return null;
    if(['daily','monthly','annual'].includes(input.frequency))return {frequency:input.frequency,start:input.start};
    if(![1,2].includes(input.weeks)||!Array.isArray(input.days)||!input.days.length||input.days.length>7||!input.days.every(d=>Number.isInteger(d)&&d>=0&&d<=6))return null;
    return {weeks:input.weeks,days:[...new Set(input.days)].sort((a,b)=>a-b),start:input.start};
  }
  function repeatDay(rule,day){
    if(!rule||!validDate(day)||day<rule.start)return false;
    if(rule.frequency==='daily')return true;
    if(rule.frequency==='monthly'||rule.frequency==='annual'){
      if(rule.frequency==='annual'&&day.slice(5,7)!==rule.start.slice(5,7))return false;
      const last=new Date(day.slice(0,8)+'01T12:00:00Z');
      last.setUTCMonth(last.getUTCMonth()+1,0);
      return Number(day.slice(8))===Math.min(Number(rule.start.slice(8)),last.getUTCDate());
    }
    if(!rule.days?.includes(dayIndex(day)))return false;
    const fromMonday=(dayIndex(rule.start)+6)%7;
    return Math.floor(((Date.parse(day)-Date.parse(rule.start))/864e5+fromMonday)/7)%rule.weeks===0;
  }
  function nextRepeat(t,from=dateKey()){
    const rule=t.repeat;if(!rule)return '';
    const stamp=Date.parse(rule.start>from?rule.start:from);
    for(let i=0;i<400;i++){
      const day=new Date(stamp+i*864e5).toISOString().slice(0,10);
      if(repeatDay(rule,day)&&!t.repeatDone?.[day])return day;
    }
    return '';
  }
  function archiveRows(all,today=dateKey()){
    return all.flatMap(t=>[...(archived(t,today)?[t]:[]),...Object.keys(t.repeatDone||{}).filter(d=>t.repeatDone[d]).map(d=>({...t,status:'done',doneOn:d,occurrence:d})).filter(entry=>archived(entry,today))]);
  }
  const STARTER_TAGS=['Purchase','WFH'];
  function tagName(value){
    return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().replace(/^#+\s*/,'').replace(/\s+/g,' ').slice(0,32).trim():'';
  }
  function tagKey(value){return tagName(value).toLocaleLowerCase('en-GB');}
  function cleanTags(values,limit=12){
    if(!Array.isArray(values))return [];
    const out=new Map();
    for(const value of values){const name=tagName(value),key=tagKey(name);
      if(name&&!out.has(key))out.set(key,name);
      if(out.size>=limit)break;
    }
    return [...out.values()];
  }
  const TAGS_ID='overwatch-tag-options-v1';
  function tagOperation(data){
    try{
      const raw=JSON.parse(data)?.tagOption;
      if(!raw||typeof raw.from!=='string'||typeof raw.to!=='string')return null;
      const from=tagKey(raw.from),to=tagName(raw.to);
      if((raw.from&&!from)||(raw.to&&!to)||(!from&&!to))return null;
      return {from,to};
    }catch{return null;}
  }
  function tagSettings(rows){
    const names=new Map(STARTER_TAGS.map(name=>[tagKey(name),name])),seen=new Set();
    let wfh='wfh';
    for(const [op,id,,data] of rows.slice(1)){
      if(id!==TAGS_ID||!keyRE.test(op||'')||seen.has(op))continue;
      const change=tagOperation(data);if(!change)continue;seen.add(op);
      if(change.from)names.delete(change.from);
      const key=tagKey(change.to);
      if(key)names.set(key,change.to);
      if(wfh&&change.from===wfh)wfh=key;
      else if(!wfh&&key==='wfh')wfh=key;
    }
    return {names:[...names.values()],wfh};
  }
  function wfhRank(t,key){return Number(Boolean(key&&t.area==='work'&&t.tags?.some(tag=>tagKey(tag)===key)));}
  function clean(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
    const out=Object.create(null);
    if (typeof input.title==='string' && input.title.trim()) out.title=input.title.trim().slice(0,180);
    if (AREAS.includes(input.area)) out.area=input.area;
    if (STATUSES.includes(input.status)) out.status=input.status;
    if (PRIORITIES.includes(input.priority)) out.priority=input.priority;
    if (validDate(input.due)||input.due==='') out.due=input.due;
    if (validDate(input.checkIn)||input.checkIn==='') out.checkIn=input.checkIn;
    if (validDate(input.checkedThrough)||input.checkedThrough==='') out.checkedThrough=input.checkedThrough;
    if (Number.isInteger(input.urgency) && input.urgency>=1 && input.urgency<=5) out.urgency=input.urgency;
    if (input.kind==='project'||input.kind==='task') out.kind=input.kind;
    // Wishlist entries and their folders use a dismissed backing status so older clients
    // and existing task automations never count or schedule them. These flags distinguish them.
    for(const key of ['purchase','purchaseBought','purchaseFolder','purchaseRemoved'])
      if(typeof input[key]==='boolean')out[key]=input[key];
    if(input.purchaseGroup===''||typeof input.purchaseGroup==='string'&&keyRE.test(input.purchaseGroup))out.purchaseGroup=input.purchaseGroup;
    if(typeof input.purchasePrice==='number'&&Number.isFinite(input.purchasePrice)&&input.purchasePrice>=0&&input.purchasePrice<=1000000)out.purchasePrice=input.purchasePrice;
    if(input.purchasePrice===null)out.purchasePrice=null;
    if (input.project===''||keyRE.test(input.project||'')&&typeof input.project==='string') out.project=input.project;
    if (typeof input.blockedBy==='string'&&(input.blockedBy===''||keyRE.test(input.blockedBy))) out.blockedBy=input.blockedBy;
    if (validDate(input.plan)||input.plan==='') out.plan=input.plan;
    if(typeof input.assignee==='string')out.assignee=cleanPerson(input.assignee);
    if(input.repeat===null)out.repeat=null;
    else if(has(input,'repeat')){const rule=repeatRule(input.repeat);if(rule)out.repeat=rule;}
    if(input.repeatDone&&typeof input.repeatDone==='object'&&!Array.isArray(input.repeatDone)){
      const history=Object.fromEntries(Object.entries(input.repeatDone).slice(0,400).filter(([d,b])=>validDate(d)&&typeof b==='boolean'));
      if(Object.keys(history).length)out.repeatDone=history;
    }
    if(Array.isArray(input.tags))out.tags=cleanTags(input.tags);
    if (typeof input.notes==='string') out.notes=input.notes.trim().slice(0,1400);
    if (REOPEN.includes(input.doneFrom)||input.doneFrom==='') out.doneFrom=input.doneFrom;
    if (validDate(input.doneOn)||input.doneOn==='') out.doneOn=input.doneOn;
    return out;
  }
  function fold(rows) {
    const tasks=new Map(), seen=new Set();
    if (!HEADER.every((k,i)=>rows?.[0]?.[i]===k)) throw new Error('The TaskLog sheet needs the exact four headers in the setup guide.');
    for (const [op,id,at,json] of rows.slice(1)) {
      if (!keyRE.test(op||'')||!keyRE.test(id||'')||seen.has(op)||typeof json!=='string') continue;
      if(id===TAGS_ID){
        const change=tagOperation(json);if(!change)continue;seen.add(op);
        if(change.from)for(const task of tasks.values()){
          if(task.kind==='task'&&task.tags?.some(t=>tagKey(t)===change.from)){
            task.tags=cleanTags(task.tags.flatMap(t=>tagKey(t)===change.from?(change.to?[change.to]:[]):[t]));
          }
        }
        continue;
      }
      let patch; try {patch=clean(JSON.parse(json));} catch {continue;}
      if (!Object.keys(patch).length) continue;
      const previous=tasks.get(id);
      if (!previous && (!patch.title || !patch.area)) continue;
      const task={kind:'task',status:'open',priority:'normal',plan:'',project:'',due:'',checkIn:'',checkedThrough:'',notes:'',doneOn:'',...previous,...patch,id,updated:at||''};
      if(patch.repeatDone){
        task.repeatDone={...previous?.repeatDone};
        for(const [d,done] of Object.entries(patch.repeatDone)){if(done)task.repeatDone[d]=true;else delete task.repeatDone[d];}
      }
      if (previous&&patch.kind&&previous.kind!==patch.kind) continue;
      if (patch.status && patch.status!=='done') {task.doneOn='';task.doneFrom='';}
      if (patch.status==='done'&&!has(patch,'doneOn')) {
        const d=new Date(at); task.doneOn=Number.isFinite(+d)?dateKey(d):'';
      }
      tasks.set(id,task);seen.add(op);
    }
    return [...tasks.values()];
  }
  function recent(rows,tasks){
    const map=new Map(tasks.filter(t=>t.kind==='task').map(t=>[t.id,t])), history=[], seen=new Set(), last=new Map();
    for(const [op,id,at,data] of rows.slice(1)){
      const task=map.get(id);
      if(!task||!keyRE.test(op||'')||seen.has(op)||!Number.isFinite(Date.parse(at)))continue;
      let raw;try{raw=JSON.parse(data);}catch{continue;}
      const p=clean(raw), prev=last.get(id);
      if(!Object.keys(p).length||(!prev&&(!p.title||!p.area))||p.kind==='project')continue;
      seen.add(op);
      const state={status:'open',plan:'',due:'',...prev,...p};
      last.set(id,state);
      const fromBrief=raw.via==='brief'||(!prev&&p.status==='suggested'&&/^brief-/.test(id));
      const via=raw.via==='app'?'Dashboard':raw.via==='chat'?'Overwatch chat':fromBrief?'Morning brief':'Overwatch log';
      let action;
      if(!prev)action=p.status==='suggested'?'Suggested':p.status==='review'?'Imported for review':'Added';
      else if(p.repeatDone)action=Object.values(p.repeatDone).some(Boolean)?'Repeat completed':'Repeat completion undone';
      else if(p.status&&p.status!==prev.status)action=p.status==='done'?'Completed':p.status==='dismissed'?'Dismissed':prev.status==='done'?'Reopened':p.status==='open'?'Kept':p.status==='waiting'?'Blocked':p.status==='delegated'?'Delegated':'Status updated';
      else if(has(p,'plan')&&p.plan!==prev.plan)action=p.plan?'Scheduled for '+p.plan:'Removed from schedule';
      else if(has(p,'due')&&p.due!==prev.due)action=p.due?'Deadline set to '+p.due:'Deadline removed';
      else if(Object.keys(p).some(k=>JSON.stringify(p[k])!==JSON.stringify(prev[k])))action='Edited';
      if(action)history.push({title:state.title,area:state.area,at,action,via,notes:fromBrief?(p.notes||''):''});
    }
    return history.reverse().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,30);
  }
  function urgency(t){return t.urgency||(t.priority==='top'?5:3);}
  function compare(a,b) {
    return urgency(b)-urgency(a)||(a.due||'9999').localeCompare(b.due||'9999')||a.title.localeCompare(b.title,'en-GB');
  }
  const BLOCK_ID='overwatch-time-blocks-';
  function dayIndex(day){return new Date(day+'T12:00:00Z').getUTCDay();}
  function cleanBlocks(input){
    if(!Array.isArray(input)||input.length>24)return null;
    const sorted=[];
    for(const b of input){
      if(!b||!AREAS.includes(b.area)||!Number.isInteger(b.start)||!Number.isInteger(b.end)||b.start<0||b.end>1440||b.start>=b.end)return null;
      sorted.push({area:b.area,start:b.start,end:b.end,...(b.area==='work'&&b.focus==='wfh'?{focus:'wfh'}:{})});
    }
    sorted.sort((a,b)=>a.start-b.start);
    return sorted.some((b,i)=>i&&b.start<sorted[i-1].end)?null:sorted;
  }
  function schedule(rows){
    const week=Array.from({length:7},()=>[]), seen=new Set();
    for(const row of rows.slice(1)){
      const [op,id,,payload]=row;
      if(typeof id!=='string'||!id.startsWith(BLOCK_ID)||!/^[0-6]$/.test(id.slice(BLOCK_ID.length))||seen.has(op))continue;
      let blocks;try{blocks=cleanBlocks(JSON.parse(payload)?.blocks);}catch{continue;}
      if(!blocks)continue;
      seen.add(op);week[Number(id.slice(BLOCK_ID.length))]=blocks;
    }
    return week;
  }
  function activeArea(blocks,now){const min=minuteOfDay(now),b=blocks?.find(b=>b.start<=min&&min<b.end);return b?.focus||b?.area||'';}
  function compareForPeriod(a,b,area,wfh='wfh'){
    const urgent=Number(urgency(b)===5)-Number(urgency(a)===5);
    if(urgent)return urgent;
    if(!area||urgency(a)===5)return compare(a,b);
    if(area==='wfh'){const diff=wfhRank(b,wfh)-wfhRank(a,wfh);if(diff)return diff;area='work';}
    return Number(b.area===area)-Number(a.area===area)||compare(a,b);
  }
  const ORDER_ID='overwatch-today-order-';
  function dayOrders(rows,today=dateKey()){
    const id=ORDER_ID+today,seen=new Set();let ids=[];
    for(const [op,key,,data] of rows.slice(1)){
      if(key!==id||!keyRE.test(op||'')||seen.has(op))continue;
      let raw;try{raw=JSON.parse(data)?.todayOrder;}catch{continue;}
      if(!Array.isArray(raw)||raw.length>300||raw.some(x=>typeof x!=='string'||!keyRE.test(x)))continue;
      ids=[...new Set(raw)];seen.add(op);
    }
    return ids;
  }
  function effectiveUrgency(t,day=dateKey()){
    return t.kind!=='project'&&t.status==='open'&&validDate(day)&&t.due===day?5:urgency(t);
  }
  function orderToday(items,area,manual=[],day=dateKey(),wfh='wfh'){
    const pos=new Map(manual.map((id,i)=>[id,i]));
    const rank=t=>({...t,urgency:effectiveUrgency(t,day)});
    return items.map(t=>[t,rank(t)]).sort(([a,ra],[b,rb])=>
      (pos.get(a.id)??Infinity)-(pos.get(b.id)??Infinity)||compareToday(ra,rb,area,wfh)).map(([t])=>t);
  }
  function isPurchase(t){return t.kind!=='project'&&t.purchase===true&&t.status==='dismissed';}
  function purchaseFolders(items,area){return items.filter(t=>t.kind==='project'&&t.purchaseFolder===true&&!t.purchaseRemoved&&t.area===area).sort((a,b)=>a.title.localeCompare(b.title,'en-GB'));}
  function sectionJobCounts(items){
    const counts={work:0,home:0,personal:0};
    for(const t of items)if(t.kind!=='project'&&!isPurchase(t)&&AREAS.includes(t.area)&&['open','waiting','delegated'].includes(t.status))counts[t.area]++;
    return counts;
  }
  function compareToday(a,b,area,wfh='wfh'){
    const urgent=Number(urgency(b)===5)-Number(urgency(a)===5);
    return urgent||(area==='wfh'&&urgency(a)!==5?wfhRank(b,wfh)-wfhRank(a,wfh):0)||Number(!!b.repeat)-Number(!!a.repeat)||compareForPeriod(a,b,area,wfh);
  }
  const HABIT_ID='overwatch-habit-';
  function addDays(day,n){return new Date(Date.parse(day)+n*864e5).toISOString().slice(0,10);}
  function weekStart(day){return addDays(day,-((dayIndex(day)+6)%7));}
  function habitEntry(value){
    if(!value||typeof value.activity!=='string'||!validDate(value.day)||!Number.isInteger(value.minutes)||value.minutes<1||value.minutes>1440)return null;
    const activity=value.activity.trim().replace(/\s+/g,' ').slice(0,42);
    return activity?{activity,day:value.day,minutes:value.minutes}:null;
  }
  const HABIT_OPTIONS_ID=HABIT_ID+'options-v1';
  function habitName(value){
    if(typeof value!=='string')return '';
    const name=value.trim().replace(/\s+/g,' ').slice(0,42);
    return name===':other'?'':name;
  }
  function habitOptions(rows){
    const options=new Map(),seen=new Set();
    for(const [op,id,,json] of rows.slice(1)){
      if(id!==HABIT_OPTIONS_ID||!keyRE.test(op||'')||seen.has(op))continue;
      let value;try{value=JSON.parse(json)?.habitOption;}catch{continue;}
      const activity=habitName(value?.activity);
      if(!activity||typeof value.active!=='boolean')continue;
      seen.add(op);options.set(activity.toLowerCase(),{activity,active:value.active});
    }
    return [...options.values()];
  }
  function habits(rows){
    const log=new Map(), seen=new Set();
    for(const [op,id,at,data] of rows.slice(1)){
      if(!keyRE.test(op||'')||!keyRE.test(id||'')||!id.startsWith(HABIT_ID)||seen.has(op))continue;
      let raw;try{raw=JSON.parse(data);}catch{continue;}
      if(raw?.habitDeleted===true)log.delete(id);
      else {const entry=habitEntry(raw?.habit);if(!entry)continue;log.set(id,{...entry,id,at});}
      seen.add(op);
    }
    return [...log.values()].sort((a,b)=>b.day.localeCompare(a.day)||String(b.at).localeCompare(String(a.at))||a.id.localeCompare(b.id));
  }
  function isRepeatOccurrence(t,day=dateKey()){
    return !!t.repeat&&(repeatDay(t.repeat,day)||t.due===day)&&!t.repeatDone?.[day];
  }
  function delegationCheck(t,day=dateKey(),includeOverdue=false){
    if(t.kind==='project'||t.status!=='delegated')return '';
    return [t.checkIn,t.due].filter(d=>validDate(d)&&d>(t.checkedThrough||'')&&(includeOverdue?d<=day:d===day)).sort().pop()||'';
  }
  function isToday(t,today=dateKey()){
    return t.kind!=='project'&&t.status==='open'&&
      (t.repeat?isRepeatOccurrence(t,today):t.plan===today||t.due===today);
  }
  function archived(t,today=dateKey()){
    const days=(Date.parse(today)-Date.parse(t.doneOn))/864e5;
    return t.kind!=='project'&&t.status==='done'&&days>=0&&days<30;
  }
  function minuteOfDay(date=new Date()) {
    const parts=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date);
    const n=(k)=>Number(parts.find(p=>p.type===k).value);
    return n('hour')*60+n('minute')+n('second')/60;
  }
  function startOfDay(date=new Date()){
    const key=dateKey(date); let time=Date.parse(key+'T12:00:00Z')-minuteOfDay(new Date(key+'T12:00:00Z'))*60000;
    // Correct for the offset at midnight on clock-change days.
    for(let i=0;i<3;i++){
      const d=new Date(time), diff=(Date.parse(dateKey(d))-Date.parse(key))/60000+minuteOfDay(d);
      if(!diff)break;time-=diff*60000;
    }
    return new Date(time);
  }
  function patchFor(old,desired) {
    const patch=clean(desired);return Object.fromEntries(Object.entries(patch).filter(([k,v])=>!old||(k==='repeat'?JSON.stringify(old.repeat??null)!==JSON.stringify(v):k==='tags'?JSON.stringify(old.tags??[])!==JSON.stringify(v):old[k]!==v)));
  }
  return {HEADER,AREAS,STATUSES,PRIORITIES,TZ,dateKey,validDate,clean,fold,urgency,effectiveUrgency,compare,isToday,delegationCheck,isRepeatOccurrence,archived,minuteOfDay,startOfDay,patchFor,BLOCK_ID,dayIndex,cleanBlocks,schedule,activeArea,compareForPeriod,PEOPLE_ID,DEFAULT_PEOPLE,cleanPerson,people,repeatRule,repeatDay,nextRepeat,archiveRows,compareToday,ORDER_ID,dayOrders,orderToday,sectionJobCounts,isPurchase,purchaseFolders,recent,habits,HABIT_ID,HABIT_OPTIONS_ID,habitOptions,habitName,habitEntry,addDays,weekStart,STARTER_TAGS,TAGS_ID,tagSettings,tagName,tagKey,cleanTags};
})();
if(typeof module!=='undefined') module.exports=OW;
