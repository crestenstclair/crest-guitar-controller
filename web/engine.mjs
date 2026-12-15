import {yinDetect,fftMagnitude} from './feedback-core.mjs';
import {profile,currentKey,pitch,hz} from './music.mjs';
import {rowsFor,lessonMode,endScaleAt,selfPacedScale} from './exercises.mjs';

// The first attack locks a phrase to the closest beat. Later attacks are
// measured against that same grid, so steady drift remains visible.
export class Matcher {
  constructor(cfg,emit) {
    this.cfg=cfg; this.emit=emit; this.beat=60/cfg.bpm; this.step=this.beat/cfg.sub;
    this.key=cfg.key; this.list=rowsFor(cfg);
    if(cfg.focusId&&!cfg.grid)this.list=this.list.filter(p=>p.id===cfg.focusId);
    this.lesson=lessonMode(cfg)&&!cfg.grid&&!cfg.targeting&&!cfg.menu?.length;
    if(this.lesson&&Number.isInteger(cfg.handSize)&&!cfg.focusId){
      this.list=this.list.filter((p,i)=>i>=10||(i<cfg.handSize&&!cfg.blockedSlots?.includes(i)));
    }
    if(this.lesson&&cfg.cards[0].cue&&!cfg.focusId){
      this.slots=cfg.cards.slice(0,cfg.handSize??10).map((p,i)=>cfg.blockedSlots?.includes(i)?null:p);
      this.list=this.list.filter(p=>!p.type);
    }
    this.reset();
    this.endRetryUntil=-Infinity;
  }
  get ending(){return this.lesson&&this.active.length===1&&this.active[0].id==='end';}
  get practicingScale(){return this.active.length===1&&selfPacedScale(this.active[0],this.cfg.strict);}
  miss(reason,t,guardTail=true){
    const ending=this.ending;
    if(guardTail&&(ending||(this.cfg.targeting&&this.active[0]?.id==='left')))this.endRetryUntil=t+1.2;
    this.emit({type:'miss',reason,index:this.errors.length,ending});
    this.reset();
  }
  reset(){ this.chosen=null; this.active=[]; this.errors=[]; this.start=null; this.last=-Infinity; this.retryingEnd=false; }
  bar(n) {
    const key=currentKey(this.cfg.key,this.cfg.game==='wow'?this.cfg.bars:0,n);
    if(key!==this.key) {
      this.key=key; this.list=profile(this.cfg.game,this.cfg.mode,key); this.reset();
      this.emit({type:'rotate',key});
    }
  }
  expire(t) {
    const timeout=(this.cfg.targeting||this.cfg.menu?.length)?1.6:this.lesson&&!this.cfg.strict?Math.max(4,this.step*2.1):Math.max(.45,this.step*2.1);
    if(this.chosen&&!this.active.length&&t-this.last>10){
      this.reset();this.emit({type:'miss',reason:'Select the card again'});
    }
    if(this.active.length && t-this.last>(this.ending&&this.cfg.endTurn||this.practicingScale?15:timeout)) {
      this.miss('Phrase timed out',t,false);
    }
  }
  play(value,t) {
    this.expire(t);
    // A pause after a missed spider or arpeggio still lets the player switch
    // actions. Picking the requested note resumes the exercise at any pace.
    if(this.retryingEnd&&t-this.last>=1.2&&value!==this.active[0].steps[this.errors.length])this.reset();
    // Allow time for the tail of a missed command to clear. Continued picking
    // must never extend this interval. Low E retries and open B cancels aim.
    if(t<this.endRetryUntil&&value!==40&&!(this.cfg.targeting&&value===59))return;
    this.endRetryUntil=-Infinity;
    let i=this.errors.length;
    if(this.slots&&!i&&!this.chosen&&this.slots[value-65]){
      this.chosen=this.slots[value-65];this.last=t;
      this.emit({type:'slot',id:this.chosen.id});return;
    }
    let candidates=i?this.active:this.chosen?[this.chosen]:this.list;
    // The cue has already reserved End. Choose a scale register on its tonic,
    // then require every pitch of that exact octave through the last note.
    const scale=i===1&&this.ending?endScaleAt(this.active[0],value):null;
    if(scale)candidates=[scale];
    let next=candidates.filter(p=>p.steps[i]===value);
    if(!next.length && i) {
      const expected=this.active[0]?.steps[i];
      const aimingLeft=this.cfg.targeting&&this.active[0]?.id==='left';
      if((this.ending&&value===40)||(aimingLeft&&value===59)){this.reset();this.play(value,t);return;}
      const nextNote=this.ending&&this.cfg.endTurn?i:i+1;
      const detail=(this.ending||this.practicingScale)&&Number.isInteger(value)?' · heard '+pitch(value):'';
      const reason=aimingLeft?'Card selected · open B cancels':this.lesson&&Number.isInteger(expected)?'Expected '+pitch(expected)+' at note '+nextNote+detail:'Different note';
      if(this.practicingScale||this.ending&&this.active[0].family){
        this.last=t;
        this.retryingEnd=this.ending&&!this.practicingScale;
        this.emit({type:'miss',reason,index:i,ending:this.ending,retryNote:true});
        return;
      }
      this.miss(reason,t);
      // Never reinterpret an incorrect scale note as a different card or command.
      if(this.lesson||aimingLeft)return;
      i=0;
      next=this.list.filter(p=>p.steps[0]===value);
    }
    if(!next.length) {this.reset();this.emit({type:'miss',reason:this.lesson?'Wrong starting note':'Outside this bank',index:0}); return;}
    const adjusted=t-this.cfg.offset/1000;
    if(!i) this.start=Math.round(adjusted/this.beat)*this.beat;
    const err=Math.round(1000*(adjusted-this.start-i*this.step));
    const limit=Math.min(this.cfg.tolerance,this.step*450);
    this.errors.push(err); this.last=t; this.active=next; this.retryingEnd=false;
    const done=next.find(p=>p.steps.length===i+1);
    if(done) {
      const clean=this.errors.every(x=>Math.abs(x)<=limit);
      this.emit({type:'result',id:done.id,errors:[...this.errors],clean,pass:clean||!this.cfg.strict||!!done.family,
        hold:!!done.hold,at:t});
      this.reset();
    } else this.emit({type:'progress',ids:next.map(p=>p.id),count:i+1,error:err,...(scale?{scaleRoot:value}:{})});
  }
}

