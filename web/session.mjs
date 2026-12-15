import {describe} from './music.mjs';
import {rowsFor,overlayPrompt,advanceHand,endCue} from './exercises.mjs';

// A new local process has a new token and may serve different controls.
// Reload its client in rehearsal. Never repeat an action from the old session.
export function hostMonitor(token,reload,request=fetch){
  let pending=null,replaced=false;
  return function check(){
    if(replaced)return Promise.resolve(false);
    if(!pending)pending=request('/config',{cache:'no-store'}).then(async r=>{
      if(!r.ok)throw Error('Host offline');
      const next=await r.json();
      if(!next.token)throw Error('Missing controller identity');
      if(next.token===token)return true;
      replaced=true;reload();return false;
    }).finally(()=>{pending=null;});
    return pending;
  };
}
export function followHand(cfg,before,after,removed=-1){
  // Carry each exercise with its card when the hand closes up after a play.
  const available=before.map((c,i)=>({id:c.id,i})).filter(c=>c.i!==removed);
  const slots=after.map(c=>{
    const n=available.findIndex(old=>old.id===c.id);
    return n<0?-1:available.splice(n,1)[0].i;
  });
  const unused=cfg.cards.map((_,i)=>i).filter(i=>!slots.includes(i));
  const next=cfg.cards.map((p,i)=>({...cfg.cards[slots[i]>=0?slots[i]:unused.shift()],id:p.id,label:p.label}));
  let cards=next;
  slots.forEach((slot,i)=>{if(slot<0)cards=advanceHand({...cfg,cards},next[i].id);});
  return cards;
}
export function gateFor(samples){
  const sorted=samples.filter(Number.isFinite).sort((a,b)=>a-b);
  if(sorted.length<20)throw Error('Need more input to measure noise.');
  const floor=sorted[Math.floor(.9*sorted.length)];
  if(floor>-28)throw Error('Signal too loud. Mute the strings and retry.');
  return Math.max(-65,Math.min(-20,Math.ceil(floor+10)));
}
export function fretGuide(p,step=0,result=''){
  if(!p?.family&&!['caged','triad','seventh','scale','run','single','pent'].includes(p?.type))return null;
  const skip=p.id==='end'?1:0;
  const notes=p.positions.slice(skip).map((pos,i)=>({...pos,note:p.notes[i+skip]}));
  const title=p.family==='caged'?p.title.replace(' · pick each string',''):p.family?p.caption:p.title;
  return {action:p.id,title,notes,
    next:(result==='miss'?0:Math.min(step,p.steps.length))-skip,retry:result==='miss'||result==='retry-note'};
}
export function hudPayload(cfg,layout,live){
  const rows=rowsFor({...cfg,grid:false});
  const labels={pointer:'Grid',left:'←',right:'→',up:'↑',down:'↓',confirm:'Play',cancel:'Cancel',higher:'Floor ↑',lower:'Floor ↓',undo:'Undo',end:'End',map:'Map',deck:'Deck'};
  const common=Object.entries(labels).flatMap(([id,label])=>{
    if(live.battle&&['confirm','cancel'].includes(id))return [];
    const p=rows.find(r=>r.id===id);
    if(!p)return [];
    return [label+'  '+describe(p).replaceAll('  ',' ')];
  });
  const extra=rows.slice(10).filter(p=>!labels[p.id]&&p.id!=='guide').map(p=>p.label+'  '+describe(p).replaceAll('  ',' '));
  const page=live.guide||0;
  const commands=['Guide '+(page+1)+'   G2 A2 G2',...(page?extra.slice((page-1)*11,page*11):common)];
  if(live.battle&&!page)commands.unshift('Pick a card to target');
  if(live.armed&&live.lastAction)commands.unshift(live.lastAction.slice(0,100));
  const cards=rows.slice(0,10).map((p,i)=>{
    const level=live.hint&&p.id===live.selected?'guided':cfg.assistance;
    const label=p.cue&&live.armed?'High E '+(i+1)+' → ':'';
    return (i+1)+'  '+label+(overlayPrompt(p,level)||describe(p));
  });
  const phrases=Object.fromEntries(rows.slice(10).map(p=>[p.id,describe(p).replaceAll('  ',' ')]));
  const selectedEnd=live.selected==='end',end=live.playedScale??cfg.endTurn;
  if(end&&phrases.end&&selectedEnd){
    phrases.end=live.result==='miss'?'Retry · open low E':(live.result==='retry-note'?'Retry · ':'')+endCue(end,live.step);
  }
  const card=rows.find(p=>p.id===live.selected);
  const cardGuide=(live.step>0||live.inspect)&&(!cfg.assistance||cfg.assistance==='guided'||live.hint)?fretGuide(card,live.step,live.result):null;
  const guide=selectedEnd?fretGuide(end,live.step,live.result):cardGuide||fretGuide(cfg.endTurn);
  return {game:cfg.game,...layout,cards,commands,phrases,guide,
    result:live.result==='retry-note'?'miss':live.result||'',feedback:live.feedback.slice(0,150),heard:live.heard.slice(0,100),beat:live.beat%cfg.beats,beats:cfg.beats,
    active:Number(live.selected.match(/^card(\d+)$/)?.[1]||0)};
}
