import {names} from './music.mjs';
import {strings,tuning,scales,sequence,spelling,intervalSpelling} from './theory.mjs';
import {drills,drillDefaults,patterns,intervalNames,spiders,progressions} from './library.mjs';

const range=n=>Array.from({length:n},(_,i)=>i);
const pos=(string,fret)=>({string,fret});
const midi=x=>tuning[x.string]+x.fret;
const mod=n=>(n%12+12)%12;
const fretName=x=>strings[x.string]+' '+x.fret;
const shortString=['E','A','D','G','B','e'];
const pc=n=>names[mod(n)];
const playable=x=>x.string>=0&&x.string<6&&x.fret>=0&&x.fret<=23;
const keys=o=>o.key==='any'?range(12):[names.indexOf(o.key)];
const directions=o=>o.direction==='both'?[false,true]:[o.direction==='down'];
const arrow=down=>down?'↓':'↑';
const inOrder=(a,down)=>down?[...a].reverse():a;
const scaleName=(key,mode)=>pc(key)+' '+scales[mode][0].toLowerCase();
const octaves=key=>range(4).map(i=>36+key+i*12);
const rootFit=(note,string)=>pos(string,note-tuning[string]);
const allPositions=n=>range(6).map(s=>rootFit(n,s)).filter(playable);
const spelled=(key,mode,path)=>path.map(x=>spelling(key,mode,scales[mode][1].indexOf(mod(midi(x)-key))));
export const tabToken=x=>shortString[x.string]+x.fret;
export function drillPool(cfg){
  const type=cfg.mode, o={...drillDefaults(type),...cfg.options},pool=[];
  function add(title,positions,extra={}){
    if(!positions.length||!positions.every(playable))return;
    const steps=positions.map(midi),notes=steps.map(pc);
    const start=fretName(positions[0]);
    pool.push({type,kind:drills[type].name,title,short:title+' · '+start,positions,steps,notes,
      tab:positions.map(tabToken).join(' '),start,...extra});
  }
  generators[type](o,add,type);
  if(!pool.length)throw Error('No playable positions for '+type+' '+JSON.stringify(o));
  return pool;
}

// The movable chord voicings are indexed from low E to high E. A null skips a string.
const forms={
  C:[0,[null,3,2,0,1,0],[null,3,1,0,1,3]],
  A:[9,[null,0,2,2,2,0],[null,0,2,2,1,0]],
  G:[7,[3,2,0,0,0,3],[3,1,0,0,3,3]],
  E:[4,[0,2,2,1,0,0],[0,2,2,0,0,0]],
  D:[2,[null,null,0,2,3,2],[null,null,0,2,3,1]]
};
function caged(o,add,type){
  const roots=type==='roots';
  for(const key of keys(o))for(const [shape,[base,major,minor]] of Object.entries(forms)){
    if(o.shape!=='any'&&o.shape!==shape)continue;
    for(const quality of roots?['major']:o.quality==='both'?['major','minor']:[o.quality]){
      for(let offset=mod(key-base);offset<=14;offset+=12){
        let notes=(quality==='major'?major:minor).flatMap((f,s)=>f===null?[]:[pos(s,f+offset)]);
        if(roots)notes=notes.filter(x=>mod(midi(x))===key);
        for(const down of directions(o)){
          const label=pc(key)+(roots?' roots':' '+quality)+' · '+shape+' shape '+arrow(down);
          const path=inOrder(notes,down);
          add(label,path,{key,shape,quality,anchor:offset,notes:spelled(key,quality,path)});
        }
      }
    }
  }
}

function interval(o,add){
  const families={basic:[3,4,7,12],thirds:[3,4],sixths:[8,9],sevenths:[10,11],any:range(12).map(i=>i+1)};
  for(const gap of families[o.interval]||[+o.interval])for(const down of directions(o)){
    for(let n=40;n<=76;n++){
      if(pc(n).length>1)continue;
      for(const start of allPositions(n).filter(x=>x.fret<=12)){
        const end=allPositions(n+(down?-gap:gap)).sort((a,b)=>Math.abs(a.fret-start.fret)-Math.abs(b.fret-start.fret))[0];
        if(!end||Math.abs(end.fret-start.fret)>5)continue;
        const degree=[0,1,1,2,2,3,3,4,5,5,6,6,7][gap];
        const notes=[pc(n),intervalSpelling(n,down?-degree:degree,midi(end))];
        add(pc(n)+' on '+strings[start.string]+' · '+intervalNames[gap]+' '+arrow(down),[start,end],{gap,notes});
      }
    }
  }
}

