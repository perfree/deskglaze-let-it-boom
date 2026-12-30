// DeskGlaze API 11. Clock times below are in milliseconds from the click.
// Use a single full-screen surface so smoke, streaks and light share one readback.
const HIT = 1180, SNAP = 2460, HOLD = 100, FADE = 4940, END = 5800;
const FPS = 24, CELLS = 8, PAGES = 11;
const clamp = v => Math.max(0, Math.min(1, v));
const progress = (t, begin, end) => clamp((t - begin) / (end - begin));
const ease = v => v * v * (3 - 2 * v);
const ramp = (t, begin, end) => ease(progress(t, begin, end));
const q = n => Math.round(n * 10) / 10;
const ink = (color, a) => '#' + color + Math.round(clamp(a)*255).toString(16).padStart(2,'0');
const gentleMode = () => desk.settings.gentle === '1';
const volume = () => clamp(Number(desk.settings.volume ?? 35) / 100);
let space, current, locked = false, suspended = false;

function stage(screen) {
  const {w,h} = screen;
  // Canvas numbers are capped at 4000. On high resolution displays compose
  // inside the central part of the layer and scale around its native centre.
  const scale = Math.max(1, w/2700, h/1780);
  const W = w/scale, H = h/scale;
  const left = (w-W)/2, top = (h-H)/2;
  const size = Math.min(h*.465, w*.54);
  return {
    screen:screen.id || '', w, h, W, H, left, top, scale, size,
    cx:left+.394*W, cy:top+.747*H, unit:Math.min(H,W*.86),
    bunnyX:w-size*1.025, bunnyY:h-size
  };
}

function debris() {
  // Stable trajectories for this shot. No per-frame random jitter.
  let seed = 5137;
  function next() {
    seed = Math.imul(seed,1664525)+1013904223|0;
    return (seed>>>0)/4294967296;
  }
  return Array.from({length:104}, (_,i) => {
    const angle = next()*Math.PI*2, speed = .42+next()*1.7;
    return {
      vx:Math.cos(angle)*speed, vy:Math.sin(angle)*speed*.76-.32,
      delay:next()*.24, spin:next()*20-10, life:.54+next()*1.24,
      x:next(), y:next(), depth:.18+next()**2, dark:i%5===1
    };
  });
}

// Make the pressure front reach the nearest icons first, even on a side Dock.
function impulses(s, dock) {
  if (!dock?.items || desk.settings.poke==='0' || gentleMode()) return [];
  const targets = [];
  for (const item of dock.items) {
    if (item.kind!=='app' && item.kind!=='group') continue;
    const dx = item.x+item.w/2-s.w*.394, dy = item.y+item.h/2-s.h*.747;
    const dist = Math.hypot(dx,dy) || 1;
    const strength = Math.min(item.w,item.h)*.52;
    const x = dock.pos === 0 ? dx/dist : dock.pos === 1 ? 1 : -1;
    const y = dock.pos === 0 ? -1 : dy/dist;
    targets.push({id:item.id, time:HIT+460*dist/Math.hypot(s.w,s.h),
      vector:{x:q(x*strength), y:q(y*strength), screen:s.screen}});
  }
  return targets.sort((a,b)=>a.time-b.time).slice(0,48);
}

function halo(ops,x,y,r,color,strength,steps) {
  // Layer low-alpha disks, concentrating the light near the centre.
  for(let i=steps;i>0;i--) {
    const f=i/steps;
    const radius=q(r*f*f);
    if(radius>.1) ops.push(`circle ${q(x)} ${q(y)} ${radius} ${ink(color,strength*(1.04-f)**2)}`);
  }
}
function field(s) {
  const {left,top,W,H}=s;
  return (color,a) => `rect ${q(left-1)} ${q(top-1)} ${q(W+2)} ${q(H+2)} 0 ${ink(color,a)}`;
}

const sheet = page => 'cloud'+String(page).padStart(2,'0')+'.jpg';
function prefetch(s,page) {
  if (page===s.queued || page>=PAGES) return;
  // Decode one sheet ahead on a transparent, non-interactive surface. Using
  // the same sprite size bucket as the main layer primes its texture cache.
  const draw=[`sprite 0 0 1024 512 2 4 0 ${sheet(page)}`];
  if(page===1) draw.push(...pose(s,2,false,0,0,ears.map(ear=>ear.rest)));
  desk.layer('queue',{x:0,y:0,w:1,h:1,hit:false,screen:s.screen,opacity:0,draw});
  s.queued=page;
}

