// Pitch names use sounding pitch. Guitar strings run low to high.
export const names = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
export const pitch = n => names[n%12]+(Math.floor(n/12)-1);
export const hz = n => 440 * 2**((n-69)/12);
export const major = [0,2,4,5,7,9,11];
const quality = ['','m','m','','','m','dim'];
const roman = ['I','ii','iii','IV','V','vi','vii°'];
const tuning = [40,45,50,55,59,64];
export const modes = {
  mixed:'Mixed technique', find:'Find the note', spider:'Spider patterns',
  octaves:'Octaves', caged:'CAGED shapes', chords:'Diatonic triads',
  scales:'Three notes per string', penta:'Minor pentatonic', arps:'Seventh arpeggios',
  speed:'Speed bursts', trem:'Tremolo picking'
};
export const games = {spire:'Slay the Spire 2',train:'Monster Train 2'};
// Keep floor changes distinct from arrow-key navigation, even when both are available.
const octavePair=(up,down,low)=>({[up]:[low,low+12],[down]:[low+12,low]});
export const trainOctaves={...octavePair('higher','lower',42),...octavePair('up','down',41)};
export const startsOctave=n=>Object.values(trainOctaves).some(pair=>pair[0]===n);
const note = (id,label,kind,notes,tab='')=>({id,label,kind,steps:notes,tab});
function chord(id,label,kind,root,q,tab='') {
  const pcs=[0,q===''?4:3,q==='dim'?6:7].map(i=>(root+i)%12);
  return {id,label,kind,steps:[names[root%12]+q],pcs,tab};
}
export function currentKey(start,bars,bar) {
  return (start+(bars?Math.floor(bar/bars)*7:0))%12;
}
export function profile(game,mode,key) {
  const root=48+key;
  const scale=i=>root+major[i%7]+12*Math.floor(i/7);
  if(game==='wow') {
    const movement=[['forward','Forward',0],['back','Back',5],['strafeL','Strafe left',3],
      ['strafeR','Strafe right',4],['turnL','Turn left',1],['turnR','Turn right',2]];
    return [...movement.map(([id,label,d])=>({...chord(id,label,roman[d]+' · hold',scale(d),quality[d]),hold:true})),
      note('jump','Jump','Octave',[root,root+12]),note('target','Next target','Fifth',[root,root+7]),
      note('bolt','Shadow Bolt','Burst',[root+4,root+5,root+7,root+9]),
      note('corruption','Corruption','Minor third',[root+7,root+10]),
      note('fear','Fear','Descent',[root+12,root+11,root+9]),
      note('pet','Pet attack','Tremolo',Array(4).fill(root+2))];
  }
  const cards=Array.from({length:10},(_,i)=>{
    const id='card'+(i+1), label='Card '+(i+1), r=scale(i);
    const m=mode==='mixed'?['chords','chords','chords','spider','octaves','find','scales','arps','trem','speed'][i]:mode;
    const seq=(kind,steps,tab)=>note(id,label,kind,steps,tab);
    const shift=key%5;
    switch(m) {
      case 'find': return seq('Find the note',[game==='train'&&startsOctave(r)?r+24:r]);
      case 'spider': {
        const permutations=[[0,1,2,3],[0,2,1,3],[0,3,1,2],[3,2,1,0],[1,3,0,2]];
        const s=1+Math.floor(i/5), f=3+shift, order=permutations[i%5];
        const frets=order.map(v=>v+f);
        return seq('Spider · '+order.map(v=>v+1).join(''),frets.map(v=>tuning[s]+v),
          'String '+(6-s)+'  •  frets '+frets.join(' – '));
      }
      case 'octaves': return seq('Octave',[r,r+12]);
      case 'chords': return i<7?chord(id,label,'Triad · '+roman[i],r,quality[i]):
        seq('Triad inversion',[scale(i-7+2),scale(i-7+4),scale(i-7+7)]);
      case 'caged': {
        // Move an open major shape to a unique chromatic root, across 10 slots.
        const [shape,pc,open]=[
          ['C',0,[-1,3,2,0,1,0]],['A',9,[-1,0,2,2,2,0]],['G',7,[3,2,0,0,0,3]],
          ['E',4,[0,2,2,1,0,0]],['D',2,[-1,-1,0,2,3,2]]][i%5];
        const target=(key+i*5)%12, off=(target-pc+12)%12;
        return chord(id,label,shape+' shape',target,'',open.map(f=>f<0?'×':f+off).join('  '));
      }
      case 'scales': {
        const notes=Array.from({length:6},(_,j)=>scale(i+j));
        const string=[0,1,2,3,4].find(s=>notes[0]>=tuning[s] && notes[5]-tuning[s+1]<=19 && notes[0]-tuning[s]<10)??4;
        const group=(s,j)=>'S'+(6-s)+' '+notes.slice(j,j+3).map(n=>n-tuning[s]).join('–');
        return seq('3 notes / string',notes,group(string,0)+'   '+group(string+1,3));
      }
      case 'penta': {
        const p=[0,3,5,7,10], at=j=>root+p[j%5]+12*Math.floor(j/5);
        return seq('Pentatonic',Array.from({length:5},(_,j)=>at(i+j)));
      }
      case 'arps': return seq('Seventh',[r,scale(i+2),scale(i+4),scale(i+6)]);
      case 'trem': return seq('Tremolo',Array(8).fill(r));
      case 'speed': return seq('Burst',[r,r+2,r+3,r+5,r+3,r+2,r,r+2]);
      default: throw Error('Unknown exercise bank');
    }
  });
  const controls=[
    ['left','Left / previous',game==='train'?[43,41]:[40,43]],['right','Right / next',game==='train'?[43,44]:[40,45]],
    ['up','Up',game==='train'?trainOctaves.up:[41,45]],['down','Down',game==='train'?trainOctaves.down:[41,40]],
    ['confirm','Confirm',[43,47,50]],['cancel','Cancel',[43,46,50]],
    ['end',game==='train'?'End turn / context':'End turn',[40,42,44,45,47,49,51,52]],['deck','View deck',[47,45,43]],
    ...(game==='train'?[['higher','Floor up',trainOctaves.higher],['lower','Floor down',trainOctaves.lower],
      ['speed','Toggle speed',[44,47,51]],['undo','Undo',[46,47]],['close','Close',[46,43]],
      ['hoard','Dragon’s Hoard',[42,45,48]],['monolith','Monolith',[42,45,49]],
      ['previous','Previous page',[44,43]],['next','Next page',[44,45]],
      ['preview','Card preview',[46,48]],['dialogue','Advance dialogue',[47,50]],
      ['eaten','Eaten pile',[45,44]],['home','First item',[42,41]],['last','Last item',[42,43]]]:[]),
    ['map','Map',[45,48]],['draw','Draw pile',[45,50]],['discard','Discard pile',[45,47]],
    ['exhaust','Exhaust pile',[45,46]],['hud','Focus HUD',[45,52]]
  ];
  return [...cards,note('pointer','Pointer grid','Menu access',[47,48,50]),note('guide','Cycle overlay guide','Display',[43,45,43]),
    note('more','Hand +1','Display',[41,43,45]),note('less','Hand −1','Display',[41,43,40]),
    note('track','Auto hand','Display',[41,43,41]),...controls.map(([id,label,steps])=>note(id,label,'Control',steps))];
}
export function describe(p) {
  if(p.family&&p.id==='end')return 'Low E → '+p.caption;
  if(p.id==='end')return 'E major ↑ 1 octave from low E';
  if(Object.hasOwn(trainOctaves,p.id)&&Math.abs(p.steps[1]-p.steps[0])===12)
    return pitch(p.steps[0])+' → '+pitch(p.steps[1]);
  if(p.pcs) return p.steps[0];
  if(p.steps.every(n=>n===p.steps[0])) return pitch(p.steps[0])+(p.steps.length>1?' × '+p.steps.length:'');
  return p.steps.map(pitch).join('  ');
}
export const defaults={game:'spire',mode:'mixed',key:0,bpm:90,beats:4,sub:2,gate:-42,offset:0,
  strict:false,tolerance:65,channel:0,volume:0.24,click:true};

