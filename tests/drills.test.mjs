import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newHand,advanceHand,lessons,rowsFor,overlayPrompt} from '../web/exercises.mjs';
import {drills,categories,spiders,patterns} from '../web/library.mjs';
import {tuning,scales} from '../web/theory.mjs';
import {drillPool} from '../web/drills.mjs';
import {Matcher} from '../web/engine.mjs';
import {demo} from '../web/demo.mjs';
import {hudPayload} from '../web/session.mjs';
import {defaults} from '../web/music.mjs';

const pool=(mode,options={})=>drillPool({mode,options});
function deal(mode,options={}){
  const cfg={...defaults,game:'train',mode,options};
  cfg.cards=newHand(cfg,()=>.37);return cfg;
}
function play(cfg,p,wrong=false){
  const out=[],m=new Matcher(cfg,e=>out.push(e));
  if(p.cue)m.play(64+Number(p.id.slice(4)),0);
  p.steps.forEach((n,i)=>m.play(wrong&&i===p.steps.length-1?n+1:n,2+i/3));
  return out;
}
function validate(p){
  assert.equal(p.steps.length,p.notes.length);
  assert.deepEqual(p.steps,p.positions.map(x=>tuning[x.string]+x.fret));
  assert.ok(p.positions.every(x=>Number.isInteger(x.fret)&&x.fret>=0&&x.fret<=23));
  assert.ok(p.notes.every((name,i)=>{
    const acc={'♯':1,'♭':-1,'𝄪':2,'𝄫':-2}[name.slice(1)]||0;
    return ('C D EF G A B'.indexOf(name[0])+acc+12)%12===p.steps[i]%12;
  }),p.short+' '+p.notes);
}
test('each library choice deals, grades and refreshes its own prompts, with valid live bindings',()=>{
  assert.deepEqual(new Set(Object.values(categories).flat()),new Set(Object.keys(lessons)));
  for(const mode of Object.keys(drills)){
    const cfg=deal(mode);
    const payload=hudPayload(cfg,{}, {armed:true,feedback:'',heard:'',selected:'card1',beat:0});
    assert.ok(payload.cards.every(s=>s.length<=100&&s.length>3));
    for(const p of cfg.cards){
      validate(p);assert.equal(p.type,mode);
      const results=play(cfg,p).filter(e=>e.type==='result');
      assert.deepEqual(results.map(e=>[e.id,e.pass]),[[p.id,true]],p.short);
      assert.equal(play(cfg,p,true).at(-1).type,'miss');
      const next=advanceHand(cfg,p.id,()=>.2);
      assert.ok(next.every((q,i)=>q.id===p.id?q.type===mode:q===cfg.cards[i]));
    }
    const events=demo(cfg.cards[0],cfg).events;
    assert.deepEqual(events.filter(e=>e.type==='result').map(e=>e.id),['card1'],mode);
  }
});
test('all settings combinations have playable prompts and valid pitch spellings',()=>{
  for(const [mode,drill] of Object.entries(drills)){
    function visit(keys,options){
      if(!keys.length){
        const choices=pool(mode,options);
        validate(choices[0]);validate(choices.at(-1));return;
      }
      const [field,...rest]=keys;
      for(const v of Object.keys(drill.fields[field].values))visit(rest,{...options,[field]:v});
    }
    visit(Object.keys(drill.fields),{});
  }
});
test('CAGED roots and chord tones across all five forms and twelve keys',()=>{
  const roots=pool('roots');
  assert.equal(new Set(roots.map(p=>p.key+p.shape)).size,60);
  for(const p of roots)assert.ok(p.steps.every(n=>n%12===p.key));
  const c=roots.find(p=>p.key===0&&p.shape==='A');
  assert.deepEqual(c.positions,[{string:1,fret:3},{string:3,fret:5}]);
  for(const p of pool('caged',{quality:'both',direction:'both'})){
    const intervals=new Set(p.steps.map(n=>(n-p.key)%12));
    assert.deepEqual(intervals,new Set([0,p.quality==='major'?4:3,7]));
    validate(p);
  }
  const g=pool('caged',{key:'G',shape:'E'})[0];
  assert.deepEqual(g.positions.map(x=>x.fret),[3,5,5,4,3,3]);
});
test('identical prompts require the designated high E cue in live mode and work directly in rehearsal',()=>{
  const cfg=deal('caged',{key:'G',shape:'E'});
  assert.ok(cfg.cards.every(p=>p.cue));
  const p=cfg.cards[6],events=play(cfg,p);
  assert.deepEqual(events[0],{type:'slot',id:'card7'});
  assert.equal(events.at(-1).errors.length,6);
  assert.ok(events.at(-1).errors.every(v=>v===0));
  assert.equal(events.at(-1).id,'card7');
  assert.equal(play({...cfg,focusId:p.id},{...p,cue:false}).at(-1).id,'card7');
  const out=[],m=new Matcher(cfg,e=>out.push(e));
  m.play(71,0);m.expire(11);
  assert.equal(out.at(-1).type,'miss');
  assert.ok(!out.some(e=>e.type==='result'));
  for(const action of rowsFor(cfg).slice(10))assert.equal(play(cfg,action).at(-1).id,action.id);
});
test('voice leading keeps the common E and G, and targets track the changing chord',()=>{
  const changes=pool('leading',{voices:'gbe'});
  const change=changes.find(p=>p.steps.slice(0,3).join()==='64,67,71'&&p.labels[0]==='Em');
  assert.deepEqual(change.positions.map(x=>x.fret),[9,8,7,9,8,8]);
  for(const p of pool('target'))assert.deepEqual(p.notes,['G','E','B','F♯']);
  for(const p of pool('interval',{interval:'any',direction:'both'})){
    validate(p);assert.equal(Math.abs(p.steps[1]-p.steps[0]),p.gap);
  }
});
test('pentatonic routes stay in key across every box and the G to B tuning change',()=>{
  for(const route of ['two','six','neck'])for(const p of pool('pent',{route,direction:'both'})){
    assert.equal(p.steps.length,route==='two'?4:12);
    assert.ok(p.steps.every(n=>[0,3,5,7,10].includes((n-p.key)%12)));
    assert.equal(new Set(p.labels).size,route==='neck'?5:2);
    validate(p);
  }
});
test('sequence groups, sixths, pedal, single-string scales and diatonic sevenths',()=>{
  for(const [pattern,block] of Object.entries(patterns)){
    const p=pool(pattern==='sixths'?'sixths':'sequence',{key:'C',mode:'major',pattern})[0];
    const intervals=Array.from({length:7},(_,i)=>block.map(x=>scales.major[1][(i+x)%7]+12*Math.floor((i+x)/7))).flat();
    assert.deepEqual(p.steps.map(n=>n-p.steps[0]),intervals);
  }
  for(const p of pool('pedal'))assert.ok(p.steps.every((v,i)=>i%2||v===p.steps[0]));
  for(const p of pool('single')){
    assert.equal(new Set(p.positions.map(x=>x.string)).size,1);
    assert.equal(p.steps.at(-1)-p.steps[0],12);
  }
  const seventh=pool('seventh',{key:'C',mode:'major',degree:'5'})[0];
  assert.deepEqual(seventh.notes,['G','B','D','F']);
});
test('all 24 spider permutations, skips, alternate strokes and shifts',()=>{
  const permutations=pool('spider');
  assert.equal(new Set(spiders).size,24);
  assert.equal(new Set(permutations.map(p=>p.fingers)).size,24);
  for(const p of permutations)assert.equal(p.positions.map(x=>x.fret-p.base+1).join(''),p.fingers.repeat(2));
  for(const p of pool('skip',{gap:'2'}))assert.equal(p.positions[1].string-p.positions[0].string,3);
  assert.deepEqual(pool('burst')[0].labels,['↓','↑','↓','↑']);
  const shift=pool('shift')[0];
  assert.deepEqual(shift.positions.map(x=>x.fret),[1,2,3,4,2,3,4,5]);
  assert.ok(!overlayPrompt(shift,'recall').includes(shift.tab));
});
