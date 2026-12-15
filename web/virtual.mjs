import {strings,tuning} from './exercises.mjs';
import {sample} from './demo.mjs';
import {pitch} from './music.mjs';

export function fretboard(root,onPick){
  const cell=(label,cls)=>{
    const el=document.createElement('span');el.textContent=label;el.className=cls;root.append(el);return el;
  };
  const heads=[],frets=[];
  let offset=-1;
  function build(start){
    offset=start;root.replaceChildren();frets.length=0;
    cell('Fret','fret');
    for(let f=start;f<=start+12;f++)cell(f,'fret');
    for(let s=5;s>=0;s--){
      heads[s]=cell(strings[s],'string');
      for(let f=start;f<=start+12;f++){
        const b=document.createElement('button');b.type='button';
        b.dataset.string=s;b.dataset.fret=f;
        b.setAttribute('aria-label',strings[s]+' string, fret '+f);
        b.style.setProperty('--gauge',(1+(5-s)*.25)+'px');
        if(f===0)b.classList.add('open');
        if([3,5,7,9,12,15,17,19].includes(f))b.classList.add('marked');
        b.onclick=()=>onPick(s,f);frets.push(b);root.append(b);
      }
    }
  }
  return (p,index,reveal,miss,showString=true)=>{
    const pos=p.positions?.[index]||p.positions?.[0];
    const max=Math.max(0,...(p.positions||[]).map(v=>v.fret));
    const start=Math.max(0,Math.min(pos?.fret??0,max-12));
    if(start!==offset)build(start);
    heads.forEach((h,i)=>h.classList.toggle('current',showString&&i===pos?.string));
    for(const b of frets){
      const s=+b.dataset.string,f=+b.dataset.fret;
      b.classList.toggle('current',!!pos&&reveal&&s===pos.string&&f===pos.fret);
      b.classList.toggle('wrong',miss?.string===s&&miss?.fret===f);
    }
  };
}

// Each test supplies audio samples to the same worklet as a real instrument.
// Only the listener's measured pitches are used for scoring.
export function sound(ctx,bus,phrase,cfg,at,single=false){
  const sr=ctx.sampleRate;
  const samples=sample(phrase,single?{...cfg,bpm:100,sub:2}:cfg,sr);
  const pcm=samples.subarray(Math.round(sr*60/(single?100:cfg.bpm)));
  const buf=ctx.createBuffer(1,pcm.length,sr);buf.copyToChannel(pcm,0);
  const source=ctx.createBufferSource();source.buffer=buf;source.connect(bus);
  source.start(at);
  return source;
}
export function pickedNote(string,fret){
  const n=tuning[string]+fret;
  return {steps:[n],label:pitch(n)};
}
