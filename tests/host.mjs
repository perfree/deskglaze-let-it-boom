// Integration test using the local DeskGlaze QuickJS host without opening
// the shell, playing audio on the test machine or changing installed settings.
import {spawn} from 'node:child_process';
import {mkdtempSync, rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
const root=resolve(import.meta.dirname,'..');
const host=resolve(process.argv[2] || resolve(process.env.DESKGLAZE_SOURCE || resolve(root,'../perfree-dock'),'target/debug/deskglaze.exe'));
const temp=mkdtempSync(resolve(tmpdir(),'boom-host-'));
const proc=spawn(host,['--plugin-host'],{windowsHide:true,cwd:temp,stdio:['pipe','pipe','inherit']});
const id='let-it-boom';
const send=m=>proc.stdin.write(JSON.stringify({id,...m})+'\n');
const event=(name,data)=>send({t:'event',name,data});
const stream=createInterface({input:proc.stdout});
const errors=[], frames=[], removed=new Set();
let pokes=0;
stream.on('line',line=>{
  const msg=JSON.parse(line);
  if(msg.t==='rpc'){
    const {seq}=JSON.parse(msg.body);
    event('response',{seq,value:true});
  }
  if(msg.t==='error'||msg.t==='log') errors.push(msg);
  if(msg.t==='poke') pokes++;
  if(msg.t==='layer') {
    if(!msg.v) removed.add(msg.name);
    else if(msg.v.draw) frames.push(msg.v.draw);
  }
});
const exited=new Promise((ok,no)=>{proc.on('error',no);proc.on('exit',ok);});
try{
  send({t:'load',dir:root,file:'main.js',data:temp,perms:['layer','sound'],sets:{volume:'35'},lang:'zh',api:11,level:11,quiet:true,rev:1});
  const screen={w:1920,h:1080,id:'monitor',home:true,hz:60,scale:1,full:false,saver:false,idle:false,
    dock:{pos:0,items:[{kind:'app',id:44,x:930,y:990,w:48,h:48}]}};
  event('space',{...screen,screens:[screen]});
  event('act',{act:'boom',text:''});
  const finish=setTimeout(()=>proc.stdin.end(),6400);
  const status=await exited;
  clearTimeout(finish);
  console.log({status,frames:frames.length,removed:[...removed],pokes,errors});
  assert.equal(status,0);
  assert.deepEqual(errors,[]);
  assert.ok(frames.length>45);
  assert.equal(pokes,1);
  assert.ok(removed.has('bunny') && removed.has('sky') && removed.has('queue'));
  for(let i=0;i<11;i++) {
    const sheet='cloud'+String(i).padStart(2,'0')+'.jpg';
    assert.ok(frames.some(draw=>draw.length>1 && JSON.stringify(draw).includes(sheet)),sheet);
  }
  for(const i of [0,1]) assert.ok(frames.some(d=>JSON.stringify(d).includes('2 2 '+i+' bunny.png')));
  const actor=frames.filter(d=>d[0]?.includes('2 2 3 gust.png'));
  for(const i of [0,1]) {
    assert.ok(actor.some(d=>d[2].includes('2 2 '+i+' gust.png')));
    assert.ok(new Set(actor.map(d=>d[i].split(' ').at(-1))).size>20);
  }
} finally {
  if(proc.exitCode===null) proc.kill();
  rmdirSync(temp);
}
