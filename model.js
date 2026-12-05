'use strict';
const OW = (() => {
  const HEADER=['operation_id','task_id','recorded_at','patch_json'];
  const AREAS=['work','home','personal'], STATUSES=['open','waiting','delegated','review','suggested','done','dismissed'], PRIORITIES=['normal','top'];
  const TZ='Europe/London', has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const keyRE=/^[A-Za-z0-9_-]{1,100}$/;
  function dateKey(d=new Date()) {
    return new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
  }
  function validDate(x) {
    if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
    const d=new Date(x+'T12:00:00Z'); return Number.isFinite(+d)&&d.toISOString().slice(0,10)===x;
  }
  function clean(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
    const out=Object.create(null);
    if (typeof input.title==='string' && input.title.trim()) out.title=input.title.trim().slice(0,180);
    if (AREAS.includes(input.area)) out.area=input.area;
    if (STATUSES.includes(input.status)) out.status=input.status;
    if (PRIORITIES.includes(input.priority)) out.priority=input.priority;
    if (validDate(input.due)||input.due==='') out.due=input.due;
    if (Number.isInteger(input.urgency) && input.urgency>=1 && input.urgency<=5) out.urgency=input.urgency;
    if (input.kind==='project'||input.kind==='task') out.kind=input.kind;
    if (input.project===''||keyRE.test(input.project||'')&&typeof input.project==='string') out.project=input.project;
    if (validDate(input.plan)||input.plan==='') out.plan=input.plan;
    if (typeof input.notes==='string') out.notes=input.notes.trim().slice(0,1400);
    if (validDate(input.doneOn)||input.doneOn==='') out.doneOn=input.doneOn;
    return out;
  }
  function fold(rows) {
    const tasks=new Map(), seen=new Set();
    if (!HEADER.every((k,i)=>rows?.[0]?.[i]===k)) throw new Error('The TaskLog sheet needs the exact four headers in the setup guide.');
    for (const [op,id,at,json] of rows.slice(1)) {
      if (!keyRE.test(op||'')||!keyRE.test(id||'')||seen.has(op)||typeof json!=='string') continue;
      let patch; try {patch=clean(JSON.parse(json));} catch {continue;}
      if (!Object.keys(patch).length) continue;
      const previous=tasks.get(id);
      if (!previous && (!patch.title || !patch.area)) continue;
      const task={kind:'task',status:'open',priority:'normal',plan:'',project:'',due:'',notes:'',doneOn:'',...previous,...patch,id,updated:at||''};
      if (previous&&patch.kind&&previous.kind!==patch.kind) continue;
      if (patch.status && patch.status!=='done') task.doneOn='';
      if (patch.status==='done'&&!has(patch,'doneOn')) {
        const d=new Date(at); task.doneOn=Number.isFinite(+d)?dateKey(d):'';
      }
      tasks.set(id,task);seen.add(op);
    }
    return [...tasks.values()];
  }
  function urgency(t){return t.urgency||(t.priority==='top'?5:3);}
  function compare(a,b) {
    return urgency(b)-urgency(a)||(a.due||'9999').localeCompare(b.due||'9999')||a.title.localeCompare(b.title,'en-GB');
  }
  function isToday(t,today=dateKey()){
    return t.kind!=='project'&&t.status==='open'&&(!!t.plan&&t.plan<=today||!!t.due&&t.due<=today);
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
    const patch=clean(desired);return Object.fromEntries(Object.entries(patch).filter(([k,v])=>!old||old[k]!==v));
  }
  return {HEADER,AREAS,STATUSES,PRIORITIES,TZ,dateKey,validDate,clean,fold,urgency,compare,isToday,archived,minuteOfDay,startOfDay,patchFor};
})();
if(typeof module!=='undefined') module.exports=OW;