// Crest uses fee[dB]ack's pitch detector and windowed FFT. The downsampled
// input keeps fast repeated picks inexpensive on 96 kHz audio interfaces.
export function fundamental(x,sr) {
  const stride=Math.max(1,Math.floor(sr/12000)),rate=sr/stride;
  const y=new Float32Array(Math.floor(x.length/stride));
  for(let i=0;i<y.length;i++)for(let j=0;j<stride;j++)y[i]+=x[i*stride+j]/stride;
  const result=yinDetect(y,rate,73);
  if(!(result.freq>=73&&result.freq<=1400))return null;
  const midi=69+12*Math.log2(result.freq/440);
  return Math.abs(midi-Math.round(midi))<.43?Math.round(midi):null;
}

// Interpolate the plugin's FFT at guitar-note frequencies. Each call copies
// the few bins Crest needs before the plugin reuses its FFT scratch space.
export function guitarSpectrum(pcm,rate,transform=fftMagnitude(pcm,rate)){
  const {magnitudes,binHz}=transform,bins=new Float64Array(91);
  for(let n=38;n<bins.length;n++){
    const index=hz(n)/binHz,k=Math.floor(index),frac=index-k;
    bins[n]=(magnitudes[k]*(1-frac)+magnitudes[k+1]*frac)/pcm.length;
  }
  return bins;
}

export function triad(x,sr,patterns) {
  const chords=patterns.filter(p=>p.pcs);
  if(!chords.length) return null;
  const bins=guitarSpectrum(x,sr);
  const pc=Array(12).fill(0);
  for(let n=40;n<=86;n++) if(bins[n]>=bins[n-1]&&bins[n]>bins[n+1]) {
    const strength=bins[n]-.35*(bins[n-12]||0)-.24*(bins[n-19]||0);
    pc[n%12]=Math.max(pc[n%12],strength);
  }
  const peak=Math.max(...pc);
  if(peak<1e-6) return null;
  const scores=chords.map(p=>{
    const vals=p.pcs.map(k=>pc[k]/peak);
    const outside=Math.max(...pc.map((v,i)=>p.pcs.includes(i)?0:v/peak));
    return {label:p.steps[0],score:Math.min(...vals)<.22||outside>.68?0:vals.reduce((a,b)=>a+b)-outside};
  }).sort((a,b)=>b.score-a.score);
  return scores[0].score>1.5 && scores[0].score-(scores[1]?.score||0)>.15?scores[0].label:null;
}

