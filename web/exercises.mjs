import {profile,gridProfile,names,pitch,trainOctaves,startsOctave} from './music.mjs';

import {tuning,strings,scales,sequence,spelling} from './theory.mjs';
import {drills} from './library.mjs';
import {drillPool,cagedPentatonic} from './drills.mjs';
export {strings,tuning,scales};
export const lessons={locate:'Find the Note',scale:'Scales',run:'Three Notes per String',triad:'Triad Arpeggios',
  ...Object.fromEntries(Object.entries(drills).map(([id,d])=>[id,d.name]))};
export const lessonMode=cfg=>(cfg.game==='train'||cfg.game==='spire'&&cfg.spireLessons)&&Object.hasOwn(lessons,cfg.mode);
export function selfPacedScale(phrase,strict){
  return phrase?.family==='scale'||phrase?.family==='pent'||
    (!strict&&['scale','run','single','pent'].includes(phrase?.type));
}
const inversions=['Root position','1st inversion','2nd inversion'];
const pick=(xs,rng)=>xs[Math.floor(rng()*xs.length)];
const shortString=i=>['low E','A','D','G','B','high E'][i];
const allowed=n=>n===45||n>=48;
function diagram(positions){
  return [...new Set(positions.map(p=>p.string))].map(i=>strings[i]+'  '+positions.filter(p=>p.string===i).map(p=>p.fret).join('–')).join('   /   ');
}
function make(type,title,short,positions,notes,extra={}){
  const steps=positions.map(p=>tuning[p.string]+p.fret);
  if(type!=='locate')short+=' fret '+positions[0].fret;
  return {type,title,short,kind:lessons[type],positions,steps,notes,tab:diagram(positions),...extra};
}
function notePool(cfg){
  const result=[];
  for(let string=0;string<6;string++)for(let fret=0;fret<=11;fret++){
    const n=tuning[string]+fret;
    if(!allowed(n)||startsOctave(n)||(cfg.noteSet!=='all'&&names[n%12].length>1))continue;
    const name=names[n%12],title=name+' on '+shortString(string)+' string';
    result.push(make('locate',title,name+' on '+shortString(string),[{string,fret}],[name]));
  }
  return result;
}
function modesFor(setting){
  return Object.hasOwn(scales,setting)?[setting]:setting==='basic'?['major','minor']:Object.keys(scales);
}
function scalePhrase(type,root,mode,positions){
  const name=names[root%12]+' '+(mode==='minor'?'minor':scales[mode][0]);
  const notes=positions.map((_,i)=>spelling(root,mode,i));
  const start=shortString(positions[0].string);
  return make(type,name+' ↑ from '+start+' string',name+' ↑ '+start,positions,notes,{mode});
}
// Reuse the same three-string fingering when the player chooses a different octave.
function scaleFingering(steps,string){
  let positions,span=Infinity;
  for(const sizes of [[2,3,3],[3,2,3],[3,3,2]]){
    const frets=sizes.flatMap((n,i)=>Array(n).fill(string+i)).map((s,i)=>({string:s,fret:steps[i]-tuning[s]}));
    const values=frets.map(p=>p.fret),width=Math.max(...values)-Math.min(...values);
    if(Math.min(...values)<0||Math.max(...values)>17||width>=span)continue;
    positions=frets;span=width;
  }
  return positions;
}
function scalePool(cfg){
  const result=[];
  for(const mode of modesFor(cfg.scaleMode))for(let string=0;string<=tuning.length-3;string++)for(let fret=0;fret<=12;fret++){
    const root=tuning[string]+fret;
    if(!allowed(root)||names[root%12].length>1)continue;
    const steps=Array.from({length:8},(_,i)=>sequence(root,mode,i));
    const positions=scaleFingering(steps,string);
    if(positions)result.push(scalePhrase('scale',root,mode,positions));
  }
  return result;
}
// Continue the same scale across each string boundary, including the G–B major third.
// The tonic falls on notes 1, 8 and 15. A full sixth string adds degrees 2, 3 and 4.
function runPool(cfg){
  const count=cfg.runRange==='full'?6:5;
  const result=[],controls=lessonControls(cfg);
  for(const mode of modesFor(cfg.runMode))for(let start=0;start<=tuning.length-count;start++){
    for(let fret=1;fret<=(count===6?15:12);fret++){
      const root=tuning[start]+fret;
      const positions=Array.from({length:count*3},(_,i)=>{
        const string=start+Math.floor(i/3);
        return {string,fret:sequence(root,mode,i)-tuning[string]};
      });
      if(positions.some(p=>p.fret<1||p.fret>20))continue;
      // Some low-register runs share an opening pitch with navigation. Exclude
      // any shape that could complete a command before reaching the top.
      if(controls.some(c=>c.steps.every((n,i)=>n===sequence(root,mode,i))))continue;
      result.push(scalePhrase('run',root,mode,positions));
    }
  }
  return result;
}
function triadPool(cfg){
  const result=[],mode=cfg.harmony||'minor',key=cfg.key;
  for(let degree=0;degree<7;degree++)for(let inv=0;inv<3;inv++){
    if(cfg.inversion!=null&&cfg.inversion!=='any'&&Number(cfg.inversion)!==inv)continue;
    const order=[degree,degree+2,degree+4].map((_,i)=>degree+2*((i+inv)%3)+7*Math.floor((i+inv)/3));
    const third=sequence(key,mode,degree+2)-sequence(key,mode,degree);
    const fifth=sequence(key,mode,degree+4)-sequence(key,mode,degree);
    const quality=fifth===6?'dim':third===3?'m':'';
    const name=spelling(key,mode,degree)+quality+' ('+(degree+1)+')';
    for(let s=0;s<=3;s++)for(let oct=1;oct<=6;oct++){
      const positions=order.map((n,i)=>({string:s+i,fret:sequence(key,mode,n)+12*oct-tuning[s+i]}));
      if(positions.some(p=>p.fret<0||p.fret>17)||!allowed(tuning[s]+positions[0].fret))continue;
      const notes=order.map(i=>spelling(key,mode,i));
      const short=name+' '+['root','1st','2nd'][inv]+' · '+shortString(s);
      result.push(make('triad',name+' · '+inversions[inv],short,positions,notes,
        {degree:degree+1,inversion:inv,mode,bass:shortString(s)}));
    }
  }
  return result;
}
const pools={locate:notePool,scale:scalePool,run:runPool,triad:triadPool};
const endFamilies=['scale','caged','pent','spider'];
function endExercise(family,rng){
  let pool;
  if(family==='scale')pool=scalePool({scaleMode:pick(['major','minor','dorian','mixolydian'],rng)});
  if(family==='caged')pool=drillPool({mode:'caged',options:{quality:'both'}});
  if(family==='pent')pool=[0,2,4,5,7,9,11].flatMap(key=>[0,1,2,3,4].flatMap(box=>cagedPentatonic(key,box)));
  if(family==='spider')pool=drillPool({mode:'spider',options:{across:'2',direction:'both',
    fingers:pick(['1234','1243','1324','1342','1423','1432','4321','3142'],rng)}});
  const p=pick(pool.filter(p=>p.steps.every(n=>n>40)&&p.positions.every(v=>v.fret<=12)&&
    (p.key===undefined||names[p.key].length===1)),rng);
  let caption,title;
  switch(family){
    case 'scale': caption=p.title.split(' ↑')[0]+' ↑';title=caption+' · one octave';break;
    case 'caged': caption=names[p.key]+(p.quality==='minor'?'m':'')+' arp · '+p.shape+' shape';
      title=p.title+' · pick each string';break;
    case 'pent': caption=names[p.key]+'m pent · '+p.shape+' shape';
      title=names[p.key]+' minor pentatonic ↑ · '+p.shape+' shape';break;
    case 'spider': caption='Spider '+p.fingers;title='Spider '+p.title+' · index fret '+p.base;break;
  }
  return {id:'end',label:'End turn',family,kind:'End turn exercise',caption,title,
    steps:[40,...p.steps],positions:[{string:0,fret:0},...p.positions],notes:['E',...p.notes]};
}
// A shuffled group gives each family a turn, including across a page reload.
export function dealEndTurn(previous,turn,rng=Math.random){
  if(previous&&(!turn||turn===previous.turn))return previous;
  if(previous&&!previous.turn)return {...previous,turn};
  return drawEndTurn(previous,turn,rng);
}
export function drawEndTurn(previous,turn=null,rng=Math.random){
  const remaining=previous?.remaining.length?[...previous.remaining]:[...endFamilies];
  const choices=remaining.length>1?remaining.filter(f=>f!==previous?.exercise.family):remaining;
  const family=pick(choices,rng);
  return {turn,remaining:remaining.filter(f=>f!==family),exercise:endExercise(family,rng)};
}
export function endTurnKey(game,b){
  if(!b?.active||!b.ready||!b.options.some(o=>o.action==='end'))return null;
  // In Monster Train the selected floor is a camera position and may change mid-turn.
  return [game,game==='spire'?b.floor:'',b.turn,b.placement?'deployment':'battle'].join('/');
}
export function endCue(p,step=0){
  if(step<=0||step>=p.steps.length)return 'Low E → '+p.caption;
  const pos=p.positions[step];
  return step+'/'+(p.steps.length-1)+' · '+p.notes[step]+(Math.floor(p.steps[step]/12)-1)+' · '+shortString(pos.string)+' fret '+pos.fret;
}
export function endScaleAt(p,root){
  if(p?.family!=='scale'||!Number.isInteger(root)||(root-p.steps[1])%12!==0)return null;
  if(root===p.steps[1])return p;
  const steps=p.steps.slice(1).map(n=>n+root-p.steps[1]);
  const paths=tuning.slice(0,-2).map((_,s)=>scaleFingering(steps,s)).filter(Boolean);
  paths.sort((a,b)=>Math.max(...a.map(v=>v.fret))-Math.max(...b.map(v=>v.fret)));
  return paths.length?{...p,steps:[40,...steps],positions:[p.positions[0],...paths[0]]}:null;
}
// A locked key or shape can give several slots the very same pitches. In that
// case the live matcher takes a separate slot cue before timing the exercise.
function optionsFor(cfg){
  if(!drills[cfg.mode])return {pool:pools[cfg.mode](cfg),cue:false};
  const pool=drillPool(cfg);
  // A descending octave exercise may itself be a floor command. Keep it behind
  // a slot cue when a locked drill cannot supply ten other distinct starts.
  const safe=pool.filter(p=>allowed(p.steps[0])&&!Object.values(trainOctaves).some(
    pair=>pair[0]===p.steps[0]&&(p.steps.length===1||pair[1]===p.steps[1])));
  return new Set(safe.map(p=>p.steps[0])).size>=10?{pool:safe,cue:false}:{pool,cue:true};
}
function choose({pool,cue},hand,index,rng){
  const others=hand.filter((_,i)=>index!==i);
  const occupied=new Set(others.map(p=>p.steps[0]));
  let choices=pool.filter(p=>!occupied.has(p.steps[0]));
  if(!choices.length&&cue){
    const seen=new Set(others.map(p=>p.short));
    choices=pool.filter(p=>!seen.has(p.short));
    if(!choices.length)choices=pool;
  }
  if(!choices.length)throw Error('Not enough unique starting pitches');
  const previous=hand[index];
  const fresh=choices.filter(p=>p.short!==previous?.short);
  if(fresh.length)choices=fresh;
  if(choices[0].type==='run'){
    // Prefer familiar keys in the middle of the neck for the first visible cards.
    const comfortable=choices.filter(p=>p.positions[0].fret>=3&&p.positions.every(x=>x.fret<=13));
    if(comfortable.length)choices=comfortable;
    const natural=choices.filter(p=>p.notes[0].length===1);
    if(natural.length)choices=natural;
  }
  if(drills[choices[0].type]){
    const middle=choices.filter(p=>p.positions.every(x=>x.fret<=15));
    if(middle.length)choices=middle;
    // Keep the first cards approachable when a fixed key hasn't been requested.
    const simple=choices.filter(p=>!p.notes.some(n=>/[𝄪𝄫]/u.test(n))&&p.notes[0].length===1);
    if(simple.length)choices=simple;
  }
  const easy=choices.filter(p=>p.positions.every(x=>x.fret<=10));
  const chosen=pick(easy.length?easy:choices,rng);
  return {...chosen,cue,id:'card'+(index+1),label:'Card '+(index+1)};
}
export function newHand(cfg,rng=Math.random){
  const pool=optionsFor(cfg),cards=[];
  for(let i=0;i<10;i++)cards.push(choose(pool,cards,i,rng));
  return cards;
}
export function advanceHand(cfg,id,rng=Math.random){
  const cards=cfg.cards.slice(),index=cards.findIndex(p=>p.id===id);
  if(index>=0)cards[index]=choose(optionsFor(cfg),cards,index,rng);
  return cards;
}
function lessonControls(cfg){
  // Reserve A2 for low-E fifth-fret starts. Keep unrelated controls unchanged.
  return profile('train','mixed',cfg.key).slice(10).map(p=>p.steps[0]===45?
    {...p,steps:[47,47,...p.steps.slice(1)]}:p);
}
// Separate vocabulary after the game has acknowledged selection. A repeated
// exercise answer cannot submit a card. A single high E only starts confirmation.
export const targetingRows=[
  ['left','Previous target',[40,40]],['right','Next target',[45]],
  ['lower','Floor down',trainOctaves.lower],['higher','Floor up',trainOctaves.higher],
  ['cancel','Cancel',[59]],['confirm','Play card',[64,64]]
].map(([id,label,steps])=>({id,label,steps,kind:trainOctaves[id]?'Octave':'Open strings'}));
export function handActions(battle){
  if(!battle?.active)return undefined;
  if(!battle.ready||battle.slot)return [];
  return [...battle.options.map(o=>o.action),...(battle.up?['higher']:[]),...(battle.down?['lower']:[])];
}
export function rowsFor(cfg){
  if(cfg.grid)return gridProfile;
  if(cfg.menu?.length)return [...cfg.menu.map((label,i)=>({id:'card'+(i+1),label,kind:'High E fret '+(i+1),steps:[65+i]})),
    ...['up','down'].map(id=>({id,label:id==='up'?'Up':'Down',kind:'Octave',steps:trainOctaves[id]})),
    ...targetingRows.filter(p=>['cancel','confirm'].includes(p.id)).map(p=>({...p,label:p.id==='cancel'?'Back / cancel':'Activate choice'}))];
  if(cfg.targeting)return cfg.game==='spire'?targetingRows.filter(p=>!['higher','lower'].includes(p.id)&&(!cfg.targetActions||cfg.targetActions.includes(p.id))):targetingRows;
  if(!lessonMode(cfg))return profile(cfg.game,cfg.mode,cfg.key);
  if(!cfg.cards)throw Error('Exercise hand is missing');
  // The grid replaces every card with mouse commands. Require an explicit
  // opt-in before a common ascending phrase can change modes mid-exercise.
  const controls=lessonControls(cfg).filter(p=>{
    if(cfg.game==='spire'&&!['left','right','up','down','confirm','cancel','end','deck','map','draw','discard','exhaust','guide'].includes(p.id))return false;
    if(p.id==='pointer')return cfg.pointerEnabled===true;
    if(cfg.handActions)return cfg.handActions.includes(p.id);
    if(Number.isInteger(cfg.handSize)&&['left','right'].includes(p.id))return false;
    return true;
  });
  return [...cfg.cards,...controls.map(p=>p.id==='end'&&cfg.endTurn?cfg.endTurn:p)];
}
export function noteLine(p){
  return p.notes.map((note,i)=>p.type==='run'&&i&&p.positions[i-1].string!==p.positions[i].string?'| '+note:note).join(' ');
}
export function lessonLine(p){
  if(p.type==='run'){
    const octaves=[0,7,14].map(i=>p.notes[i]+(Math.floor(p.steps[i]/12)-1));
    return octaves.join(' → ')+'  ·  '+p.steps.length+' notes'+(p.steps.length===18?'  ·  finish on '+p.notes[17]:'');
  }
  if(p.type==='locate')return 'Find the pitch between frets 0 and 11';
  if(p.type==='triad')return 'Start on '+p.bass+' string · '+p.notes.join(' → ')+'   /   '+p.tab;
  return p.notes.join('  ')+'   /   '+p.tab;
}
// Even in recall, specify the register or hand position that makes the task unambiguous.
export function recallAnchor(p){
  const first=p.positions[0],string=strings[first.string];
  if(p.type==='spider')return string+' · index fret '+p.base;
  if(['shift','burst','skip'].includes(p.type))return string+' · fret '+first.fret;
  if(['leading','pent','target','triad'].includes(p.type))return string+' · start '+pitch(p.steps[0]);
  return string+' · octave '+(Math.floor(p.steps[0]/12)-1);
}
export function instruction(p,level='guided'){
  if(!p.type)return p.title;
  if(level==='recall'&&p.type!=='locate')return p.title+' · '+recallAnchor(p);
  if(level==='independent')return p.short;
  return p.short;
}
export function overlayPrompt(p,level='guided'){
  if(!p.type)return null;
  if(level==='recall'||level==='independent')return instruction(p,level);
  if(p.start||level==='assisted'){
    const line=p.short+'  '+(level==='guided'?p.tab:noteLine(p));
    return line.length>80?p.short+'  '+p.steps.length+' notes':line;
  }
  if(p.type==='run'){
    const groups=[];
    for(let i=0;i<p.positions.length;i+=3)groups.push(p.positions.slice(i,i+3).map(x=>x.fret).join('–'));
    return p.short+'  '+groups.join(' ');
  }
  return p.short+(p.type==='locate'?'':'  '+noteLine(p));
}
