import {names,pitch} from './music.mjs';
import {scales} from './theory.mjs';
import {ShamanReader,example,shamanProfile,tabFor} from './shaman-music.mjs';
import {chordBox} from './chord-box.mjs';
const $=id=>document.getElementById(id);
if(location.port==='49767')document.querySelector('header a').href='http://127.0.0.1:49764/';
const read=k=>{try{return JSON.parse(localStorage.getItem(k))??{};}catch{return {};}};
const saved=read('shaman-v1'),prior=read('practice-v3');
for(const [i,name] of names.entries())$('key').add(new Option(name,i));
for(const [id,[name]] of Object.entries(scales))$('mode').add(new Option(name,id));
$('key').value=saved.key??0;$('mode').value=saved.mode??'major';
$('channel').value=saved.channel??prior.channel??1;$('gate').value=saved.gate??prior.gate??-42;
$('bpm').value=saved.bpm??90;$('click').checked=saved.click??false;
let layer=saved.layer==='travel'?'travel':'combat',selected=layer==='combat'?'shock':'auto';
let profile,ctx,input,node,worker,source,mini,session='',serial=0,busy=false,opening=false,epoch=0,beatAt=0,layerRevision=0;
let deviceId=saved.device??read('input-v2').id??'';
const settings=()=>({layer,key:+$('key').value,mode:$('mode').value,gate:+$('gate').value,bpm:+$('bpm').value,
  click:$('click').checked,beats:4,volume:.06,channel:+$('channel').value});