// During an E4 ring, adjacent string cycles are similar. A fresh pick breaks
// that repetition even if the volume stays well above the noise gate.
class HighEAttack {
  constructor(sr) {
    this.cycle=new Float32Array(Math.round(sr/hz(64)));
    this.index=0;
    this.average=0;
    this.previousError=0;
    this.volume=0;
    this.previousRms=0;
    this.dipAt=-Infinity;
    this.dipRms=0;
    this.elapsed=0;
  }
  detect(block,dt,rms,floor) {
    let energy=0;
    for(const value of block){
      const difference=value-this.cycle[this.index];
      energy+=difference*difference;
      this.cycle[this.index]=value;
      this.index=(this.index+1)%this.cycle.length;
    }
    const error=Math.sqrt(energy/block.length);
    // The pick can briefly damp the string before releasing it. That dip is
    // often shorter than one quiet block and never reaches the noise floor.
    if(rms<this.volume*.65 && rms<this.previousRms*.76){
      this.dipAt=this.elapsed;
      this.dipRms=rms;
    }
    const rebound=this.elapsed-this.dipAt<.028 && rms>this.dipRms*1.4 && error>this.average;
    const transient=error>this.average*1.7&&error>this.previousError*1.35;
    const onset=this.elapsed>.035 && rms>=floor &&
      error>Math.max(floor*.7,rms*.2) && (transient||rebound);
    const smoothing=1-Math.exp(-dt/.017);
    this.average+=smoothing*(error-this.average);
    this.volume+=smoothing*(rms-this.volume);
    this.previousRms=rms;
    this.previousError=error;
    this.elapsed+=dt;
    return onset;
  }
}

// A hammer-on or a string change can have no new volume peak. Follow a locked
// scale with two pitch estimates separated by half the analysis window.
class ScalePitchTracker {
  constructor(rate){
    this.rate=rate;
    this.samples=new Float32Array(Math.ceil(rate*.044));
    this.reset();
  }
  reset(){
    this.filled=0;
    this.previous=null;
    this.nextCheck=-Infinity;
  }
  push(block,t,audible){
    if(!audible){this.reset();return null;}
    const samples=this.samples,part=block.subarray(-samples.length);
    samples.copyWithin(0,part.length);
    samples.set(part,samples.length-part.length);
    this.filled=Math.min(samples.length,this.filled+part.length);
    if(this.filled<samples.length||t<this.nextCheck)return null;
    this.nextCheck=t+.021;
    const note=fundamental(samples,this.rate);
    const stable=note===this.previous;
    this.previous=note;
    return stable?note:null;
  }
}

