import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults} from '../web/music.mjs';
import {lessons,scales,tuning,newHand,advanceHand,rowsFor,overlayPrompt,handActions,drawEndTurn,dealEndTurn,endTurnKey,endCue,endScaleAt} from '../web/exercises.mjs';
import {cagedPentatonic,drillPool} from '../web/drills.mjs';
import {Listener,Matcher} from '../web/engine.mjs';
import {demo} from '../web/demo.mjs';
import {hudPayload,followHand} from '../web/session.mjs';
test('a live hand only accepts visible cards and switches to target controls while aiming',()=>{
  const cfg=deal('locate',{handSize:2});
  const hits=[];
  const match=new Matcher(cfg,e=>{if(e.type==='result')hits.push(e.id);});
  match.play(cfg.cards[5].steps[0],0);
  match.play(cfg.cards[1].steps[0],1);
  assert.deepEqual(hits,['card2']);
  const aim={...cfg,targeting:true,strict:false};
  for(const p of rowsFor(aim)){
    assert.deepEqual(demo(p,aim).events.filter(e=>e.type==='result').map(e=>e.id),[p.id]);
  }
  const aimMatch=new Matcher(aim,e=>{if(e.type==='result')hits.push(e.id);});
  aimMatch.play(64,1);aimMatch.play(64,3);
  assert.deepEqual(hits,['card2']);
  aimMatch.play(64,3.6);
  for(const [i,n] of [40,40,45,50,55,54,42,42,54,59].entries())aimMatch.play(n,5+i);
  assert.deepEqual(hits,['card2','confirm','left','right','lower','higher','cancel']);
});

test('Spire keeps the chosen exercise, exposes only legal target gestures and reserves the low E for End',()=>{
  for(const mode of Object.keys(lessons)){
    const cfg=deal(mode,{game:'spire',spireLessons:true,handSize:3,handActions:['end','higher','deck']});
    assert.equal(cfg.cards.length,10);
    assert.ok(cfg.cards.every(p=>p.type===mode));
    const m=new Matcher(cfg,()=>{});
    assert.deepEqual(m.list.filter(p=>p.steps[0]===40).map(p=>p.id),['end']);
    assert.deepEqual(m.list.filter(p=>!p.type).map(p=>p.id).sort(),['deck','end']);
    const aim={...cfg,targeting:true,targetActions:['confirm','cancel']};
    assert.deepEqual(rowsFor(aim).map(p=>p.id),['cancel','confirm']);
    const hits=[],match=new Matcher(aim,e=>{if(e.type==='result')hits.push(e.id)});
    match.play(40,0);match.play(64,.4);assert.deepEqual(hits,[]);match.play(64,.8);
    assert.deepEqual(hits,['confirm']);
  }
});
test('visible menu buttons replace the hand, require separate confirmation and follow the live button count',()=>{
  const cfg=deal('locate',{menu:['Deck','Back'],handSize:0});
  const seen=[],matcher=new Matcher(cfg,e=>{if(e.type==='result')seen.push(e.id);});
  matcher.play(67,0);
  assert.equal(seen.length,0);
  matcher.play(66,.5);
  matcher.play(64,1);
  assert.deepEqual(seen,['card2']);
  matcher.play(64,1.4);matcher.play(59,2);
  assert.deepEqual(seen,['card2','confirm','cancel']);
  const hud=hudPayload({...cfg,menu:null},{}, {feedback:'OK',heard:'E4',beat:0,selected:'card1'});
  assert.equal(hud.phrases.draw,'B2 B2 D3');
  assert.equal(hud.phrases.higher,'F♯2 → F♯3');
  assert.equal(hud.phrases.lower,'F♯3 → F♯2');
  assert.equal(hud.phrases.up,'F2 → F3');
  assert.equal(hud.phrases.down,'F3 → F2');
});
test('octave jumps are reversible before selection, while aiming and in menus',()=>{
  for(const cfg of [deal('locate',{noteSet:'all'}),deal('locate',{targeting:true}),deal('locate',{menu:['Back']})]){
    const low=cfg.menu?41:42,hits=[];
    const m=new Matcher(cfg,e=>{if(e.type==='result')hits.push(e.id);});
    m.play(low,0);assert.deepEqual(hits,[]);
    m.play(low+12,.35);m.play(low+12,1);
    assert.deepEqual(hits,[cfg.menu?'up':'higher']);
    m.play(low,1.35);
    assert.deepEqual(hits,cfg.menu?['up','down']:['higher','lower']);
  }
  for(let seed=0;seed<100;seed++){
    const cfg=deal('locate',{noteSet:'all'},seeded(seed));
    assert.ok(cfg.cards.every(c=>![41,42,53,54].includes(c.steps[0])));
  }
});
test('exercises follow the remaining copies of real cards when a card is played',()=>{
  const cfg=deal('locate'),hand=[{id:'Steward'},{id:'Steward'},{id:'Fel'}];
  const next=followHand(cfg,hand,hand.slice(1),0);
  assert.deepEqual(next.slice(0,2).map(c=>c.steps),cfg.cards.slice(1,3).map(c=>c.steps));
  assert.deepEqual(next.map(c=>c.id),cfg.cards.map(c=>c.id));
  checkHand({...cfg,cards:next});
});

