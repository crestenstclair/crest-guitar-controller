import {hz,names,pitch} from './music.mjs';
import {fundamental,guitarSpectrum as spectrum} from './engine.mjs';
import {scoreChord,hpsDetect,fftMagnitude} from './feedback-core.mjs';
import {sequence,strings,tuning,spelling} from './theory.mjs';

export function fingeringFor(notes){
  let best=null, bestCost=Infinity;
  function visit(positions){
    if(positions.length===notes.length){
      const frets=positions.map(p=>p.fret).filter(Boolean);
      const span=frets.length?Math.max(...frets)-Math.min(...frets):0;
      const skips=positions.at(-1).string-positions[0].string+1-positions.length;
      const cost=span*3+skips*4+Math.max(0,...frets)*.45;
      if(cost<bestCost){bestCost=cost;best=positions;}
      return;
    }
    for(let s=(positions.at(-1)?.string??-1)+1;s<6;s++){
      const fret=notes[positions.length]-tuning[s];
      if(fret>=0&&fret<=22)visit([...positions,{string:s,fret}]);
    }
  }
  visit([]);
  return best??[];
}
export const tabFor=notes=>fingeringFor(notes).map(p=>strings[p.string]+' '+p.fret).join(' · ');
export function shamanProfile(key=0,mode='major'){
  const root=43+(key-7+12)%12, degree=i=>sequence(root,mode,i);
  function triad(deg,inv){
    const base=[deg,deg+2,deg+4];
    const notes=[...base.slice(inv),...base.slice(0,inv).map(i=>i+7)].map(degree);
    return fingeringFor(notes).length?notes:notes.map(n=>n+12);
  }
  function row(id,action,gesture,pad,notes,pattern){return {id,action,gesture,pad,notes,pattern};}
  function chord(deg,inv){
    const third=degree(deg+2)-degree(deg),fifth=degree(deg+4)-degree(deg);
    return spelling(key,mode,deg)+(fifth===6?'dim':third===3?'m':'')+(inv?'/'+spelling(key,mode,deg+2*inv):'');
  }
  function numeral(deg){
    const s=['I','II','III','IV','V'][deg];
    return degree(deg+2)-degree(deg)===3?s.toLowerCase()+(degree(deg+4)-degree(deg)===6?'°':''):s;
  }
  const low=40+(key-4+12)%12, tonic=inv=>triad(0,inv);
  const sub=triad(3,0),dom=triad(4,1);
  return {travel:[
    row('auto','Toggle Auto Run',chord(0,0)+' · two short strums','Left stick click',tonic(0),'double'),
    row('left','Pan left',chord(0,1)+' · first inversion strum','Right stick ←',tonic(1),'strum'),
    row('right','Pan right',chord(0,2)+' · second inversion strum','Right stick →',tonic(2),'strum'),
    row('forward','Move forward',names[key]+' · repeat the low tonic','Left stick ↑',[low],'repeat')
  ],combat:[
    row('shock','Earth Shock',numeral(4)+' · '+chord(4,1)+' · strum','X / PAD3',dom,'strum'),
    row('target','Target hostile',numeral(4)+' · '+chord(4,1)+' · pick low to high','RB / PADRSHOULDER',dom,'arp'),
    row('heal','Self Healing Wave',numeral(3)+' · '+chord(3,0)+' · strum','Y / PAD4',sub,'strum'),
    row('shield','Lightning Shield',numeral(3)+' · '+chord(3,0)+' · pick low to high','B / PAD2',sub,'arp')
  ]};
}

// Compare exact octaves and the lowest sounding string. Suppress common pickup
// harmonics before scoring.
const same=(a,b)=>a.length===b.length&&a.every((n,i)=>n===b[i]);
// A lightly brushed string can be much quieter than its neighbours. Require
// two resolved peaks with matching tuning before giving it credit in a strum.
function spectralPeak({magnitudes,binHz},expected,tolerance=30){
  const center=Math.round(expected/binHz);
  const radius=Math.ceil(expected*(2**(tolerance/1200)-1)/binHz)+1;
  let best;
  for(let k=Math.max(1,center-radius);k<=Math.min(magnitudes.length-2,center+radius);k++){
    const a=magnitudes[k-1],b=magnitudes[k],c=magnitudes[k+1];
    if(b<=a||b<=c||b<=(best?.amplitude??0))continue;
    const measured=(k+.5*(a-c)/(a+c-2*b))*binHz;
    const cents=1200*Math.log2(measured/expected);
    if(Math.abs(cents)<=tolerance)best={amplitude:b,cents,hz:measured};
  }
  return best;
}

