import {hz} from './music.mjs';
import {Listener} from './engine.mjs';
// Offline signal fixture, never connected to keyboard output.
export function sample(p,cfg,sr=48000) {
  const beat=60/cfg.bpm, duration=beat/cfg.sub;
  const pcm=new Float32Array(Math.ceil((beat+(p.steps.length-1)*duration+.42)*sr));
  p.steps.forEach((n,i)=>{
    const notes=p.pcs?p.pcs.map(pc=>60+pc):[n];
    const start=Math.round((beat+i*duration)*sr);
    const len=Math.floor(sr*Math.min(.25,duration*.72));
    for(let j=0;j<len;j++) {
      const t=j/sr,env=.24*Math.min(1,j/32,(len-j)/64)*Math.exp(-t*5);
      for(const note of notes) {
        const phase=hz(note)*2*Math.PI*t;
        pcm[start+j]+=env*(Math.sin(phase)+.22*Math.sin(2*phase)+.08*Math.sin(3*phase));
      }
    }
  });
  return pcm;
}
export function demo(p,cfg,sr=48000) {
  const pcm=sample(p,cfg,sr), events=[];
  const l=new Listener({...cfg,offset:0,focusId:p.cue?p.id:cfg.focusId},sr,e=>events.push(e));
  for(let i=0;i<pcm.length;i+=256) l.push(pcm.subarray(i,i+256),i/sr);
  return {pcm,events};
}
