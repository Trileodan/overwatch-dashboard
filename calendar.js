'use strict';
const OWCalendar=(()=>{
  const PREFIX='overwatch-calendar-event-', VALID_ID=/^overwatch-calendar-event-[0-9a-f]{32}$/;
  const london=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const stamp=(v)=>typeof v==='string'&&v.includes('T')&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():'';
  function fromLondon(day,time){
    if(!OW.validDate(day)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return '';
    const naive=Date.parse(day+'T'+time+':00Z');
    for(const shifted of [naive-3600000,naive]){
      const p=Object.fromEntries(london.formatToParts(new Date(shifted)).map(({type,value})=>[type,value]));
      if(p.year+'-'+p.month+'-'+p.day===day&&p.hour+':'+p.minute===time)return new Date(shifted).toISOString();
    }
    return '';
  }
  function clean(value){
    if(!value||!OW.AREAS.includes(value.area)||typeof value.title!=='string'||!value.title.trim())return null;
    const allDay=value.allDay===true, parse=allDay?(v)=>OW.validDate(v)?v:'':stamp;
    const start=parse(value.start),end=parse(value.end);
    if(!start||!end||end<=start)return null;
    return {title:value.title.trim().slice(0,180),area:value.area,start,end,allDay};
  }
  function rows(values){
    const states=new Map(),seen=new Set();
    for(const [op,id,,payload] of values.slice(1)){
      if(!op||!VALID_ID.test(String(id))||seen.has(op))continue;
      let p;try{p=JSON.parse(payload);}catch{continue;}
      if(!p||typeof p!=='object')continue;
      seen.add(op);
      const old=states.get(id);if(old?.removed)continue;
      if(p.calendarRemoved===true){states.set(id,{removed:true});continue;}
      const data=clean(p.calendarEvent);
      if(!old&&data)states.set(id,{id,...data,calendar:'Overwatch'});
      else if(old&&p.calendarGoogle===true)states.set(id,{...old,google:true});
    }
    return [...states.values()].filter(x=>!x.removed);
  }
  function googleId(id){return VALID_ID.test(id)?'ov'+id.slice(PREFIX.length):'';}
  function payload(event){
    const time=(v)=>event.allDay?{date:v}:{dateTime:v,timeZone:'Europe/London'};
    return {id:googleId(event.id),summary:event.title,start:time(event.start),end:time(event.end),visibility:'private'};
  }
  const key=(e)=>JSON.stringify([e.title.trim().toLowerCase(),e.allDay?e.start:stamp(e.start),e.allDay?e.end:stamp(e.end)]);
  function merge(imported,own){
    const byGoogleId=new Map(own.filter(e=>e.google).map(e=>[googleId(e.id),e]));
    const exported=new Map(own.filter(e=>e.google).map(e=>[key(e),e]));
    const eclipsed=new Set();
    const feed=imported.map(e=>{
      const copy=byGoogleId.get(e.googleEventId)||exported.get(key(e));
      if(!copy)return e;
      eclipsed.add(copy.id);
      return {...e,id:copy.id,area:copy.area,google:true,calendar:'Google Calendar'};
    });
    return [...feed,...own.filter(e=>!eclipsed.has(e.id))].sort((a,b)=>a.start.localeCompare(b.start)||a.title.localeCompare(b.title));
  }
  return {PREFIX,fromLondon,clean,rows,googleId,payload,merge};
})();
