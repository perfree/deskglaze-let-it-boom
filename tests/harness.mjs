// Drive the real API 11 JS runtime with a virtual clock and record draw
// operations. Used by the regression tests and by the offline preview.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';

export const root=resolve(import.meta.dirname,'..');
const host=process.env.DESKGLAZE_SOURCE || resolve(root,'../perfree-dock');
const script=file=>new vm.Script(readFileSync(file,'utf8'),{filename:file});
const runtime=script(resolve(host,'src/plugin/runtime.js'));
const platform=script(resolve(host,'src/plugin/platform.js'));
const plugin=script(resolve(root,'main.js'));

export function monitor(w=1920,h=1080,id='home',extra={}) {
  const icon=Math.min(h*.052,w*.065);
  return {w,h,hz:60,full:false,id,home:id==='home',idle:false,saver:false,scale:1,
    dock:{pos:0,items:Array.from({length:9},(_,i)=>({
      kind:'app',id:i+1,x:w/2+(i-4)*icon*1.24-icon/2,y:h-icon*1.54,w:icon,h:icon
    }))}, ...extra};
}
export function session(screens=[monitor()],settings={}) {
  const timers=new Map(),layers=new Map(),sounds=[],pokes=[],errors=[],history=[],puts={};
  let now=0;
  const ctx=vm.createContext({Date:{now:()=>now}});
  const native={
    saved:'{}',
    request(raw) {
      const {seq}=JSON.parse(raw);
      timers.set(-seq,{time:now,fn:()=>event('response',{seq,value:true})});
      return true;
    },
    layer(name,raw) {
      const v=JSON.parse(raw);
      if(v) layers.set(name,{...layers.get(name),...v});
      else layers.delete(name);
      history.push({name,at:now,v});
    },
    poke(id,x,y,screen){pokes.push({id,x,y,screen,at:now});},
    put(id,raw){puts[id]=JSON.parse(raw);},
    sound(id,raw) {
      sounds.push({...JSON.parse(raw),at:now});
      timers.set(-id,{time:now,fn:()=>app.done(id,true,0,String(id))});
    },
    timer(id,ms){timers.set(id,{time:now+Math.max(4,Math.floor(ms)),fn:()=>app.fire(id)});},
    untimer(id){timers.delete(id);},
    log:(level,text)=>errors.push([level,text]),
    fail:e=>errors.push(String(e))
  };
  const app=runtime.runInContext(ctx)(native, JSON.stringify({
    api:11,level:11,perms:['sound','layer'],id:'let-it-boom',lang:'zh',sets:settings
  }),platform.runInContext(ctx));
  const event=(name,data={})=>app.event(name,JSON.stringify(data));
  const layout=all=>event('space',{...all[0],screens:all});
  const click=()=>event('act',{act:'boom',text:''});
  function at(t) {
    while(timers.size) {
      const [id,task]=Array.from(timers).sort((a,b)=>a[1].time-b[1].time)[0];
      if(task.time>t) break;
      timers.delete(id);
      now=task.time;
      task.fn();
    }
    now=t;
    return Array.from(layers.values());
  }
  plugin.runInContext(ctx);
  if(screens.length) layout(screens);
  at(0);
  return {event,layout,click,at,layers,sounds,pokes,history,timers,errors,puts};
}
