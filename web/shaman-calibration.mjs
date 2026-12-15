import {names,pitch} from './music.mjs';
import {scales} from './theory.mjs';
import {shamanProfile,tabFor} from './shaman-music.mjs';
import {chordBox} from './chord-box.mjs';
import {assessTake} from './calibration-audio.mjs';

const $=id=>document.getElementById(id);
function read(key){try{return JSON.parse(localStorage.getItem(key))??{};}catch{return {};}}
const saved=read('shaman-v1'),prior=read('practice-v3'),prefs=read('shaman-calibration-input');
const key=Number(saved.key??0),mode=saved.mode??'major',profile=shamanProfile(key,mode);
const rows=['combat','travel'].flatMap(layer=>profile[layer].map(row=>({...row,layer})));
const base='/shaman/calibration/'+key+'/'+mode;
const url=(id,slot)=>base+'/'+id+'/'+slot;
const gate=()=>Number(read('shaman-v1').gate??prior.gate??-42);
let selected=rows[0],takes=[],active=null,writing=0,analysis=null,suggestion=null,token='',loaded=false;
let replayWorker=null;
const replayed=new Map();
let preferred=prefs.device??saved.device??read('input-v2').id??'';
const buttons=new Map();
$('channel').value=prefs.channel??saved.channel??prior.channel??1;
$('scale').textContent='ENHANCEMENT SHAMAN · '+names[key]+' '+scales[mode][0].toUpperCase();
const slots=()=>Array.from({length:5},(_,i)=>i+1);
const findTake=(id,slot)=>takes.find(t=>t.id===id&&t.slot===slot);
function missing(){return slots().filter(n=>!findTake(selected.id,n));}
function cue(s){$('cue').textContent=s;}
function stopPlayer(){$('player').pause();$('player').removeAttribute('src');$('player').hidden=true;}
function clearReport(){suggestion=null;$('apply').hidden=true;$('report').textContent='';}
function describe(id,actions){
  if(assessTake(id,actions).hit)return id==='forward'&&actions.length>1?'Recognized · '+actions.length+' movement pulses':'Recognized';
  if(!actions.length)return 'No action recognized';
  return 'Heard '+actions.map(id=>rows.find(r=>r.id===id)?.action??id).join(', ');
}
function showReplay(data){
  if(data.gate!==gate())return;
  for(const r of data.results)replayed.set(r.version,r);
  render();
}
function replaySaved(){
  replayWorker?.terminate();replayed.clear();
  if(!takes.length)return;
  const worker=new Worker('calibration-worker.mjs',{type:'module'});replayWorker=worker;
  function done(){worker.terminate();if(replayWorker===worker)replayWorker=null;}
  worker.onmessage=({data})=>{
    if(data.kind==='replay')showReplay(data);
    else if(data.kind==='error')$('report').textContent=data.message;
    done();
  };
  worker.onerror=()=>{done();$('report').textContent='Could not replay the saved takes. Use the input gate check to retry.';};
  worker.postMessage({urls:takes.map(t=>url(t.id,t.slot)),gate:gate(),replayOnly:true});
}
function controls(){
  const busy=!!active||!!analysis||writing>0;
  for(const b of buttons.values())b.disabled=busy||!loaded;
  $('record').disabled=busy||!loaded||!missing().length;
  $('record').hidden=!!active;$('stop').hidden=!active;
  $('device').disabled=$('channel').disabled=busy;
  $('check').disabled=busy||!takes.length||!loaded;
  for(const b of $('takes').querySelectorAll('button'))b.disabled=busy;
  $('apply').disabled=busy;
}
function render(){
  for(const row of rows){
    const b=buttons.get(row.id);b.setAttribute('aria-pressed',row.id===selected.id);
    b.lastChild.textContent=takes.filter(t=>t.id===row.id).length+'/5';
  }
  const scored=takes.filter(t=>replayed.has(t.version));
  const matched=scored.filter(t=>replayed.get(t.version).hit).length;
  $('total').textContent=takes.length+' / '+rows.length*5+' takes saved'+(scored.length?' · '+matched+'/'+scored.length+' recognized at '+gate()+' dBFS':'');
  $('layer').textContent=selected.layer.toUpperCase();$('action').textContent=selected.action;$('gesture').textContent=selected.gesture;
  $('tab').textContent=selected.notes.map(pitch).join(' · ')+'　|　'+tabFor(selected.notes);
  $('box').replaceChildren(chordBox(selected));
  const absent=missing().length;
  $('count').textContent=(5-absent)+' / 5';
  $('record').textContent=absent===5?'Record five takes':absent?'Record remaining '+absent:'Five takes saved';
  $('takes').replaceChildren();
  for(const slot of slots()){
    const take=findTake(selected.id,slot),li=document.createElement('li'),b=document.createElement('b'),summary=document.createElement('span');
    b.textContent='Take '+slot;summary.className='summary';li.append(b,summary);
    if(take){
      const replay=replayed.get(take.version),atCapture=describe(take.id,take.heard);
      let result='At recording · '+atCapture;
      if(replay){
        const now=describe(take.id,replay.actions);
        result='Replay · '+now+(now===atCapture?'':' (at recording · '+atCapture+')');
      }
      summary.textContent=result+' · '+take.seconds.toFixed(1)+' s';
      const signal=document.createElement('small'),threshold=replay?gate():take.gate;
      const margin=take.peakDb-threshold;
      signal.textContent='Peak '+take.peakDb+' dBFS · '+(margin===0?'at gate':Math.abs(margin)+' dB '+(margin<0?'below':'above')+' gate')
        +(Number.isFinite(take.noiseDb)?' · '+(take.peakDb-take.noiseDb)+' dB over background':'')+(take.clipped?' · clipped':'');
      summary.append(signal);
      const pitches=replay?.pitches??take.pitches;
      if(pitches){
        const trace=document.createElement('small'),matched=assessTake(take.id,replay?.actions??take.heard).hit;
        const expected=selected.notes.map(pitch).join(selected.pattern==='arp'?' → ':' + ')
          +(['repeat','double'].includes(selected.pattern)?' twice':'');
        trace.textContent=(pitches.length?'Heard '+pitches.join(' → '):'No pitch identified')+(matched?'':' · expected '+expected);
        summary.append(trace);
      }
      const play=document.createElement('button'),retry=document.createElement('button');
      play.textContent='Listen';retry.textContent='Retake';retry.setAttribute('aria-label','Retake '+slot);
      play.onclick=async()=>{const player=$('player');player.src=url(selected.id,slot)+'?v='+take.version;player.hidden=false;try{await player.play();}catch(e){cue(e.message);}};
      retry.onclick=()=>start([slot]);li.append(play,retry);
    }else summary.textContent='Empty';
    $('takes').append(li);
  }
  controls();
}
for(const group of ['combat','travel']){
  const h=document.createElement('h4');h.textContent=group==='combat'?'Combat':'Travel';$('moves').append(h);
  for(const row of rows.filter(r=>r.layer===group)){
    const b=document.createElement('button');b.append(row.action,document.createElement('small'));buttons.set(row.id,b);
    b.onclick=()=>{stopPlayer();selected=row;cue('Mic off');render();};$('moves').append(b);
  }
}
async function refresh(){
  const res=await fetch(base);
  if(!res.ok)throw Error('Could not load calibration storage. Reopen the updated Crest host.');
  const data=await res.json();takes=data.takes;$('storage').textContent='WAV folder · '+data.folder;loaded=true;render();replaySaved();
}
async function devices(){
  const inputs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default'&&d.deviceId!=='communications');
  const el=$('device');el.replaceChildren(new Option('Auto · prefer FLOW 8 Line 5/6',''));
  for(const [i,d] of inputs.entries())el.add(new Option(d.label||'Input '+(i+1),d.deviceId));
  if(inputs.some(d=>d.deviceId===preferred))el.value=preferred;
  return inputs;
}
function saveSource(){
  preferred=$('device').value;
  localStorage.setItem('shaman-calibration-input',JSON.stringify({device:preferred,channel:+$('channel').value}));
  clearReport();controls();
}
$('device').onchange=$('channel').onchange=saveSource;
function release(run){
  run.worker?.terminate();run.node?.disconnect();run.source?.disconnect();
  for(const track of run.stream?.getTracks()??[]){track.onended=null;track.stop();}
  if(run.audio&&run.audio.state!=='closed')run.audio.close().catch(()=>{});
  if(active===run)active=null;
  $('fill').style.width='0';$('level').textContent='';controls();
}
function stop(reason){if(active)release(active);cue(reason);}
$('stop').onclick=()=>stop('Stopped · completed takes are kept');

