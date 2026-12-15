import {strings} from './theory.mjs';
import {fingeringFor} from './shaman-music.mjs';

// Vertical chord box: bass on the left, treble on the right, nut at the top.
export function chordBox(row,nextPick=-1){
  const positions=fingeringFor(row.notes);
  const frets=positions.map(p=>p.fret).filter(f=>f>0);
  const last=Math.max(0,...frets);
  const first=last<=4?1:Math.min(...frets);
  const count=Math.max(4,last-first+1);
  const left=22, stringGap=18, top=21, fretGap=20, end=top+count*fretGap;
  const x=s=>left+s*stringGap;
  function svg(tag,attrs,text){
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    if(text!==undefined)el.textContent=text;
    return el;
  }
  const shape=Array.from({length:6},(_,s)=>positions.findIndex(p=>p.string===s));
  const description=shape.map((i,s)=>{
    if(i<0)return strings[s]+' muted';
    const fret=positions[i].fret;
    return strings[s]+(fret?' fret '+fret:' open')+(row.pattern==='arp'?', pick '+(i+1):'');
  }).join('. ');
  const box=svg('svg',{class:'chord-box',viewBox:'0 0 126 '+(end+21),role:'img','aria-label':row.action+'. '+description});
  for(let i=0;i<=count;i++){
    const y=top+i*fretGap;
    box.append(svg('line',{x1:left,x2:x(5),y1:y,y2:y,class:first===1&&i===0?'nut':'fret-wire'}));
    if(i<count)box.append(svg('text',{x:left-10,y:y+fretGap/2,class:'fret-number'},first+i));
  }
  for(const [s,i] of shape.entries()){
    const px=x(s);
    box.append(svg('line',{x1:px,x2:px,y1:top,y2:end,class:'guitar-string'}));
    box.append(svg('text',{x:px,y:end+13,class:'string-name'},['E','A','D','G','B','e'][s]));
    if(i<0){
      box.append(svg('path',{d:'M '+(px-3.3)+' 5 l 6.6 6.6 m 0 -6.6 l -6.6 6.6',class:'muted'}));
      continue;
    }
    const fret=positions[i].fret,py=fret?top+(fret-first+.5)*fretGap:8.5;
    if(i===nextPick)box.append(svg('circle',{cx:px,cy:py,r:8.2,class:'next-pick'}));
    box.append(svg('circle',{cx:px,cy:py,r:6,class:fret?'pressed':'open'}));
    if(row.pattern==='arp')box.append(svg('text',{x:px,y:py,class:fret?'pick-order':'pick-order open-order'},i+1));
  }
  return box;
}
