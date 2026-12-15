// Browser smoke test for the selectable exercises. No microphone, game or live output.
const {chromium}=require('playwright-core');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const base='http://127.0.0.1:49765';
const host=spawn('dotnet',[join(__dirname,'../out/CrestGuitarController.dll'),'--test-host'],{stdio:['ignore','pipe','inherit']});
(async()=>{
  await new Promise((resolve,reject)=>{
    host.stdout.on('data',d=>{if(String(d).includes(base))resolve()});
    host.on('exit',()=>reject(Error('Test host exited')));
  });
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  const page=await browser.newPage({viewport:{width:1400,height:980}});
  const errors=[],inputs=[],overlays=[];
  page.setDefaultTimeout(16500);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('request',req=>{
    const path=new URL(req.url()).pathname;
    if(/^\/(arm|tap)\//.test(path))inputs.push(path);
    if(path==='/overlay')overlays.push(req.postDataJSON());
  });
  await page.addInitScript(()=>{
    navigator.mediaDevices.getUserMedia=()=>{throw Error('Test requested microphone')};
    window.testInputs=[{kind:'audioinput',deviceId:'camera',label:'Webcam'}];
    navigator.mediaDevices.enumerateDevices=async()=>window.testInputs.slice();
  });
  const $=s=>page.locator(s);
  const choose=async id=>$('#exercisePicker').selectOption(id);
  const title=()=>$('h2#prompt').innerText();
  const success=()=>page.waitForFunction(()=>document.querySelector('#hero').dataset.result==='pass');
  try{
    await page.goto(base);
    await page.waitForSelector('.phrase');
    if(process.env.CREST_EXERCISE_GAME==='spire')await $('#games [data-id=spire]').click();
    const plug=async connected=>page.evaluate(on=>{
      window.testInputs.length=1;
      if(on)window.testInputs.push({kind:'audioinput',deviceId:'mixer',label:'IN 1-2 (BEHRINGER FLOW 8)'});
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
    },connected);
    await plug(true);
    await page.waitForFunction(()=>document.querySelector('#device').value==='mixer');
    await plug(false);
    await page.waitForFunction(()=>document.querySelector('#device').value==='');
    await $('#device').selectOption('camera');
    await plug(true);
    assert.equal(await $('#device').inputValue(),'camera');
    assert.equal(await $('#device option').count(),3);
    console.log('FLOW 8 hot plug, unplug and saved input preference passed.');
    if(process.env.CREST_INPUT_ONLY)return;
    assert.equal(await $('#exercisePicker option').count(),19);
    await $('#testInput').click();
    const handPrompts=()=>$('.binding[data-id^=card] .phrase span').allTextContents();
    const handBeforeEnd=await handPrompts(),endButton=$('.binding[data-id=end] .phrase');
    const families=new Set();
    for(let i=0;i<4;i++){
      await endButton.click();
      const exercise=await title(),phrase=await endButton.innerText();
      families.add(phrase.includes('arp ·')?'caged':phrase.includes('pent ·')?'pent':phrase.includes('Spider')?'spider':'scale');
      assert.equal(await $('#steps span').first().innerText(),'Cue');
      const size=await $('#steps span').count();
      await page.waitForFunction(()=>{const img=document.querySelector('#fretGuide');return !img.hidden&&img.complete&&img.naturalWidth>0});
      assert.match(await $('#fretGuide').getAttribute('alt'),/1\. (Low E|A|D|G|B|High E) fret \d+/);
      await $('#answer').click();
      await page.waitForFunction(()=>document.querySelector('#virtualResult').innerText.includes('next End Turn exercise ready'));
      assert.notEqual(await title(),exercise);
      assert.ok(overlays.some(h=>h.phrases.end?.startsWith('1/'+(size-1)+' · ')&&h.guide?.next===0));
    }
    assert.equal(families.size,4);assert.deepEqual(await handPrompts(),handBeforeEnd);
    console.log('Four virtual End Turn families, in-game next-fret labels and stable card prompts passed.');
    await $('.binding[data-id=card1] .phrase').click();
    await $('#hint').click();
    const right=$('#neck button.current');
    const s=await right.getAttribute('data-string'),f=Number(await right.getAttribute('data-fret'));
    const before=await title();
    const snapshot=await $('.binding .phrase span').allTextContents();
    await $('#neck button[data-string="'+s+'"][data-fret="'+((f+1)%12)+'"]').click();
    await page.waitForFunction(()=>document.querySelector('#hero').dataset.result==='miss');
    assert.equal(await title(),before);
    if(process.env.CREST_QA)await page.screenshot({path:join(process.env.CREST_QA,'miss.png')});
    await right.click();await success();
    assert.deepEqual((await $('.binding .phrase span').allTextContents()).slice(1),snapshot.slice(1));
    console.log('Find the Note · miss, retry, pass');
    for(const id of ['scale','run','triad']){
      await choose(id);
      if(id==='scale'){
        await $('#scaleMode').selectOption('minor');
        await $('#shuffle').click();
        const prompt=await title();
        await right.click();
        await page.waitForSelector('#steps .hit');
        const targetString=await right.getAttribute('data-string');
        const targetFret=Number(await right.getAttribute('data-fret'));
        const badFret=targetFret>0?targetFret-1:1;
        await $('#neck button[data-string="'+targetString+'"][data-fret="'+badFret+'"]').click();
        await page.waitForSelector('#steps span:nth-child(2).wrong');
        assert.equal(await title(),prompt);
        assert.match(await $('#virtualResult').innerText(),/retry this note/);
        assert.equal(await right.getAttribute('data-fret'),String(targetFret));
        assert.equal(await right.getAttribute('data-string'),targetString);
        await right.click();
        await page.waitForFunction(()=>document.querySelectorAll('#steps .hit').length===2);
        assert.equal(await $('#steps .wrong').count(),0);
      }
      if(id==='run'){
        await $('#runMode').selectOption('dorian');
        assert.equal(await $('#runLength').count(),0);
        assert.deepEqual(await $('#steps .stringGroup').evaluateAll(groups=>groups.map(g=>g.querySelectorAll('span').length)),[3,3,3,3,3]);
        const notes=await $('#steps span').allTextContents();
        assert.equal(notes[0].split(' ')[0],notes[7].split(' ')[0]);
        assert.equal(notes[0],notes[14]);
        assert.equal(await $('#steps .tonic').count(),3);
        assert.match(await $('#specific').innerText(),/15 notes/);
        assert.equal(await $('#runRange').inputValue(),'octaves');
        if(process.env.CREST_QA)await page.screenshot({path:join(process.env.CREST_QA,'octaves.png')});
      }
      if(id==='triad')await $('#inversion').selectOption('1');
      console.log(id,await title(),await $('#specific').innerText());
      assert.equal(await $('#steps span').count(),{scale:8,run:15,triad:3}[id]);
      await $('#answer').click();await success();
      assert.equal(await $('#exercisePicker').inputValue(),id);
      assert.match(await $('#virtualResult').innerText(),(process.env.CREST_EXERCISE_GAME==='spire'?/would select card 1/i:/would send 1/));
      if(id==='run'){
        await $('#runRange').selectOption('full');
        assert.deepEqual(await $('#steps .stringGroup').evaluateAll(groups=>groups.map(g=>g.querySelectorAll('span').length)),[3,3,3,3,3,3]);
        await $('#answer').click();await success();
        assert.match(await $('#virtualResult').innerText(),(process.env.CREST_EXERCISE_GAME==='spire'?/would select card 1/i:/would send 1/));
      }
    }
    await choose('scale');assert.equal(await $('#scaleMode').inputValue(),'minor');
    await choose('run');assert.equal(await $('#runMode').inputValue(),'dorian');
    if(process.env.CREST_QA)await page.screenshot({path:join(process.env.CREST_QA,'exercises.png')});
    await $('#testInput').click();await page.reload();await page.waitForSelector('.phrase');
    assert.equal(await $('#exercisePicker').inputValue(),'run');
    assert.equal(await $('#runMode').inputValue(),'dorian');
    assert.equal(await $('#runRange').inputValue(),'full');
    await choose('triad');assert.equal(await $('#inversion').inputValue(),'1');
    assert.equal(await $('#soundOn').isChecked(),false);
    await $('#testInput').click();
    for(const id of ['roots','caged','leading','interval','pent','sequence','target','spider','skip','pedal','burst','single','shift','sixths','seventh']){
      await choose(id);
      if(id==='caged'){
        await $('#drill-key').selectOption('G');
        await $('#drill-shape').selectOption('E');
        await $('#drill-quality').selectOption('minor');
        await $('#drill-direction').selectOption('down');
        assert.equal(await $('#cueHelp').isVisible(),true);
        const prompt=await title();
        for(const level of ['assisted','independent','recall']){
          await $('#assistance').selectOption(level);
          assert.equal(await title(),prompt);
          assert.equal(await $('#steps [data-fret]').count(),0);
          assert.equal(await $('#neck .current[data-fret]').count(),0);
        }
        await $('#hint').click();
        assert.equal(await $('#steps [data-fret]').count(),6);
        await $('#hint').click();
        assert.equal(await $('#steps [data-fret]').count(),0);
      }
      if(id==='spider'){
        await $('#drill-fingers').selectOption('3142');
        assert.match(await title(),/3–1–4–2/);
      }
      if(id==='pent'){
        await $('#drill-route').selectOption('neck');
        assert.equal(await $('#drill-pair').count(),0);
      }
      if(id==='target'){
        assert.deepEqual(await $('#steps span').allTextContents(),['G','E','B','F♯']);
      }
      assert.equal(await $('#exercisePicker').inputValue(),id);
      assert.equal(await $('.binding[data-id^="card"]').count(),10);
      if(process.env.CREST_QA&&['target','spider','sequence','leading','roots','pent'].includes(id))
        await page.screenshot({path:join(process.env.CREST_QA,id+'.png')});
      console.log(id,await title(),await $('#specific').innerText());
      await $('#answer').click();await success();
      assert.equal(await $('#exercisePicker').inputValue(),id);
      assert.match(await $('#virtualResult').innerText(),(process.env.CREST_EXERCISE_GAME==='spire'?/would select card 1/i:/would send 1/));
    }
    await choose('caged');
    assert.equal(await $('#assistance').inputValue(),'recall');
    assert.equal(await $('#drill-key').inputValue(),'G');
    assert.equal(await $('#drill-shape').inputValue(),'E');
    assert.equal(await $('#drill-quality').inputValue(),'minor');
    assert.equal(await $('#drill-direction').inputValue(),'down');
    await choose('spider');
    assert.equal(await $('#assistance').inputValue(),'guided');
    assert.equal(await $('#drill-fingers').inputValue(),'3142');
    await $('#testInput').click();await page.reload();await page.waitForSelector('.phrase');
    assert.equal(await $('#exercisePicker').inputValue(),'spider');
    assert.equal(await $('#drill-fingers').inputValue(),'3142');
    assert.equal(await $('#phrases').innerText(),'0');
    assert.deepEqual(errors,[]);assert.deepEqual(inputs,[]);
    assert.ok(overlays.some(h=>h.result==='miss')&&overlays.some(h=>h.result==='pass'));
    console.log('All 19 exercises, saved settings, overlay feedback and virtual input passed.');
  }catch(e){
    console.error(await $('#notice').textContent(),await $('#timing').textContent(),await $('#trace').textContent());
    throw e;
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>host.kill());