function chord(key,mode,degree){
  const notes=[0,2,4,6].map(i=>sequence(key,mode,degree+i));
  const intervals=notes.map(n=>n-notes[0]);
  const quality=intervals[2]===6?'dim':intervals[1]===3?'m':'';
  const seventh=quality==='dim'?'m7♭5':intervals[3]===11?'maj7':quality+'7';
  const name=spelling(key,mode,degree);
  return {notes,label:name+quality,seventh:name+seventh};
}
function voicings(ch,start){
  const out=[];
  for(let inv=0;inv<3;inv++)for(let oct=1;oct<=6;oct++){
    const shape=range(3).map(i=>{
      const j=i+inv;
      return rootFit(ch.notes[j%3]+12*(oct+Math.floor(j/3)),start+i);
    });
    if(shape.every(x=>playable(x)&&x.fret<=17))out.push(shape);
  }
  return out;
}
function harmony(o,add,type){
  const key=names.indexOf(o.key),[mode,degrees]=progressions[o.progression];
  const chords=degrees.map(d=>chord(key,mode,d));
  const title=cs=>cs.map(c=>c.label).join(' → ');
  if(type==='target'){
    for(const tone of o.tone==='any'?[1,3,5,7]:[+o.tone]){
      const targets=chords.map(c=>c.notes[(tone-1)/2]);
      for(const n of octaves(mod(targets[0])))for(const first of allPositions(n)){
        const path=[first];
        for(const note of targets.slice(1)){
          const prev=path.at(-1);
          const score=x=>Math.abs(x.fret-first.fret)*2+Math.abs(midi(x)-midi(prev));
          const next=octaves(mod(note)).flatMap(allPositions).sort((a,b)=>score(a)-score(b))[0];
          path.push(next);
        }
        const degree={1:'roots',3:'thirds',5:'fifths',7:'sevenths'}[tone];
        const labels=chords.map(c=>tone===7?c.seventh:c.label);
        add(labels.join(' → ')+' · '+degree,path,{tone,labels,group:1,notes:degrees.map(d=>spelling(key,mode,d+tone-1))});
      }
    }
    return;
  }
  const sets=['ead','adg','dgb','gbe'];
  const changes=o.changes==='whole'?[chords]:chords.slice(1).map((c,i)=>[chords[i],c]);
  for(const cs of changes)for(let start=0;start<4;start++){
    if(o.voices!=='any'&&o.voices!==sets[start])continue;
    const shapes=cs.map(c=>voicings(c,start));
    for(const first of shapes[0]){
      const path=[first];
      for(const choices of shapes.slice(1)){
        const cost=v=>v.reduce((sum,x,i)=>sum+Math.abs(x.fret-path.at(-1)[i].fret),0);
        path.push(choices.reduce((best,v)=>cost(v)<cost(best)?v:best));
      }
      const set=shortString.slice(start,start+3).join(' ');
      add(title(cs)+' · '+set,path.flat(),{group:3,labels:cs.map(c=>c.label),notes:spelled(key,mode,path.flat())});
    }
  }
}

// Each row contains the five lower frets of that string's minor pentatonic boxes,
// relative to the tonic on low E. The next box shares the previous upper fret.
const boxes=[[0,3,5,7,10],[0,2,5,7,10],[0,2,5,7,9],[0,2,4,7,9],[0,3,5,8,10],[0,3,5,7,10]];
// A minor pentatonic box surrounds the movable minor chord of the same name.
// Walk from a tonic to its octave without crossing into the neighboring box.
export function cagedPentatonic(key,box){
  const shape=['E','D','C','A','G'][box], pool=[];
  const intervals=[0,3,5,7,10,12];
  for(const offset of [-12,0,12]){
    const base=mod(key-4)+offset;
    const path=range(6).flatMap(s=>[box,box+1].map(i=>pos(s,base+boxes[s][i%5]+12*Math.floor(i/5))));
    for(let i=0;i<=path.length-intervals.length;i++){
      const root=midi(path[i]),positions=path.slice(i,i+intervals.length);
      if(mod(root)!==key||!positions.every((p,j)=>playable(p)&&midi(p)===root+intervals[j]))continue;
      pool.push({key,shape,positions,steps:positions.map(midi),notes:spelled(key,'minor',positions)});
    }
  }
  return pool;
}
function pent(o,add){
  for(const key of keys(o))for(const down of directions(o)){
    const base=mod(key-4);
    for(let box=0;box<5;box++){
      if(o.route!=='neck'&&o.pair!=='any'&&box!==Number(o.pair)-1)continue;
      for(const anchor of [base-12,base,base+12]){
        const point=(s,b)=>pos(s,anchor+boxes[s][b%5]+12*Math.floor(b/5));
        const pair=(s,b)=>[point(s,b),point(s,b+1)];
        const count=o.route==='two'?2:6;
        for(let start=0;start<=6-count;start++){
          const path=range(count).flatMap(i=>{
            const shift=o.route==='neck'?Math.min(i,4):i>=count/2?1:0;
            return pair(start+i,box+shift);
          });
          const a=box+1,b=(box+1)%5+1;
          const label=o.route==='neck'?'5 boxes from '+(down?(box+4)%5+1:a):inOrder([a,b],down).join(' → ');
          const ordered=inOrder(path,down);
          add(pc(key)+' minor · '+label+' '+arrow(down),ordered,{key,group:2,notes:spelled(key,'minor',ordered),
            labels:inOrder(range(count).map(i=>'Box '+((box+(o.route==='neck'?Math.min(i,4):i>=count/2?1:0))%5+1)),down)});
        }
      }
    }
  }
}