async function saveTake(run,{label,wav}){
  ++writing;controls();
  try{
    const response=await fetch(url(label.id,label.slot),{method:'POST',headers:{'Content-Type':'audio/wav','X-Crest':token,
      'X-Crest-Previous':run.versions.get(label.slot)??''},body:wav});
    if(response.status===409)throw Error('This take changed in another window. The existing recording was kept. Refresh to review it.');
    if(!response.ok)throw Error('Could not save take '+label.slot+' to disk. Check the folder and record that take again.');
    const stored=await response.json();
    if(stored.gate===gate())replayed.set(stored.version,{actions:stored.heard,pitches:stored.pitches,...assessTake(stored.id,stored.heard)});
    takes=takes.filter(t=>t.id!==stored.id||t.slot!==stored.slot);takes.push(stored);render();
    if(run.finished&&!run.failed&&writing===1){
      cue(missing().length?'Take saved · mic off':'Five takes saved · choose any expression');
    }
  }catch(e){
    run.failed=true;if(active===run)release(run);
    cue(e.message);try{await refresh();}catch{loaded=false;}
  }finally{--writing;controls();}
}
function meter(data){
  const message={settling:'Mute strings · measuring room level',waiting:'Play take '+data.slot+' now',
    playing:'Recording take '+data.slot,silence:'Hold quiet · '+data.remaining.toFixed(1)+' s'};
  if($('cue').textContent!==message[data.phase])cue(message[data.phase]);
  $('fill').style.width=Math.max(0,Math.min(100,(data.db+75)*100/75))+'%';
  $('level').textContent=(data.db>=-1?'Clipping · ':'')+data.db+' dBFS · '+(active?.label??'');
}
async function start(targets){
  if(active||writing||analysis||!targets.length)return;
  const row=selected,channel=+$('channel').value,chosen=$('device').value;
  const run={versions:new Map(targets.map(slot=>[slot,findTake(row.id,slot)?.version]))};
  active=run;stopPlayer();clearReport();controls();cue('Opening guitar input…');
  const capture=id=>navigator.mediaDevices.getUserMedia({audio:{channelCount:{ideal:2},echoCancellation:false,autoGainControl:false,
    noiseSuppression:false,...(id?{deviceId:{exact:id}}:{})}});
  async function open(id){
    const stream=await capture(id);
    if(active!==run){stream.getTracks().forEach(t=>t.stop());return false;}
    run.stream=stream;return true;
  }
  try{
    run.audio=new AudioContext({latencyHint:'interactive'});await run.audio.resume();if(active!==run)return;
    try{if(!await open(chosen))return;}
    catch(e){
      if(e.name==='OverconstrainedError'&&chosen)throw Error('The selected input is unavailable. Choose the connected guitar input and record again.');
      throw e;
    }
    const inputs=await devices();if(active!==run)return;
    const id=chosen||inputs.find(d=>d.deviceId===preferred)?.deviceId||inputs.find(d=>/FLOW/i.test(d.label)&&/5\s*[/\-]\s*6/.test(d.label))?.deviceId;
    if(id&&run.stream.getAudioTracks()[0].getSettings().deviceId!==id){
      run.stream.getTracks().forEach(t=>t.stop());if(!await open(id))return;
    }
    const track=run.stream.getAudioTracks()[0],actual=track.getSettings();
    if(actual.channelCount&&channel>=actual.channelCount)throw Error('This source is mono. Choose Left / mono or select FLOW 8 Line 5/6.');
    run.label=track.label+' · '+(channel?'right':'left');
    const settings={key,mode,layer:row.layer,id:row.id,action:row.action,pattern:row.pattern,notes:row.notes,gesture:row.gesture,
      device:track.label,channel,gate:gate()};
    track.onended=()=>{if(active===run)stop('Guitar input disconnected · completed takes are kept');};
    await run.audio.audioWorklet.addModule('input.mjs');if(active!==run)return;
    const pair=new MessageChannel();
    run.worker=new Worker('calibration-worker.mjs',{type:'module'});
    run.worker.onmessage=({data})=>{
      if(active!==run)return;
      if(data.kind==='meter')meter(data);
      if(data.kind==='error')stop(data.message);
      if(data.kind==='take'){
        if(data.label.slot===targets.at(-1)){run.finished=true;release(run);cue('Saving take…');}
        void saveTake(run,data);
      }
    };
    run.worker.onerror=()=>{if(active===run)stop('Recording stopped. Check the input and try again.');};
    run.node=new AudioWorkletNode(run.audio,'practice-input',{numberOfOutputs:1,outputChannelCount:[1],processorOptions:{channel,click:false,bpm:90,beats:4,volume:0}});
    run.node.onprocessorerror=()=>{if(active===run)stop('Audio capture stopped. Record again when ready.');};
    run.worker.postMessage({rate:run.audio.sampleRate,settings,slots:targets,port:pair.port1},[pair.port1]);
    run.node.port.postMessage(pair.port2,[pair.port2]);
    run.source=run.audio.createMediaStreamSource(run.stream);run.source.connect(run.node);run.node.connect(run.audio.destination);
    cue('Mute strings · measuring room level');
  }catch(e){if(active===run)stop(e.message);}
}
$('record').onclick=()=>start(missing());
$('check').onclick=()=>{
  if(active||writing||analysis||!takes.length)return;
  stopPlayer();clearReport();const baseline=gate(),worker=new Worker('calibration-worker.mjs',{type:'module'});analysis=worker;controls();
  function finish(){worker.terminate();analysis=null;controls();}
  worker.onmessage=({data})=>{
    if(data.kind==='replay')showReplay(data);
    if(data.kind==='checking')$('report').textContent='Replaying saved takes · gate '+data.index+' of '+data.count;
    if(data.kind==='error'){$('report').textContent=data.message;finish();}
    if(data.kind==='comparison'){
      const current=data.before+' of '+data.total+' saved takes matched at '+baseline+' dBFS.';
      if(data.gate!==baseline){
        suggestion=data.gate;$('apply').textContent='Use '+data.gate+' dBFS in Shaman';$('apply').hidden=false;
        $('report').textContent=current+' At '+data.gate+' dBFS, '+data.after+' matched with all previous matches preserved.';
      }else $('report').textContent=current+(data.before===data.total?' This gate recognized every saved take.':' The other tested gates gave no improvement without a trade-off.');
      finish();
    }
  };
  worker.onerror=()=>{$('report').textContent='Could not finish the replay. Try checking the takes again.';finish();};
  $('report').textContent='Reading saved WAVs…';worker.postMessage({gate:baseline,urls:takes.map(t=>url(t.id,t.slot))});
};
$('apply').onclick=()=>{
  if(suggestion==null)return;
  localStorage.setItem('shaman-v1',JSON.stringify({...read('shaman-v1'),gate:suggestion}));
  $('report').textContent='Saved '+suggestion+' dBFS for the next Shaman listening session.';suggestion=null;$('apply').hidden=true;replaySaved();
};
window.addEventListener('pagehide',()=>{if(active)release(active);analysis?.terminate();replayWorker?.terminate();});
render();
try{({token}=await fetch('/config').then(r=>r.json()));await refresh();}catch(e){cue(e.message);}
devices().catch(()=>{});
