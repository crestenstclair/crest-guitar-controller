import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ShamanReader,example,fingeringFor,shamanProfile} from '../web/shaman-music.mjs';
import {scales,tuning} from '../web/theory.mjs';
function actions(layer,pcm,rate,config={}){
  const hits=[],reader=new ShamanReader({layer,...config},rate,e=>{if(e.kind==='action')hits.push(e.id);});
  for(let i=0;i<pcm.length;i+=256)reader.block(pcm.subarray(i,i+256),i/rate);
  return hits;
}
test('Shaman gestures match once on both layers across input sample rates',()=>{
  for(const rate of [44100,48000,96000])for(const [layer,rows] of Object.entries(shamanProfile())){
    for(const row of rows)assert.deepEqual(actions(layer,example(row,rate),rate),[row.id],rate+' '+row.id);
  }
});
test('every scale and tonic has playable shapes for both articulations',()=>{
  for(let key=0;key<12;key++)for(const mode of Object.keys(scales)){
    const {travel,combat}=shamanProfile(key,mode);
    for(const row of [...travel,...combat]){
      assert.deepEqual(fingeringFor(row.notes).map(p=>tuning[p.string]+p.fret),row.notes);
    }
    assert.deepEqual(combat[0].notes,combat[1].notes);
    assert.deepEqual(combat[2].notes,combat[3].notes);
    assert.deepEqual(actions('combat',example(combat[0],44100),44100,{key,mode}),['shock']);
  }
});
test('a practice arp in travel, a bad order, a missing note or an ambiguous roll cannot cast',()=>{
  const [,target]=shamanProfile().combat,rate=48000;
  assert.deepEqual(target.notes,[59,62,67]);
  assert.deepEqual(actions('travel',example(target,rate),rate),[]);
  for(const notes of [[59,67,62],[59,62],[59,63,67]]){
    assert.deepEqual(actions('combat',example({...target,notes},rate),rate),[]);
  }
  for(const gap of [.055,.075,.095])assert.deepEqual(actions('combat',example(target,rate,gap),rate),[]);
  assert.deepEqual(actions('combat',example({...target,pattern:'strum',notes:[55,59,62]},rate),rate),[]);
});
test('one tonic strum or one low tonic cannot toggle Auto Run or move',()=>{
  const rows=shamanProfile().travel;
  for(const row of [rows[0],rows[3]])assert.deepEqual(actions('travel',example({...row,pattern:'strum'},48000),48000),[]);
});
test('only a manual layer change switches modes and it clears an unfinished arpeggio',()=>{
  const profile=shamanProfile();
  assert.deepEqual(profile.combat.map(r=>r.id),['shock','target','heal','shield']);
  assert.deepEqual(profile.travel.map(r=>r.id),['auto','left','right','forward']);
  const events=[],r=new ShamanReader({layer:'combat'},48000,e=>{if(e.kind==='action')events.push(e.id);});
  r.hear([48,60],0);assert.equal(r.layer,'combat');
  r.hear([53],1);r.hear([57],1.5);
  r.setLayer('travel');r.setLayer('combat');r.hear([60],2);
  assert.deepEqual(events,[]);
});
test('a soft first pick and a bright last pick count as one Lightning Shield',()=>{
  const rate=48000,pcm=new Float32Array(2*rate);
  for(const [i,note] of [53,57,60].entries()){
    const f=440*2**((note-69)/12),start=Math.round((.1+.45*i)*rate);
    const harmonics=i===2?[.010,.017,.008]:i===0?[.007,.005,.003]:[.018,.009,.004];
    for(let j=0;j<rate*.95;j++){
      const t=j/rate,phase=t*f*2*Math.PI;
      pcm[start+j]+=Math.min(1,t/.003)*Math.exp(-4*t)*harmonics.reduce((v,a,k)=>v+a*Math.sin((k+1)*phase),0);
    }
  }
  assert.deepEqual(actions('combat',pcm,rate),['shield']);
});