// Streamed audio is deliberately separate from UI events and native output.
export class Listener {
  constructor(cfg,sr,emit) {
    this.cfg=cfg; this.sr=sr; this.emit=emit; this.m=new Matcher(cfg,event=>{
      if(event.type==='rotate') { this.release(); this.pending=null; this.wait=this.prev>this.floor; }
      if(event.type==='result'&&event.hold&&event.pass) this.held=event.id;
      emit(event);
    });
    this.chords=this.m.list.some(p=>p.pcs);
    if((cfg.targeting||cfg.menu?.length)&&this.m.list.some(p=>p.id==='confirm')){
      this.highEAttack=new HighEAttack(sr);
    }
    this.window=Math.ceil(sr*.090);
    this.peak=0;this.valley=Infinity;this.lastPitch=null;
    this.floor=10**(cfg.gate/20); this.prev=0; this.slow=0; this.last=-10; this.quiet=1;
    this.meterAt=0;this.meterPeak=0;this.clipUntil=-Infinity;
    this.pending=null; this.wait=false; this.held=null;
    this.scalePitch=new ScalePitchTracker(sr);
  }
  release() { if(this.held) {this.emit({type:'release',id:this.held});this.held=null;} }
  push(block,t) {
    const dt=block.length/this.sr;
    const bar=Math.floor((t+1e-6)/(this.m.beat*this.cfg.beats));
    this.m.bar(bar); this.m.expire(t);
    let energy=0,peak=0,atLimit=0;
    for(const x of block){energy+=x*x;const a=Math.abs(x);peak=Math.max(peak,a);if(a>=.999)atLimit++;}
    const rms=Math.sqrt(energy/block.length);
    this.meterPeak=Math.max(this.meterPeak,peak);
    if(atLimit>=Math.ceil(block.length*.01))this.clipUntil=t+1.2;
    const repickedE=this.highEAttack?.detect(block,dt,rms,this.floor)??false;
    if(t>=this.meterAt) {
      this.emit({type:'level',db:20*Math.log10(rms+1e-6),peakDb:20*Math.log10(this.meterPeak+1e-6),clipping:t<this.clipUntil});
      this.meterAt=t+.06;this.meterPeak=0;
    }
    if(rms<this.floor*.75) {
      this.quiet+=dt;
      if(this.quiet>.033) {this.release(); this.wait=false;}
    }
    // The first cycles of a pluck can be dominated by pick noise and overtones.
    // Require an envelope dip before re-attacking so beating strings do not retrigger.
    // A soft pick after a loud, ringing note can be much quieter than the old
    // peak. Measure the new rise from the intervening dip instead.
    if(t-this.last>.045 && this.slow>0 && rms<this.slow)this.valley=Math.min(this.valley,this.slow);
    const picked=this.valley<this.peak*.36 && rms>Math.max(this.floor*1.4,this.valley*2.6) && rms>this.slow*1.35;
    const attack=rms>=this.floor && (this.quiet>=.014 || picked);
    // A second string can start over a loud sustained note without a dip.
    // Require a clear new peak and a different settled pitch for this case.
    const overlap=!this.chords&&!this.pending&&!this.wait&&Number.isInteger(this.lastPitch)&&
      t-this.last>.13&&this.slow>this.floor*2&&rms>this.peak*1.4&&rms>this.slow*1.8&&rms>this.prev*1.5;
    this.peak=Math.max(this.peak,rms);
    if(rms>=this.floor*.75) this.quiet=0;
    this.prev=rms; this.slow+=Math.min(1,dt/.025)*(rms-this.slow);
    const normalAttack=attack && (!this.wait||picked) && t-this.last>=.057;
    if(this.m.practicingScale){
      const scale=this.m.active[0],i=this.m.errors.length;
      const note=this.scalePitch.push(block,t,rms>=this.floor);
      if(note!==null&&note!==this.lastPitch){
        this.pending=null;
        this.last=t;this.peak=rms;this.valley=Infinity;
        this.hear(note,t);
        return;
      }
      // Open E can be both the End cue and the chosen tonic. Only a fresh
      // attack can score that second E. A sustained pitch counts just once.
      const repeatTonic=i===1&&scale.family==='scale'&&scale.steps[1]%12===4&&this.lastPitch===40;
      if(!repeatTonic && scale.steps[i]!==this.lastPitch)return;
    }else this.scalePitch.reset();
    const repeatAttack=repickedE && t-this.last>=.045 &&
      (this.pending?this.pendingSoundsLikeHighE():this.lastPitch===64||this.wait);
    if((normalAttack||repeatAttack||overlap) && !this.held) {
      this.finish(false,repeatAttack);
      if(this.held) return;
      this.last=t; this.peak=rms;this.valley=Infinity;
      if(normalAttack)this.wait=false;
      this.pending={at:t,x:new Float32Array(this.window),n:0,onlyHighE:!normalAttack&&repeatAttack,
        previousPitch:overlap&&!normalAttack&&!repeatAttack?this.lastPitch:null};
    }
    if(this.pending) {
      const p=this.pending, count=Math.min(block.length,p.x.length-p.n);
      p.x.set(block.subarray(0,count),p.n);p.n+=count;
      if(p.n===p.x.length) this.finish(true);
    }
  }
  pendingSoundsLikeHighE(){
    const p=this.pending,end=p.n-Math.round(.006*this.sr);
    return end>=.032*this.sr && fundamental(p.x.subarray(end-Math.round(.021*this.sr),end),this.sr)===64;
  }
  finish(extend=false,interruptedByPick=false) {
    const p=this.pending; this.pending=null;
    if(!p||p.n<this.sr*.032) return;
    const x=p.x.subarray(0,p.n);
    const tail=ms=>x.subarray(Math.max(0,x.length-Math.round(ms*this.sr/1000)));
    // A quick second attack may already occupy the last block of the first note.
    const end=p.n-Math.round(.006*this.sr);
    const beforePick=interruptedByPick && end>=.032*this.sr &&
      fundamental(x.subarray(end-Math.round(.021*this.sr),end),this.sr)===64;
    const mono=beforePick?64:fundamental(tail(55),this.sr)??fundamental(tail(75),this.sr)??fundamental(x.subarray(0,Math.round(.050*this.sr)),this.sr);
    const ch=this.chords?triad(x,this.sr,this.m.list):null;
    let value=ch??mono;
    // Overlapping strings often beat together for several cycles. Two distinct
    // windows must agree before attributing that attack to a new string.
    if(p.previousPitch!==null && (value===p.previousPitch || value!==fundamental(tail(32),this.sr)))value=null;
    if(p.onlyHighE){
      if(value!==64)return;
      this.wait=false;
    }
    if(value===null && extend && (p.n===this.window||p.previousPitch!==null&&p.n<this.sr*.31)){
      // A pick transient or a spread strum may settle after the first window.
      const longer=new Float32Array(p.n+Math.ceil(this.sr*.065));
      longer.set(x);p.x=longer;this.pending=p;return;
    }
    // Unpitched pick noise is not a played note. Keep the active phrase intact.
    if(value===null)return;
    this.hear(value,p.at);
    if(this.quiet>.033) this.release();
  }
  hear(value,at){
    this.lastPitch=value;
    this.emit({type:'heard',name:typeof value==='string'?value:pitch(value),at});
    this.m.play(value,at);
  }
}