// Find a compact ascending fingering for the notes, then reuse the same pitch
// locations when a sequence returns to an earlier degree.
function fingerings(pitches){
  const out=[];
  for(const first of allPositions(pitches[0])){
    const path=[first];
    for(const n of pitches.slice(1)){
      const prev=path.at(-1);
      const candidates=allPositions(n).filter(x=>x.string>=prev.string&&Math.abs(x.fret-first.fret)<=5);
      const cost=x=>Math.abs(x.fret-first.fret)+.5*(x.string-prev.string);
      if(!candidates.length)break;
      path.push(candidates.sort((a,b)=>cost(a)-cost(b))[0]);
    }
    if(path.length===pitches.length)out.push(path);
  }
  return out;
}
function melodic(o,add,type){
  for(const key of keys(o))for(const down of directions(o)){
    const mode=o.mode,name=scaleName(key,mode),dir=arrow(down);
    if(type==='single'){
      for(let s=0;s<6;s++){
        if(o.string!=='any'&&['low','A','D','G','B','high'][s]!==o.string)continue;
        const fret=mod(key-tuning[s]);
        const path=range(8).map(i=>pos(s,sequence(fret,mode,i)));
        add(name+' '+dir+' on '+strings[s],inOrder(path,down),{notes:inOrder(range(8).map(i=>spelling(key,mode,i)),down)});
      }
      continue;
    }
    if(type==='seventh'){
      for(let d=0;d<7;d++){
        if(o.degree!=='any'&&Number(o.degree)!==d+1)continue;
        const c=chord(key,mode,d);
        for(let oct=1;oct<=6;oct++)for(const path of fingerings(c.notes.map(n=>n+12*oct))){
          add(c.seventh+' ('+(d+1)+') · '+name+' '+dir,inOrder(path,down),{degree:d+1,notes:inOrder([0,2,4,6].map(i=>spelling(key,mode,i+d)),down)});
        }
      }
      continue;
    }
    const pattern=type==='sixths'?'sixths':o.pattern;
    const block=patterns[pattern],pedal=type==='pedal';
    const indices=pedal?range(7).flatMap(i=>o.pedal==='low'?[0,i+1]:[7,6-i]):
      range(7).flatMap(i=>block.map(k=>i+k));
    const label=pedal?o.pedal+' pedal':type==='sixths'?'sixths':drills.sequence.fields.pattern.values[pattern];
    for(const root of octaves(key)){
      const notes=range(Math.max(...indices)+1).map(i=>sequence(root,mode,i));
      for(const path of fingerings(notes)){
        const order=inOrder(indices,down);
        add(name+' · '+label+(pedal?'':' '+dir),order.map(i=>path[i]),{group:pedal?2:block.length,
          notes:order.map(i=>spelling(key,mode,i)),pattern});
      }
    }
  }
}
function technique(o,add,type){
  for(const down of directions(o))for(let s=0;s<6;s++)for(let fret=1;fret<=10;fret++){
    if(type==='spider'){
      const count=+o.across;
      if(s+count>6)continue;
      for(const fingers of o.fingers==='any'?spiders:[o.fingers]){
        const path=inOrder(range(count),down).flatMap(i=>[...fingers].map(f=>pos(s+i,fret+Number(f)-1)));
        add(fingers.split('').join('–')+' · '+count+' strings '+arrow(down),path,{group:4,fingers,base:fret});
      }
    }else if(type==='skip'){
      const other=s+Number(o.gap)+1;
      if(other>=6)continue;
      const path=range(4).flatMap(i=>[pos(s,fret+i),pos(other,fret+i)]);
      add('Skip '+o.gap+' · '+strings[s]+' ↔ '+strings[other]+' '+arrow(down),inOrder(path,down),{group:2});
    }else if(type==='burst'){
      const downstroke=o.stroke==='down';
      const labels=range(+o.attacks).map(i=>Boolean(i%2)===downstroke?'↑':'↓');
      add(o.attacks+' picks · '+(downstroke?'down':'up')+' first',labels.map(()=>pos(s,fret)),{group:1,labels});
    }else{
      const path=range(+o.moves).flatMap(i=>range(4).map(k=>pos(s,fret+i+k)));
      add(o.moves+' positions · '+strings[s]+' '+arrow(down),inOrder(path,down),{group:4});
    }
  }
}
const generators={roots:caged,caged,leading:harmony,target:harmony,interval,pent,sequence:melodic,
  sixths:melodic,seventh:melodic,single:melodic,pedal:melodic,spider:technique,skip:technique,burst:technique,shift:technique};
