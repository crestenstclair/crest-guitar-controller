import {categories,drills,drillDefaults} from './library.mjs';
import {tabToken} from './drills.mjs';
import {ClickClock} from './clock.mjs';
import {games,modes,defaults,names,profile,describe,fingering,gridProfile,trainOctaves,pitch} from './music.mjs';
import {hudPayload,gateFor,followHand,hostMonitor,fretGuide} from './session.mjs';
import {demo} from './demo.mjs';
import {lessons,scales,newHand,advanceHand,lessonMode,rowsFor,lessonLine,noteLine,instruction,recallAnchor,strings,handActions,drawEndTurn,dealEndTurn,endTurnKey,endCue,endScaleAt,selfPacedScale} from './exercises.mjs';
import {fretboard,sound,pickedNote} from './virtual.mjs';
const $=id=>document.getElementById(id);
const text=(id,s)=>{$(id).textContent=s;};
const api=await (await fetch('/config')).json();
const checkHost=hostMonitor(api.token,()=>location.reload());
const post=async (path,data)=>{
  const r=await fetch('/'+path,{method:'POST',headers:{'X-Crest':api.token,...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
  if(r.status===403)await checkHost();
  if(!r.ok)throw Error('Host unavailable');
  return r.json();
};
function read(k){try{return JSON.parse(localStorage.getItem(k))||{};}catch{return {};}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch{}}
const saved=read('practice-v3'), preferences=read('exercise-prefs-v3');
const cfg={...defaults,...read('settings-v1'),...saved,game:saved.game==='spire'?'spire':'train'};
const endDeals=read('end-turn-deals-v1');
let practiceDeal=null;
function syncEndTurn(b){
  const prev=endDeals[cfg.game],deal=dealEndTurn(prev,endTurnKey(cfg.game,b));
  if(deal!==prev){endDeals[cfg.game]=deal;save('end-turn-deals-v1',endDeals);}
  cfg.endTurn=practiceDeal?.exercise??deal.exercise;
  return deal!==prev;
}
const selectedModes={train:'locate',spire:'locate',...read('chosen-exercise-v3')};
const lessonDefaults={locate:{noteSet:'natural'},scale:{scaleMode:'basic'},run:{runMode:'basic',runRange:'octaves'},
  triad:{key:4,harmony:'minor',inversion:'any'}};
function loadExercise(mode){
  syncEndTurn(null);
  cfg.spireLessons=cfg.game==='spire';
  const available=lessons;
  cfg.mode=Object.hasOwn(available,mode)?mode:Object.keys(available)[0];
  selectedModes[cfg.game]=cfg.mode;
  const settings=preferences[cfg.game+'-'+cfg.mode]||{};
  Object.assign(cfg,{key:0,bpm:75,beats:4,sub:2,strict:false},lessonDefaults[cfg.mode],settings);
  cfg.options={...drillDefaults(cfg.mode),...settings.options};
  cfg.assistance=settings.assistance||'guided';
  delete cfg.runLength; // Ignore the old arbitrary note counts.
  if(lessonMode(cfg))cfg.cards=newHand(cfg);else delete cfg.cards;
}
function remember(){
  const {cards,endTurn,...settings}=cfg;
  save('practice-v3',settings);save('chosen-exercise-v3',selectedModes);
  const fields=['options','assistance','key','bpm','beats','sub','strict',...Object.keys(lessonDefaults[cfg.mode]||{})];
  preferences[cfg.game+'-'+cfg.mode]=Object.fromEntries(fields.map(k=>[k,cfg[k]]));
  save('exercise-prefs-v3',preferences);
}
loadExercise(selectedModes[cfg.game]);
const maps={}, layoutByGame=read('layout-v2');
for(const game of Object.keys(games)){
  const overrides=read('keys-'+game);
  maps[game]=Object.fromEntries(Object.entries(api.profiles[game]).map(([id,k])=>[id,api.keys.includes(overrides[id])?overrides[id]:k]));
  layoutByGame[game]={show:true,auto:true,count:5,height:game==='spire'?74:68,center:50,spread:58,...layoutByGame[game]};
}
let trackedCount=0,guide=0,grid=false,noises=null,lastHeard='',lastFeedback='Ready',lastLevel=0,initializing=false;
let lastAction='',inGame=false,inputPaused=false,inputClipping=false;
let battle=null,handBefore=null,chosenSlot=0,displayKey='',polling=false;
let lastMenuContext=null;
const linked=()=>!testing&&battle?.active&&!!session&&!grid;
const targeting=()=>!!(linked()&&battle.slot&&battle.ready);
const targetActions=()=>cfg.game==='spire'&&targeting()?['cancel',...(battle.canPlay?['confirm']:[]),...(battle.target>1?['left']:[]),...(battle.target<battle.targets?['right']:[])]:undefined;
const menu=()=>!testing&&!!session&&!grid&&battle&&!battle.active&&battle.options?.length?
  battle.options.map(o=>o.title):null;
const boardFor=s=>cfg.game==='spire'?s.spireBattle:s.battle;
function syncBattle(next){
  battle=!testing?next:null;
  const b=battle;
  const newEnd=syncEndTurn(b);
  const key=[cfg.game,testing,!!session,grid,b?.version,b?.ready,b?.playing,b?.error,b?.up,b?.down,b?.cards.map(c=>c.reason).join(',')].join('|');
  if(key===displayKey&&!newEnd)return;
  displayKey=key;
  const choices=menu();
  const menuContext=choices?JSON.stringify([cfg.game,b.screen,b.hand,choices]):null;
  const sameMenu=menuContext!==null&&menuContext===lastMenuContext;
  lastMenuContext=menuContext;
  $('battle').hidden=testing;
  text('phase',!b?games[cfg.game]+' · Waiting for game mod':!b.active?'Connected · '+b.screen:
    (b.placement?'Deployment':'Turn '+b.turn)+' · Floor '+b.floor+' · '+b.ember+(cfg.game==='spire'?' energy · ':' ember · ')+b.cards.length+' cards');
  text('battleHint',!b?'Start '+games[cfg.game]+' with its Crest mod installed.':
    !b.active?(b.options?.length?(b.menuSlot?b.options[b.menuSlot-1]?.title+' · High E twice to activate, open B to cancel':
      b.options.map((o,i)=>'High E '+(i+1)+' · '+o.title).join('  /  ')):(cfg.game==='spire'?'Waiting for an available game action.':'Use the navigation prompts in the game.')):!b.ready?'Waiting for the game · '+b.phase:
    b.slot?(b.cards[b.slot-1]?.name||'Card')+' selected · '+(b.hasTarget?'Target '+b.target+' of '+b.targets:cfg.game==='spire'&&b.canPlay?'Ready to play':'Choose a target')+
      ' · '+[b.target>1?'Low E twice left':'',b.target<b.targets?'A right':'',b.down?'F♯3 → F♯2 down':'',b.up?'F♯2 → F♯3 up':'','B cancels',b.canPlay?'High E twice plays':''].filter(Boolean).join(' · '):
      b.cards.map((c,i)=>(i+1)+'  '+c.name+' ('+c.cost+')'+(c.reason?' · '+c.reason.replace(/([a-z])([A-Z])/g,'$1 $2'):'')).join('     /     '));
  if(!linked()){handBefore=null;chosenSlot=0;}
  else if(b.ready){
    if(handBefore&&handBefore.map(c=>c.id).join()!==b.cards.map(c=>c.id).join()){
      cfg.cards=followHand(cfg,handBefore,b.cards,handBefore.length>b.cards.length?chosenSlot-1:-1);
    }
    handBefore=b.cards;chosenSlot=b.slot;
  }
  if(!testing&&playing){
    if(!sameMenu){step=0;result='';hint=false;}
    if(choices)selected=b.menuSlot?'confirm':'card1';
    else if(targeting())selected='confirm';
    else if(!grid&&(!selected.startsWith('card')||Number(selected.slice(4))>(b?.cards.length??10)))selected='card1';
    table();
    // Staging a menu choice keeps the same guitar bindings. The first E may
    // already be ringing when the game acknowledges that selection.
    if(!sameMenu)resetListener();
    refreshHud().catch(()=>{});
  }
  else if(newEnd&&!testing){table();previewHud().catch(()=>{});}
}
let key=cfg.key, list=[], selected='', mini=null, stream=null,ctx=null,node=null,worker=null,
  playing=false,session='',seq=0,busy=false,beat=-1,preview=null,epoch=0;
let testing=false,output=null,bus=null,voice=null,origin=0,revision=0,step=0,hint=false,result='',picked=null;
let playedScale=null,inspected='',diagramKey='',diagramUrl='';
const drawNeck=fretboard($('neck'),pickFret);
const log=read('history-v1');
const bank=()=>cfg.game+'-'+cfg.mode;
const notice=s=>text('notice',s);
function trace(msg){
  const box=$('trace');if(!box.children.length)box.replaceChildren();
  const row=document.createElement('div');row.textContent=msg;box.prepend(row);
  while(box.children.length>160)box.lastElementChild.remove();
}
function report(msg){lastFeedback=msg;text('timing',msg);trace(msg);if(playing)refreshHud().catch(()=>{});}
function receipt(message='',ok=true){
  lastAction=message;
  $('receipt').hidden=!message;
  $('receipt').classList.toggle('blocked',!ok);
  text('receipt',message?'Last game command · '+message:'');
}
function controlStatus(){
  text('status',testing?'Virtual guitar · rehearsal':!session?(playing?'Listening · rehearsal':'Rehearsal'):
    inputPaused?'Controls enabled · waiting for guitar input':
    !inGame?'Controls enabled · return to '+games[cfg.game]:grid?'Pointer grid · B3 exits':'Live · '+games[cfg.game]);
}
function setGrid(on){
  if(on===grid)return;
  grid=on;selected='';step=0;result='';table();resetListener();buttons();
}
function renderLayout(){
  const layout=layoutByGame[cfg.game];
  $('overlay').checked=layout.show;
  $('layout').value=layout.auto?'auto':'fixed';
  $('layout').parentElement.hidden=cfg.game==='spire';
  $('fixed').hidden=layout.auto||cfg.game==='spire';
  for(const id of ['count','center','height','spread'])$(id).value=layout[id];
  text('overlayNote',!layout.show?'Hand prompts hidden.':cfg.game==='spire'?
    'CrestSpire places each prompt on the actual game screen, even with the microphone off.':
    'Action labels appear in Monster Train 2 even with the microphone off. Layout settings apply only when disconnected.');
}
function previewHud(){
  return post('preview',hudPayload(cfg,layoutByGame[cfg.game],{feedback:'Ready',heard:'',beat:0,selected,hint}));
}
function refreshHud(){
  if(!playing)return previewHud();
  if(!worker||inputPaused)return Promise.resolve();
  const heard=session&&!inGame?'Input paused · return to '+games[cfg.game]:
    (lastHeard||(testing?'Virtual guitar':'Listening'))+(inputClipping?' · Input clipping':'');
  return post('overlay',hudPayload(cfg,layoutByGame[cfg.game],{feedback:lastFeedback,heard,beat,selected,step,guide,result,hint,inspect:inspected===selected,playedScale:selected==='end'&&step>=2?active():null,armed:!!session,lastAction,battle:linked()}));
}

const needsCue=()=>!!cfg.cards?.[0]?.cue;
const assisted=()=>hint?'guided':cfg.assistance;
const active=()=>{
  const p=list.find(p=>p.id===selected)||list[0];
  return p&&playedScale?.source===p&&step>=2?playedScale.phrase:p;
};
function stats(){
  const s=log[bank()]||{};
  const timed=s.timed??s.count;
  text('phrases',s.count||0);text('clean',timed?Math.round(s.clean/timed*100)+'%':'—');
  text('mean',s.notes?Math.round(s.distance/s.notes):'—');
  text('last',s.last||'No live phrases yet.');
}
function miniUpdate(full=false){
  if(!mini||mini.closed)return;
  const d=mini.document;
  if(full)d.querySelector('#miniRows').innerHTML=$('rows').innerHTML;
  d.querySelector('#miniHero').innerHTML=$('hero').innerHTML;
}
function select(id){
  if(selected!==id)hint=false;
  selected=id;
  const p=active();
  text('current',p.label.toUpperCase()+'   /   '+p.kind.toUpperCase());
  text('prompt',p.title||describe(p));
  if(p.family)text('specific','Open low E to start · '+(p.steps.length-1)+' notes'+(p.family==='scale'?' · choose your starting octave':''));
  else if(!p.type)text('specific',(p.pcs?'Low to high   ':'')+fingering(p));
  for(const b of $('rows').children)b.classList.toggle('selected',b.dataset.id===p.id);
  showSteps();miniUpdate(true);
}
function table(){
  list=rowsFor({...cfg,grid,targeting:targeting(),targetActions:targetActions(),menu:menu(),handActions:playing&&!testing?handActions(battle):undefined});
  const wrap=$('rows');wrap.replaceChildren();
  for(const [i,p] of list.entries()){
    if(!grid&&!menu()&&i===10){
      const h=document.createElement('h3');h.className='sectionLabel';h.textContent='Navigation & actions';wrap.append(h);
    }
    const row=document.createElement('div');row.className='binding';row.dataset.id=p.id;
    if(linked()&&p.type&&(i>=battle.cards.length||battle.cards[i].reason)){row.classList.add('unavailable');}
    const b=document.createElement('button');b.className='phrase';
    const showNotes=cfg.assistance==='guided'||cfg.assistance==='assisted';
    const secondary=p.type?(p.type==='locate'?'One note':showNotes?noteLine(p):p.steps.length+' notes'):p.kind;
    for(const [tag,value] of [['b',p.label],['small',secondary],['span',p.type?instruction(p,cfg.assistance):describe(p)]]){
      const el=document.createElement(tag);el.textContent=value;b.append(el);
    }
    b.onclick=()=>chooseRow(p.id);
    row.append(b);
    if(cfg.game==='train'&&!grid&&!targeting()&&!menu()&&!(p.type)&&Object.hasOwn(maps[cfg.game],p.id)){
      const k=document.createElement('select');k.className='mapping';k.setAttribute('aria-label',p.label+' key');
      for(const key of api.keys)k.add(new Option(key,key));
      k.value=maps[cfg.game][p.id];k.disabled=playing;
      k.onchange=()=>{maps[cfg.game][p.id]=k.value;save('keys-'+cfg.game,maps[cfg.game]);};
      row.append(k);
    }
    wrap.append(row);
  }
  text('keyBadge',lessonMode(cfg)?(cfg.mode==='triad'?names[key]+' '+scales[cfg.harmony][0]:''):names[key]+' · ROOT');
  text('bankTitle',menu()?'Game actions':targeting()?'Choose target':grid?'Pointer grid':lessons[cfg.mode]||modes[cfg.mode]);
  text('bankTip',menu()?'B cancels · High E twice activates':targeting()?'B cancels · High E twice plays':grid?'B3 to exit':testing?'Click a card to practice':cfg.game==='spire'?'Play the prompt over a card':'Choose a key to remap');
  select(active().id);stats();
}
function showBeat(index){
  beat=index; const bar=Math.floor(index/cfg.beats);
  for(const [i,b] of Array.from($('beatLights').children).entries())b.classList.toggle('lit',i===index%cfg.beats);
  text('transport',index<0?'Ready':'Bar '+(bar+1)+'   /   '+(index%cfg.beats+1)+' of '+cfg.beats);
  text('next',lastHeard?'Heard '+lastHeard:'');
  if(playing&&worker)refreshHud().catch(()=>{});
  miniUpdate();
}
function render(){
  key=cfg.key;
  $('pointerOption').hidden=cfg.game!=='train';
  $('pointerEnabled').checked=cfg.pointerEnabled===true;
  $('pointerHelp').hidden=cfg.game!=='train'||!cfg.pointerEnabled;
  renderExercise();
  for(const b of $('games').children)b.classList.toggle('active',b.dataset.id===cfg.game);
  renderLayout();
  $('beatLights').replaceChildren(...Array.from({length:cfg.beats},()=>{const b=document.createElement('div');b.className='beat';return b;}));
  notice(cfg.game==='spire'?'CrestSpire reads the game directly. Enable controls to select cards and confirm plays.':'Use windowed or borderless mode. F triggers the current context action. Hold F8 to disarm.');
  text('timing','Select a card to see its phrase.');
  showBeat(-1);table();buttons();remember();
  if(!playing)previewHud().catch(()=>notice('Overlay preview unavailable. Reload Crest to reconnect.'));
}
function buttons(){
  for(const e of document.querySelectorAll('aside input,aside select,#games button,#plus,#minus,#demo,.mapping'))e.disabled=playing;
  for(const id of ['layout','overlay','count','center','height','spread'])$(id).disabled=false;
  for(const el of document.querySelectorAll('.lessonSettings button,.lessonSettings select'))el.disabled=playing&&!testing;
  $('virtual').hidden=!testing;
  document.querySelector('.inputPanel').classList.toggle('testing',testing);
  $('testInput').textContent=testing?'Exit virtual guitar':'Test without guitar';
  $('testInput').disabled=playing&&!testing;
  for(const id of ['answer','later','retry'])$(id).disabled=!worker;
  $('calibrate').disabled=testing||!worker||!!session||!!noises;
  $('start').textContent=playing?'Stop listening':'Start listening';
  $('arm').disabled=testing||!playing||!worker||!api.windows||!!noises||initializing;
  $('arm').textContent=session?'Disable controls · F8':'Enable game controls';
  $('arm').classList.toggle('on',!!session);$('status').classList.toggle('on',!!session);
  controlStatus();
}
function setupExercise(){
  for(const [name,ids] of Object.entries(categories)){
    const group=document.createElement('optgroup');group.label=name;
    for(const id of ids)group.append(new Option(lessons[id],id));
    $('exercisePicker').append(group);
  }
  $('exercisePicker').onchange=()=>changeExercise($('exercisePicker').value);
  $('assistance').onchange=()=>{
    cfg.assistance=$('assistance').value;hint=false;remember();table();refreshHud().catch(()=>{});
  };
  $('soundOn').onchange=()=>{if(output)output.gain.value=$('soundOn').checked?1:0;};
  for(const id of ['scaleMode','runMode','harmony']){
    if(id!=='harmony'){
      $(id).add(new Option('Major or minor','basic'));
      $(id).add(new Option('All seven modes','random'));
    }
    for(const [key,[name]] of Object.entries(scales))$(id).add(new Option(name,key));
  }
  $('mode').onchange=()=>changeExercise($('mode').value);
  for(const id of ['key','noteSet','scaleMode','runMode','runRange','harmony','inversion']){
    $(id).onchange=()=>{
      cfg[id]=id==='key'?Number($(id).value):$(id).value;
      replacePrompts();
    };
  }
  $('shuffle').onclick=replacePrompts;
  $('testInput').onclick=()=>testing?stop():start(true);
  $('retry').onclick=()=>chooseRow(selected);
  $('hint').onclick=()=>{hint=!hint;showSteps();miniUpdate();refreshHud().catch(()=>{});};
  $('answer').onclick=()=>playAnswer(0);
  $('later').onclick=()=>playAnswer(5);
  window.addEventListener('keydown',e=>{
    if(!testing||e.repeat||e.ctrlKey||e.altKey||e.metaKey||$('help').open||e.target.matches('input,select,textarea'))return;
    const pos=active().positions?.[step];
    if(pos&&/^[0-9]$/.test(e.key)){e.preventDefault();pickFret(pos.string,Number(e.key));}
  });
}
function renderExercise(){
  const mode=cfg.mode,lesson=lessonMode(cfg);
  $('exerciseChoice').hidden=!lesson;$('shuffle').hidden=!lesson;
  $('exercisePicker').value=mode;$('assistance').value=cfg.assistance;
  $('drillOptions').replaceChildren();
  const drill=lesson?drills[mode]:null;
  for(const [id,field] of Object.entries(drill?.fields||{})){
    if(id==='pair'&&cfg.options.route==='neck')continue;
    const label=document.createElement('label'),select=document.createElement('select');
    label.textContent=field.label;select.id='drill-'+id;
    for(const [v,name] of Object.entries(field.values))select.add(new Option(name,v));
    select.value=cfg.options[id];
    select.onchange=()=>{cfg.options[id]=select.value;replacePrompts();};
    label.append(select);$('drillOptions').append(label);
  }
  $('cueHelp').hidden=!needsCue();
  text('cueHelp','Practice the selected card directly. With game controls enabled, pick the high E fret matching the card number first, then play the phrase.');
  const shown={mode:!lesson,root:!lesson||mode==='triad',notes:mode==='locate',scale:mode==='scale',
    run:mode==='run',range:mode==='run',inversion:mode==='triad',harmony:mode==='triad'};
  for(const [id,show] of Object.entries(shown))$(id+'Wrap').hidden=!show;
  for(const id of ['mode','key','noteSet','scaleMode','runMode','runRange','harmony','inversion','bpm','beats','sub','strict']){
    if(cfg[id]===undefined)continue;
    if(id==='strict')$(id).checked=cfg[id];else $(id).value=cfg[id];
  }
  const help={
    locate:'Find one note on the named string, frets 0–11. A real pickup can verify pitch but not which string you used.',
    scale:'Play up to the octave. Each card gives you a root, mode and starting string.',
    run:cfg.runRange==='full'?'Play three notes on every string from low E to high E. Continue three more notes past the second octave.':
      'Play three notes per string. Keep going through the first octave and finish on the second octave.',
    triad:'Pick three notes in order. The number is the scale degree. First inversion starts on the third, second inversion on the fifth.'
  };
  text('lessonHelp',drill?.help||help[mode]||'');$('lessonHelp').hidden=!lesson;
}
function changeExercise(mode){
  loadExercise(mode);
  if(testing&&node){
    const {bpm,beats,click,volume}=cfg;
    node.port.postMessage({clock:{bpm,beats,click,volume}});
  }
  replacePrompts(false);
}
function replacePrompts(deal=true){
  if(deal&&lessonMode(cfg))cfg.cards=newHand(cfg);
  cancelSound();selected='card1';clearAttempt();render();
  if(testing){
    resetListener();notice('Virtual guitar · no microphone or game input.');
    report('Choose a fret or play the answer.');
  }
}
function listenSettings(){
  return {...cfg,revision,grid,targeting:targeting(),targetActions:targetActions(),menu:menu(),handSize:linked()?(battle.ready?battle.cards.length:0):undefined,
    handActions:testing?undefined:handActions(battle),
    blockedSlots:linked()?battle.cards.flatMap((c,i)=>c.reason?[i]:[]):[],
    focusId:testing||(!session&&needsCue())?selected:null,
    ...(testing?{channel:0,gate:-52,offset:0}:{}),strict:grid||targeting()||menu()?false:cfg.strict};
}
function resetListener(){
  revision++;
  worker?.postMessage({change:listenSettings()});
}
function cancelSound(){
  if(voice){voice.onended=null;voice.stop();voice=null;}
}
function clearAttempt(){
  step=0;hint=false;result='';picked=null;lastFeedback='Ready';lastHeard='';
  text('next','');text('heard','No signal yet');text('virtualResult','Choose a fret to begin.');
}
function chooseRow(id){
  if(!list.some(p=>p.id===id))return;
  inspected=id;
  cancelSound();clearAttempt();select(id);
  if(testing||(!session&&needsCue()))resetListener();
  report(testing?'Play the selected phrase.':'Ready · select any prompt to inspect it.');
}
async function showDiagram(guide){
  const key=JSON.stringify(guide);
  if(key===diagramKey)return;
  diagramKey=key;
  const img=$('fretGuide');img.hidden=true;
  if(diagramUrl){URL.revokeObjectURL(diagramUrl);diagramUrl='';}
  if(!guide)return;
  try{
    const res=await fetch('/fretboard',{method:'POST',headers:{'X-Crest':api.token,'Content-Type':'application/json'},body:key});
    if(!res.ok)throw Error('Diagram unavailable');
    const blob=await res.blob();if(key!==diagramKey)return;
    img.alt=guide.title+' · '+guide.notes.map((n,i)=>(i+1)+'. '+strings[n.string]+' fret '+n.fret).join(', ');
    img.src=diagramUrl=URL.createObjectURL(blob);img.hidden=false;
  }catch{if(key===diagramKey)diagramKey='';}
}
function showSteps(){
  const p=active();if(!p)return;
  const missed=result==='miss'||result==='retry-note';
  $('hero').dataset.result=missed?'miss':result;$('virtualResult').dataset.result=missed?'miss':result;
  for(const b of $('rows').children)b.classList.toggle('missed',b.dataset.id===p.id&&missed);
  const level=assisted(),guided=level==='guided',visible=guided||level==='assisted';
  showDiagram(p.family||guided?fretGuide(p,step,result):null);
  $('steps').replaceChildren();
  $('hint').hidden=!p.type||(cfg.assistance==='guided'&&p.type!=='locate');
  text('hint',hint?'Hide hint':'Show hint');
  if(p.type){
    const first=p.positions[0],start=strings[first.string]+' string · fret '+first.fret;
    let detail=p.start?start+'  ·  '+p.steps.length+' notes':lessonLine(p);
    if(level==='assisted')detail=start+'  ·  '+p.steps.length+' notes';
    if(level==='independent')detail='Start on '+start;
    if(level==='recall')detail=recallAnchor(p)+' · '+p.steps.length+' notes';
    if(p.type==='spider'&&level!=='recall')detail+='  ·  index finger at fret '+p.base;
    if(p.type==='locate')detail=hint?start:lessonLine(p);
    text('specific',detail);
  }
  if(p.family||p.type&&p.type!=='locate'){
    let group=$('steps');
    const size=p.type==='run'?3:p.group;
    p.notes.forEach((note,i)=>{
      const pos=p.positions[i];
      if(size&&i%size===0){
        const index=i/size;
        group=document.createElement('div');group.className=p.type==='run'?'stringGroup':'noteGroup';
        const label=document.createElement('b');
        label.textContent=p.labels?.[index]||(p.type==='run'&&guided?strings[pos.string]+' string':'');
        if(label.textContent){group.style.setProperty('--size',size);group.append(label);}
        $('steps').append(group);
      }
      const el=document.createElement('span');
      el.textContent=p.family&&i===0?'Cue':visible||p.family?note:String(i+1);
      el.className=i<step?'hit':i===step?(missed?'wrong':'current'):'';
      if(p.family||guided&&(p.start||p.type==='run')){
        el.dataset.fret=p.type==='run'?pos.fret:tabToken(pos);
        el.setAttribute('aria-label',note+', '+strings[pos.string]+' string, fret '+pos.fret);
      }
      if(p.type==='run'&&visible&&i%7===0)el.classList.add('tonic');
      group.append(el);
    });
  }
  if(testing){
    const reveal=p.family||hint||(guided&&p.type!=='locate');
    drawNeck(p,result==='miss'?0:step,reveal,missed?picked:null,visible||p.type==='locate');
  }
}
function markMiss(reason,index=step,ending=false,retryNote=false){
  step=index;result=retryNote?'retry-note':'miss';showSteps();
  if(!['guided','assisted'].includes(assisted())&&reason.startsWith('Expected '))reason='Wrong note '+(index+1);
  const feedback=reason+(retryNote?' · retry this note':ending?' · restart on low E or pause 1.2s':session&&needsCue()?' · pick the slot again':' · retry from the start');
  text('virtualResult',feedback);report(feedback);
  if(!retryNote)step=0;
  miniUpdate();
}
function pickFret(string,fret){
  if(!testing||!bus||!worker)return;
  cancelSound();
  picked={string,fret};
  const phrase=active();
  const target=(step===1?endScaleAt(phrase, pickedNote(string,fret).steps[0])??phrase:phrase).positions?.[step];
  if(target&&target.string!==string){
    const retryNote=step>0&&(!!phrase.family||selfPacedScale(phrase,cfg.strict));
    if(!retryNote)resetListener();
    markMiss('Use the highlighted string',step,phrase.id==='end',retryNote);return;
  }
  voice=sound(ctx,bus,pickedNote(string,fret),cfg,ctx.currentTime+.05,true);
}
function playAnswer(delay){
  if(!testing||!bus||!worker)return;
  chooseRow(selected);
  const beatSec=60/cfg.bpm,now=ctx.currentTime;
  const at=origin+Math.ceil((now+.12+delay-origin)/beatSec)*beatSec;
  voice=sound(ctx,bus,active(),cfg,at);
  const msg=delay?'Switch to the game · test starts in 5 seconds':'Playing on the next beat…';
  text('virtualResult',msg);report(msg);
}
function correctCard(p){
  result='pass';step=p.steps.length;showSteps();
  const msg=p.label+' correct · '+(testing?(cfg.game==='spire'?'would select '+p.label.toLowerCase():'would send '+maps[cfg.game][p.id]):'next prompt ready');
  if(testing){text('virtualResult',msg);report(msg);}
  // Keep the other nine prompts intact and never change the selected exercise.
  cfg.cards=advanceHand(cfg,p.id);
  step=0;hint=false;picked=null;
  table();resetListener();refreshHud().catch(()=>{});
}
function setup(){
  $('pointerEnabled').onchange=()=>{
    cfg.pointerEnabled=$('pointerEnabled').checked;
    render();
  };
  for(let n=1;n<=16;n++)$('channel').add(new Option(n===1?'1 / Left':n===2?'2 / Right':String(n),n-1));
  $('device').onchange=()=>save('input-v2',{id:$('device').value});
  const refreshInputs=()=>devices().catch(()=>{});
  navigator.mediaDevices?.addEventListener('devicechange',refreshInputs);
  window.addEventListener('focus',()=>{refreshInputs();checkHost().catch(()=>{});});
  $('calibrate').onclick=()=>{
    if(!worker||session)return;
    noises=[];buttons();notice('Mute the strings for two seconds…');
  };
  for(const id of ['overlay','layout','count','height','center','spread'])$(id).onchange=()=>{
    const el=$(id),layout=layoutByGame[cfg.game];
    if(id==='overlay')layout.show=el.checked;
    else if(id==='layout')layout.auto=el.value==='auto';
    else layout[id]=Math.min(+el.max,Math.max(+el.min,Math.round(+el.value)));
    save('layout-v2',layoutByGame);renderLayout();refreshHud().catch(()=>{});
    if(playing)previewHud().catch(()=>{});
  };
  for(const [id,name] of Object.entries(games)){
    const b=document.createElement('button');b.dataset.id=id;b.textContent=name;
    b.onclick=()=>{if(cfg.game===id)return;receipt();cfg.game=id;practiceDeal=null;battle=null;handBefore=null;displayKey='';trackedCount=guide=0;changeExercise(selectedModes[id]);};$('games').append(b);
  }
  names.forEach((name,i)=>$('key').add(new Option(name,i)));
  for(const [id,name] of Object.entries(modes))$('mode').add(new Option(name,id));
  setupExercise();
  for(const k in defaults) {
    if(['game','mode','key'].includes(k))continue;
    const el=$(k);
    if(el.type==='checkbox')el.checked=cfg[k];else el.value=cfg[k];
    el.onchange=()=>{
      if(el.type==='checkbox')cfg[k]=el.checked;
      else if(k==='mode')cfg[k]=el.value;
      else{
        const n=Number(el.value);
        cfg[k]=el.min!==undefined&&el.min!==''?Math.min(+el.max,Math.max(+el.min,k==='volume'?n:Math.round(n))):n;
        el.value=cfg[k];
      }
      render();
    };
  }
  for(const [id,d] of [['minus',-5],['plus',5]])$(id).onclick=()=>{$('bpm').value=cfg.bpm+d;$('bpm').onchange();};
  $('helpBtn').onclick=()=>$('help').showModal();
  $('clear').onclick=()=>{delete log[bank()];save('history-v1',log);stats();};
  $('pin').onclick=async()=>{
    if(!window.documentPictureInPicture){notice('Use the latest desktop Edge or Chrome for a floating view.');return;}
    if(mini&&!mini.closed){mini.close();return;}
    try{
      mini=await window.documentPictureInPicture.requestWindow({width:470,height:540});
      const d=mini.document;
      d.head.append(document.querySelector('link[rel=stylesheet]').cloneNode());
      d.body.className='mini';d.body.innerHTML='<section id="miniHero" class="hero"></section><div id="miniRows"></div>';
      d.body.onclick=e=>{const b=e.target.closest('[data-id]');if(b)chooseRow(b.dataset.id);};
      miniUpdate(true);
    }catch{notice('Floating view unavailable. Keep this tab beside the game.');}
  };
  render();devices().catch(()=>notice('Audio input enumeration unavailable.'));
}
let inputScan=0;
async function devices(){
  const scan=++inputScan;
  const inputs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default');
  if(scan!==inputScan)return;
  const savedId=read('input-v2').id;
  const before=$('device').value||savedId;
  const flow=inputs.find(d=>/FLOW[ -]?8/i.test(d.label));
  $('device').replaceChildren(new Option('System default',''));
  for(const [i,d] of inputs.entries())$('device').add(new Option(d.label||'Input '+(i+1),d.deviceId));
  if(inputs.some(d=>d.deviceId===before))$('device').value=before;
  else if(!playing&&savedId===undefined&&flow)$('device').value=flow.deviceId;
}
async function tap(id,audioTime,card) {
  if(testing||!session||!ctx)return;
  if(inputPaused||!inGame)return;
  const label=activeLabel(id);
  if(busy||ctx.currentTime-audioTime>.25){
    const message=label+' · '+(busy?'Previous command busy':'Input arrived late');
    receipt(message,false);report(message);return;
  }
  busy=true;const auth=session;
  try {
    const board=battle?'?board='+battle.version:'';
    const previousFloor=linked()?battle.floor:null;
    const r=await post('tap/'+cfg.game+'/'+id+'/'+auth+'/'+(++seq)+board);
    if(r.ok&&previousFloor&&(id==='higher'||id==='lower')){
      const expected=previousFloor+(id==='higher'?1:-1);
      const until=performance.now()+700;
      let observed;
      do{
        observed=boardFor(await (await fetch('/state')).json());
        if(!observed?.active||observed.floor===expected||session!==auth)break;
        await new Promise(resolve=>setTimeout(resolve,50));
      }while(performance.now()<until);
      r.ok=observed?.floor===expected;
      r.message=r.ok?'Floor '+previousFloor+' → '+expected:'Floor change not confirmed · check the game';
    }
    if(session!==auth)return;
    receipt(label+' · '+r.message,r.ok);
    if(r.ok||r.grid)setGrid(r.grid);
    notice(r.message);report(lastAction);
    if(r.ok&&card&&!board)correctCard(card);
    // The next poll can also pick up the acknowledgement if this read fails.
    if(board&&session===auth){
      const next=await fetch('/state').then(r=>r.json()).catch(()=>null);
      if(next&&session===auth)syncBattle(boardFor(next));
    }
  } catch {receipt(label+' · Could not confirm delivery',false);notice('Waiting for the controller connection.');}
  finally{busy=false;}
}
function activeLabel(id){return list.find(p=>p.id===id)?.label||id;}
function disarm(){
  session='';setGrid(false);if(needsCue()&&playing)resetListener();buttons();return post('stop').catch(()=>{});
}
$('arm').onclick=async()=>{
  if(session){await disarm();notice('Rehearsal only.');return;}
  if(testing||!playing||!worker||!api.windows||noises||initializing)return;
  const gen=epoch;initializing=true;buttons();
  try{
    const ready=await refreshHud();
    if(gen!==epoch||!playing)return;
    if(!ready?.ok){notice(ready?.message||'Overlay could not connect');return;}
    const r=await post('arm/'+cfg.game,maps[cfg.game]);
    if(gen!==epoch||!playing){await disarm();return;}
    session=r.session;seq=0;receipt();inGame=false;notice(r.message);syncBattle(battle);
    resetListener();refreshHud().catch(()=>{});
  }catch{notice('Unable to reach the local host.');}
  finally{initializing=false;buttons();}
};
let checkAt=0;
function updateFocus(focused){
  if(inGame===focused)return;
  inGame=focused;
  clearAttempt();
  playedScale=null;
  resetListener();
  select(selected);
  const game=games[cfg.game];
  report(!focused?'Game input paused · return to '+game:
    selected==='end'?'Game input resumed · open low E to start':'Game input resumed · '+game);
}
const statePoll=setInterval(async()=>{
  if(polling)return;
  polling=true;
  try{
    const id=session,serial=seq,s=await (await fetch('/state')).json();
    if(performance.now()>=checkAt){
      if(!await checkHost())return;
      checkAt=performance.now()+5000;
    }
    const train=boardFor(s);
    text('target',train?games[cfg.game]+' connected':playing?s.target:'Waiting for game');
    text('track',train?(train.rendered?'Action labels visible':!layoutByGame[cfg.game].show?'Overlay hidden':
      'Waiting for action labels'):playing?s.tracking:'Overlay off');
    if(playing&&/^\d+ cards$/.test(s.tracking))trackedCount=parseInt(s.tracking,10);
    if(id&&session===id){
      if(s.armed!==cfg.game){session='';setGrid(false);resetListener();buttons();notice('Game controls disarmed. Enable game controls again to resume.');}
      else {
        updateFocus(s.focused);
        if(!busy&&seq===serial)setGrid(s.grid);
        controlStatus();
      }
    }
    if(!busy&&seq===serial&&(!id||id===session||!session))syncBattle(boardFor(s));
    if(worker&&!inputPaused&&performance.now()-lastLevel>3500){
      inputPaused=true;
      controlStatus();
      if(ctx?.state==='suspended')ctx.resume().catch(()=>{});
    }
  }catch{
    checkAt=0;
    if(inGame){updateFocus(false);controlStatus();}
    text('target','Reconnecting to controller');
  }
  finally{polling=false;}
},150);
function handle(e) {
  if(e.revision!==revision)return;
  if(e.type==='level'){
    lastLevel=performance.now();
    if(inputPaused){inputPaused=false;controlStatus();refreshHud().catch(()=>{});}
    inputClipping=e.clipping;
    text('level',inputClipping?'Clipping · lower input':Math.round(e.peakDb)+' dBFS peak');
    $('level').classList.toggle('clipping',inputClipping);
    $('fill').style.width=Math.max(0,Math.min(100,(e.peakDb+70)*100/70))+'%';
    if(noises){
      noises.push(e.db);
      if(noises.length===34){
        try{
          cfg.gate=gateFor(noises);$('gate').value=cfg.gate;remember();
          worker.postMessage({change:{gate:cfg.gate}});
          notice('Gate set to '+cfg.gate+' dB. Play the low E string to check the signal.');
        }catch(err){notice(err.message);}
        noises=null;buttons();
      }
    }
    return;
  }
  if(noises)return;
  if(e.type==='heard'){
    lastHeard=e.name;text('heard',lastHeard);text('next','Heard '+lastHeard);
    trace('Heard '+e.name+(session&&!inGame?' · game input paused, return to '+games[cfg.game]:''));
    return;
  }
  if(session&&(inputPaused||!inGame))return;
  if(e.type==='slot'){
    clearAttempt();select(e.id);
    const p=active(),detail=assisted()==='guided'?p.tab:instruction(p,assisted());
    report(p.label+' selected · '+detail);return;
  }
  if(e.type==='progress'){
    if(!list.some(p=>e.ids.includes(p.id)))return;
    if(e.ids.includes('end')){
      if(e.count===1)playedScale=null;
      if(e.scaleRoot!==undefined)playedScale={source:cfg.endTurn,phrase:endScaleAt(cfg.endTurn,e.scaleRoot)};
    }
    if(!e.ids.includes(selected))select(e.ids[0]);
    result='';step=e.count;showSteps();
    const phrase=active(),pos=phrase.positions?.[step];
    const next=assisted()==='guided'&&pos?phrase.notes[step]+' on '+strings[pos.string]+' fret '+pos.fret:
      assisted()==='assisted'?phrase.notes?.[step]:null;
    const octave=e.ids.find(id=>Object.hasOwn(trainOctaves,id));
    const msg=phrase.family?phrase.caption+' · '+endCue(phrase,e.count)+'  /  '+phrase.positions.slice(e.count).map(tabToken).join(' '):
      octave&&e.ids.length===1?activeLabel(octave)+' · next '+pitch(trainOctaves[octave][1]):
      targeting()&&phrase.id==='left'?'Pick low E again for left · open B cancels the card':
      targeting()||menu()?'Pick high E once more to play':e.count+' / '+active().steps.length+' notes'+(next?' · next '+next:'')+(selfPacedScale(phrase,cfg.strict)?'':' · '+signed(e.error));
    text('virtualResult',msg);report(msg);
  }
  if(e.type==='miss'){if(testing)cancelSound();markMiss(e.reason,e.index??step,e.ending,e.retryNote);return;}
  if(e.type==='result'){
    if(!list.some(p=>p.id===e.id))return;
    select(e.id);const p=active();
    const avg=Math.round(e.errors.reduce((a,b)=>a+b,0)/e.errors.length);

    if(!e.pass){markMiss('Retry rhythm',e.errors.findIndex(n=>Math.abs(n)>Math.min(cfg.tolerance,27000/(cfg.bpm*cfg.sub))));return;}
    result='pass';step=0;showSteps();
    const outcome=p.label;
    if(!testing&&!session&&cfg.game==='spire'&&battle?.active&&p.type){
      const message=outcome+' heard · enable game controls to select it';
      receipt(message,false);report(message);return;
    }
    report(selfPacedScale(p,cfg.strict)?outcome+' · scale complete':outcome+'  ·  '+signed(avg)+(e.clean?'  ·  in time':'  ·  timing optional'));
    if(testing){
      if(p.family){
        practiceDeal=drawEndTurn(practiceDeal??endDeals[cfg.game]);
        cfg.endTurn=practiceDeal.exercise;
        table();resetListener();
        const msg=p.title+' complete · next End Turn exercise ready';
        text('virtualResult',msg);report(msg);
      }else if(p.type)correctCard(p);
      else{
        const binding=cfg.game==='spire'?'':maps[cfg.game][e.id];
        const msg=p.label+' recognized'+(binding?' · would send '+binding:'')+' · no input sent';
        text('virtualResult',msg);report(msg);
      }
      return;
    }
    if(['more','less','track'].includes(e.id)){
      if(e.pass){
        const l=layoutByGame[cfg.game];
        const before=l.auto&&trackedCount?trackedCount:l.count;
        if(e.id!=='track')l.count=Math.max(1,Math.min(10,before+(e.id==='more'?1:-1)));
        l.auto=e.id==='track';l.show=true;
        save('layout-v2',layoutByGame);renderLayout();report(l.auto?'Automatic hand detection':l.count+' fixed slots');
      }
      return;
    }
    if(e.id==='guide'){
      if(e.pass){guide=(guide+1)%(cfg.game==='train'?3:2);report('Guide '+(guide+1));}
      return;
    }
    if(grid||targeting()||menu()){if(e.pass&&session)tap(e.id,e.audioTime);return;}
    const s=log[bank()]??={count:0,clean:0,distance:0,notes:0};
    s.timed??=s.count;
    s.count++;
    if(selfPacedScale(p,cfg.strict))s.last=p.label+' · '+(p.caption||p.title)+' · complete';
    else{
      s.timed++;s.clean+=+e.clean;s.distance+=e.errors.reduce((a,b)=>a+Math.abs(b),0);s.notes+=e.errors.length;
      s.last=p.label+' · '+cfg.bpm+' BPM · '+signed(avg);
    }
    save('history-v1',log);stats();
    if(session)tap(e.id,e.audioTime,p.type?p:null);
    else if(p.type)correctCard(p);
    else {
      const msg=p.label+' heard · rehearsal only · enable game controls';
      receipt(msg,false);report(msg);
    }
  }
  miniUpdate(true);
}
const signed=v=>v===0?'on beat':Math.abs(v)+' ms '+(v>0?'late':'early');
$('demo').onclick=async()=>{
  if(playing)return;
  const p=active();
  if(preview)preview.close().catch(()=>{});
  const c=preview=new AudioContext();
  const {pcm,events}=demo(p,cfg);
  const b=c.createBuffer(1,pcm.length,48000);b.copyToChannel(pcm,0);
  const s=c.createBufferSource();s.buffer=b;s.connect(c.destination);
  const click=c.createBuffer(1,pcm.length,48000);
  new ClickClock(cfg,48000).render(click.getChannelData(0),0,()=>{});
  const ticking=c.createBufferSource();ticking.buffer=click;ticking.connect(c.destination);
  const match=events.find(e=>e.type==='result'&&e.id===p.id);
  text('timing',match?'Example recognized  ·  '+p.label+'  ·  no keys sent':'Example missed · try a slower tempo');
  s.onended=()=>{if(c===preview){c.close();preview=null;}};const at=c.currentTime+.04;s.start(at);ticking.start(at);
};
async function stop(){
  inputClipping=false;$('level').classList.remove('clipping');
  practiceDeal=null;syncEndTurn(battle);
  ++epoch;cancelSound();bus=output=null;testing=false;clearAttempt();playing=false;noises=null;lastHeard='';lastFeedback='Ready';text('heard','No signal yet');void disarm();void post('hide').catch(()=>{});
  stream?.getTracks().forEach(t=>t.stop());node?.disconnect();worker?.terminate();ctx?.close().catch(()=>{});
  stream=ctx=node=worker=null;buttons();render();devices().catch(()=>{});text('level','— dB');$('fill').style.width='0';
}
async function start(virtual=false){
  if(playing)return;
  if(preview){preview.close().catch(()=>{});preview=null;}
  const my=++epoch;
  testing=virtual;playing=true;inputPaused=false;clearAttempt();showSteps();buttons();
  notice(testing?'Starting virtual guitar…':'Waiting for audio permission…');
  try {
    ctx=new AudioContext({latencyHint:'interactive'});await ctx.resume();
    if(my!==epoch)return;
    const fail=async msg=>{if(my===epoch){await stop();notice(msg);}};
    if(!testing){
      const dev=$('device').value;
      const input=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,autoGainControl:false,
        noiseSuppression:false,channelCount:{ideal:Math.max(2,cfg.channel+1)},...(dev?{deviceId:{exact:dev}}:{})}});
      if(my!==epoch){input.getTracks().forEach(t=>t.stop());return;}
      stream=input;devices().catch(()=>{});
      const settings=input.getAudioTracks()[0].getSettings();
      if(settings.channelCount&&cfg.channel>=settings.channelCount)throw Error('Device exposes '+settings.channelCount+' channel(s). Select a lower channel.');
      input.getAudioTracks()[0].onended=()=>fail('Input disconnected. Start again.');
    }
    await ctx.audioWorklet.addModule('input.mjs');
    if(my!==epoch)return;
    lastLevel=performance.now();worker=new Worker('worker.mjs',{type:'module'});
    worker.onerror=()=>fail('Analysis worker failed. Restart listening.');
    worker.onmessage=e=>{if(my===epoch)handle(e.data);};
    node=new AudioWorkletNode(ctx,'practice-input',{numberOfOutputs:1,outputChannelCount:[1],processorOptions:listenSettings()});
    node.onprocessorerror=()=>fail('Audio processor failed. Restart listening.');
    node.port.onmessage=({data})=>{
      if(my!==epoch)return;
      origin=data.origin;
      if(!testing&&data.channels>0&&data.channels<=cfg.channel){fail('Channel unavailable. Select channel 1.');return;}
      showBeat(data.index);
    };
    const c=new MessageChannel();
    worker.postMessage({cfg:listenSettings(),rate:ctx.sampleRate,port:c.port1},[c.port1]);node.port.postMessage(c.port2,[c.port2]);
    if(testing){
      output=ctx.createGain();output.gain.value=$('soundOn').checked?1:0;output.connect(ctx.destination);
      bus=ctx.createGain();bus.connect(node);
      const monitor=ctx.createGain();monitor.gain.value=.35;
      bus.connect(monitor).connect(output);
      notice('Virtual guitar · no microphone or game input. Only the selected prompt is scored.');
    }else{
      ctx.createMediaStreamSource(stream).connect(node);
      notice((stream.getAudioTracks()[0].label||'Input')+' · '+ctx.sampleRate+' Hz · channel '+(cfg.channel+1)+'. Mute strings to set the noise gate.');
    }
    node.connect(output||ctx.destination);buttons();
    await refreshHud();
    text('timing','Start on any beat.');
  }catch(e){if(my===epoch){await stop();notice('Audio unavailable · '+e.message);}}
}
$('start').onclick=()=>playing?stop():start();
window.addEventListener('pagehide',()=>{if(playing)fetch('/hide',{method:'POST',headers:{'X-Crest':api.token},keepalive:true}).catch(()=>{});});
$('quit').onclick=async()=>{
  if(playing)await stop();
  const r=await fetch('/quit',{method:'POST',headers:{'X-Crest':api.token}});
  if(r.ok){document.body.innerHTML='<main><h2>Controller stopped</h2><p>Run Start.cmd to reopen.</p></main>';clearInterval(statePoll);}
};
setup();
