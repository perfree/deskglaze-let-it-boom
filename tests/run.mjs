import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {root,session,monitor} from './harness.mjs';

function idle(s,t) {
  s.at(t);
  assert.deepEqual(s.errors,[]);
  assert.equal(s.layers.size,0);
  assert.equal(s.timers.size,0);
}
for (const [w,h,scale] of [[1920,1080,1],[2048,1280,1.25],[3840,2160,1],[2560,1440,1.5],[3440,1440,1],[1080,1920,1],[5120,1440,1]]) {
  const s=session([monitor(w,h,'home',{scale})]);
  assert.equal(s.puts[0].act,'boom');
  assert.equal(s.puts[6].dock.fuse.act,'boom');
  s.click();
  s.at(2200);
  assert.equal(s.layers.get('sky').w,w);
  const parts=s.layers.get('bunny').draw;
  assert.ok(parts[0].includes('2 2 3 gust.png'));
  assert.ok(parts[1].includes('2 2 2 gust.png'));
  assert.ok(parts[2].includes('2 2 0 gust.png'));
  idle(s,5900);
  assert.equal(s.pokes.length,9);
  assert.ok(s.pokes[0].id < 5 && s.pokes[0].at<s.pokes.at(-1).at);
  const audio=s.sounds.filter(a=>a.op==='play');
  assert.deepEqual(audio.map(a=>a.source),['click.wav','boom.wav','rumble.wav','camera.wav']);
  for (const [i,ms] of [748,1180,1420,2460].entries()) assert.ok(Math.abs(audio[i].at-ms)<5);
  for(const {v} of s.history) {
    if(!v) continue;
    if('hit' in v) assert.equal(v.hit,false);
    assert.ok(!/NaN|Infinity|undefined/.test(JSON.stringify(v)));
    if(!v.draw) continue;
    assert.ok(v.draw.length<=500);
    for(const op of v.draw) {
      const [type,...args]=op.split(' ');
      const count={rect:5,circle:3,line:5,sprite:7,ring:5}[type];
      assert.ok(count && args.slice(0,count).every(n=>Number.isFinite(+n)&&Math.abs(+n)<=4000),op);
      if(type==='sprite'){
        assert.ok(existsSync(resolve(root,args[7])));
        assert.ok(+args[6]>=0 && +args[6]<args[4]*args[5] && Math.abs(+args[2])>0 && +args[3]>0,op);
      }
    }
  }
  console.log(w+'x'+h+' @ '+scale+': '+s.history.filter(n=>n.name==='sky' && n.v?.draw).length+' scene draws');
}
// The ear roots stay fixed as the pressure front passes. Check motion
// against the actual display geometry, including the secondary display.
for(const [w,h,scale] of [[2048,1280,1.25],[1920,1080,1],[1080,1920,1],[3840,2160,1]]) {
  const screen=monitor(w,h,'home',{scale});
  function trace(gentle) {
    const s=session([screen],{gentle,volume:'0'});
    s.click();
    idle(s,5900);
    return s.history.filter(f=>f.name==='bunny'&&f.v?.draw?.[0]?.includes('gust.png'))
      .map(({at,v:{draw}})=>({at,body:draw[2],angles:draw.slice(0,2).map(d=>Number(d.split(' ').at(-1)))}));
  }
  const frames=trace('0'), reduced=trace('1');
  const rest=frames[0].angles;
  const size=Math.min(h*.465,w*.54);
  assert.ok(frames[0].at<1180);
  const first=[0,1].map(i=>frames.find(f=>f.angles[i]!==rest[i]).at);
  const distance=Math.hypot(.606*w-size*(1.025-220/627),.253*h-size*(.802-226/627));
  const impact=1170+460*distance/Math.hypot(w,h);
  assert.ok(first[0]>=impact && first[0]<impact+60 && first[0]<first[1]);
  const inWind=frames.filter(f=>f.at>=1180 && f.at<4600);
  assert.equal(new Set(inWind.map(f=>f.body)).size,1);
  for(const i of [0,1]) {
    const peak=seq=>Math.max(...seq.map(f=>f.angles[i]-rest[i]));
    assert.ok(peak(frames)>75 && peak(reduced)>60 && peak(reduced)<72);
    const held=reduced.filter(f=>f.at>1900 && f.at<3800).map(f=>f.angles[i]);
    assert.ok(Math.max(...held)-Math.min(...held)<5);
    assert.ok(reduced.every(f=>f.angles[i]>=rest[i]));
    assert.ok(frames.some(f=>f.at>3850 && f.angles[i]<rest[i]-5));
  }
  assert.deepEqual(frames.at(-1).angles,rest);
  assert.ok(frames.at(-1).body.includes('2 2 1 gust.png'));
}
// Every frame is a new cell. Neither the blast nor the shutter changes
// camera size, and each sheet is requested before its first visible draw.
{
  const s=session();
  s.click();
  idle(s,5900);
  const cells=new Set(), queued=new Map(), sizes=new Set();
  let last=-1;
  for(const {name,v,at} of s.history) {
    if(!v?.draw || name==='bunny') continue;
    const op=v.draw.find(o=>o.includes('cloud'));
    if(!op) continue;
    const [,x,y,w,h,cols,rows,index,file]=op.split(' ');
    assert.equal(+w,2*h);
    assert.equal(+cols*rows,8);
    if(name==='queue' || at===0) {
      assert.equal(v.opacity,0);
      queued.set(file,at);
      continue;
    }
    assert.ok(queued.get(file)<at,file);
    const frame=Number(file.slice(5,7))*8+Number(index);
    assert.ok(frame>=last);
    last=frame;
    cells.add(frame);
    sizes.add(w);
  }
  assert.equal(sizes.size,1);
  assert.equal(cells.size,88);
  assert.equal(queued.size,11);
}
for(const e of ['system.lock','system.suspend','fullscreen.changed','unload','set','click','disconnect']) {
  const s=session();
  s.click();s.at(1490);
  if(e==='click') s.click();
  else if(e==='disconnect') s.layout([monitor(1280,720,'replacement')]);
  else s.event(e,e==='fullscreen.changed'?true:{});
  idle(s,1520);
  assert.equal(s.sounds.at(-1).op,'stopAll');
  const length=s.history.length;
  idle(s,6500);
  assert.equal(s.history.length,length);
}
{
  const s=session([monitor(),monitor(2560,1440,'other',{saver:true})],{volume:'0',gentle:'1',display:'other'});
  s.click();s.at(1440);
  assert.equal(s.layers.get('sky').screen,'other');
  idle(s,5950);
  assert.equal(s.sounds.length+s.pokes.length,0);
  assert.ok(s.history.filter(n=>n.name==='sky').length<43);
}
{
  const s=session([monitor(1920,1080,'home',{full:true})]);
  s.click();idle(s,1000);
  s.layout([monitor()]);s.click();s.at(2700);
  s.event('system.lock');s.click();idle(s,2800);
  s.event('system.unlock');s.click();s.at(5000);
  assert.equal(s.layers.size,3);
  assert.equal(s.layers.get('queue').opacity,0);
  idle(s,9000);
}
for (const pos of [1,2]) {
  const screen=monitor();
  screen.dock.pos=pos;
  screen.dock.items.forEach((item,i)=>{
    item.x=pos===1 ? 12 : screen.w-64;
    item.y=250+64*i;
  });
  const s=session([screen]);
  s.click();
  idle(s,6000);
  assert.ok(s.pokes.length && s.pokes.every(p=>pos===1 ? p.x>0 : p.x<0));
}
{
  const s=session([monitor()],{poke:'0'});
  s.click();
  idle(s,6000);
  assert.equal(s.pokes.length,0);
}
console.log('API 11 checks passed');
