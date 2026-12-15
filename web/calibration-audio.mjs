import {ShamanReader} from './shaman-music.mjs';

const db=value=>Math.max(-100,20*Math.log10(Math.max(value,.00001)));
export const quietSeconds=2;
export class TakeSplitter {
  constructor(rate){
    this.rate=rate;this.warmup=[];this.frames=0;this.pre=[];this.preSize=0;this.ready=false;
    this.reset();
  }
  reset(){this.blocks=null;this.length=0;this.quiet=0;this.played=0;this.peak=0;this.clipped=0;}
  push(block){
    let peak=0,power=0,clipped=0;
    for(const sample of block){peak=Math.max(peak,Math.abs(sample));power+=sample*sample;if(Math.abs(sample)>=.99)clipped++;}
    this.level=db(peak);this.frames+=block.length;
    if(!this.ready){
      this.warmup.push(peak);
      if(this.frames<this.rate*.65)return;
      this.warmup.sort((a,b)=>a-b);
      this.noiseDb=db(this.warmup[Math.floor(this.warmup.length*.8)]);
      this.trigger=10**(Math.max(-66,this.noiseDb+9)/20);this.ready=true;
      return;
    }
    const threshold=this.blocks?this.trigger*.68:this.trigger;
    const audible=peak>=threshold&&power/block.length>=(threshold*.32)**2;
    if(!this.blocks){
      if(!audible){
        this.pre.push(block);this.preSize+=block.length;
        while(this.preSize>this.rate*.13)this.preSize-=this.pre.shift().length;
        return;
      }
      this.blocks=this.pre;this.length=this.preSize;this.pre=[];this.preSize=0;
    }
    this.blocks.push(block);this.length+=block.length;
    this.peak=Math.max(this.peak,peak);this.clipped+=clipped;
    if(audible){this.played+=block.length;this.quiet=0;}else this.quiet+=block.length;
    if(this.played<this.rate*.025&&this.quiet>this.rate*.07){this.reset();return;}
    if(this.quiet<this.rate*quietSeconds){
      if(this.length>this.rate*24)throw Error('Crest heard continuous sound for 24 seconds. Mute the strings, check the input, then record again.');
      return;
    }
    const count=this.length-this.quiet+Math.round(this.rate*.18);
    const pcm=new Float32Array(count);
    let at=0;
    for(const part of this.blocks){
      const n=Math.min(part.length,count-at);pcm.set(part.subarray(0,n),at);at+=n;if(at===count)break;
    }
    const take={pcm,seconds:count/this.rate,peakDb:Math.round(db(this.peak)),noiseDb:Math.round(this.noiseDb),clipped:this.clipped};
    this.pre=this.blocks.slice(-Math.ceil(this.rate*.12/block.length));this.preSize=this.pre.reduce((n,b)=>n+b.length,0);
    this.reset();return take;
  }
}

export function recognize(pcm,rate,settings,onHeard){
  const actions=[];
  const reader=new ShamanReader(settings,rate,e=>{
    if(e.kind==='action')actions.push(e.id);
    if(e.kind==='heard')onHeard?.(e);
  });
  for(let i=0;i<pcm.length;i+=256)reader.block(pcm.subarray(i,i+256),i/rate);
  return actions;
}

export function assessTake(id,actions){
  const matches=actions.filter(action=>action===id).length;
  const wrong=actions.length-matches;
  // Repeated low tonics intentionally send a movement pulse for each step.
  const extra=id==='forward'?0:Math.max(0,matches-1);
  return {hit:matches>0&&!wrong&&!extra,wrong,extra};
}

export function reviewTake(pcm,rate,settings){
  const groups=[];
  const actions=recognize(pcm,rate,settings,event=>{
    if(!event.notes.length)return;
    const last=groups.at(-1);
    if(last?.text===event.text)last.count++;
    else if(groups.length<8)groups.push({text:event.text,count:1});
  });
  return {actions,pitches:groups.map(g=>g.text+(g.count>1?' ×'+g.count:''))};
}

export function labeledWav(pcm,rate,label){
  const meta=new TextEncoder().encode(JSON.stringify(label)),size=pcm.length*2;
  const buffer=new ArrayBuffer(52+size+meta.length+(meta.length%2)),view=new DataView(buffer);
  function tag(i,s){for(let j=0;j<s.length;j++)view.setUint8(i+j,s.charCodeAt(j));}
  tag(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);tag(8,'WAVEfmt ');view.setUint32(16,16,true);
  view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);
  view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);tag(36,'data');view.setUint32(40,size,true);
  for(let i=0;i<pcm.length;i++)view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,pcm[i]))*(pcm[i]<0?32768:32767)),true);
  tag(44+size,'crst');view.setUint32(48+size,meta.length,true);new Uint8Array(buffer,52+size).set(meta);
  return buffer;
}

export function readTake(buffer){
  const view=new DataView(buffer),size=view.getUint32(40,true),pcm=new Float32Array(size/2);
  for(let i=0;i<pcm.length;i++)pcm[i]=view.getInt16(44+i*2,true)/32768;
  const label=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,52+size,view.getUint32(48+size,true))));
  return {pcm,label,rate:view.getUint32(24,true)};
}
