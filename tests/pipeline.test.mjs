import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sample} from '../web/demo.mjs';
import {defaults,profile} from '../web/music.mjs';

test('worklet to worker through a message port: one isolated channel, click, timestamps, phrase',async()=>{
 const cfg={...defaults,channel:1,game:'train',strict:true};
 const phrase=profile('train','mixed',0).find(p=>p.id==='higher');
 const pcm=sample(phrase,cfg);
 let Processor;
 globalThis.sampleRate=48000;
 globalThis.AudioWorkletProcessor=class {constructor(){this.port={postMessage:e=>beats.push(e.index)};}};
 globalThis.registerProcessor=(name,p)=>{assert.equal(name,'practice-input');Processor=p;};
 const beats=[],results=[];
 globalThis.postMessage=e=>results.push(e);
 globalThis.onmessage=null;
 await import('../web/input.mjs');
 await import('../web/worker.mjs');
 const channel=new MessageChannel();
 const input=new Processor({processorOptions:cfg});
 globalThis.onmessage({data:{cfg,rate:48000,port:channel.port1}});
 input.port.onmessage({data:channel.port2});
 let peak=0;
 for(let i=0;i<pcm.length;i+=128){
  globalThis.currentFrame=16384+i;
  const output=new Float32Array(128);
  const clean=new Float32Array(128);clean.set(pcm.subarray(i,i+128));
  input.process([[new Float32Array(128).fill(.75),clean]],[[output]]);
  peak=Math.max(peak,...output);
 }
 await new Promise(resolve=>{channel.port1.addEventListener('message',({data})=>{
   if(data.t>pcm.length/48000-.025)resolve();
 });});
 channel.port1.close();channel.port2.close();
 assert.ok(peak>.12);assert.deepEqual(beats,[0,1,2]);
 assert.deepEqual(results.filter(r=>r.type==='result').map(r=>[r.id,r.pass]),[['higher',true]]);
});