// The camera scale is constant. Each cell is a different volume render.
// The horizon moves only during the initial concussion.
function panorama(s,u,frame) {
  const {left,cx,cy,W,H,unit,gentle}=s;
  const shake=gentle ? 0 : unit*.017*Math.exp(-5*u);
  const h=q(H*1.02), w=h*2;
  const x=cx-.394*w+shake*(Math.sin(u*105)+.4*Math.cos(u*61));
  const y=cy-.747*h+shake*.56*Math.cos(u*123);
  const page=Math.floor(frame/CELLS);
  const draw=(x,width)=>`sprite ${q(x)} ${q(y)} ${q(width)} ${h} 2 4 ${frame%CELLS} ${sheet(page)}`;
  const ops=[draw(x,w)];
  // On ultrawide displays extend the sky into the peripheral vision. A
  // dark falloff conceals the reflections and keeps the whole cap in view.
  if(x>left || x+w<left+W) {
    ops.unshift(field(s)('0D0B13',1));
    for(const side of [-1,1]) {
      const edge=side<0?x:x+w;
      if(side<0 ? edge<=left : edge>=left+W) continue;
      ops.push(draw(side<0?x-w:edge,-w));
      // Nested bands accumulate opacity toward the edge without seams.
      const span=w*(side<0 ? .18 : .31);
      for(let i=1;i<=32;i++) {
        const offset=span*i/32;
        const dx=side<0 ? edge-w : edge+offset;
        const opacity=1-(1-ease(i/32))/(1-ease((i-1)/32));
        ops.push(`rect ${q(dx)} ${q(y)} ${q(w-offset)} ${h} 0 ${ink('0D0B13',opacity)}`);
      }
    }
  }
  return ops;
}

function fuse(s,t) {
  const {cx,cy,unit}=s;
  const f = ramp(t,785,1160), power = progress(t,1040,HIT)**3;
  const ops = [field(s)('090811', f*.59)];
  if (f>0) {
    halo(ops,cx,cy,unit*(.06+f*.12+power*.41),'FF4205',.25*f,32);
    halo(ops,cx,cy,unit*(.012+f*.04+power*.17),'FFE27B',.43*f,22);
    ops.push(`circle ${q(cx)} ${q(cy)} ${q(unit*(.001+f*.003+power*.014))} #FFFDE0`);
    if (!s.gentle) {
      const w = unit*.24*power;
      ops.push(`line ${q(cx-w)} ${q(cy)} ${q(cx+w)} ${q(cy)} 1.5 ${ink('FFF2B3',f*.84)}`);
    }
  }
  return ops;
}

function shock(ops,s,u) {
  if (u>=.54 || s.gentle) return;
  const {cx,cy,unit,W,H} = s;
  const r = Math.hypot(W,H)*(u+.01)/.46;
  const fading = 1-ramp(u,.12,.54);
  for (const [lag,thickness,tint,alpha] of [
    [.951,.09,'FF632B',.045],[.974,.045,'FFB03D',.075],[.988,.024,'FFCD63',.105],
    [.994,.012,'FFD890',.12],[.997,.006,'FFF0BD',.16],[1,.002,'FFFADE',.44]
  ]) {
    ops.push(`ring ${q(cx)} ${q(cy)} ${q(r*lag)} ${q(unit*thickness)} 1 ${ink(tint,alpha*fading)}`);
  }
}

