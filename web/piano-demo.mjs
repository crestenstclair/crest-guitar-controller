import {pianoRehearsal} from './piano.mjs';
import {pitch} from './music.mjs';

const byId = id => document.getElementById(id);
const keys = new Map();
let whites = 0;
for (let note = 60; note <= 72; note++) {
  const button = document.createElement('button');
  button.textContent = pitch(note);
  if ([1, 3, 6, 8, 10].includes(note % 12)) {
    button.className = 'black';
    button.style.left = whites * 12.5 + '%';
  } else whites++;
  button.onkeydown = e => { if (e.repeat) e.preventDefault(); };
  button.onclick = () => piano.play(note, performance.now() / 1000);
  keys.set(note, button);
  byId('keyboard').append(button);
}

const piano = pianoRehearsal(({id, steps, count, message}) => {
  byId('phase').textContent = id === 'card1' ? 'Select card 1' : 'Confirm the play';
  byId('message').textContent = message;
  byId('notes').replaceChildren(...steps.map((note, i) => {
    const tag = document.createElement('span');
    tag.textContent = pitch(note);
    if (i < count) tag.className = 'done';
    if (i === count) tag.setAttribute('aria-current', 'step');
    return tag;
  }));
  for (const [note, key] of keys) {
    if (note === steps[count]) key.setAttribute('aria-current', 'step');
    else key.removeAttribute('aria-current');
  }
});
byId('reset').onclick = piano.reset;
setInterval(() => piano.expire(performance.now() / 1000), 100);

const connect = byId('connect'), source = byId('source'), info = byId('info');
let access, input;
function selectInput(next) {
  if (input) input.onmidimessage = null;
  input = next;
  if (input) input.onmidimessage = piano.midi;
  piano.reset();
  info.textContent = input ? 'Listening for MIDI notes · Middle C is MIDI 60.' : 'On-screen keys only.';
}
function listInputs() {
  const ports = [...access.inputs.values()].filter(port => port.state === 'connected');
  source.replaceChildren(new Option('On-screen only', ''),
    ...ports.map((port, i) => new Option(port.name || 'Input ' + (i + 1), port.id)));
  source.hidden = !ports.length;
  if (input && !ports.includes(input)) selectInput(null);
  source.value = input?.id || '';
  if (!input) info.textContent = ports.length ? 'Choose a MIDI input above.' : 'No MIDI inputs found. Plug in a keyboard or use the on-screen keys.';
}
source.onchange = () => selectInput(access.inputs.get(source.value));
connect.onclick = async () => {
  if (access) {
    access.onstatechange = null;
    selectInput(null);
    access = null;
    source.hidden = true;
    connect.textContent = 'Connect MIDI';
    return;
  }
  connect.disabled = true;
  try {
    access = await navigator.requestMIDIAccess();
    access.onstatechange = listInputs;
    listInputs();
    connect.textContent = 'Disconnect MIDI';
  } catch {
    info.textContent = 'MIDI unavailable. Check browser permissions or use the on-screen keys.';
  } finally {
    connect.disabled = false;
  }
};
