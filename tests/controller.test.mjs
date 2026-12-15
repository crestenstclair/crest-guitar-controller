import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults, games, gridProfile, profile, modes, fingering, hz} from '../web/music.mjs';
import {gateFor,hudPayload,hostMonitor} from '../web/session.mjs';
import {demo} from '../web/demo.mjs';
import {Listener} from '../web/engine.mjs';

test('a stale tab reloads once after a host restart without replaying game commands',async()=>{
  let token='initial',reloads=0;
  const check=hostMonitor(token,()=>reloads++,async path=>{
    assert.equal(path,'/config');
    if(!token)throw Error('Offline');
    return {ok:true,json:async()=>({token})};
  });
  assert.equal(await check(),true);
  token=null;await assert.rejects(check(),/Offline/);
  assert.equal(reloads,0);
  token='replacement';
  assert.deepEqual(await Promise.all([check(),check()]),[false,false]);
  assert.equal(await check(),false);
  assert.equal(reloads,1);
});

test('End turn names the ascending E major octave in the game and guide',()=>{
  const cfg={...defaults,game:'train'};
  const h=hudPayload(cfg,{}, {feedback:'Ready',heard:'',selected:'card1',beat:0});
  assert.deepEqual(profile('train','mixed',0).find(p=>p.id==='end').steps,[40,42,44,45,47,49,51,52]);
  assert.equal(h.phrases.end,'E major ↑ 1 octave from low E');
  assert.ok(h.commands.includes('End  '+h.phrases.end));
});

test('both sequels expose every navigation action in the hands-free guide',()=>{
  assert.deepEqual(Object.values(games),['Slay the Spire 2','Monster Train 2']);
  for(const game of Object.keys(games)){
    const cfg={...defaults,game};
    const hints=new Set();
    for(let guide=0;guide<(game==='train'?3:2);guide++){
      const h=hudPayload(cfg,{}, {feedback:'OK',heard:'C',selected:'card10',beat:5,guide});
      assert.equal(h.cards.length,10);assert.equal(h.active,10);assert.equal(h.beat,1);
      for(const c of h.commands)hints.add(c);
    }
    const actions=profile(game,'mixed',0).slice(10);
    assert.equal([...hints].filter(c=>!c.startsWith('Guide')).length,actions.length-1);
  }
});
test('grid vocabulary replaces normal commands, including single-note cards',()=>{
  const cfg={...defaults,mode:'find',grid:true};
  for(const p of gridProfile){
    const results=demo(p,cfg).events.filter(x=>x.type==='result');
    assert.deepEqual(results.map(x=>x.id),[p.id]);
  }
});
test('noise calibration resists isolated peaks and blocks loud input',()=>{
  assert.equal(gateFor([...Array(32).fill(-60),-5,-2]),-50);
  assert.equal(gateFor(Array(34).fill(-119)),-65);
  assert.throws(()=>gateFor(Array(34).fill(-21)));
  assert.throws(()=>gateFor([]));
});
test('all suggested chord fingerings spell the target triads',()=>{
  for(const mode of Object.keys(modes))for(let k=0;k<12;k++){
    for(const p of profile('train',mode,k).filter(p=>p.pcs)){
      const frets=fingering(p).split(/\s+/);
      assert.equal(frets.length,6);
      const notes=frets.flatMap((f,i)=>f==='×'?[]:[([40,45,50,55,59,64][i]+Number(f))%12]);
      assert.deepEqual(new Set(notes),new Set(p.pcs),p.steps[0]+' '+frets);
    }
  }
});
test('a loud octave at the pick attack settles onto the intended pitch',()=>{
  const sr=48000,events=[];
  const ear=new Listener(defaults,sr,e=>events.push(e));
  for(let i=0;i<sr*.6;i+=256){
    const x=Float32Array.from({length:256},(_,j)=>{
      const t=(i+j)/sr, phase=2*Math.PI*hz(45)*t;
      return .25*(Math.sin(2*phase)*Math.exp(-t*65)+Math.sin(phase)*Math.min(1,t*28))*Math.exp(-t*3);
    });
    ear.push(x,i/sr);
  }
  assert.deepEqual(events.filter(e=>e.type==='heard').map(e=>e.name),['A2']);
  assert.equal(events.some(e=>e.type==='result'),false);
});