function sparks(ops,s,u) {
  const {cx,cy,left,top,W,H,unit,bits}=s;
  for(let i=0;i<s.count;i++) {
    const b=bits[i], age=u-b.delay;
    if(age<=0) continue;
    let x,y,dx,dy,alpha;
    if(age<b.life) {
      // Drag slows projected fragments; gravity bends their streaks.
      const r = unit*(1-Math.exp(-age*1.65))*.96;
      x=cx+r*b.vx; y=cy+r*b.vy+unit*.42*age*age;
      const speed=unit*.028*Math.exp(-age*1.65);
      dx=speed*b.vx; dy=speed*b.vy+unit*.014*age;
      alpha=1-ramp(age,b.life*.58,b.life);
    } else {
      const a=age-b.life;
      x=left+W*((b.x+.041*a*b.depth)%1);
      y=top+H*(1-((b.y+a*(.043+.104*b.depth))%1));
      dx=unit*(.002+.002*Math.cos(u*3+b.spin)); dy=-unit*.004*b.depth;
      alpha=ramp(a,0,.4)*(.59+.35*Math.sin(b.spin+age*6));
    }
    if(x<left-10||x>left+W+10||y<top-10||y>top+H+10) continue;
    const weight=unit*.004*b.depth;
    if(b.dark) {
      const ang=b.spin*age;
      dx=Math.cos(ang)*weight*4; dy=Math.sin(ang)*weight*4;
    } else if (b.depth>.64 && weight*19*alpha>2) {
      halo(ops,x,y,weight*8,'FF6F17',.36*alpha,6);
    }
    // Hot ejecta carve longer, tapering trails near the initial burst.
    if (!s.gentle && !b.dark && i%4===0 && age<.59) {
      const hot=1-ramp(age,.08,.59);
      const length=Math.min(1,age*11)*hot*4.2;
      const tx=dx*length, ty=dy*length;
      for(const [fraction,width,light] of [[1,1,.33],[.64,2,.48],[.3,4,.24]]) {
        ops.push(`line ${q(x)} ${q(y)} ${q(x-tx*fraction)} ${q(y-ty*fraction)} ${q(Math.max(.6,weight*width))} ${ink('FF8C25',hot*light)}`);
      }
    }
    const color = ink(b.dark?'1B0F0E':i%3?'FFC053':'FFF4C2',alpha);
    ops.push(`line ${q(x)} ${q(y)} ${q(x-dx)} ${q(y-dy)} ${q(Math.max(.6,weight*(b.dark?1.75:.83)))} ${color}`);
  }
}

function explode(s,t) {
  const fill=field(s);
  const u=(t-HIT)/1000;
  const elapsed=t-HIT-Math.min(HOLD,Math.max(0,t-SNAP));
  const time=elapsed/1000;
  const frame=Math.min(PAGES*CELLS-1,Math.floor(elapsed*FPS/1000));
  const ops=panorama(s,time,frame);
  prefetch(s,Math.floor(frame/CELLS)+1);
  shock(ops,s,time);
  sparks(ops,s,time);
  if (!s.gentle) {
    if(u<.34) ops.push(fill('FFF0CA',.66*(1-clamp(u/.34))**2));
    if(t>=SNAP && t<SNAP+HOLD) ops.push(fill('FFF6DB',.24*(1-progress(t,SNAP,SNAP+HOLD))**2));
  }
  if(t>3750) ops.push(fill('180E12',ramp(t,3750,4860)*.28));
  return ops;
}

// Pivots use 627px cell coordinates. DeskGlaze rotates at the sprite
// centre, so first solve for the centre that keeps the ear root in place.
const ears=[
  {cell:3,x:220,y:226,baseX:273,baseY:525,size:.637,rest:-31,swept:38},
  {cell:2,x:361,y:225,baseX:309,baseY:527,size:.60,rest:17,swept:81}
];
function earSprite(z,offset,ear,degrees) {
  const k=z/627, side=q(z*ear.size);
  const a=degrees*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
  const dx=(313.5-ear.baseX)*side/627, dy=(313.5-ear.baseY)*side/627;
  const x=k*ear.x+dx*c-dy*s-side/2;
  const y=offset+k*ear.y+dy*c+dx*s-side/2;
  return `sprite ${q(x)} ${q(y)} ${side} ${side} 2 2 ${ear.cell} gust.png ${degrees}`;
}
function arrival(s,ear) {
  // Same expanding front as shock(), measured in display coordinates.
  const dx=s.bunnyX+s.size*ear.x/627-s.w*.394;
  const dy=s.bunnyY+s.size*(.198+ear.y/627)-s.h*.747;
  return HIT-10+460*Math.hypot(dx,dy)/Math.hypot(s.w,s.h);
}
// Closed-form spring response. Each ear loads, overshoots and releases
// independently, even when the host skips frames in power-saving mode.
function spring(t,d,w) {
  if(t<=0) return 0;
  return 1-Math.exp(-d*t)*(Math.cos(w*t)+d/w*Math.sin(w*t));
}
function earAngle(s,t,i) {
  const ear=ears[i];
  const age=(t-s.arrivals[i])/1000;
  if(age<=0 || t>=4920) return ear.rest;
  const flutter=ramp(age,.12,.33)*(1-ramp(t,3520,4070))*
    (6.5*Math.sin(age*(14.5-i*.85))+2.8*Math.sin(age*22.6-i*.6));
  const tail=(t-3850-i*63)/1000;
  // Keep the silhouette legible in reduced motion. Ease into the pose
  // without any spring overshoot and soften the flutter independently.
  const load=s.gentle
    ? ramp(age,0,.36)*(1-ramp(tail,0,.49))
    : spring(age,9,21-i*2)-spring(tail,6.3,11.5-i);
  return q(ear.rest+(ear.swept-ear.rest)*load+flutter*(s.gentle ? .25 : 1));
}

