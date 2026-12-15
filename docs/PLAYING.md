# Playing with Crest

[Setup](../README.md) · [Exercises](#guitar-exercises) · [Slay the Spire 2](#slay-the-spire-2) · [Monster Train 2](#monster-train-2) · [Action reference](#play-a-turn) · [Pointer grid](#hands-free-menus)

## Start playing with a guitar

1. Double-click **Start.cmd**. Use the [local controller](http://127.0.0.1:49764/) in one browser tab.
2. Choose a game profile. You can practice with the game closed. For live play, install the matching [game mod](../README.md#connect-a-game) first and check that its labels appear.
3. Plug your guitar into a clean instrument input and use headphones. Choose the audio source and channel. Click **Start listening** and allow microphone access. If the browser hides device names until you grant permission, stop listening, choose the correct input and start again. The channel selector can use up to 16 channels when the browser and interface expose them. For a FLOW 8, route the dry guitar to an exposed USB channel.
4. Mute the strings, press **Set noise gate** and keep them muted for two seconds. Play an open low E and look for E2. If notes are missing, stop listening and lower the gate under **Input calibration**. A higher gate rejects more noise. Keep the game and the metronome out of the recorded signal.
5. Switch to the game. While listening, the overlay shows the beat, last recognized note, action feedback and available controls. Rehearse until the notes match what you played. Select **Enable game controls** in the controller, then return to the game. Try moving a selection left or right first.
6. Controls stay enabled during breaks and window switches. Return to the game to resume. A temporary interruption in audio or the local connection also pauses input until it recovers. Hold **F8** to disarm. **Stop listening** releases audio. **Quit controller** shuts down the local host.

## Guitar exercises

Select a game profile and choose one of 19 exercises. The controller saves your choice and settings in this browser. **New prompts** redraws the hand within the selected exercise. Completing a card redraws only that slot. A locked key and shape may have just one possible answer. On a miss, follow the retry message. Self-paced scales let you correct a single note.

| Exercise | What to play | Settings |
| --- | --- | --- |
| Find the Note | A single pitch, such as E on the A string, between frets 0 and 11 | Natural notes or include sharps and flats |
| Scales | Ascend from a random root on the indicated string to its octave | Major or minor, all seven modes, or one fixed mode |
| Three Notes per String | Ascend in one continuous scale, playing exactly three notes on each adjacent string. | Independent mode and range choices |
| Triad Arpeggios | Pick three notes in order. Em (1) is the tonic triad in E minor. | Key, scale and random or fixed inversion |
| CAGED Root Mapping | Pick the roots in the named form from low to high. | Key and C, A, G, E or D shape |
| CAGED Arpeggios | Pick one note per sounding string of the movable voicing. | Key, shape, major or minor and direction |
| Triad Voice Leading | Connect adjacent chords using the nearest inversion on the same string set. | Key, progression, three strings, pair or whole progression |
| Interval Finder | Play the start and the requested interval. | Interval, family or mixed selection and direction |
| Pentatonic Connections | Cross between minor pentatonic boxes. | Key, adjacent pair, two strings, six strings, full neck and direction |
| Scale Sequences | Move the starting degree of each group through the scale. | Thirds, fourths, groups of three or four, triads or sevenths, key, mode and direction |
| Chord-Tone Targeting | Play the indicated chord tone once per chord in the visual progression. | Key, progression and target |
| Spider Permutations | Assign fingers 1 to 4 to adjacent frets and repeat the order on each string. | Any of 24 permutations, string count and travel direction |
| String Skipping | Cross over the selected number of strings, then change fret. | Skip distance and direction |
| Pedal-Tone Sequences | Alternate a fixed tonic with moving notes in the scale. | Key, scale, low or high pedal |
| Alternate-Picking Bursts | Repeat one pitch with alternating strokes. | First stroke and 4, 6 or 8 picks |
| One-String Scales | Stay on the chosen string for an octave. | Key, scale, string and direction |
| Chromatic Displacement | Shift a four-fret pattern by one fret each time. | Two or three positions and direction |
| Diatonic Sixths | Play pairs a diatonic sixth apart through the scale. | Key, scale and direction |
| Seventh Arpeggios | Play the four tones of a diatonic seventh chord. | Degree, key, scale and direction |

### Reading the prompts

**Guided** shows the notes and fingering. **Assisted** gives the start and note names. **Independent** shows the instruction and starting location. **Recall** keeps the minimum register or hand-position cue needed to identify the phrase. **Show hint** temporarily reveals the answer. Find the Note keeps its fret hidden until you ask. In compact tablature, E is low E and e is high E. A label such as D7 means fret 7 on the D string.

**Card selection** normally follows the first pitch. Some settings produce fewer than ten distinct starting pitches. In those cases the controller shows a notice. Practice the selected card directly in rehearsal or virtual mode. With game controls enabled, pick the high E string at the card number first, then play the drill. For card 4, pick high E fret 4. The cue is separate from rhythm scoring and expires after ten seconds. Repeat the cue after a miss.

**Example** — In Chord-Tone Targeting, pick E, i – VI – III – VII and Third. The chords are Em → C → G → D. The targets are G → E → B → F♯. In Triad Voice Leading, the same first change on G, B and high E can be played at 9–8–7 then 9–8–8.

### Three Notes per String

**Two octaves** starts on low E or A. The root appears at notes 1, 8 and 15. For example, A natural minor from low E climbs from A2 through A3 to A4. Play **low E** 5–7–8, **A** 5–7–8, **D** 5–7–9, **G** 5–7–9 and **B** 6–8–10. **Full shape** starts on low E and adds three notes on high E, frets 7–8–10 in this example. Read the fret numbers under the notes. Each underline marks the root.

Compare the [two-octave example by Joe Rowley](https://www.joerowleymusic.co.uk/blog/shred-patterns-a-minor) with [GuitarScale’s six-string patterns](https://www.guitarscale.org/pdf/Major_scales_3_notes_per_string_shapes.pdf).

First inversion starts on the third, second inversion on the fifth. A standard guitar pickup measures pitch and octave. It cannot tell which string produced the same pitch, which finger you used, or which direction you picked. The virtual fretboard checks the string directly.

### Test without a guitar

Select **Test without guitar**, choose a card and click the virtual fretboard. The virtual guitar and its metronome start muted. Enable **Sound** only if you want to hear them. No exercise requires ear training or a backing track. The number keys 0–9 play those frets on the highlighted string. **Show hint** reveals the fret for Find the Note. **Play answer** feeds synthesized audio through the pitch detector. **Play in 5s** gives you time to switch to the game and watch the overlay. Virtual mode only scores the selected prompt, leaves practice statistics alone, and never opens the microphone or sends game input.

## Slay the Spire 2

Select **Slay the Spire 2** in the [local controller](http://127.0.0.1:49764/) and choose your exercise. Leave **Hand overlay → Show** checked. The green **Crest Rehearsal** header appears inside the game even with the microphone off. Select **Start listening**, then **Enable game controls**, and return to the game.

* **Select a card.** Play the exercise above the card. Red labels explain why a card is unavailable. A selected card stays in your hand and costs no energy until confirmed.
* **Aim and play.** The game marks a legal target. Open A moves right and open low E twice moves left when another target is available. Open B cancels. Pick open high E twice within 1.6 seconds to play. Defend and other cards that need no enemy use the same confirmation.
* **End turn.** Read the fretboard over the game before you start. The numbered dots give the picking order, with high E at the top and fret numbers across the neck. Pick open low E as the cue, then play from dot 1. The highlight advances with each correct note. For a scale, you can start on the indicated tonic in another playable octave. The guide follows that register through the final note.
* **Navigate.** On supported menus and the map, pick the high E fret beside a choice, then open high E twice to activate it. Open B clears the selection. F2 → F3 moves to the previous choice and F3 → F2 moves to the next.
* **Practice silently.** Select **Test without guitar** to use the virtual fretboard or **Play answer**. Virtual practice never sends a game command.

## Monster Train 2

With Crest running, select **Monster Train 2** and keep **Hand overlay → Show** checked. The game displays action labels in rehearsal even with the microphone off. Crest saves the last preview locally and restores it on startup. The controller shows **Action labels visible** when the game confirms it drew them. Uncheck **Show** to hide them.

1. Choose your exercise, select **Start listening** and then **Enable game controls**. Return to the battle. Look for the current floor, ember and actual hand. Complete the exercise over a card to select it. The card remains in hand.
2. While aiming, mute between picks. **Open low E twice** moves left. **Open A once** moves right. **F♯2 → F♯3** goes up one floor. Pick fret 2 on low E, then fret 4 on D. Reverse those two notes to go down. The same octave works before selecting a card. Look for **PLAY** on the selected position.
3. **B cancels** and keeps your prompt. **High E twice within 1.6 seconds** submits the play. Wait for the hand and ember count to update.

During deployment and battle, the game draws labels over cards and available actions. Blocked cards show the reason in red. Selecting a card replaces the hand prompts with targeting and cancellation controls. In rehearsal, completing a practice prompt redraws that slot without sending commands.

On supported menus, play **high E fret 1–10** as indicated beside the button to select it. Pick **open high E twice** to activate it or **open B** to cancel the selection. When no numbered choices appear, follow the navigation prompts.

## Play a turn

In either game, choose the exercise before starting the microphone. To change it later, stop listening first. Play the prompt for the card you want. Mute between phrases. Start on any beat and space the remaining notes by the subdivision. Timing is advisory unless **Require accurate rhythm to act** is checked. Select a card or action in the controller to inspect it.

| Action | Guitar phrase |
| --- | --- |
| Monster Train 2 unnumbered menu left / right | G2 F2 / G2 A♭2 |
| Numbered menu up / down | F2 → F3 / F3 → F2 (low E fret 1 and D fret 3) |
| Monster Train 2 unnumbered menu confirm / cancel | G2 B2 D3 / G2 B♭2 D3 |
| End deployment or end turn | Pick open low E, then complete the exercise on the button. |
| Deck | B2 A2 G2 |
| Map | B2 B2 C3 |
| Monster Train 2 floor up / down | F♯2 → F♯3 / F♯3 → F♯2 (low E fret 2 and D fret 4) |
| Monster Train 2 undo / close | B♭2 B2 / B♭2 G2 |
| Cycle overlay command pages | G2 A2 G2 |
| Add / remove a displayed slot | F2 G2 A2 / F2 G2 E2 |
| Restore automatic hand detection | F2 G2 F2 |
| Enter pointer grid (opt in for Monster Train 2) | B2 C3 D3 |

Each group of four turns includes a one-octave scale, a picked CAGED chord, a one-octave minor pentatonic in a named CAGED shape, and a two-string spider permutation in shuffled order. The exercise stays with the turn when you play a card, inspect the map or retry. Open low E starts the exercise. Its label then shows the next pitch, string and fret. All four End exercises are self-paced. If you miss a pitch, the guide holds your place and marks the note to retry in red. Open low E restarts the End exercise. After 15 seconds of inactivity the exercise releases the controls. After a missed CAGED arpeggio or spider note, you can also pause for 1.2 seconds and play a different action. While aiming, cancel with open B to return to the hand. In **Test without guitar**, select **End turn** and use the fretboard or **Play answer**.

The Monster Train 2 exercises reserve A2 for card prompts. Map, Draw pile, Discard pile, Exhaust pile, Focus HUD and Eaten pile now start with B2 B2. See **Navigation & actions** for the full phrases.

Use the game’s own selection feedback to decide what to do next. Monster Train 2 uses F for the current context action. Its starter keys come from the installed game’s default mappings. Slay the Spire 2 sends commands directly to the mod and displays the game response.

## Hands-free menus

In Monster Train 2 the pointer grid starts off. Check **Allow pointer grid** before listening if you want to use it. Entering the grid suspends card commands until you exit with **open B (B3)** or click. The last command stays visible in Crest and on the live card overlay. “Sent” means Windows accepted the key. If a key is blocked, the card keeps its prompt for another try.

The grid overlays the selected game. Play a cell’s note to move the pointer to that cell and subdivide again. Pick the center cell to keep refining around the same point. Mute before playing the next note. Grid mode uses individual notes and suspends rhythm enforcement.

| Left | Center | Right |
| --- | --- | --- |
| E2 | F2 | G2 |
| A2 | B2 | C3 |
| D3 | E3 | F3 |

G3 clicks and exits. A3 goes back one level. B3 exits. C4 right-clicks and exits. D4 scrolls up and E4 scrolls down. The grid checks the foreground window and the window under the point. Dragging is unsupported.

## What the overlay sees

The Monster Train 2 plugin reads Unity hand and combat state and uses the game's own selection, target, cancel and submit methods. The host receives game state even when the game is in the background. Live actions require a matching, focused game and an enabled session. The controller rejects a changed hand, floor or target between recognition and submission. If the plugin is missing, card controls are unavailable.

CrestSpire reads the current Godot screen, hand, energy, costs and legal targets. Cards and menu choices are staged by identity. The mod checks the current state again before playing or activating anything. A disconnected mod disables game actions.