// Resolve a quiet fundamental hidden under the skirt of a neighbouring FFT
// peak. Fit the louder sinusoid on this attack, then check the residual pitch.
function unmaskFundamental(pcm,rate,frequency,detail){
  const width=2*rate/pcm.length;
  const neighbours=[-1,1].map(step=>spectralPeak(detail,frequency*2**(step/12),45))
    .filter(p=>p&&Math.abs(p.hz-frequency)<width).sort((a,b)=>b.amplitude-a.amplitude);
  if(!neighbours.length)return;
  const step=2*Math.PI*neighbours[0].hz/rate,cs=Math.cos(step),sn=Math.sin(step);
  let x=1,y=0,re=0,im=0;
  for(const v of pcm){
    re+=v*x;im+=v*y;
    const next=x*cs-y*sn;y=x*sn+y*cs;x=next;
  }
  re*=2/pcm.length;im*=2/pcm.length;
  const residual=new Float32Array(pcm.length);x=1;y=0;
  for(let i=0;i<pcm.length;i++){
    residual[i]=pcm[i]-re*x-im*y;
    const next=x*cs-y*sn;y=x*sn+y*cs;x=next;
  }
  return spectralPeak(fftMagnitude(residual,rate),frequency);
}
function hasQuietString(pcm,rate,frequency,reference){
  const detail=fftMagnitude(pcm,rate);
  const octave=spectralPeak(detail,2*frequency);
  if(!octave)return false;
  const direct=spectralPeak(detail,frequency);
  const base=direct??unmaskFundamental(pcm,rate,frequency,detail);
  return base&&base.amplitude>=reference*.012&&octave.amplitude>=Math.max(reference*.009,base.amplitude*.1)
    &&Math.abs(base.cents-octave.cents)<=(direct?18:30);
}