function pose(s,index,blink,offset,turn,angles) {
  const z=s.size;
  if(index<2) return [`sprite 0 ${offset} ${z} ${z} 2 2 ${index} bunny.png ${turn}`];
  const k=z/627, body=q(z*.957);
  const ops=ears.map((ear,i)=>earSprite(z,offset,ear,angles[i]));
  // The static body occludes the joints. Eyes, mouth and V-sign stay put.
  ops.push(`sprite ${q(6*k)} ${q(61*k+offset)} ${body} ${body} 2 2 ${index-2} gust.png`);
  if(blink) {
    for(const x of [232,372]) {
      ops.push(`circle ${q(x*k)} ${q(314*k+offset)} ${q(18*k)} #FFF1E1`,
        `line ${q((x-13)*k)} ${q(315*k+offset)} ${q((x+13)*k)} ${q(315*k+offset)} ${q(6*k)} #42221C`);
    }
  }
  return ops;
}
function actor(s,t) {
  const index=t<748?0:t<1070?1:t<4610?2:3;
  const blink=(t>=3330 && t<3440)||(t>=5020 && t<5130);
  // Animate within a fixed clip. The feet never spill onto another monitor
  // directly below the selected one, even halfway through the entrance.
  // Leave the remote visible until the paw has actually pressed it.
  let y=.056+.142*ramp(t,956,1130), turn=0;
  if(!s.gentle) {
    const p=progress(t,0,510);
    const enter=p===1 ? 0 : Math.cos(6*p)*Math.exp(-7*p);
    const nod = ramp(t,530,755)-ramp(t,815,1020);
    y+=.944*enter+.802*ramp(t,5260,5770)+.028*nod;
    turn=q(4*nod);
  }
  const offset=q(s.size*y);
  const angles=index<2 ? [] : ears.map((_,i)=>earAngle(s,t,i));
  const key=[index,blink,offset,turn,...angles].join('/');
  if(key!==s.pose) {
    desk.layer('bunny',{draw:pose(s,index,blink,offset,turn,angles)});
    s.pose=key;
  }
  if(t>=5260 && !s.exit) {
    s.exit=true;
    glide(s,{opacity:0},{duration:505,easing:'smooth',fps:s.fps});
  }
}
function glide(s,target,options) {
  desk.layer.animate('bunny',target,options).catch(error=>{
    if(current===s) abort(error);
  });
}
function audioCue(s,file,level) {
  const gain = volume()*level;
  if(gain<=0) return;
  s.audio=true;
  desk.sound.play(file+'.wav',{volume:gain}).then(handle=>{
    if (handle.id && current!==s) return handle.stop();
  }).catch(error=>console.warn(file,String(error)));
}
function events(s,t) {
  while (s.cues.length && t>=s.cues[0][0]) {
    const [at,file,gain] = s.cues.shift();
    if (t-at<200) audioCue(s,file,gain);
  }
  if (s.last<HIT && t>=HIT) s.pokes=impulses(s,s.monitor.dock);
  while(s.pokes.length && t>=s.pokes[0].time) {
    const p=s.pokes.shift();
    if(t-p.time<180) desk.dock.poke(p.id,p.vector);
  }
}

function stop() {
  const s = current;
  if(!s) return;
  current=null;
  clearTimeout(s.timer);
  clearTimeout(s.guard);
  // Removing a layer also cancels any active API 11 animation on it.
  for(const id of ['bunny','sky','queue']) {
    try { desk.layer(id,null); } catch(e) { console.warn(String(e)); }
  }
  if(s.audio) desk.sound.stopAll().catch(e=>console.warn(String(e)));
}
function abort(e) {
  stop();
  console.error(String(e));
}