test('a quiet third string counts in a single stroke but a missing, shifted or separately picked string cannot complete that strum',()=>{
  const rate=48000;
  function stroke(attacks){
    const pcm=new Float32Array(2*rate);
    for(const [note,start,level] of attacks){
      const hz=440*2**((note-69)/12),at=Math.round(rate*start);
      for(let i=0;i<rate*.65;i++){
        const t=i/rate,angle=2*Math.PI*hz*t;
        pcm[at+i]+=level*Math.min(1,t/.002)*Math.exp(-5*t)*(Math.sin(angle)+.42*Math.sin(2*angle)+.08*Math.sin(3*angle));
      }
    }
    return actions('combat',pcm,rate);
  }
  const pair=[[59,.12,.035],[62,.13,.018]];
  assert.deepEqual(stroke([...pair,[67,.14,.0014]]),['shock']);
  assert.deepEqual(stroke(pair),[]);
  for(const wrong of [66,68,79])assert.deepEqual(stroke([...pair,[wrong,.14,.002]]),[]);
  assert.deepEqual(stroke([[59,.12,.035],[62,.42,.012],[67,.72,.009]]),['target']);
  assert.deepEqual(stroke([[59,.12,.035],[67,.42,.012],[62,.72,.009]]),[]);
});

test('a soft pickup note can start an audible phrase, and an entirely below-gate phrase stays silent',()=>{
  const rate=48000,row=shamanProfile().combat.find(r=>r.id==='shield');
  const notes=row.notes.map(n=>example({...row,notes:[n],pattern:'strum'},rate));
  function phrase(levels){
    const pcm=new Float32Array(rate*2);
    notes.forEach((note,i)=>pcm.set(note.map(s=>s*levels[i]),Math.round((.1+.45*i)*rate)));
    return pcm;
  }
  assert.deepEqual(actions('combat',phrase([.04,.14,.1]),rate),['shield']);
  assert.deepEqual(actions('combat',phrase([.04,.04,.04]),rate),[]);
});

test('a new string can be identified by rising odd and even overtones while the first two keep ringing',()=>{
  const rate=48000;
  function phrase(last,partials){
    const pcm=new Float32Array(rate*2);
    for(const [i,[n,harmonics]] of [[59,[[1,.027],[2,.006]]],[62,[[1,.011],[2,.004]]],[last,partials]].entries()){
      const start=Math.round((.12+.37*i)*rate),f=440*2**((n-69)/12);
      for(let j=0;j<rate*.95;j++){
        const t=j/rate,phase=2*Math.PI*f*t;
        pcm[start+j]+=Math.min(1,t/.007)*Math.exp(-2*t)*harmonics.reduce((v,[k,a])=>v+a*Math.sin(k*phase),0);
      }
    }
    return actions('combat',pcm,rate);
  }
  assert.deepEqual(phrase(67,[[1,.00015],[2,.0019],[4,.0008],[7,.00049]]),['target']);
  assert.deepEqual(phrase(79,[[1,.0019],[2,.0008],[3,.00049]]),[]);
  assert.deepEqual(phrase(68,[[1,.00015],[2,.0019],[4,.0008],[7,.00049]]),[]);
});

test('a weak inner string and a ringing neighbouring pitch in a strum are distinct',()=>{
  const rate=48000;
  function chord(inner){
    const pcm=new Float32Array(rate);
    const tones=[[55,.026,.016],[59,.004,.001],[64,.006,.007]];
    if(inner)tones.push([inner,.0025,.005]);
    for(const [n,base,octave] of tones){
      const freq=440*2**((n-69)/12);
      for(let j=0;j<rate*.48;j++){
        const t=j/rate,phase=2*Math.PI*t*freq;
        pcm[Math.round(.1*rate)+j]+=Math.min(1,t/.007)*Math.exp(-t*4)*(base*Math.sin(phase)+octave*Math.sin(2*phase));
      }
    }
    return actions('travel',pcm,rate);
  }
  assert.deepEqual(chord(60),['right']);
  for(const note of [0,61,72])assert.deepEqual(chord(note),[]);
});
