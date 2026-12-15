import {names} from './music.mjs';
export const strings=['Low E','A','D','G','B','High E'];
export const tuning=[40,45,50,55,59,64];
export const scales={
  minor:['Natural minor',[0,2,3,5,7,8,10]],major:['Major',[0,2,4,5,7,9,11]],
  dorian:['Dorian',[0,2,3,5,7,9,10]],phrygian:['Phrygian',[0,1,3,5,7,8,10]],
  lydian:['Lydian',[0,2,4,6,7,9,11]],mixolydian:['Mixolydian',[0,2,4,5,7,9,10]],
  locrian:['Locrian',[0,1,3,5,6,8,10]]
};
export const sequence=(root,mode,i)=>root+12*Math.floor(i/7)+scales[mode][1][i%7];
export function spelling(key,mode,i){
  return intervalSpelling(key,i,sequence(key,mode,i));
}
export function intervalSpelling(key,i,target){
  const letters='CDEFGAB',natural=[0,2,4,5,7,9,11];
  const letter=(letters.indexOf(names[key%12][0])+i+7)%7;
  const diff=(target-natural[letter]+12)%12;
  return letters[letter]+(diff===1?'♯':diff===11?'♭':diff===2?'𝄪':diff===10?'𝄫':'');
}