function tick(s) {
  if(current!==s) return;
  try {
    const t = Date.now()-s.start;
    if(t>=END || t<s.last || s.monitor.full) return stop();
    events(s,t);
    actor(s,t);
    const step = s.monitor.saver||s.monitor.idle ? 125 : Math.floor(1000/s.fps);
    const beat = (s.last<HIT && t>=HIT) || (s.last<SNAP && t>=SNAP);
    if(t>=770 && t<FADE && (t>=s.nextScene || beat)) {
      const reveal = t<HIT ? 1 : .78+.22*ramp(t,HIT,HIT+320);
      const opacity = reveal * (1-ramp(t,4050,FADE)) * (s.gentle ? .9 : 1);
      desk.layer('sky',{opacity,draw:t<HIT?fuse(s,t):explode(s,t)});
      s.nextScene=t+step;
      if(t>=HIT && step<=1000/FPS) {
        // Align draws to the baked frames, even when timer callbacks run late.
        const origin=HIT+(t>=SNAP?HOLD:0);
        const frame=Math.floor((t-origin)*FPS/1000);
        s.nextScene=t>=SNAP && t<SNAP+HOLD ? SNAP+HOLD
          : origin+Math.ceil((frame+1)*1000/FPS);
      }
    } else if(t>=FADE && s.last<FADE) {
      desk.layer('sky',null);
      desk.layer('queue',null);
    }
    s.last=t;
    // Align beats to wall time, never replay a backlog of old frames.
    const pending = [748,785,1070,HIT,SNAP,3330,3440,4610,FADE,5020,5130,5260,END]
      .find(x=>x>t);
    const next = Math.min(pending,s.cues[0]?.[0]??END,s.pokes[0]?.time??END,
      t<770 || t>=5260 ? t+step : t<FADE ? Math.max(t+4,s.nextScene) : END);
    s.timer = setTimeout(()=>tick(s),Math.max(4,s.start+next-Date.now()));
  } catch(e) { abort(e); }
}

function toggle() {
  if(current) return stop();
  if(!space || locked || suspended) return;
  const monitors=space.screens??[];
  const home=monitors.find(m=>m.home)??space;
  const m=desk.settings.display==='other' ? monitors.find(m=>!m.home)??home : home;
  if(m.full || !m.w || !m.h) return;
  const large=m.w*m.h*(m.scale||1)**2>4400000;
  const gentle=gentleMode();
  const s = current = {
    ...stage(m),monitor:m,start:Date.now(),gentle,pose:0,last:-1,nextScene:0,
    bits:debris(),count:m.saver?30:large||gentle?64:104,
    fps:Math.min(m.hz||60,large?20:30),pokes:[],
    cues:[[748,'click',1],[HIT,'boom',.85],[HIT+240,'rumble',.72],[SNAP,'camera',1]]
  };
  s.arrivals=ears.map((ear,i)=>arrival(s,ear)+i*32);
  try {
    s.guard=setTimeout(stop,END+250);
    const base={hit:false,level:'top',screen:s.screen,opacity:0};
    // Request the actual draw textures while the actor enters. image.load()
    // would allocate a separate CPU copy and does not prime the draw cache.
    desk.layer('sky',{...base,x:0,y:0,w:s.w,h:s.h,scale:s.scale,
      draw:panorama(s,0,0)});
    prefetch(s,1);
    desk.layer('bunny',{...base,x:s.bunnyX,y:s.bunnyY,w:s.size,h:s.size,draw:pose(s,0,false,s.size,0)});
    glide(s,{opacity:1},{duration:gentle?490:250,easing:'out',fps:s.fps});
    tick(s);
  } catch(e) { abort(e); }
}

desk.on('space',data=>{
  space=data;
  if(!current) return;
  const s=current;
  const m=s.screen ? data.screens?.find(x=>x.id===s.screen) : data;
  if(!m || m.full || m.w!==s.w || m.h!==s.h || m.scale!==s.monitor.scale) return stop();
  s.monitor=m;
});
desk.on('unload',stop);
desk.on('set',stop);
desk.on('fullscreen.changed',full=>{ if(full) stop(); });
desk.on('system.lock',()=>{locked=true;stop();});
desk.on('system.unlock',()=>{locked=false;});
desk.on('system.suspend',()=>{suspended=true;stop();});
desk.on('system.resume',()=>{suspended=false;stop();});

desk.bar('fuse',{text:'🐰',act:'boom'});
desk.dock.item('fuse',{text:'BOOM',sub:'🐰',color:'FFC480',act:'boom'});
desk.commands.register('boom',{title:desk.lang==='zh'?'毁灭吧 · 播放或停止':'Let It Boom · Play or stop'},toggle);
