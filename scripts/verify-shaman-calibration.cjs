// Exercise the real browser capture path with a generated stereo WAV and an isolated test host.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const fs=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');

async function main(){
  const {example,shamanProfile}=await import('../web/shaman-music.mjs');
  const {labeledWav,readTake}=await import('../web/calibration-audio.mjs');
  const base='http://127.0.0.1:49765',rate=48000,dir=fs.mkdtempSync(join(tmpdir(),'crest-shaman-browser-'));
  const file=join(dir,'input.wav'),profile=shamanProfile(),audio=new Float32Array(rate*18);
  for(let i=0;i<5;i++){
    // Third performance deliberately plays Healing Wave during the Earth Shock session.
    const row=profile.combat[i===2?2:0];
    audio.set(example(row,rate),Math.round((2+3*i)*rate));
  }
  const mono=Buffer.from(labeledWav(audio,rate,{})),stereo=Buffer.alloc(44+audio.length*4);
  mono.copy(stereo,0,0,44);stereo.writeUInt32LE(stereo.length-8,4);stereo.writeUInt16LE(2,22);
  stereo.writeUInt32LE(rate*4,28);stereo.writeUInt16LE(4,32);stereo.writeUInt32LE(audio.length*4,40);
  for(let i=0;i<audio.length;i++)stereo.writeInt16LE(mono.readInt16LE(44+i*2),46+i*4);
  fs.writeFileSync(file,stereo);
  const host=spawn('dotnet',[resolve(process.env.CREST_DLL||'out/CrestGuitarController.dll'),'--test-host','--no-browser'],{stdio:['ignore','pipe','pipe']});
  const closed=once(host,'exit');let output='';host.stdout.on('data',b=>output+=b);host.stderr.on('data',b=>output+=b);
  let browser,token;
  try{
    for(let i=0;i<120&&!output.includes('Crest Guitar Controller  |');i++){if(host.exitCode!==null)break;await delay(50);}
    assert.match(output,/Crest Guitar Controller  \|/);
    token=(await (await fetch(base+'/config')).json()).token;
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+file+'%noloop']});
    const page=await browser.newPage();
    const errors=[],padRequests=[];page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/\/shaman\/(arm|[^/]+\/(beat|tap|stop))/.test(r.url()))padRequests.push(r.url());});
    await page.addInitScript(()=>{
      window.captures=0;window.tracks=[];
      const open=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia=async options=>{
        ++window.captures;const stream=await open(options);window.tracks.push(...stream.getTracks());return stream;
      };
    });
    await page.goto(base+'/shaman.html');
    await page.getByRole('link',{name:'Calibrate expressions'}).click();
    await page.waitForFunction(()=>document.getElementById('record').disabled===false);
    assert.equal(await page.locator('#moves button').count(),8);
    assert.equal(await page.evaluate(()=>window.captures),0);
    await page.getByRole('button',{name:/Pan right/}).click();
    await page.getByRole('button',{name:/Earth Shock/}).click();
    assert.equal(await page.evaluate(()=>window.captures),0);
    await page.locator('#record').click();
    try{await page.waitForFunction(()=>document.getElementById('count').textContent==='5 / 5',{},{timeout:30000});}
    catch(e){throw Error(await page.locator('#cue').innerText()+' / '+await page.locator('#level').innerText()+' / '+await page.locator('#takes').innerText(),{cause:e});}
    assert.ok(await page.evaluate(()=>window.tracks.every(t=>t.readyState==='ended')));
    const route=base+'/shaman/calibration/0/major';
    let {takes}=await (await fetch(route)).json();assert.equal(takes.length,5);
    assert.deepEqual(takes.map(t=>t.id),Array(5).fill('shock'));
    assert.deepEqual(takes.map(t=>t.heard),[['shock'],['shock'],['heal'],['shock'],['shock']]);
    const prior=takes[2];
    await page.reload();await page.waitForFunction(()=>document.getElementById('count').textContent==='5 / 5');
    await page.getByRole('button',{name:'Listen',exact:true}).first().click();
    await page.waitForFunction(()=>document.getElementById('player').currentTime>0);
    await page.getByRole('button',{name:'Retake 3',exact:true}).click();
    await page.locator('#stop').click();
    assert.equal((await (await fetch(route)).json()).takes[2].version,prior.version);
    await page.getByRole('button',{name:'Retake 3',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('cue').textContent.includes('Five takes saved'),{},{timeout:14000});
    ({takes}=await (await fetch(route)).json());
    assert.equal(takes.length,5);assert.notEqual(takes[2].version,prior.version);
    assert.deepEqual(takes[2].heard,['shock']);
    await page.locator('#check').click();await page.waitForFunction(()=>document.getElementById('report').textContent.includes('5 of 5 saved'));
    // A stale retake or malformed upload must preserve the newer WAV.
    const bytes=await (await fetch(route+'/shock/3')).arrayBuffer(),headers={Origin:base,'X-Crest':token,'X-Crest-Previous':prior.version,'Content-Type':'audio/wav'};
    assert.equal(readTake(bytes).label.version,takes[2].version);
    assert.equal((await fetch(route+'/shock/3',{method:'POST',headers,body:bytes})).status,409);
    assert.equal((await fetch(route+'/shock/3',{method:'POST',headers,body:new Uint8Array(80)})).status,400);
    assert.equal((await (await fetch(route)).json()).takes[2].version,takes[2].version);
    const soft=example(profile.combat[0],rate).map(v=>v*.014);
    const quietLabel={...takes[2],version:crypto.randomUUID(),heard:[]};
    assert.equal((await fetch(route+'/shock/3',{method:'POST',headers:{...headers,'X-Crest-Previous':takes[2].version},body:labeledWav(soft,rate,quietLabel)})).status,200);
    await page.reload();await page.waitForFunction(()=>!document.getElementById('check').disabled);
    await page.locator('#check').click();await page.locator('#apply').waitFor({state:'visible'});
    assert.match(await page.locator('#report').innerText(),/4 of 5.*5 matched/);
    await page.locator('#apply').click();
    const applied=await page.evaluate(()=>JSON.parse(localStorage.getItem('shaman-v1')).gate);
    assert.ok(applied < -42);
    await page.getByRole('link',{name:'Back to Shaman'}).click();
    await page.waitForFunction(gate=>Number(document.getElementById('gate')?.value)===gate,applied);
    assert.deepEqual(errors,[]);assert.deepEqual(padRequests,[]);
    console.log('Eight moves, click-only capture, five right-channel WAVs, labeled mismatch, resume, playback, cancel, retake, replay and write guards passed.');
  }finally{
    await browser?.close();
    if(host.exitCode===null){
      if(token)await fetch(base+'/quit',{method:'POST',headers:{Origin:base,'X-Crest':token}}).catch(()=>host.kill());else host.kill();
      await closed;
    }
    fs.unlinkSync(file);fs.rmdirSync(dir);
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
