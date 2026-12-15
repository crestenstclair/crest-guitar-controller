import {ClickClock} from './clock.mjs';
class PracticeInput extends AudioWorkletProcessor {
  constructor(options) {
    super(); this.cfg=options.processorOptions;
    this.clock=new ClickClock(this.cfg,sampleRate);
    this.start=null; this.n=0; this.buf=new Float32Array(256);
    this.port.onmessage=({data})=>{
      if(data.clock){
        this.clock=new ClickClock(data.clock,sampleRate);
        this.start=null;this.n=0;
      }else this.sink=data;
    };
  }
  process(inputs,outputs) {
    if(!this.sink) return true;
    const out=outputs[0][0], input=inputs[0][this.cfg.channel];
    this.start??=currentFrame;
    const frame=currentFrame-this.start;
    this.clock.render(out,frame,index=>this.port.postMessage({index,origin:this.start/sampleRate,channels:inputs[0].length}));
    for(let i=0;i<out.length;i++) {
      this.buf[this.n++]=input?.[i]??0;
      if(this.n===this.buf.length) {
        const block=this.buf;
        this.sink.postMessage({block,t:(frame+i+1-block.length)/sampleRate,now:(currentFrame+i+1)/sampleRate},[block.buffer]);
        this.buf=new Float32Array(256);this.n=0;
      }
    }
    return true;
  }
}
registerProcessor('practice-input',PracticeInput);
