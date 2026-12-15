import {TakeSplitter,quietSeconds,recognize,reviewTake,labeledWav,readTake,assessTake} from './calibration-audio.mjs';

async function compare({urls,gate,replayOnly}){
  const takes=[];
  for(const url of urls){
    const response=await fetch(url);
    if(!response.ok)throw Error('Could not read a saved take. Refresh the menu and try again.');
    takes.push(readTake(await response.arrayBuffer()));
  }
  const candidates=replayOnly?[gate]:[...new Set([gate,...[-3,3,-6,6,-9,9,-12,12].map(step=>Math.min(-20,Math.max(-72,gate+step)))])];
  let baseline,highest=0,bestGate=gate;
  for(const [i,candidate] of candidates.entries()){
    const results=takes.map(({pcm,rate,label})=>{
      const settings={...label,gate:candidate};
      const replay=i===0?reviewTake(pcm,rate,settings):{actions:recognize(pcm,rate,settings)};
      return {version:label.version,...replay,...assessTake(label.id,replay.actions)};
    });
    if(!baseline){baseline=results;postMessage({kind:'replay',gate,results});}
    if(replayOnly)return;
    const hits=results.filter(r=>r.hit).length;
    if(hits>highest&&results.every((r,j)=>(!baseline[j].hit||r.hit)&&r.wrong<=baseline[j].wrong&&r.extra<=baseline[j].extra)){
      highest=hits;bestGate=candidate;
    }
    if(highest===takes.length)break;
    postMessage({kind:'checking',index:i+1,count:candidates.length});
  }
  postMessage({kind:'comparison',before:baseline.filter(r=>r.hit).length,after:highest,total:takes.length,gate:bestGate});
}

onmessage=async({data})=>{
  try{
    if(data.urls){await compare(data);return;}
    const {rate,settings,slots,port}=data,split=new TakeSplitter(rate);
    let next=0,meterAt=0,lastState='';
    port.onmessage=({data:{block}})=>{
      try{
        const take=split.push(block);
        if(take){
          const {pcm,...stats}=take,slot=slots[next++];
          const {actions,pitches}=reviewTake(pcm,rate,settings);
          const label={...settings,...stats,slot,rate,version:crypto.randomUUID(),recorded:new Date().toISOString(),heard:actions,pitches};
          const wav=labeledWav(pcm,rate,label);
          postMessage({kind:'take',label,wav},[wav]);
          if(next===slots.length){port.close();return;}
        }
        const phase=!split.ready?'settling':!split.blocks?'waiting':split.quiet>rate*.15?'silence':'playing';
        if(split.frames>=meterAt||lastState!==phase||take){
          postMessage({kind:'meter',phase,slot:slots[next],db:Math.round(split.level),remaining:Math.max(0,quietSeconds-split.quiet/rate)});
          meterAt=split.frames+rate*.09;lastState=phase;
        }
      }catch(e){port.close();postMessage({kind:'error',message:e.message});}
    };
  }catch(e){postMessage({kind:'error',message:e.message});}
};
