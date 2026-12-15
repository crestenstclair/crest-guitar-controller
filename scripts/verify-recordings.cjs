// Optional integration test. Fetches individual guitar samples, never uses a physical mic.
const {chromium}=require('playwright-core');
const {spawn}=require('node:child_process');
const {resolve,join}=require('node:path');
const {tmpdir}=require('node:os');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const root=resolve(__dirname,'..'),base='http://127.0.0.1:49765';
const cache=process.argv[2]?resolve(process.argv[2]):fs.mkdtempSync(join(tmpdir(),'crest-audio-'));
const sr=48000;
const vocabulary={
  acoustic:'A2 A3 A4 As2 As3 As4 B2 B3 B4 C3 C4 Cs3 Cs4 D2 D3 D4 Ds2 Ds3 E2 E3 E4 F2 F3 F4 Fs2 Fs3 Fs4 G2 G3 G4 Gs2 Gs3 Gs4',
  electric:'A2 A3 A4 C3 C4 Ds3 Ds4 E2 Fs2 Fs3 Fs4'
};
async function prepare(){
  fs.mkdirSync(cache,{recursive:true});
  const {Listener}=await import('../web/engine.mjs');
  const {defaults}=await import('../web/music.mjs');
  const {drawEndTurn}=await import('../web/exercises.mjs');
  const sounds={};
  function hear(pcm,mode='mixed',context={}){
    const events=[],ear=new Listener({...defaults,mode,...context},sr,e=>events.push(e));
    for(let i=0;i<pcm.length;i+=256)ear.push(pcm.subarray(i,i+256),i/sr);
    return events;
  }
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage();
    for(const [instrument,notes] of Object.entries(vocabulary))for(const n of notes.split(' ')){
      const file=join(cache,instrument+'-'+n+'.ogg');
      if(!fs.existsSync(file)){
        const r=await fetch('https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/master/samples/guitar-'+instrument+'/'+n+'.ogg');
        assert.ok(r.ok,'Missing sample '+file);
        fs.writeFileSync(file,Buffer.from(await r.arrayBuffer()));
      }
      const b64=await page.evaluate(async str=>{
        const ctx=new OfflineAudioContext(1,48000,48000);
        const buf=await ctx.decodeAudioData(Uint8Array.from(atob(str),c=>c.charCodeAt(0)).buffer);
        const bytes=new Uint8Array(buf.getChannelData(0).slice(0,48000).buffer);
        let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));
        return btoa(out);
      },fs.readFileSync(file).toString('base64'));
      const data=Buffer.from(b64,'base64');
      let pcm=new Float32Array(data.buffer,data.byteOffset,data.length/4);
      const peak=pcm.reduce((a,b)=>Math.max(a,Math.abs(b)),0);
      pcm=pcm.map(x=>x*.38/peak);
      pcm=pcm.slice(Math.max(0,pcm.findIndex(x=>Math.abs(x)>.035)-60));
      sounds[n]??=pcm;
      const note=n.replace('Gs','A♭').replace('Ds','E♭').replace('As','B♭').replace('s','♯');
      assert.deepEqual(hear(pcm).filter(e=>e.type==='heard').map(e=>e.name),[note],file);
    }
  }finally{await browser.close()}
  function build(notes,step,duration){
    const list=notes.split(' '),pcm=new Float32Array(sr*(list.length*step+1));
    for(const [i,n] of list.entries()){
      const raw=sounds[n];assert.ok(raw,n);
      for(let j=0;j<Math.min(duration*sr,raw.length);j++)pcm[Math.round(i*step*sr)+j]+=raw[j]*.5;
    }
    return pcm;
  }
  function highEPair(gap,gain){
    const note=sounds.E4, offset=Math.round(gap*sr);
    const pcm=new Float32Array(note.length+offset);
    for(let i=0;i<note.length;i++){
      const damping=i<offset?1:.25+.75*Math.exp(-(i-offset)/(.002*sr));
      pcm[i]+=note[i]*damping;
      pcm[i+offset]+=gain*note[i];
    }
    return pcm;
  }
  for(const context of [{targeting:true},{menu:['Take gold']}]){
    const confirmations=pcm=>hear(pcm,'mixed',context).filter(e=>e.type==='result'&&e.id==='confirm').length;
    assert.equal(confirmations(sounds.E4),0,'single ringing E4');
    for(const gap of [.065,.085,.1,.125,.16,.22,.35])for(const gain of [.5,.8,1.15]){
      assert.equal(confirmations(highEPair(gap,gain)),1,'two E4 picks: '+gap+' s at '+gain);
    }
  }
  console.log('Recorded high E pairs confirmed once at 65–350 ms in menus and targeting.');
  const chords=['C3 E3 G3 C4 E4','D3 A3 D4 F4','E2 B2 E3 G3 B3 E4','F2 C3 F3 A3 C4 F4','G2 B2 D3 G3 B3 G4','A2 E3 A3 C4 E4'];
  for(const [i,notes] of chords.entries())
    assert.deepEqual(hear(build(notes,.006,.6),'chords').filter(e=>e.type==='result').map(e=>e.id),['card'+(i+1)]);
  console.log('44 sampled notes and six assembled chord shapes recognized.');
  function wav(name,phrases){
  const parts=[Buffer.alloc(7*sr)];
  for(const notes of phrases){
    const tone=typeof notes!=='string'?notes:name==='spire'&&notes==='E4 E4'?highEPair(.085,.8):build(notes,.333,.26);
    parts.push(Buffer.from(Int16Array.from(tone,x=>x*30000).buffer),Buffer.alloc(sr/2));
  }
  const data=Buffer.concat(parts),hdr=Buffer.alloc(44);
  hdr.write('RIFF');hdr.writeUInt32LE(36+data.length,4);hdr.write('WAVEfmt ',8);hdr.writeUInt32LE(16,16);
  hdr.writeUInt16LE(1,20);hdr.writeUInt16LE(1,22);hdr.writeUInt32LE(sr,24);hdr.writeUInt32LE(sr*2,28);
  hdr.writeUInt16LE(2,32);hdr.writeUInt16LE(16,34);hdr.write('data',36);hdr.writeUInt32LE(data.length,40);
  const file=join(cache,name+'.wav');fs.writeFileSync(file,Buffer.concat([hdr,data]));return file;
  }
  const fixtures={};
  const {ShamanReader}=await import('../web/shaman-music.mjs');
  for(const [notes,chord,arp] of [['B3 D4 G4','shock','target'],['F3 A3 C4','heal','shield']]){
    for(const [gap,expected] of [[.012,[chord]],[.065,[]],[.095,[]],[.26,[arp]],[.35,[arp]]]){
      const hits=[],pcm=build(notes,gap,.70),reader=new ShamanReader({layer:'combat'},sr,event=>{
        if(event.kind==='action')hits.push(event.id);
      });
      for(let i=0;i<pcm.length;i+=256)reader.block(pcm.subarray(i,i+256),i/sr);
      assert.deepEqual(hits,expected,notes+' with '+gap+' s between attacks');
    }
  }
  fixtures.shaman=wav('shaman',[build('B3 D4 G4',.012,.5),build('B3 D4 G4',.35,.7),build('F3 A3 C4',.012,.5),build('F3 A3 C4',.35,.7)]);
  for(const game of ['train','spire']){
    const choices=game==='spire'?[0,.96,0]:[0,.3,.32];
    const deal=drawEndTurn(null,null,()=>choices.shift());
    let steps=deal.exercise.steps;
    if(game==='train'){
      assert.deepEqual(steps,[40,53,55,56,58,60,61,63,65]);
      // Reproduce the FLOW 8 report: the assignment starts on F3 and the
      // player picks the same scale an octave lower after the open E cue.
      steps=[40,...steps.slice(1).map(n=>n-12)];
    }
    const end=steps.map(n=>['C','Cs','D','Ds','E','F','Fs','G','Gs','A','As','B'][n%12]+(Math.floor(n/12)-1)).join(' ');
    // Keep the preceding guitar sample ringing into each attack. Play G♯
    // instead of G, correct just that note, then finish on the octave.
    const phrases=game==='spire'?['F4','E4 E4',build('E2 A2 B2 Cs3',.23,.20),build('E2 A2 B2 Cs3 D3 E3 Fs3 Gs3 G3 A3',.195,.255)]:
      ['G2 Gs2','G2 F2','G2 B2 D3','G2 As2 D3',end,'B2 C3 D3','E2','G3'];
    if(game==='spire')assert.equal(deal.exercise.caption,'A Mixolydian ↑');
    fixtures[game]={file:wav(game,phrases),deal};
  }
  return fixtures;
}
async function play(game,{file,deal}){
  const b=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+file+'%noloop']});
  try{
    const page=await b.newPage();page.setDefaultTimeout(5000);
    await page.addInitScript(({game,deal})=>localStorage.setItem('end-turn-deals-v1',JSON.stringify({[game]:deal})),{game,deal});
    const errors=[],sent=[],retries=[];
    let awayUntil=0,resetGuide=false,resumed=false;
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{
      if(r.url()===base+'/overlay'){
        const h=r.postDataJSON();
        if(h.guide?.retry)retries.push(h);
        if(game==='spire'&&!awayUntil&&h.phrases.end?.startsWith('2/8'))awayUntil=Date.now()+850;
        if(awayUntil&&h.feedback.startsWith('Game input paused')&&h.guide?.next===-1)resetGuide=true;
        if(resetGuide&&h.feedback.startsWith('Game input resumed'))resumed=true;
      }
    });
    page.on('response',async r=>{
      if(r.url().includes('/tap/'))sent.push([r.url().split('/')[5],(await r.json()).message]);
    });
    if(game==='spire'){
      await page.route('**/state',async route=>{
        const r=await route.fetch(),state=await r.json(),confirmed=sent.some(([act])=>act==='confirm');
        if(awayUntil>Date.now())state.focused=false;
        const common={version:1+sent.length,screen:confirmed?'Combat Room':'Map Screen',ready:true,active:confirmed,phase:'Player',slot:0,
          turn:1,floor:1,ember:3,points:[],cards:[],rendered:true,menuSlot:!confirmed&&sent.length?1:0};
        state.spireBattle=confirmed?{...common,options:[{title:'End turn',action:'end'}],cards:[{id:'test-card',name:'Strike',cost:1,reason:''}]}:
          {...common,options:[{title:'Monster',action:'choice'}]};
        await route.fulfill({json:state});
      });
    }
    await page.goto(base);
    await page.locator('#games [data-id='+game+']').click();
    if(game==='train'){
      assert.equal(await page.locator('[data-id=pointer]').count(),0);
      await page.locator('#pointerEnabled').check();

    await page.locator('[data-id=right] select').selectOption('D');
    await page.locator('#layout').selectOption('fixed');await page.locator('#count').fill('6');await page.locator('#count').blur();
    await page.reload();await page.waitForSelector('.phrase');
    assert.equal(await page.locator('[data-id=pointer]').count(),1);
    assert.equal(await page.locator('[data-id=right] select').inputValue(),'D');
    assert.equal(await page.locator('#count').inputValue(),'6');
    }else{assert.equal(await page.locator('#exercisePicker option').count(),19);}
    await page.locator('#start').click();await page.locator('#calibrate').click();
    await page.waitForFunction(()=>document.querySelector('#notice').innerText.includes('Gate set'));
    await page.locator('#arm').click();
    const total=game==='spire'?3:8;
    for(let i=0;i<65&&sent.length<total;i++)await page.waitForTimeout(500);
    assert.equal(sent.length,total,JSON.stringify(sent));
    if(game==='spire'){
      assert.ok(resetGuide&&resumed,'Focus change must reset the guide with visible pause and resume feedback');
      assert.match(await page.locator('#trace').innerText(),/Heard .*game input paused/);
      assert.ok(retries.some(h=>h.guide.next===6&&h.feedback.includes('Expected G3')&&h.phrases.end.startsWith('Retry · 7/8')),'Expected a seventh-note retry in the game overlay');
    }
    await page.locator('#start').click();
    assert.deepEqual(sent.map(s=>s[0]),game==='spire'?['card1','confirm','end']:['right','left','confirm','cancel','end','pointer','cell0','click']);
    assert.deepEqual(sent.map(s=>s[1].split(' · ').at(-1)),game==='spire'?['1','Enter','E']:['D','Left','Enter','Esc',game==='train'?'F':'E','pointer','cell0','click']);
    assert.deepEqual(errors,[]);await page.waitForTimeout(150);
    assert.equal((await(await fetch(base+'/state')).json()).armed,'');
    console.log(game,'passed recorded audio → browser → isolated host',sent.map(x=>x[0]));
  }finally{await b.close()}
}
(async()=>{
  const file=await prepare();
  const host=spawn('dotnet',[process.env.CREST_DLL||join(root,'out','CrestGuitarController.dll'),'--test-host'],{stdio:['ignore','pipe','inherit']});
  try{
    await new Promise((done,fail)=>{host.stdout.on('data',d=>{if(String(d).includes(base))done()});host.on('exit',()=>fail(Error('Host exited')))});
    const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+file.shaman+'%noloop']});
    try{
      const page=await browser.newPage(),sent=[],errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',async r=>{if(r.url().includes('/tap/'))sent.push([r.url().split('/').at(-1),(await r.json()).ok]);});
      await page.goto(base+'/shaman.html');await page.locator('#combat').click();
      await page.locator('#example').click();assert.match(await page.locator('#feedback').textContent(),/Earth Shock/);
      assert.deepEqual(sent,[]);
      await page.locator('#channel').selectOption('0');await page.locator('#listen').click();
      await page.locator('#arm').click();await page.waitForFunction(()=>document.querySelector('#history').textContent.includes('Lightning Shield'),{},{timeout:25000});
      await page.waitForTimeout(250);await page.locator('#listen').click();
      assert.deepEqual(sent,[['shock',true],['target',true],['heal',true],['shield',true]]);
      assert.deepEqual(errors,[]);console.log('Shaman recorded guitar → Chrome audio worklet → fee[dB]ack → mock VIIPER passed.');
    }finally{await browser.close();}
    for(const g of ['spire','train'])await play(g,file[g]);
  }finally{host.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
