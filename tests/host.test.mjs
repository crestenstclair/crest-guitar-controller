import {hudPayload} from '../web/session.mjs';
import {defaults} from '../web/music.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
test('loopback host serves modules, validates request credentials and blocks WoW',async t=>{
 const host=spawn('dotnet',[resolve(process.env.CREST_DLL||'out/CrestGuitarController.dll'),'--no-browser','--test-host'],{stdio:['ignore','pipe','inherit']});
 t.after(async()=>{if(host.exitCode===null){const ended=once(host,'exit');host.kill();await ended;}});
 const url='http://127.0.0.1:49765';
 let log='';host.stdout.on('data',d=>{log+=d;});
 for(let i=0;i<100&&!log.includes(url);i++)await wait(60);
 assert.ok(log.includes(url),'host did not start');
 const req=(route,options={})=>fetch(url+route,options);
 assert.match(await (await req('/')).text(),/Crest Guitar Controller/);
 for(const m of ['app','worker','input','demo','clock','engine','music','session']){
   const r=await req('/'+m+'.mjs');assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/javascript/);
 }
 const state=await (await req('/state')).json();
 assert.equal(state.battle,null);assert.equal(state.spireBattle,null);
 const {token,profiles}=await (await req('/config')).json();
 const post=(route,origin=url,key=token)=>req(route,{method:'POST',headers:{Origin:origin,'X-Crest':key}});
 assert.equal((await post('/arm/train','https://example.org')).status,403);
 assert.equal((await post('/arm/train',url,'wrong')).status,403);
 assert.equal((await (await post('/arm/wow')).json()).ok,false);
 assert.equal((await post('/shaman/arm',url,'bad')).status,403);
 const shaman=await (await post('/shaman/arm')).json();
 assert.ok(shaman.ok);assert.match(shaman.message,/Mock/);
 const pad='/shaman/'+shaman.session;
 assert.equal((await (await post(pad+'/beat')).json()).ok,true);
 assert.equal((await (await post('/shaman/bad/tap/1/shock')).json()).ok,false);
 let sequence=0;
 for(const [action,buttons,ly,rx] of [['shock',0x4000,0,0],['target',0x200,0,0],['heal',0x8000,0,0],['shield',0x2000,0,0],['auto',0x40,0,0],['forward',0,26000,0],['left',0,0,-21000],['right',0,0,21000]]){
   const route=pad+'/tap/'+(++sequence)+'/'+action;
   assert.equal((await (await post(route)).json()).ok,true);
   assert.deepEqual(await (await req('/shaman/mock-report')).json(),{buttons,ly,rx});
   assert.equal((await (await post(route)).json()).ok,false);
   await wait(buttons?170:310);
   assert.deepEqual(await (await req('/shaman/mock-report')).json(),{buttons:0,ly:0,rx:0});
 }
 await post(pad+'/stop');
 assert.equal((await (await post(pad+'/tap/100/shock')).json()).ok,false);
 assert.equal((await (await post('/tap/spire/card1/no/1')).json()).ok,false);
 assert.equal((await (await post('/stop')).json()).ok,true);
 assert.equal((await (await req('/state')).json()).armed,'');
 assert.equal((await req('/bindings.json')).status,404);
 const json=async (route,body)=>(await req(route,{method:'POST',headers:{Origin:url,'X-Crest':token,'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
 const picture=guide=>req('/fretboard',{method:'POST',headers:{Origin:url,'X-Crest':token,'Content-Type':'application/json'},body:JSON.stringify(guide)});
 const guide={action:'end',title:'B major · E shape ↑',notes:[
   [0,7,'B'],[1,9,'F♯'],[2,9,'B'],[3,8,'D♯'],[4,7,'F♯'],[5,7,'B']
 ].map(([string,fret,note])=>({string,fret,note})),next:-1,retry:false};
 const image=await picture(guide);assert.equal(image.headers.get('content-type'),'image/png');
 const png=Buffer.from(await image.arrayBuffer());assert.equal(png.readUInt32BE(16),800);
 const next=await picture({...guide,next:1});assert.notDeepEqual(Buffer.from(await next.arrayBuffer()),png);
 assert.equal((await picture({...guide,next:9})).status,400);
 for(const game of ['spire','train']){
   const options={show:true,auto:true,count:5,center:50,spread:60,height:73};
   const h=hudPayload({...defaults,game},options,{selected:'card2',heard:'Dm',feedback:'Ready',beat:0});
   assert.equal((await json('/preview',h)).ok,true);
   assert.equal((await (await req('/state')).json()).previewEnabled,true);
   assert.equal((await json('/arm/'+game,profiles[game])).ok,false,'preview cannot enable game input');
   assert.equal((await json('/preview',{...h,show:false})).ok,true);
   assert.equal((await (await req('/state')).json()).previewEnabled,false);
   assert.equal((await json('/overlay',{...h,count:40})).ok,false);
   assert.equal((await json('/overlay',h)).ok,true);
   assert.equal((await json('/arm/'+game,{...profiles[game],end:'Alt+F4'})).ok,false);
   const {session}=await json('/arm/'+game,{...profiles[game],confirm:'K'});
   assert.ok(session);
   const tap=async (id,n)=>(await post('/tap/'+game+'/'+id+'/'+session+'/'+n)).json();
   assert.equal((await tap('click',1)).ok,false);
   assert.equal((await tap('confirm',1)).message,'Test only · K');
   assert.equal((await tap('confirm',1)).ok,false);
   await wait(170);
   assert.equal((await tap('pointer',2)).grid,true);
   assert.equal((await tap('card1',3)).ok,false);
   await wait(170);
   assert.equal((await tap('cell1',3)).grid,true);
   await wait(170);
   assert.equal((await tap('click',4)).grid,false);
   if(game==='spire'){
     await wait(5250);
     assert.equal((await (await req('/state')).json()).armed,game);
     assert.equal((await tap('confirm',5)).message,'Waiting for fresh guitar input');
     assert.equal((await json('/overlay',h)).ok,true);
     assert.equal((await tap('confirm',6)).message,'Test only · K');
   }
   await post('/hide');
   assert.equal((await tap('end',5)).ok,false);
 }

});
