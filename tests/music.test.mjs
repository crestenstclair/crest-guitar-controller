import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {profile,defaults,modes,currentKey,hz} from '../web/music.mjs';
import {demo,sample} from '../web/demo.mjs';
import {Matcher,Listener,fundamental,triad} from '../web/engine.mjs';
import {ClickClock} from '../web/clock.mjs';
const maps=JSON.parse(readFileSync(new URL('../bindings.json',import.meta.url)));
const wow={...defaults,game:'wow',bars:8};
test('all banks are prefix free and fully mapped in all 12 keys',()=>{
 for(const g of Object.keys(maps))for(const mode of Object.keys(modes))for(let k=0;k<12;k++){
  const ps=profile(g,mode,k);
  assert.deepEqual(ps.map(p=>p.id).sort(),[...Object.keys(maps[g]),'pointer','guide','more','less','track'].sort());
  for(const p of ps) for(const q of ps) if(p!==q) assert.ok(!p.steps.every((x,i)=>x===q.steps[i]),g+mode+k+p.id);
 }
});
test('every C preset produces exactly its own result from synthesized audio',()=>{
 for(const game of Object.keys(maps))for(const mode of game==='spire'?Object.keys(modes):['mixed']){
  for(const p of profile(game,mode,0)){
   const {events}=demo(p,{...defaults,game,mode});
   assert.deepEqual(events.filter(e=>e.type==='result').map(e=>[e.id,e.clean]),[[p.id,true]],game+mode+p.id);
  }
 }
});
test('WoW movement follows the circle of fifths and retains each role',()=>{
 assert.equal(currentKey(0,8,7),0);assert.equal(currentKey(0,8,8),7);assert.equal(currentKey(0,8,16),2);
 assert.equal(currentKey(0,0,64),0);assert.equal(currentKey(0,8,96),0);
 for(let key=0;key<12;key++){
  const movement=profile('wow','mixed',key).filter(p=>p.hold);
  assert.deepEqual(movement.map(p=>p.pcs[0]),[0,9,5,7,2,4].map(n=>(key+n)%12));
  for(const p of movement)assert.deepEqual(demo(p,{...wow,key},44100).events.filter(e=>e.type==='result'||e.type==='release').map(e=>[e.type,e.id]),[['result',p.id],['release',p.id]]);
 }
});
test('one long held chord cannot turn into another command at modulation',()=>{
 const cfg={...wow,bpm:120,beats:2,bars:4}, events=[], sr=48000;
 const ear=new Listener(cfg,sr,e=>events.push(e));
 for(let i=0;i<sr*5;i+=256){
  const x=Float32Array.from({length:256},(_,j)=>[60,64,67].reduce((v,k)=>v+.2*Math.sin(2*Math.PI*hz(k)*(i+j)/sr),0));
  ear.push(x,i/sr);
 }
 assert.deepEqual(events.filter(e=>['result','release','rotate'].includes(e.type)).map(e=>[e.type,e.id??e.key]),[['result','forward'],['release','forward'],['rotate',7]]);
});
test('timing offset, strict mode, drift, interrupted phrases, and timeouts',()=>{
 const events=[],m=new Matcher({...defaults,strict:true,bpm:120,offset:45,tolerance:40},e=>events.push(e));
 m.play(40,1.045);m.play(43,1.295);assert.equal(events.at(-1).pass,true);
 m.play(40,2.045);m.play(43,2.37);assert.equal(events.at(-1).pass,false);
 assert.deepEqual(events.at(-1).errors,[0,75]);
 m.play(40,3);m.play(95,3.25);m.play(43,3.5);m.expire(5);
 assert.equal(events.at(-1).type,'miss');assert.equal(events.filter(e=>e.type==='result').length,2);
});
test('fast repeated attacks are distinct, one sustained note does not complete a burst',()=>{
 for(const bpm of [80,120,160,180,200]){
  const cfg={...defaults,mode:'trem',bpm,sub:4};
  const p=profile('spire','trem',0)[0];
  const {events}=demo(p,cfg);
  assert.deepEqual(events.filter(e=>e.type==='result').map(e=>e.id),['card1'],String(bpm));
 }
 const events=[],ear=new Listener({...defaults,mode:'trem'},48000,e=>events.push(e));
 for(let i=0;i<48000;i+=256)ear.push(Float32Array.from({length:256},(_,j)=>.24*Math.sin((i+j)*2*Math.PI*hz(48)/48000)),i/48000);
 assert.equal(events.filter(e=>e.type==='result').length,0);
});
test('silence, low noise and ambiguous chord input are rejected',()=>{
 const sr=48000, events=[],ear=new Listener(wow,sr,e=>events.push(e));
 for(let i=0;i<300;i++)ear.push(Float32Array.from({length:256},(_,j)=>.0005*Math.sin(j*i)),i*256/sr);
 assert.equal(events.filter(e=>e.type!=='level').length,0);
 assert.equal(fundamental(new Float32Array(2048),sr),null);
 const ambiguous=Float32Array.from({length:4096},(_,i)=>[60,64,67,69].reduce((v,k)=>v+.2*Math.sin(2*Math.PI*hz(k)*i/sr),0));
 assert.equal(triad(ambiguous,sr,profile('wow','mixed',0)),null);
});
test('high E confirmation counts two pick attacks on a ringing string',()=>{
 for(const sr of [44100,48000,96000])for(const context of [{targeting:true},{menu:['Take gold']}]){
   function play(gap,first=64,second=64){
     const events=[],ear=new Listener({...defaults,...context,gate:-53},sr,e=>events.push(e));
     const tone=(t,n)=>t<0?0:.14*Math.min(1,t/.0015)*Math.exp(-t*2)*
       (Math.sin(2*Math.PI*hz(n)*t)+.23*Math.exp(-t*20)*Math.sin(6*Math.PI*hz(n)*t));
     for(let i=0;i<sr*.8;i+=256){
       const block=Float32Array.from({length:256},(_,j)=>{
         const t=(i+j)/sr-.07;
         const ring=tone(t,first)*(1+.08*Math.sin(t*30));
         return gap===null||t<gap?ring:ring*(.35+.65*Math.exp(-(t-gap)/.002))+.8*tone(t-gap,second);
       });
       ear.push(block,i/sr);
     }
     return events.filter(e=>e.type==='result'&&e.pass&&e.id==='confirm').length;
   }
   assert.equal(play(null),0,'one ringing E4');
   for(const gap of [.065,.09,.12,.19,.32])assert.equal(play(gap),1,sr+' Hz, '+gap+' s');
   assert.equal(play(.09,64,65),0,'a different second note');
   assert.equal(play(.09,52,52),0,'the wrong octave');
 }
});
test('a softer fretted menu pick follows a loud one even with noise between the notes',()=>{
 const sr=48000,events=[],ear=new Listener({...defaults,menu:['First','Second']},sr,e=>events.push(e));
 let seed=7;
 const pcm=Float32Array.from({length:sr},(_,i)=>{
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   let value=(seed/2**32-.5)*.042;
   for(const [start,n,gain] of [[.14,65,1.8],[.55,66,.09]]){
     const t=i/sr-start;
     if(t>=0&&t<.21)value+=gain*Math.min(1,t/.015)*Math.sin(2*Math.PI*hz(n)*t)*Math.exp(-t*3);
   }
   return Math.max(-1,Math.min(1,value));
 });
 for(let i=0;i<pcm.length;i+=256)ear.push(pcm.subarray(i,i+256),i/sr);
 assert.deepEqual(events.filter(e=>e.type==='result').map(e=>e.id),['card1','card2']);
 assert.ok(events.some(e=>e.type==='level'&&e.clipping&&e.peakDb>=-.01));
 assert.equal(events.some(e=>e.reason==='Unclear attack'),false);
});
test('an unpitched bump between two picks cannot erase a pending confirmation',()=>{
 const sr=48000,events=[],ear=new Listener({...defaults,menu:['Back']},sr,e=>events.push(e));
 let seed=14;
 const pcm=Float32Array.from({length:sr},(_,i)=>{
   const t=i/sr;seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   if(t>.32&&t<.39)return (seed/2**32-.5)*.32;
   if(t>.1&&t<.24||t>.57&&t<.73)return .25*Math.sin(2*Math.PI*hz(64)*t);
   return 0;
 });
 for(let i=0;i<pcm.length;i+=256)ear.push(pcm.subarray(i,i+256),i/sr);
 assert.deepEqual(events.filter(e=>e.type==='result').map(e=>e.id),['confirm']);
 assert.equal(events.some(e=>e.type==='miss'),false);
});
test('fractional metronome periods stay sample aligned over 10,000 beats',()=>{
 const rate=44100,c=new ClickClock({...defaults,bpm:137},rate),out=new Float32Array(3);
 for(let i=0;i<10000;i++){
  const frame=Math.round(i*rate*60/137);let num;c.render(out,frame,x=>num=x);
  assert.equal(num,i);assert.equal(c.start,frame);assert.ok(out[1]>0);
 }
});
test('pitched attack recovery across common interface rates',()=>{
 for(const rate of [44100,48000,96000])for(const midi of [40,45,50,55,59,64,72,84]){
  const x=Float32Array.from({length:Math.round(rate*.05)},(_,i)=>Math.sin(2*Math.PI*hz(midi)*i/rate));
  assert.equal(fundamental(x,rate),midi);
 }
});
test('staggered strings with harmonics resolve to six movement chords',()=>{
 const shapes={C:[48,52,55,60,64],Am:[45,52,57,60,64],G:[43,47,50,55,59,67],
   F:[41,48,53,57,60,65],Em:[40,47,52,55,59,64],Dm:[50,57,62,65]};
 const sr=48000;
 for(const [name,notes] of Object.entries(shapes)){
  const x=Float32Array.from({length:sr*.4},(_,i)=>notes.reduce((v,k,n)=>{
   const t=i/sr-n*.006;
   if(t<0)return v;
   const phase=2*Math.PI*hz(k)*t;
   return v+.1*(Math.sin(phase)+.3*Math.sin(phase*2)+.2*Math.sin(phase*3))*Math.exp(-t*3);
  },0));
  const events=[];const ear=new Listener(wow,sr,e=>events.push(e));
  for(let i=0;i<x.length;i+=256)ear.push(x.subarray(i,i+256),i/sr);
  assert.deepEqual(events.filter(e=>e.type==='heard').map(e=>e.name),[name]);
 }
});
test('HTML selectors are unique and reference real fields',()=>{
 const load=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8');
 const ids=[...load('index.html').matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(ids.length,new Set(ids).size);
 for(const [,id] of load('app.mjs').matchAll(/(?:\$|text)\('([^']+)'[,)]/g))assert.ok(ids.includes(id),id);
 for(const k of Object.keys(defaults))if(k!=='game')assert.ok(ids.includes(k),k);
});
