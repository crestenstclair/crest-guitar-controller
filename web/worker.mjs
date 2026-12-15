import {Listener} from './engine.mjs';
let listener, cfg, rate, now=0;
function reset(wait){
  listener=new Listener(cfg,rate,event=>postMessage({...event,audioTime:now,revision:cfg.revision}));
  // A held final note from the last mode must not become a click.
  if(wait){listener.wait=true;listener.quiet=0;}
}
onmessage=({data})=>{
  if(data.change){
    cfg={...cfg,...data.change};
    reset(true);
    return;
  }
  ({cfg,rate}=data);
  reset(false);
  data.port.onmessage=({data})=>{now=data.now;listener.push(data.block,data.t);};
};