function seeded(seed=42){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}
function deal(mode,opts={},random=seeded()){
  const cfg={...defaults,game:'train',mode,scaleMode:'basic',runMode:'basic',key:4,...opts};
  cfg.cards=newHand(cfg,random);
  return cfg;
}
test('Monster Train keeps the pointer grid out of exercises until explicitly enabled',()=>{
  const cfg=deal('locate');
  const run=notes=>{
    const hits=[],matcher=new Matcher(cfg,e=>{if(e.type==='result')hits.push(e.id);});
    notes.forEach((n,i)=>matcher.play(n,i*.4));
    return hits;
  };
  const hud=()=>hudPayload(cfg,{}, {selected:'card1',heard:'D3',feedback:'Retry',armed:true,lastAction:'Card 1 · Sent 1',beat:0});
  assert.equal(rowsFor(cfg).some(p=>p.id==='pointer'),false);
  assert.equal(run([47,48,50]).includes('pointer'),false);
  assert.equal(hud().commands.some(c=>c.startsWith('Grid ')),false);
  assert.equal(hud().commands[0],'Card 1 · Sent 1');
  assert.deepEqual(run([40,45]),[]);
  assert.deepEqual(run([43,44]),['right']);
  assert.deepEqual(run(cfg.cards[0].steps),['card1']);
  cfg.pointerEnabled=true;
  assert.deepEqual(run([47,48,50]),['pointer']);
  assert.ok(hud().commands.some(c=>c.startsWith('Grid ')));
  cfg.grid=true;
  assert.deepEqual(run([59]),['exit']);
});
function checkHand(cfg){
  const starts=new Set(cfg.cards.map(p=>p.steps[0]));
  assert.equal(starts.size,10);
  for(const control of rowsFor(cfg).slice(10)){
    for(const p of cfg.cards){
      const length=Math.min(p.steps.length,control.steps.length);
      assert.notDeepEqual(p.steps.slice(0,length),control.steps.slice(0,length),control.id);
    }
  }
  for(const p of cfg.cards){
    assert.equal(p.type,cfg.mode);
    assert.deepEqual(p.steps,p.positions.map(x=>tuning[x.string]+x.fret));
    assert.ok(p.positions.every(x=>x.fret>=0&&x.fret<=(p.type==='run'?20:17)&&x.string>=0&&x.string<=5));
    assert.ok(p.steps.every((v,i)=>!i||v>p.steps[i-1]));
  }
}
test('new prompts and correct answers always stay in the chosen exercise',()=>{
  assert.equal(Object.keys(lessons).length,19);
  for(const mode of ['locate','scale','run','triad']){
    const random=seeded(),cfg=deal(mode,{},random);
    for(let n=0;n<30;n++){
      checkHand(cfg);
      const before=cfg.cards,i=n%10;
      cfg.cards=advanceHand(cfg,before[i].id,random);
      assert.notEqual(before[i].short,cfg.cards[i].short);
      before.forEach((p,j)=>{if(j!==i)assert.equal(cfg.cards[j],p);});
    }
    const events=demo(cfg.cards[0],cfg).events;
    assert.deepEqual(events.filter(e=>e.type==='result').map(e=>[e.id,e.pass]),[['card1',true]]);
  }
});
test('note prompts use the named string and a single octave of frets',()=>{
  const seen=new Set(),random=seeded();
  for(let i=0;i<20;i++){
    const cfg=deal('locate',{},random);
    for(const p of cfg.cards){
      assert.ok(p.positions[0].fret<12);assert.match(p.title,/^[A-G] on .+ string$/);
      seen.add(p.title);
    }
  }
  assert.ok(seen.has('E on A string'));
  assert.ok(deal('locate',{noteSet:'all'}).cards.some(p=>/[♭♯]/.test(p.title)));
});
test('3NPS covers two octaves or six complete strings in every mode, independently of ordinary scales',()=>{
  for(const mode of Object.keys(scales)){
    const full=deal('scale',{scaleMode:mode,runMode:'basic'});
    checkHand(full);
    for(const p of full.cards){
      assert.equal(p.mode,mode);
      assert.deepEqual(p.steps.map(n=>n-p.steps[0]),[...scales[mode][1],12]);
    }
    for(const runRange of [undefined,'octaves','full']){
      const run=deal('run',{runRange,runLength:6,runMode:mode,scaleMode:'basic'});
      checkHand(run);
      for(const p of run.cards){
        assert.equal(p.mode,mode);
        const intervals=scales[mode][1];
        assert.deepEqual(p.steps.map(n=>n-p.steps[0]),[...intervals,...intervals.map(i=>i+12),
          ...intervals.slice(0,runRange==='full'?4:1).map(i=>i+24)]);
        assert.equal(p.notes[0],p.notes[7]);assert.equal(p.notes[0],p.notes[14]);
        assert.ok(overlayPrompt(p).length<96);
        p.positions.forEach((x,i)=>assert.equal(x.string,p.positions[0].string+Math.floor(i/3)));
      }
    }
  }
  for(const mode of ['scale','run']){
    const random=seeded(),modes=new Set();
    for(let i=0;i<12;i++)for(const p of deal(mode,{[mode+'Mode']:'random'},random).cards)modes.add(p.mode);
    assert.deepEqual(modes,new Set(Object.keys(scales)));
    assert.ok(deal(mode).cards.every(p=>['minor','major'].includes(p.mode)));
  }
});
test('published G major six-string shape and C major two-octave run from A',()=>{
  // GuitarScale, Major scales 3 notes per string, p. 1. Joe Rowley, 5 Shred Patterns, opening run.
  const six=deal('run',{runMode:'major',runRange:'full'},()=>0);
  const five=deal('run',{runMode:'major'},()=>0);
  const g=six.cards.find(p=>p.steps[0]===43),c=five.cards.find(p=>p.steps[0]===48);
  assert.deepEqual(g.positions.map(x=>x.fret),[3,5,7,3,5,7,4,5,7,4,5,7,5,7,8,5,7,8]);
  assert.equal(c.positions[0].string,1);
  assert.deepEqual(c.positions.map(x=>x.fret),[3,5,7,3,5,7,4,5,7,5,6,8,5,7,8]);
  assert.deepEqual(c.steps.filter((_,i)=>i%7===0),[48,60,72]);
  for(const [cfg,p] of [[six,g],[five,c]]){
    const events=demo(p,cfg).events;
    assert.deepEqual(events.filter(e=>e.type==='result').map(e=>[e.id,e.pass]),[[p.id,true]]);
  }
});
test('A minor keeps climbing past A3 and only completes at A4 on B string fret 10',()=>{
  const cfg=deal('run',{runMode:'minor'},()=>0);
  const p=cfg.cards.find(p=>p.steps[0]===45),events=[];
  assert.deepEqual(p.positions.map(v=>v.fret),[5,7,8,5,7,8,5,7,9,5,7,9,6,8,10]);
  assert.deepEqual(p.steps.filter((_,i)=>i%7===0),[45,57,69]);
  const m=new Matcher(cfg,e=>events.push(e));
  p.steps.slice(0,14).forEach((n,i)=>m.play(n,i*.4));
  assert.ok(events.every(e=>e.type==='progress'));
  m.play(57,5.6);
  assert.equal(events.at(-1).type,'miss');
  p.steps.forEach((n,i)=>m.play(n,7+i*.4));
  assert.deepEqual(events.filter(e=>e.type==='result').map(e=>[e.id,e.pass]),[[p.id,true]]);
});
test('triad pitches follow the selected key, scale degree and inversion',()=>{
  for(let key=0;key<12;key++)for(const [harmony,[,intervals]] of Object.entries(scales)){
    for(let inv=0;inv<3;inv++){
      const cfg=deal('triad',{key,harmony,inversion:String(inv)});
      checkHand(cfg);
      for(const p of cfg.cards){
        assert.equal(p.inversion,inv);
        const chord=[0,2,4].map(i=>(key+intervals[(p.degree-1+i)%7])%12);
        assert.deepEqual(p.steps.map(n=>n%12),chord.slice(inv).concat(chord.slice(0,inv)));
      }
    }
  }
});
test('wrong notes in a phrase cannot trigger a different card and the original is retryable',()=>{
  for(const type of ['scale','run','triad']){
    const cfg=deal(type),events=[],m=new Matcher(cfg,e=>events.push(e));
    const p=cfg.cards[0],wrong=cfg.cards.find(q=>q.steps[0]!==p.steps[1]&&q!==p);
    m.play(p.steps[0],0);m.play(wrong.steps[0],.4);
    assert.deepEqual(events.map(e=>e.type),['progress','miss']);
    assert.equal(events.at(-1).index,1);
    p.steps.forEach((n,i)=>m.play(n,1+i*.5));
    assert.equal(events.at(-1).id,p.id);assert.equal(events.at(-1).pass,true);
  }
});
test('low E belongs to End alone in all 19 battle exercises, including a one-card hand',()=>{
  const screen={active:true,ready:true,slot:0,up:true,options:[{action:'end'},{action:'deck'}]};
  for(const mode of Object.keys(lessons)){
    const endTurn=drawEndTurn(null,null,()=>.5).exercise;
    const cfg=deal(mode,{endTurn,handSize:1,handActions:handActions(screen)});
    const events=[],m=new Matcher(cfg,e=>events.push(e));
    assert.deepEqual(m.list.filter(p=>p.steps[0]===40).map(p=>p.id),['end'],mode);
    m.play(40,0);
    assert.deepEqual(events.map(e=>e.ids),[['end']],mode);
    endTurn.steps.slice(1).forEach((n,i)=>m.play(n,(i+1)*.4));
    assert.deepEqual(events.filter(e=>e.type==='result').map(e=>e.id),['end'],mode);
    assert.deepEqual(m.list.filter(p=>!p.type).map(p=>p.id).sort(),['deck','end','higher']);
  }
});
test('a missed End exercise suppresses its tail and low E retries the same assignment',()=>{
  const endTurn=drawEndTurn(null,null,()=>.25).exercise;
  const cfg=deal('locate',{endTurn,handSize:10,handActions:['end','deck','higher','speed','cancel','draw']});
  for(const wrong of [[40,43],[40,45],endTurn.steps.slice(0,2).concat(43),endTurn.steps.slice(0,3).concat(46)]){
    const events=[],m=new Matcher(cfg,e=>events.push(e));
    const run=[...wrong,45,47,49,51,52,47,45,43,...endTurn.steps];
    run.forEach((n,i)=>m.play(n,i*.35));
    assert.deepEqual(events.filter(e=>e.type==='result').map(e=>e.id),['end']);
    const misses=events.filter(e=>e.type==='miss');
    assert.ok(misses.length>0&&misses.every(e=>e.ending&&e.retryNote));
  }
  const audio=demo(endTurn,cfg);
  assert.deepEqual(audio.events.filter(e=>e.type==='result').map(e=>e.id),['end']);
});
test('a spider reports each missed pick, keeps the next fret and can release back to the hand',()=>{
  const p={id:'end',family:'spider',steps:[40,64,62,65,63,59,57,60,58]};
  const cfg=deal('locate',{game:'spire',spireLessons:true,endTurn:p,handActions:['end']});
  const events=[],m=new Matcher(cfg,e=>events.push(e));
  // The reported spider began on G9. Swap its second and third notes, then
  // keep picking high E as in the live trace. Each pick needs feedback.
  const notes=[40,64,65,...Array(12).fill(64)];
  notes.forEach((v,i)=>m.play(v,i*.25));
  assert.equal(events.length,notes.length);
  assert.ok(events.slice(2).every(e=>e.type==='miss'&&e.retryNote&&e.index===2));
  p.steps.slice(2).forEach((v,i)=>m.play(v,8+i*.3));
  assert.deepEqual(events.filter(e=>e.type==='result').map(e=>e.id),['end']);
  const card=cfg.cards.find(c=>c.steps[0]!==64);
  m.play(40,20);m.play(98,20.2);m.play(card.steps[0],21.6);
  assert.equal(events.at(-1).id,card.id);
});
test('extra picks cannot prolong the lock after a missed left target gesture',()=>{
  const cfg=deal('locate',{game:'spire',spireLessons:true,targeting:true,targetActions:['left','confirm','cancel']});
  const events=[],m=new Matcher(cfg,e=>events.push(e));
  m.play(40,0);m.play(64,.1);
  for(let i=2;i<=12;i++)m.play(64,i*.1);
  assert.ok(!events.some(e=>e.type==='result'));
  m.play(64,1.4);m.play(64,1.55);
  assert.deepEqual(events.filter(e=>e.type==='result').map(e=>e.id),['confirm']);
});
test('End deals all four families each cycle and keeps a turn through menu, target and floor changes',()=>{
  const rng=seeded(973);
  const ready={active:true,ready:true,options:[{action:'end'}],turn:2,floor:3};
  for(const game of ['train','spire']){
    let previous=null,lastFamily='';
    for(let cycle=0;cycle<4;cycle++){
      const families=new Set();
      for(let n=0;n<4;n++){
        const board={...ready,turn:2+cycle*4+n},key=endTurnKey(game,board);
        const current=dealEndTurn(previous,key,rng),p=current.exercise;
        assert.notEqual(p.family,lastFamily);families.add(p.family);lastFamily=p.family;
        for(const changed of [{...board,slot:1,options:[]},{...board,active:false},{...board,ready:false},{...board,ember:0}]){
          assert.equal(dealEndTurn(current,endTurnKey(game,changed),rng),current);
        }
        if(game==='train')assert.equal(endTurnKey(game,{...board,floor:1}),key);
        assert.deepEqual(dealEndTurn(JSON.parse(JSON.stringify(current)),key,rng),current);
        assert.deepEqual(p.steps,p.positions.map(v=>tuning[v.string]+v.fret));
        assert.ok(p.steps.slice(1).every(v=>v!==40));
        const cfg=deal('locate',{game,spireLessons:true,endTurn:p,handSize:2,handActions:['end'],strict:true},rng);
        const events=[],match=new Matcher(cfg,e=>events.push(e));
        p.steps.forEach((v,i)=>match.play(v,i*1.8));
        assert.deepEqual(events.filter(e=>e.type==='result').map(e=>[e.id,e.pass]),[['end',true]]);
        for(let i=0;i<p.steps.length;i++){
          const hud=hudPayload(cfg,{}, {feedback:'Ready',heard:'',beat:0,selected:'end',step:i});
          assert.equal(hud.phrases.end,endCue(p,i));
        }
        previous=current;
      }
      assert.deepEqual([...families].sort(),['caged','pent','scale','spider']);
    }
  }
});
test('open low E followed by F2 or F3 starts the same F minor End turn in the played register',()=>{
  const endTurn={id:'end',family:'scale',caption:'F minor ↑',steps:[40,53,55,56,58,60,61,63,65],
    notes:['E','F','G','A♭','B♭','C','D♭','E♭','F'],positions:[{string:0,fret:0},
      ...[[2,3],[2,5],[2,6],[3,3],[3,5],[3,6],[4,4],[4,6]].map(([string,fret])=>({string,fret}))]};
  const cfg=deal('locate',{endTurn,handActions:['end'],handSize:0});
  for(const root of [41,53]){
    const p=endScaleAt(endTurn,root),events=demo(p,cfg).events;
    assert.deepEqual(p.positions.map(v=>tuning[v.string]+v.fret),p.steps);
    assert.deepEqual(events.filter(e=>e.type==='result').map(e=>e.id),['end']);
    assert.equal(events.find(e=>e.count===2).scaleRoot,root);
    const hud=hudPayload(cfg,{}, {selected:'end',playedScale:p,step:2,beat:0,feedback:'',heard:''});
    assert.deepEqual(hud.guide.notes[1],{...p.positions[2],note:'G'});
    assert.equal(hud.guide.next,1);assert.equal(hud.phrases.end,endCue(p,2));
  }
  const heard=[],m=new Matcher(cfg,e=>heard.push(e));
  [40,41,55].forEach((n,i)=>m.play(n,i*.4));
  assert.match(heard.at(-1).reason,/Expected G2.*heard G3/);
  assert.equal(heard.some(e=>e.type==='result'),false);
});
test('a connected Mixolydian run can correct the seventh in place and completes only at the octave',()=>{
  const endTurn={id:'end',family:'scale',caption:'A Mixolydian ↑',
    steps:[40,45,47,49,50,52,54,55,57],notes:['E','A','B','C♯','D','E','F♯','G','A'],
    positions:[[0,0],[0,5],[0,7],[1,4],[1,5],[1,7],[2,4],[2,5],[2,7]].map(([string,fret])=>({string,fret}))};
  // No silence or envelope peaks between fretted notes. G♯ is the wrong
  // seventh, and A alone cannot complete the scale until G has been heard.
  const notes=[...endTurn.steps.slice(0,-2),56,57,55,57];
  for(const sr of [44100,48000]){
    for(const game of ['train','spire']){
      const cfg=deal('locate',{game,spireLessons:true,handActions:['end','discard'],endTurn,strict:true});
      const events=[],listener=new Listener(cfg,sr,e=>{if(e.type!=='level')events.push(e)});
      let phase=0;
      const pcm=[];
      for(const [i,n] of notes.entries()){
        const freq=440*2**((n-69)/12),duration=i===0?.25:[.13,.34,.16,.22][i%4];
        for(let j=0;j<Math.round(sr*duration);j++){
          phase+=2*Math.PI*freq/sr;
          pcm.push(.17*(Math.sin(phase)+.19*Math.sin(phase*2)));
        }
      }
      const sound=Float32Array.from(pcm);
      for(let i=0;i<sound.length;i+=256)listener.push(sound.subarray(i,i+256),i/sr);
      const misses=events.filter(e=>e.type==='miss');
      assert.deepEqual(misses.map(e=>[e.index,e.retryNote]),[[7,true],[7,true]]);
      assert.match(misses[0].reason,/Expected G3 at note 7 · heard A♭3/);
      assert.deepEqual(events.filter(e=>e.type==='progress').map(e=>e.count),[1,2,3,4,5,6,7,8]);
      assert.deepEqual(events.filter(e=>e.type==='result').map(e=>[e.id,e.pass]),[['end',true]]);
      const hud=hudPayload(cfg,{}, {selected:'end',step:7,result:'retry-note',beat:0,feedback:'Retry this note',heard:'A♭3'});
      assert.equal(hud.guide.next,6);assert.equal(hud.guide.retry,true);assert.equal(hud.result,'miss');
      assert.equal(hud.phrases.end,'Retry · 7/8 · G3 · D fret 5');
    }
  }
});
test('CAGED pentatonics reach the tonic octave in the box surrounding the named minor chord',()=>{
  for(const [box,shape] of ['E','D','C','A','G'].entries()){
    for(const [key,name] of [[0,'C'],[2,'D'],[4,'E'],[7,'G'],[9,'A']]){
      const chords=drillPool({mode:'caged',options:{key:name,shape,quality:'minor'}});
      const paths=cagedPentatonic(key,box);assert.ok(paths.length);
      for(const p of paths){
        assert.equal(p.shape,shape);assert.equal(p.steps[0]%12,key);
        assert.deepEqual(p.steps.map(n=>n-p.steps[0]),[0,3,5,7,10,12]);
        // A movable chord fingering repeats every twelve frets.
        assert.ok(chords.some(c=>[-12,0,12].some(shift=>
          p.positions.filter(pos=>c.positions.some(v=>v.string===pos.string&&v.fret+shift===pos.fret)).length>=2)));
      }
    }
  }
});
test('low E cannot move a target by itself or send a command when End is unavailable',()=>{
  for(const opts of [{handActions:[]},{targeting:true},{menu:['Play']}]) {
    const cfg=deal('locate',{handSize:0,...opts}),hits=[];
    const m=new Matcher(cfg,e=>{if(e.type==='result')hits.push(e.id);});
    [40,42,44,45,47,49,51,52].forEach((n,i)=>m.play(n,i*.35));
    assert.deepEqual(hits,[]);
  }
});
