import {ShamanReader} from './shaman-music.mjs';
let reader, now=0, revision=0;
self.onmessage=({data})=>{
  if(data.port){
    revision=data.revision;
    reader=new ShamanReader(data.settings,data.rate,event=>self.postMessage({...event,now,revision}));
    data.port.onmessage=({data:block})=>{now=block.now;reader.block(block.block,block.t);};
  }else if(reader&&['combat','travel'].includes(data.layer)){
    reader.setLayer(data.layer);revision=data.revision;
  }
};
