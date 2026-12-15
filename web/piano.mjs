// Small input adapter for the piano rehearsal. No browser, audio or host dependency.
import {Matcher} from './engine.mjs';
import {defaults} from './music.mjs';
import {targetingRows} from './exercises.mjs';

const card = {id:'card1', type:'triad', steps:[60, 64, 67]};
const confirm = targetingRows.find(row => row.id === 'confirm');

// Change only the focused phrase after the mock selection is acknowledged.
// No result is dispatched to a game.
export function pianoRehearsal(render) {
  const held = new Set();
  let matcher, phrase, count;

  function show(message) {
    render({id:phrase.id, steps:phrase.steps, count, message});
  }

  function start(next, message) {
    phrase = next;
    count = 0;
    matcher = new Matcher({
      ...defaults, game:'spire', spireLessons:true, mode:'triad',
      cards:[card], targeting:next === confirm, focusId:next.id
    }, event => {
      if (event.type === 'progress') {
        count = event.count;
        show('Keep going');
      } else if (event.type === 'miss') {
        count = 0;
        show(event.reason + ' · Try again');
      } else if (event.type === 'result' && event.pass) {
        if (event.id === 'card1') start(confirm, 'Card selected · Play E4 twice within 1.6 seconds');
        else start(card, 'Confirmed in rehearsal · Play again');
      }
    });
    show(message);
  }

  function reset() {
    held.clear();
    start(card, 'Play the notes in order, one at a time');
  }

  // MIDIMessageEvent.timeStamp is in milliseconds. Matcher uses seconds.
  function midi({data, timeStamp}) {
    const [status, note, velocity] = data;
    const type = status & 0xf0;
    if (data.length !== 3 || (type !== 0x80 && type !== 0x90)) return;
    const key = (status & 15) * 128 + note;
    if (type === 0x80 || velocity === 0) {
      held.delete(key);
    } else if (!held.has(key)) {
      held.add(key);
      matcher.play(note, timeStamp / 1000);
    }
  }

  reset();
  return {midi, reset, play:(note, seconds) => matcher.play(note, seconds),
    expire:seconds => matcher.expire(seconds)};
}
