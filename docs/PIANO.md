# From guitar to piano

[Back to Crest](../README.md) · [Input adapter](../web/piano.mjs) · [Example page](../web/piano-demo.mjs) · [Tests](../tests/piano.test.mjs)

The most useful place to start is `Matcher.play(note, seconds)` in [engine.mjs](../web/engine.mjs). The guitar path estimates a pitch from audio. A MIDI keyboard already supplies the number that the matcher wants. Middle C is **60**.

## Play the example

If Crest is running, open [Piano rehearsal](http://127.0.0.1:49764/piano.html). For a standalone demo with Node 22 or 24, run this from the repository root and open the local URL it prints.

```sh
node scripts/piano.mjs
```

Press Ctrl+C to stop the server. The standalone demo requires no npm packages, .NET installation, game or audio interface.

1. Click **C4 → E4 → G4**, one key at a time. The prompt changes from **Select card 1** to **Confirm the play**.
2. Tap **E4** twice within 1.6 seconds. Look for **Confirmed in rehearsal**. Try waiting two seconds between E4s to see how timeouts work.
3. To try a physical keyboard, use desktop Chrome or Edge, choose **Connect MIDI**, grant permission and select the input. Play the same notes. Choose **Disconnect MIDI** when done.

The demo is silent and only updates this page. It never requests microphone access or calls the controller API. It reads individual key presses in order. A simultaneous chord may arrive as several quick notes. Sustain, dynamics and acoustic-piano transcription are outside this example.

![The example after C4 and E4. The gold key is G4, the final note in the selection phrase.](piano.png)

## Follow one phrase through the code

| Stage | What to look for |
| --- | --- |
| Input | [piano-demo.mjs](../web/piano-demo.mjs) routes clicks and the selected MIDI port into [piano.mjs](../web/piano.mjs). The adapter ignores pedal and clock messages, handles both note-off encodings, and filters repeated note-ons until release. |
| Timing | Browser timestamps arrive in milliseconds. The adapter divides by 1,000 and uses the same clock for `expire()`. Strict timing is off in the demo. |
| Selection | The focused triad has `steps: [60, 64, 67]`. [Matcher](../web/engine.mjs) reports progress, a miss, or a result with an action ID and timing errors. |
| Confirmation | A passing `card1` result switches the demo to the existing [targeting rows](../web/exercises.mjs). The `confirm` phrase is two separate E4s, MIDI 64. The demo simulates the selection acknowledgement locally. |

For a quick change, try `[60, 63, 67]` in the example. The middle key moves from E4 to E♭4 and the confirmation stays the same. The tests describe the original C major phrase, so update their expected pitches if you keep the change.

## Where to take it next

- **Build a hand.** Start with [newHand](../web/exercises.mjs) in `scale` or `triad` mode. Read the numeric `steps` and use [pitch](../web/music.mjs) to label the keys. Guitar `positions` describe a suggested fingering. Multiple strings can represent the same key.
- **Respect the keyboard range.** Pick a register that fits the player's keys, keep the octave in the comparison, and reserve unique starting pitches or explicit slot cues. [theory.mjs](../web/theory.mjs) contains the scale and spelling helpers.
- **Keep rehearsal separate.** Try more phrases and missed-note cases in the example first. For a future game integration, follow [app.mjs](../web/app.mjs) for hand changes, selection acknowledgement and fresh input. Use the host's existing focus, disarm and stale-state checks. A MIDI timestamp and the guitar audio clock have different origins.

Run the adapter tests from the repository root with Node 22 or 24. No packages or hardware are required.

```sh
node --test tests/piano.test.mjs
```
