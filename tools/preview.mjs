// Offline visual check of the actual draw stream on a fictitious desktop.
// The shipped plugin contains neither this renderer nor a browser dependency.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {monitor,session,root} from '../tests/harness.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage();
const output=resolve(root,'dist');
mkdirSync(output,{recursive:true});
const art=Object.fromEntries(['bunny.png','gust.png',...Array.from({length:11},(_,i)=>'cloud'+String(i).padStart(2,'0')+'.jpg')].map(file=>{
  const type=file.endsWith('.png')?'png':'jpeg';
  return [file,'data:image/'+type+';base64,'+readFileSync(resolve(root,file)).toString('base64')];
}));
try{
  await page.evaluate(async sources=>{
    const images={};
    for(const [key,src] of Object.entries(sources)){
      const img=new Image();
      img.src=src;
      await img.decode();
      images[key]=img;
    }
    const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
    const layer=document.createElement('canvas'),c=layer.getContext('2d');
    const bg=document.createElement('canvas');
    function draw(op) {
      const [kind,...v]=op.split(' ');
      const [x,y,w,h,k,a,b]=v.map(Number);
      if(kind==='sprite'){
        const img=images[v[7]],sw=img.width/k,sh=img.height/a;
        const width=Math.abs(w);
        c.save();c.translate(x+width/2,y+h/2);c.rotate((+v[8]||0)*Math.PI/180);
        if(w<0)c.scale(-1,1);
        c.drawImage(img,(b%k)*sw,Math.floor(b/k)*sh,sw,sh,-width/2,-h/2,width,h);
        c.restore();
        return;
      }
      c.strokeStyle=c.fillStyle=v.at(-1);
      c.beginPath();
      if(kind==='rect') c.fillRect(x,y,w,h);
      if(kind==='circle') {c.arc(x,y,w,0,2*Math.PI);c.fill();}
      if(kind==='ring') {c.arc(x,y,w,0,2*Math.PI*k);c.lineWidth=h;c.stroke();}
      if(kind==='line') {c.moveTo(x,y);c.lineTo(w,h);c.lineWidth=k;c.lineCap='round';c.stroke();}
    }
    function surface(s){
      if(s.opacity===0) return;
      layer.width=Math.ceil(s.w);layer.height=Math.ceil(s.h);
      c.translate(s.w/2,s.h/2);
      c.rotate((s.rotate||0)*Math.PI/180);
      c.scale(s.scale||1,s.scale||1);
      c.translate(-s.w/2,-s.h/2);
      for(const op of s.draw) draw(op);
      g.globalAlpha=s.opacity??1;
      g.drawImage(layer,s.x,s.y);
      g.globalAlpha=1;
    }
    function wallpaper(w,h){
      bg.width=w;bg.height=h;
      const p=bg.getContext('2d');
      const grad=p.createLinearGradient(0,0,w,h);
      grad.addColorStop(0,'#071524');grad.addColorStop(.47,'#205777');grad.addColorStop(1,'#443c82');
      p.fillStyle=grad;p.fillRect(0,0,w,h);
      for(let j=0;j<9;j++){
        const a=j*.34;
        const y=h*(.18+j*.075);
        const wash=p.createLinearGradient(0,y-h*.32,0,y+h*.28);
        wash.addColorStop(0,j>4?'#b5bbff':'#52e4da');
        wash.addColorStop(.58,j>4?'#5352a8':'#217995');
        wash.addColorStop(1,'#0e183c');
        p.fillStyle=wash;p.beginPath();p.moveTo(-20,h);
        p.lineTo(-20,y+h*.3);
        p.bezierCurveTo(w*.36,y-h*.63*Math.sin(a),w*.59,y+h*.74*Math.cos(a),w+20,y-h*.2);
        p.lineTo(w+20,h);p.closePath();p.fill();
      }
      p.fillStyle='#08172a70';p.fillRect(0,0,w,h*.044);
      p.fillStyle='white';p.font='600 '+h*.021+'px Segoe UI';
      p.fillText('DeskGlaze',w*.018,h*.029);
      p.font=h*.021+'px Segoe UI';
      p.fillText('🐰     17:59',w-h*.165,h*.029);
    }
    function desktop(m,now,pokes) {
      const {w,h,dock}=m;
      if(bg.width!==w || bg.height!==h)wallpaper(w,h);
      g.drawImage(bg,0,0);
      const icon=dock.items[0].w;
      g.fillStyle='#eeeefe45';
      g.beginPath();g.roundRect(w/2-icon*5.7,h-icon*1.76,icon*11.4,icon*1.45,.4*icon);g.fill();
      dock.items.forEach(({x,y,id},i)=>{
        const poke=pokes.find(p=>p.id===id);
        if(poke) {
          const a=(now-poke.at)/1000;
          const f=1.4*Math.sin(a*18)*Math.exp(-6*a);
          x+=f*poke.x;y+=f*poke.y;
        }
        g.fillStyle=['#277eee','#fdc55a','#32be94','#fff','#262735','#fc7864','#8361e3','#e98b3f','#323348'][i];
        g.beginPath();g.roundRect(x,y,icon,icon,icon*.24);g.fill();
        g.fillStyle=i===3?'#262739':'white';
        g.textAlign='center';g.font='bold '+(icon*.56)+'px Segoe UI Symbol';
        g.fillText(['⊞','▰','☁','✉','>_','♪','✦','◎','🐰'][i],x+icon*.5,y+icon*.697);
      });
    }
    window.render=({m,layers,now,pokes,icon})=>{
      canvas.width=m.w;canvas.height=m.h;
      if(icon) {
        const r=m.w;
        const grad=g.createLinearGradient(0,0,r,r);
        grad.addColorStop(0,'#faab39');grad.addColorStop(.46,'#ed5428');grad.addColorStop(1,'#7e1515');
        g.fillStyle=grad;g.beginPath();g.roundRect(0,0,r,r,r*.24);g.fill();g.clip();
        surface({x:-r*.126,y:r*.012,w:r*1.15,h:r*1.15,draw:['sprite 0 0 '+r*1.15+' '+r*1.15+' 2 2 2 bunny.png']});
        return canvas.toDataURL();
      }
      desktop(m,now,pokes);
      layers.forEach(surface);
      return canvas.toDataURL('image/jpeg',.92);
    };
  },art);
  const render=async data=>Buffer.from((await page.evaluate(d=>window.render(d),data)).split(',')[1],'base64');
  function scene(w,h,settings) {
    const m=monitor(w,h);
    const player=session([m],settings);
    player.click();
    return {player,frame:now=>render({m,layers:player.at(now),now,pokes:player.pokes})};
  }
  writeFileSync(resolve(root,'icon.png'),await render({m:{w:192,h:192},icon:true}));
  writeFileSync(resolve(root,'preview.jpg'),await scene(1440,720).frame(2680));
  if(process.argv.includes('--stills')) {
    const shot=scene(960,540);
    for(const t of [510,840,1120,1217,1315,1380,1420,1460,1500,1540,1580,1620,1750,1910,2130,2540,2680,3090,3410,3940,4070,4190,4360,4500,4880,5140])
      writeFileSync(resolve(output,'shot-'+t+'.jpg'),await shot.frame(t));
    for(const [w,h] of [[540,960],[1280,360]])
      writeFileSync(resolve(output,'layout-'+w+'.jpg'),await scene(w,h).frame(2120));
  }
  if(process.argv.includes('--video')) {
    const gentle=process.argv.includes('--gentle');
    const shot=scene(1280,720,{gentle:gentle?'1':'0'});
    const cues=session();cues.click();cues.at(5800);
    const sounds=cues.sounds.filter(v=>v.op==='play');
    const tracks=sounds.map((v,i)=>`[${i+1}:a]volume=${v.volume},adelay=${v.at}|${v.at}[a${i}]`);
    const mix=sounds.map((_,i)=>`[a${i}]`).join('')+`amix=inputs=${sounds.length}:normalize=0,apad=whole_dur=5.8,asetpts=N/SR/TB[a]`;
    const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-',
      ...sounds.flatMap(v=>['-i',v.source]),'-filter_complex',[...tracks,mix].join(';'),'-map','0:v','-map','[a]',
      '-c:v','libx264','-threads','4','-pix_fmt','yuv420p','-crf','16','-c:a','aac','-b:a','192k','-movflags','+faststart',
      gentle?'dist/let-it-boom-gentle.mp4':'dist/let-it-boom.mp4'],{cwd:root,windowsHide:true,stdio:['pipe','ignore','inherit']});
    for(let i=0;i<174;i++){
      if(!ff.stdin.write(await shot.frame(i*1000/30))) await once(ff.stdin,'drain');
    }
    ff.stdin.end();
    const [status]=await once(ff,'close');
    if(status)throw Error('ffmpeg failed: '+status);
  }
} finally {await browser.close();}