// Compare the octave with an odd harmonic to distinguish a weak fundamental
// from a note actually played an octave higher. Exclude harmonics already
// supplied by the preceding notes in the arpeggio.
function pickedOvertones(transform,pcm,note,ringing,reference,floor){
  const frequency=hz(note),{magnitudes,binHz}=transform;
  const harmonics=[2,3,5,7];
  const levels=harmonics.map(h=>magnitudes[Math.round(h*frequency/binHz)]/pcm.length);
  if(!reference)return {levels,match:false};
  const rise=levels.map((x,i)=>x-reference[i]),octave=spectralPeak(transform,frequency*2);
  const match=octave&&rise[0]>Math.max(floor*.008,reference[0]*1.2)&&
    harmonics.some((h,i)=>{
      if(i===0||rise[i]<Math.max(floor*.0014,rise[0]*.09,reference[i]*1.2))return false;
      const target=h*frequency;
      if(ringing.some(n=>Math.abs(target-Math.round(target/hz(n))*hz(n))<Math.max(binHz*3,target*.006)))return false;
      return !!spectralPeak(transform,octave.hz*h/2,16);
    });
  return {levels,match};
}
function classify(pcm,rate,rows,prior){
  const bins=spectrum(pcm,rate),peaks=[];
  const before=prior?spectrum(prior,rate):null;
  if(before){
    for(let i=0;i<bins.length;i++)bins[i]=Math.max(0,bins[i]-.85*before[i]);
  }
  for(let n=40;n<88;n++){
    if(bins[n]>=bins[n-1]&&bins[n]>bins[n+1]){
      const strength=bins[n]-.58*(bins[n-12]||0)-.34*(bins[n-19]||0)-.22*(bins[n-24]||0);
      if(strength>0)peaks.push({n,strength});
    }
  }
  const top=Math.max(0,...peaks.map(p=>p.strength));
  if(!top)return [];
  const notes=peaks.filter(p=>p.strength>=top*.28).map(p=>p.n);
  const voicings=rows.filter(row=>['strum','double'].includes(row.pattern)&&
    notes.every(n=>row.notes.some(base=>[0,12,19,24,28,31].includes(n-base))));
  const strong=n=>peaks.some(p=>p.n===n&&p.strength>=top*.17);
  let candidates=voicings.filter(row=>row.notes.every(strong));
  if(!candidates.length){
    candidates=voicings.filter(row=>row.notes.every(n=>{
      if(strong(n))return true;
      if(bins[n]<top*.018||(before&&before[n]>.4*bins[n]))return false;
      return hasQuietString(pcm,rate,hz(n),top*pcm.length);
    }));
    if(candidates.length>1){
      // An open string can ring sympathetically under two otherwise plausible
      // inversions. Require an independent bass peak to choose between them.
      candidates=candidates.filter(row=>{
        const bass=row.notes[0];
        return strong(bass)&&bins[bass]>3*(bins[bass-12]||0);
      });
    }
  }
  if(candidates.length===1){
    const candidate=candidates[0];
    const chart=fingeringFor(candidate.notes).map(p=>({s:p.string,f:p.fret}));
    const result=scoreChord(pcm,rate,chart,'guitar',6,null,0,0,1);
    if(result.hitStrings===chart.length)return candidate.notes;
    return [];
  }
  // After subtracting ringing strings, a fresh pick can still have a louder
  // octave and twelfth than its fundamental. They belong to the same pick.
  if(before&&notes.length&&notes.every(n=>[0,12,19,24,28,31].includes(n-notes[0]))){
    // A mute can trip the time-domain onset gate while the preceding bass
    // note is dying away. Preserve the gesture in progress across that tail.
    if(bins[notes[0]]<=before[notes[0]]*.15)return null;
    return [notes[0]];
  }
  if(!prior){
    const stable=pcm.subarray(Math.round(.025*rate));
    let mono=fundamental(stable,rate);
    if(mono===null&&notes.length!==1){
      const estimate=hpsDetect(stable,rate,73);
      if(estimate.freq>=73&&estimate.confidence>=.8)mono=Math.round(69+12*Math.log2(estimate.freq/440));
    }
    if(mono!==null&&peaks.some(p=>p.n===mono&&p.strength>top*.20))return [mono];
  }
  return notes;
}
export class ShamanReader {
  constructor({key=0,mode='major',layer='travel',gate=-42},rate,emit){
    this.profile=shamanProfile(key,mode);this.layer=layer;this.rate=rate;this.emit=emit;
    this.floor=10**(gate/20);this.quiet=1;this.softQuiet=1;this.slow=0;this.last=-Infinity;this.clear();
    this.tail=new Float32Array(Math.round(rate*.085));
  }
  clear(){this.partial=[];this.lastNote=-Infinity;this.pair=null;this.watch=null;this.harmonicFloor=null;this.harmonicFrames=0;this.softStart=null;this.belowGate=false;}
  setLayer(layer){
    this.layer=layer;this.frame=null;this.prior=null;this.clear();
  }
  hit(id){this.emit({kind:'action',id,layer:this.layer});}
  hear(notes,t){
    this.watch=null;this.harmonicFloor=null;this.harmonicFrames=0;
    const rows=this.profile[this.layer], shape=rows.find(r=>r.pattern!=='arp'&&r.pattern!=='repeat'&&same(r.notes,notes));
    this.emit({kind:'heard',notes,text:notes.map(pitch).join(' · ')||'Unclear attack'});
    if(notes.length===1&&this.layer==='combat'){
      this.pair=null;
      if(t-this.lastNote<.14){this.clear();return;}
      if(t-this.lastNote>1.65)this.partial=[];
      const interval=t-this.lastNote;this.lastNote=t;
      this.partial.push(notes[0]);
      const arps=rows.filter(r=>r.pattern==='arp');
      const matches=p=>arps.filter(r=>p.every((n,i)=>r.notes[i]===n));
      if(!matches(this.partial).length)this.partial=matches(notes).length?[...notes]:[];
      const target=matches(this.partial)[0];
      if(this.partial.length===3){if(!this.belowGate)this.hit(target.id);this.clear();}
      else if(this.partial.length)this.emit({kind:'progress',id:target.id,count:this.partial.length,next:pitch(target.notes[this.partial.length]),interval:this.partial.length>1?interval:0});
      return;
    }
    this.partial=[];this.lastNote=-Infinity;
    const row=shape??rows.find(r=>r.pattern==='repeat'&&same(r.notes,notes));
    if(!row){this.pair=null;return;}
    if(row.pattern==='double'||row.pattern==='repeat'){
      const paired=this.pair?.id===row.id&&t-this.pair.t>=.14&&t-this.pair.t<=1.5;
      this.pair=paired&&row.pattern==='double'?null:{id:row.id,t};
      if(!paired){this.emit({kind:'progress',id:row.id,count:1,next:'repeat'});return;}
    }else this.pair=null;
    this.hit(row.id);
  }
  // A new string can enter while its neighbours keep ringing, with almost
  // no overall level jump. Track a fresh rise at the next expected FUNDAMENTAL
  // in the plugin FFT or a fresh set of its overtones above the prior strings.
  trackPickedString(t){
    if(!this.partial.length||this.frame||t<(this.nextScan??0))return;
    this.nextScan=t+.018;
    const arp=this.profile.combat.find(r=>r.pattern==='arp'&&this.partial.every((n,i)=>r.notes[i]===n));
    if(!arp)return;
    const note=arp.notes[this.partial.length],pcm=this.tail.subarray(-Math.round(.064*this.rate));
    const transform=fftMagnitude(pcm,this.rate),bins=spectrum(pcm,this.rate,transform);
    const overtone=pickedOvertones(transform,pcm,note,this.partial,this.harmonicFloor,this.floor);
    if(!this.harmonicFloor)this.harmonicFloor=overtone.levels;
    else for(let i=0;i<overtone.levels.length;i++)this.harmonicFloor[i]=Math.min(this.harmonicFloor[i]*1.02,overtone.levels[i]);
    this.harmonicFrames=overtone.match?this.harmonicFrames+1:0;
    if(!this.watch){this.watch=bins;return;}
    const prev=this.watch,above=bins[note]-prev[note],peak=Math.max(...bins);
    const newNotes=[];
    for(let n=40;n<87;n++){
      if(bins[n]>=bins[n-1]&&bins[n]>bins[n+1]&&bins[n]-prev[n]>.45*above)newNotes.push(n);
    }
    // Windowed FFT amplitudes are smaller than time-domain peak levels.
    // Check the newly picked string against its own prior energy as well.
    const found=above>Math.max(this.floor*.04,peak*.12,prev[note]*1.1)&&
      bins[note]>=bins[note-1]&&bins[note]>bins[note+1]&&newNotes.includes(note)&&
      newNotes.every(n=>arp.notes.slice(0,this.partial.length).includes(n)||[0,12,19,24,28,31].includes(n-note));
    const octaveRise=bins[note+12]-prev[note+12];
    const harmonicPick=this.harmonicFrames>=2&&octaveRise>peak*.045&&
      newNotes.every(n=>bins[n]-prev[n]<octaveRise*.7||this.partial.includes(n)||[0,12,19,24,28,31].includes(n-note));
    if(found||harmonicPick){
      const pos=fingeringFor(arp.notes)[this.partial.length];
      if(scoreChord(pcm,this.rate,[{s:pos.string,f:pos.fret}],'guitar',6,null,0,0,1).isHit){
        const pick=t-.032;
        if(pick-this.lastNote<.14){this.clear();return;}
        this.last=pick;this.hear([note],pick);this.watch=bins;return;
      }
    }
    // Compare a rising note with the quietest level observed since the last
    // pick. Slowly refresh other bins to follow decaying harmonics.
    for(let n=38;n<bins.length;n++)prev[n]=Math.min(prev[n]*1.04,bins[n]);
  }
  // Keep the first quiet pick of an arpeggio in context. It can start a
  // sequence, but the phrase still has to cross the player's input gate.
  trackSoftStart(block,t,peak,rms){
    const audible=peak>=this.floor*.5&&rms>=this.floor*.19;
    if(this.layer==='combat'&&!this.partial.length&&!this.frame&&audible&&this.softQuiet>=.022&&t-this.last>=.14){
      this.softStart={pcm:new Float32Array(Math.round(this.rate*.106)),fill:0,t,crossed:false};
    }
    this.softQuiet=audible?0:this.softQuiet+block.length/this.rate;
    if(this.frame){this.softStart=null;return;}
    const start=this.softStart;
    if(!start)return;
    start.crossed||=peak>=this.floor&&rms>=this.floor*.2;
    const n=Math.min(block.length,start.pcm.length-start.fill);
    start.pcm.set(block.subarray(0,n),start.fill);start.fill+=n;
    if(start.fill<start.pcm.length)return;
    this.softStart=null;
    const notes=classify(start.pcm,this.rate,this.profile.combat,null);
    if(notes?.length===1&&this.profile.combat.some(row=>row.pattern==='arp'&&row.notes[0]===notes[0])){
      this.last=start.t;this.hear(notes,start.t);this.belowGate=!start.crossed;
    }
  }
  block(block,t){
    const dt=block.length/this.rate;
    let e=0,peak=0;for(const v of block){e+=v*v;peak=Math.max(peak,Math.abs(v));}
    const rms=Math.sqrt(e/block.length),rest=this.quiet>=.022;
    // The input meter and gate both use peak dBFS. A minimum block RMS
    // rejects isolated spikes without losing soft notes with a clear attack.
    const audible=peak>=this.floor&&rms>=this.floor*.5;
    if(this.belowGate&&peak>=this.floor&&rms>=this.floor*.2)this.belowGate=false;
    const onset=audible&&(rest||rms>this.slow*1.95&&rms>this.previous*1.2);
    this.quiet=peak<this.floor*.62||rms<this.floor*.31?this.quiet+dt:0;
    if(onset&&!this.frame&&t-this.last>=.14){
      this.last=t;this.frame=new Float32Array(Math.round(this.rate*.106));this.fill=0;this.clipped=0;
      this.prior=rest?null:this.tail.slice();
    }
    this.trackSoftStart(block,t,peak,rms);
    if(this.frame){
      const count=Math.min(this.frame.length-this.fill,block.length);
      this.frame.set(block.subarray(0,count),this.fill);this.fill+=count;
      if(peak>=.99)this.clipped++;
      if(this.fill===this.frame.length){
        if(this.clipped>=3){this.clear();this.emit({kind:'heard',notes:[],text:'Clipping · lower the input level'});}
        else{
          const notes=classify(this.frame,this.rate,this.profile[this.layer],this.prior);
          if(notes)this.hear(notes,this.last);
        }
        this.frame=null;
      }
    }
    this.slow+=Math.min(1,dt/.045)*(rms-this.slow);this.previous=rms;
    this.tail.copyWithin(0,block.length);this.tail.set(block,this.tail.length-block.length);
    this.trackPickedString(t);
    if(t-this.lastNote>1.65&&this.partial.length){
      const row=this.profile.combat.find(r=>r.pattern==='arp'&&this.partial.every((n,i)=>r.notes[i]===n));
      this.emit({kind:'expired',notes:[...this.partial],next:row?.notes[this.partial.length]});this.clear();
    }
    this.meterPeak=Math.max(this.meterPeak??0,peak);
    if(!this.meterAt||t>=this.meterAt){
      this.emit({kind:'level',db:Math.round(20*Math.log10(this.meterPeak||.00001))});this.meterPeak=0;this.meterAt=t+.1;
    }
  }
}

// Silent rehearsal goes through the same PCM reader as the selected audio input.
export function example(row,rate,spacing=.33){
  const single=row.pattern==='arp';
  const attacks=single?row.notes.map((n,i)=>[n,.04+i*spacing]):
    row.notes.map((n,i)=>[n,.04+i*.012]);
  if(['double','repeat'].includes(row.pattern))attacks.push(...attacks.map(([n,t])=>[n,t+spacing]));
  const pcm=new Float32Array(Math.ceil((attacks.at(-1)[1]+.35)*rate));
  const duration=['arp','double','repeat'].includes(row.pattern)?Math.min(.20,spacing*.8):.20;
  for(const [n,t] of attacks){
    const start=Math.round(t*rate),len=Math.round(rate*duration);
    for(let i=0;i<len;i++){
      const s=i/rate,phase=2*Math.PI*hz(n)*s;
      pcm[start+i]+=.13*Math.min(1,s/.003,(duration-s)/.012)*Math.exp(-s*4)*(Math.sin(phase)+.22*Math.sin(2*phase)+.12*Math.sin(3*phase));
    }
  }
  return pcm;
}
