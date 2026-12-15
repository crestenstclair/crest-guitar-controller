import {names} from './music.mjs';
import {scales} from './theory.mjs';

export const intervalNames={1:'Minor 2nd',2:'Major 2nd',3:'Minor 3rd',4:'Major 3rd',5:'Perfect 4th',6:'Tritone',
  7:'Perfect 5th',8:'Minor 6th',9:'Major 6th',10:'Minor 7th',11:'Major 7th',12:'Octave'};
export const patterns={thirds:[0,2],fourths:[0,3],three:[0,1,2],four:[0,1,2,3],triads:[0,2,4],sevenths:[0,2,4,6],sixths:[0,5]};
export const progressions={
  minor:['minor',[0,5,2,6],'i – VI – III – VII'],
  major:['major',[0,4,5,3],'I – V – vi – IV'],
  blues:['major',[0,3,4,0],'I – IV – V – I'],
  jazz:['major',[1,4,0],'ii – V – I']
};
function permutations(digits){
  return digits.length?digits.flatMap(d=>permutations(digits.filter(x=>x!==d)).map(rest=>d+rest)):[''];
}
export const spiders=permutations(['1','2','3','4']);
const options=(label,initial,values)=>({label,initial,values});
const menu=xs=>Object.fromEntries(xs.map(x=>[x,x]));
const key=options('Key','any',{any:'Random key',...menu(names)});
const fixed=options('Key','E',menu(names));
const mode=options('Scale','minor',Object.fromEntries(Object.entries(scales).map(([id,[name]])=>[id,name])));
const direction=options('Direction','up',{up:'Ascending',down:'Descending',both:'Random direction'});
const shape=options('CAGED shape','any',{any:'All five shapes',...menu([...'CAGED'])});
const progression=options('Progression','minor',Object.fromEntries(Object.entries(progressions).map(([k,v])=>[k,v[2]])));
const quality=options('Chord','major',{major:'Major',minor:'Minor',both:'Major or minor'});
const drill=(name,help,fields)=>({name,help,fields});
const sequenceFields={key,mode,direction};
export const drills={
  roots:drill('CAGED Root Mapping','Pick only the roots in the named chord shape, from bass to treble.',{key,shape}),
  caged:drill('CAGED Arpeggios','Pick each sounding string of the chord shape once, in order. Skip muted strings.',{key,shape,quality,direction}),
  leading:drill('Triad Voice Leading','Pick each triad from low to high on the same three strings. Keep common tones and move the other voices as little as possible.',{
    key:fixed,progression,voices:options('String set','any',{any:'All string sets',ead:'Low E · A · D',adg:'A · D · G',dgb:'D · G · B',gbe:'G · B · high E'}),
    changes:options('Length','pair',{pair:'Two chords',whole:'Whole progression'})}),
  interval:drill('Interval Finder','Pick the starting note, then the requested interval. Choose a family or one specific distance.',{
    interval:options('Interval','basic',{basic:'Thirds, fifths & octaves',thirds:'Thirds',sixths:'Sixths',sevenths:'Sevenths',any:'All intervals',...intervalNames}),direction}),
  pent:drill('Pentatonic Connections','Move between adjacent minor pentatonic boxes. Change position at the marked string. The full-neck route crosses all five positions.',{
    key,pair:options('Position pair','any',{any:'Any adjacent pair',...Object.fromEntries([1,2,3,4,5].map(i=>[i,i+' → '+(i%5+1)]))}),
    route:options('Route','two',{two:'Two strings',six:'Six strings',neck:'Full neck'}),direction}),
  sequence:drill('Scale Sequences','Play each group, then move its starting note by one scale degree. Stay in the selected key and mode.',{
    pattern:options('Pattern','thirds',{thirds:'Diatonic thirds',fourths:'Diatonic fourths',three:'Groups of three',four:'Groups of four',triads:'Triads',sevenths:'Seventh chords'}),...sequenceFields}),
  target:drill('Chord-Tone Targeting','Pick one target per chord from left to right. The progression is visual. No backing track is needed.',{
    key:fixed,progression,tone:options('Target','3',{1:'Root',3:'Third',5:'Fifth',7:'Seventh',any:'Random chord tone'})}),
  spider:drill('Spider Permutations','Assign fingers 1–4 to four consecutive frets. Repeat the displayed finger order on each string.',{
    fingers:options('Finger order','any',{any:'All 24 permutations',...menu(spiders)}),
    across:options('Strings','2',{2:'Two adjacent',4:'Four adjacent',6:'All six'}),direction}),
  skip:drill('String Skipping','Alternate between two strings at the same fret, then shift up one fret and repeat.',{
    gap:options('Skip','1',{1:'One string',2:'Two strings',3:'Three strings'}),direction}),
  pedal:drill('Pedal-Tone Sequences','Return to the same pedal note between changing scale tones.',{key,mode,pedal:options('Pedal','low',{low:'Low root',high:'High root'})}),
  burst:drill('Alternate-Picking Bursts','Play a short burst with alternating downstrokes and upstrokes. Check your picking hand yourself. Enable strict rhythm for timing feedback.',{
    attacks:options('Notes','4',{4:'Four',6:'Six',8:'Eight'}),stroke:options('First stroke','down',{down:'Downstroke',up:'Upstroke'})}),
  single:drill('One-String Scales','Climb or descend one full octave without changing strings.',{
    ...sequenceFields,string:options('String','any',{any:'Any string',low:'Low E',A:'A',D:'D',G:'G',B:'B',high:'High E'})}),
  shift:drill('Chromatic Displacement','Play four consecutive frets, shift the whole hand one fret, then repeat the same fingering.',{
    moves:options('Positions','2',{2:'Two positions',3:'Three positions'}),direction}),
  sixths:drill('Diatonic Sixths','Play each pair of scale tones a diatonic sixth apart. Move both voices through the selected scale.',sequenceFields),
  seventh:drill('Seventh Arpeggios','Stack diatonic thirds on the indicated degree. Pick the root, third, fifth and seventh in the chosen direction.',{
    ...sequenceFields,degree:options('Degree','any',{any:'All degrees',...menu(['1','2','3','4','5','6','7'])})})
};
export const categories={
  'Foundations':['locate','scale','run','triad','interval'],
  'Chords & harmony':['roots','caged','leading','target','seventh'],
  'Scale practice':['pent','sequence','single','sixths'],
  'Technique':['spider','skip','pedal','burst','shift']
};
export function drillDefaults(id){
  return Object.fromEntries(Object.entries(drills[id]?.fields||{}).map(([k,v])=>[k,v.initial]));
}