function save(){localStorage.setItem('shaman-v1',JSON.stringify({...settings(),device:deviceId}));}
const {token}=await fetch('/config').then(r=>r.json());
async function post(path,keepalive=false){
  const response=await fetch('/shaman/'+path,{method:'POST',headers:{'X-Crest':token},keepalive});
  if(!response.ok)throw Error('Crest host changed. Refresh the Shaman page.');
  return response.json();
}
const state=await fetch('/shaman/state').then(r=>r.json());
$('connection').textContent=state.installed?'VIIPER installed · ready for rehearsal':'Install VIIPER with scripts/setup-viiper.ps1 to enable the pad.';
const rows=()=>profile[layer];
function history(text){
  const li=document.createElement('li');li.textContent=text;$('history').prepend(li);
  if($('history').children.length>30)$('history').lastChild.remove();
}
function miniUpdate(){
  if(!mini||mini.closed)return;
  const d=mini.document;
  for(const id of ['heard','feedback','beat','activeLayer']){
    const target=d.getElementById(id);
    if(target.textContent!==$(id).textContent)target.textContent=$(id).textContent;
  }
}
function syncMiniGuide(){
  if(!mini||mini.closed)return;
  const d=mini.document;
  for(const id of ['currentGuide','currentBox'])d.getElementById(id).replaceWith(d.importNode($(id),true));
  for(const b of d.querySelectorAll('.gesture'))b.setAttribute('aria-pressed',b.dataset.id===selected);
  miniUpdate();
}
function miniCards(){
  if(mini&&!mini.closed)mini.document.querySelector('.gesture-grid').replaceChildren(...Array.from($('gestures').children,b=>mini.document.importNode(b,true)));
}
function guide(nextPick=-1){
  const row=rows().find(r=>r.id===selected)??rows()[0];selected=row.id;
  $('currentGuide').replaceChildren();
  const title=document.createElement('strong');title.textContent=row.action+' · '+row.gesture;
  const fingering=document.createElement('div');fingering.textContent=row.notes.map(pitch).join(' – ')+'　|　'+tabFor(row.notes);
  $('currentGuide').append(title,fingering);
  $('currentBox').replaceChildren(chordBox(row,nextPick));
  for(const b of $('gestures').children)b.setAttribute('aria-pressed',b.dataset.id===selected);
  syncMiniGuide();
}
function render(){
  profile=shamanProfile(+$('key').value,$('mode').value);
  $('activeLayer').textContent=layer.toUpperCase()+' · '+names[+$('key').value]+' '+scales[$('mode').value][0];
  for(const id of ['travel','combat'])$(id).setAttribute('aria-pressed',id===layer);
  $('gestures').replaceChildren();
  for(const row of rows()){
    const b=document.createElement('button'),label=document.createElement('b'),pad=document.createElement('span'),desc=document.createElement('small');
    b.className='gesture';b.dataset.id=row.id;label.textContent=row.action;pad.textContent=row.pad;desc.textContent=row.gesture;
    b.append(label,desc,chordBox(row),pad);b.onclick=()=>{selected=row.id;guide();};$('gestures').append(b);
  }
  miniCards();guide();buttons();
}
function buttons(){
  for(const id of ['key','mode','channel','device','gate','bpm','click','example'])$(id).disabled=!!ctx||opening;
  for(const id of ['travel','combat'])$(id).disabled=opening;
  $('listen').disabled=opening;$('listen').textContent=ctx?'Stop listening':'Start listening';
  $('arm').disabled=!ctx||opening||busy||!state.installed;
  $('arm').textContent=session?'Disable VIIPER':'Enable VIIPER';
  $('padState').textContent=session?'Gamepad enabled':ctx?'Listening · rehearsal':'Rehearsal';
}
function layerChange(next){
  if(next===layer)return;
  layer=next;selected=layer==='combat'?'shock':'auto';
  worker?.postMessage({layer,revision:++layerRevision});save();
  $('heard').textContent=layer==='combat'?'Combat':'Travel';$('feedback').textContent='Layer selected';render();
}
for(const id of ['travel','combat'])$(id).onclick=()=>layerChange(id);
for(const id of ['key','mode','channel','gate','bpm','click'])$(id).onchange=()=>{
  $('gate').value=Math.max(-72,Math.min(-20,Number($('gate').value)||-42));
  $('bpm').value=Math.max(40,Math.min(200,Number($('bpm').value)||90));save();render();
};
$('device').onchange=()=>{deviceId=$('device').value;save();};
async function devices(){
  const inputs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default');
  const flow=inputs.find(d=>/FLOW/i.test(d.label)&&/5\s*[/\-]\s*6/.test(d.label));
  $('device').replaceChildren(new Option('System default',''));
  for(const [i,d] of inputs.entries())$('device').add(new Option(d.label||'Input '+(i+1),d.deviceId));
  if(inputs.some(d=>d.deviceId===deviceId))$('device').value=deviceId;
  else if(flow)$('device').value=flow.deviceId;
}
function forget(key,message){
  if(session!==key)return;
  session='';$('connection').textContent=message;buttons();miniUpdate();
}
async function heartbeat(){
  if(!session||performance.now()<beatAt)return;
  beatAt=performance.now()+1100;const key=session;
  try{const r=await post(key+'/beat');if(!r.ok)forget(key,r.message);}
  catch(e){forget(key,e.message);}
}
async function event(e,physical=false){
  if(e.kind==='level'){
    if(physical){$('level').textContent=e.db>=-1?'Clipping · lower input':e.db+' dB peak';$('fill').style.width=Math.max(0,Math.min(100,(e.db+70)*100/70))+'%';heartbeat();}
    return;
  }
  if(e.kind==='heard'){$('heard').textContent=e.text;$('feedback').textContent='Listening for a complete gesture';history(e.text);}
  if(e.kind==='expired'){
    guide();$('feedback').textContent='Heard '+e.notes.map(pitch).join(' → ')+(e.next==null?'':' · waiting for '+pitch(e.next)+' when the phrase ended');
  }
  if(e.kind==='progress'){
    selected=e.id;guide(e.next==='repeat'?-1:e.count);$('feedback').textContent=e.next==='repeat'?'Once more for '+rows().find(r=>r.id===e.id).action:
      e.count+'/3 · next '+e.next+(e.interval?(' · '+Math.round(e.interval*1000)+' ms between picks'):'');
  }
  if(e.kind==='action'){
    const row=rows().find(r=>r.id===e.id);if(!row)return;
    selected=e.id;guide();$('feedback').textContent=row.action+' · '+row.pad;history(row.action+' · '+row.pad);
    if(physical&&session&&ctx&&ctx.currentTime-e.now<.3&&!busy){
      const key=session;busy=true;buttons();
      try{const result=await post(key+'/tap/'+(++serial)+'/'+e.id);if(key===session)$('connection').textContent=result.message;}
      catch(err){forget(key,err.message);}finally{busy=false;buttons();}
    }
  }
  miniUpdate();
}
$('example').onclick=()=>{
  if(ctx||opening||session)return;
  const row=rows().find(r=>r.id===selected),rate=48000;
  const reader=new ShamanReader(settings(),rate,e=>event(e));
  const pcm=example(row,rate,30/settings().bpm);
  for(let i=0;i<pcm.length;i+=256)reader.block(pcm.subarray(i,i+256),i/rate);
};
async function stop(reason){
  ++epoch;const key=session;session='';opening=false;
  if(key)post(key+'/stop',true).catch(()=>{});
  worker?.terminate();worker=null;node?.disconnect();node=null;source?.disconnect();source=null;
  for(const track of input?.getTracks()??[]){track.onended=null;track.stop();}input=null;
  const audio=ctx;ctx=null;if(audio)await audio.close().catch(()=>{});
  $('beat').textContent='Click off';$('level').textContent='Waiting for input';$('fill').style.width='0%';
  $('connection').textContent=reason;$('heard').textContent='Ready to play';$('feedback').textContent='Rehearsal';buttons();miniUpdate();
}
async function start(){
  opening=true;buttons();const current=++epoch;
  try{
    const cfg=settings(),audio=new AudioContext({latencyHint:'interactive'});ctx=audio;await audio.resume();
    const capture=id=>navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:{ideal:2},...(id?{deviceId:{exact:id}}:{})}});
    const chosen=$('device').value;
    let stream=await capture(chosen);if(current!==epoch){stream.getTracks().forEach(t=>t.stop());return;}input=stream;
    await devices();const resolved=$('device').value;
    if(!chosen&&resolved&&resolved!==stream.getAudioTracks()[0].getSettings().deviceId){
      stream.getTracks().forEach(t=>t.stop());stream=await capture(resolved);
      if(current!==epoch){stream.getTracks().forEach(t=>t.stop());return;}input=stream;
    }
    const track=stream.getAudioTracks()[0],actual=track.getSettings();
    if(actual.channelCount&&cfg.channel>=actual.channelCount)throw Error('This input exposes one channel. Select left / mono or choose FLOW 8 Line 5/6.');
    track.onended=()=>stop('Recording source disconnected');
    await audio.audioWorklet.addModule('input.mjs');if(current!==epoch)return;
    node=new AudioWorkletNode(audio,'practice-input',{numberOfOutputs:1,outputChannelCount:[1],processorOptions:cfg});
    worker=new Worker('shaman-worker.mjs',{type:'module'});const pair=new MessageChannel();
    worker.onmessage=({data})=>{if(current===epoch&&data.revision===layerRevision)event(data,true);};
    worker.onerror=()=>stop('Recognizer stopped. Restart listening.');
    node.onprocessorerror=()=>stop('Audio input stopped. Restart listening.');
    worker.postMessage({settings:cfg,rate:audio.sampleRate,revision:layerRevision,port:pair.port1},[pair.port1]);
    node.port.postMessage(pair.port2,[pair.port2]);node.port.onmessage=({data})=>{
      if(current!==epoch)return;
      $('beat').textContent=(cfg.click?'Click':'Beat')+' '+(data.index%4+1)+' / 4 · '+cfg.bpm+' BPM';
      miniUpdate();
    };
    source=audio.createMediaStreamSource(stream);source.connect(node);node.connect(audio.destination);
    $('connection').textContent='Listening to '+track.label+' · '+(cfg.channel?'right':'left')+' channel';
    opening=false;buttons();
  }catch(e){if(current===epoch)await stop(e.message);}
}
$('listen').onclick=()=>ctx?stop('Listening stopped'):start();
$('arm').onclick=async()=>{
  if(!ctx||opening||busy)return;
  busy=true;buttons();const current=epoch;
  try{
    if(session){const key=session;session='';await post(key+'/stop');$('connection').textContent='Rehearsal';}
    else{
      const r=await post('arm');
      if(current!==epoch){if(r.ok)await post(r.session+'/stop');return;}
      if(r.ok){session=r.session;serial=0;beatAt=0;}$('connection').textContent=r.message;
    }
  }catch(e){$('connection').textContent=e.message;}finally{busy=false;buttons();}
};
$('mini').onclick=async()=>{
  if(mini&&!mini.closed){mini.close();return;}
  try{
    mini=await window.documentPictureInPicture.requestWindow({width:460,height:480});
    for(const link of document.querySelectorAll('link[rel=stylesheet]'))mini.document.head.append(link.cloneNode());
    const d=mini.document;d.body.className='mini';
    const legend=d.createElement('div');legend.className='gesture-grid';
    legend.onclick=e=>{const b=e.target.closest('button[data-id]');if(b){selected=b.dataset.id;guide();}};
    d.body.replaceChildren(d.importNode($('live'),true),d.importNode(document.querySelector('.diagram-key'),true),legend);
    miniCards();syncMiniGuide();
  }catch{$('connection').textContent='The floating view requires desktop Edge or Chrome. You can also keep this page beside the game.';}
};
window.addEventListener('pagehide',()=>stop('Page closed'));
render();devices().catch(()=>{});