// This vocabulary replaces the hand only while the foreground pointer grid is active.
export const gridNotes=[40,41,43,45,47,48,50,52,53];
export const gridProfile=[
  ...gridNotes.map((m,i)=>note('cell'+i,'Zoom '+(i+1),'Pointer',[m])),
  note('click','Click','Pointer',[55]),note('back','Zoom out','Pointer',[57]),
  note('exit','Exit grid','Pointer',[59]),note('rightClick','Right click','Pointer',[60]),
  note('scrollUp','Scroll up','Pointer',[62]),note('scrollDown','Scroll down','Pointer',[64])
];
export function fingering(p){
  if(p.tab)return p.tab;
  if(p.pcs){
    const common={C:'× 3 2 0 1 0',Dm:'× × 0 2 3 1',Em:'0 2 2 0 0 0',F:'1 3 3 2 1 1',G:'3 2 0 0 0 3',Am:'× 0 2 2 1 0',Bdim:'× 2 3 4 3 ×'};
    if(common[p.steps[0]])return common[p.steps[0]];
    const f=(p.pcs[0]-4+12)%12,minor=p.pcs[1]===(p.pcs[0]+3)%12;
    if(p.steps[0].endsWith('dim'))return [f,f+1,f+2,f,'×','×'].join(' ');
    return [f,f+2,f+2,f+(minor?0:1),f,f].join(' ');
  }
  return p.steps.map(n=>{let i=tuning.findLastIndex(t=>t<=n);return 'S'+(6-i)+'·'+(n-tuning[i]);}).join('  ');
}
