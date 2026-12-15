import assert from 'node:assert/strict';
import {test} from 'node:test';
import {TakeSplitter,labeledWav,readTake,recognize,assessTake} from '../web/calibration-audio.mjs';
import {example,shamanProfile} from '../web/shaman-music.mjs';

function feed(split,pcm,takes){
  for(let at=0;at<pcm.length;at+=256){
    const take=split.push(pcm.subarray(at,at+256));if(take)takes.push(take);
  }
}
test('continuous forward pulses are expected, duplicate casts and wrong movement remain failures',()=>{
  assert.deepEqual(assessTake('forward',['forward','forward']),{hit:true,wrong:0,extra:0});
  assert.equal(assessTake('forward',[]).hit,false);
  assert.equal(assessTake('forward',['forward','left']).hit,false);
  assert.deepEqual(assessTake('shock',['shock','shock']),{hit:false,wrong:0,extra:1});
});
test('five performances with quiet gaps stay labeled, including paired and picked gestures',()=>{
  const profile=shamanProfile();
  for(const rate of [44100,48000])for(const layer of ['travel','combat'])for(const row of profile[layer]){
    const split=new TakeSplitter(rate),takes=[],quiet=seconds=>feed(split,new Float32Array(Math.ceil(rate*seconds)),takes);
    quiet(1);
    for(let slot=1;slot<=5;slot++){
      const pcm=example(row,rate,1.1);
      feed(split,pcm,takes);
      assert.equal(takes.length,slot-1,row.id+' should stay in one take');
      quiet(2.2);assert.equal(takes.length,slot);
    }
    const {pcm}=takes[0],label={id:row.id,layer,key:0,mode:'major',slot:1,gate:-42,gesture:row.gesture};
    const stored=readTake(labeledWav(pcm,rate,label));
    assert.deepEqual(stored.label,label);assert.equal(stored.pcm.length,pcm.length);assert.equal(stored.rate,rate);
    assert.deepEqual(recognize(stored.pcm,rate,label),[row.id],row.id);
  }
});
test('silence and single clicks do not consume a slot; a quiet missed chord is still captured',()=>{
  const rate=48000,split=new TakeSplitter(rate),takes=[];
  const noise=new Float32Array(rate).map((_,i)=>.00025*Math.sin(i));
  feed(split,noise,takes);const click=noise.slice();click[1234]=.8;feed(split,click,takes);
  for(let n=0;n<4;n++)feed(split,noise,takes);
  assert.equal(takes.length,0);
  const quietShock=example(shamanProfile().combat[0],rate).map(v=>v*.009);
  feed(split,quietShock,takes);for(let n=0;n<3;n++)feed(split,noise,takes);
  assert.equal(takes.length,1);assert.ok(takes[0].peakDb < -42);
  assert.deepEqual(recognize(takes[0].pcm,rate,{layer:'combat',gate:-42}),[]);
});
