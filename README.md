# <img src="web/mark.svg" width="34" alt=""> Crest Guitar Controller

Play a scale to pick a card. Pick open A to move the target right. Play high E twice to commit.

Crest turns guitar practice into controls for **Slay the Spire 2** and **Monster Train 2**. It shows an exercise over each card, listens for the notes, and follows your hand as it changes. There are 19 exercises, from finding one note to connecting triad inversions. Everything runs locally on Windows.

[Setup prompt](SETUP.md) · [Playing guide](docs/PLAYING.md) · [Piano & MIDI example](docs/PIANO.md) · [WoW Shaman](docs/SHAMAN.md) · [Build & test](docs/DEVELOPMENT.md)

![Card 1 in rehearsal. A, B and C are complete. The next note is D on fret 5 of the A string.](docs/rehearsal.png)

*Three notes into A minor. The numbered dots show picking order. Gold marks the next note.*

## Try it without a guitar

You need **Windows x64**, the [**.NET 10 SDK**](https://dotnet.microsoft.com/download/dotnet/10.0) and desktop Edge or Chrome. You can leave the games closed. No mod, driver, microphone or account is needed for rehearsal.

1. [Download the source ZIP](https://github.com/crestenstclair/crest-guitar-controller/archive/refs/heads/main.zip) and extract it, or clone the repo. Open the folder containing `Start.cmd`.
2. Double-click **Start.cmd**. Leave the terminal open. If the browser doesn't open, visit [127.0.0.1:49764](http://127.0.0.1:49764/).
3. Choose either game profile, select **Find the Note**, then **Test without guitar**. Click **Play answer**. Look for **Card 1 correct** and a new prompt. Try **Show hint** and click the highlighted fret yourself.

Virtual practice starts muted and sends no game input. To try keys instead, open the [piano rehearsal](docs/PIANO.md).

## Set up with an assistant

Paste this into a coding assistant that can work on your PC. The [full setup prompt](SETUP.md) covers custom Steam libraries, optional installs, verification and rollback.

```text
Set up Crest Guitar Controller on this computer using
https://github.com/crestenstclair/crest-guitar-controller/blob/main/SETUP.md
Ask which games or rehearsal mode I want. Build and check it first.
Show me what will change before installing mods or drivers.
Leave all games and real input under my control.
```

## Connect a game

Install only the mod you want. Close that game first. Run the matching command in PowerShell from the **source folder**. Both scripts compile against your own installed game files. Omit `-Install` for a build that leaves the game folder alone.

| Game | Install command | First check |
| --- | --- | --- |
| [Slay the Spire 2](docs/PLAYING.md#slay-the-spire-2) | `.\scripts\build-spire.ps1 -Install` | Enable mods, relaunch if prompted and look for **Crest Rehearsal**. Use single-player. The game keeps modded saves separate. |
| [Monster Train 2](docs/PLAYING.md#monster-train-2) | `.\scripts\build-mod.ps1 -Install` | The installer adds BepInEx 5 if missing. Launch the game and look for **Action labels visible** in Crest. |
| [WoW Forever · Enhancement Shaman](docs/SHAMAN.md) | Optional, separate virtual gamepad setup | Open **WoW Shaman** and try **Test selected gesture without guitar** first. |

Both build scripts default to the standard Steam library on the C drive. For another library, pass the full game folder, for example `-Game 'D:\SteamLibrary\steamapps\common\Monster Train 2'`. [Install locations, removal and troubleshooting](docs/DEVELOPMENT.md#game-mods)

### Play your first card

1. Choose the matching game and keep **Hand overlay → Show** checked. Connect a clean guitar signal, choose the audio source and channel, then **Start listening**. Use headphones.
2. Mute the strings, click **Set noise gate** and wait two seconds. Pick open low E. Check that Crest hears **E2** before enabling anything.
3. Choose **Enable game controls** and return to the game. Play the exercise above a card to select it. Move left with low E twice or right with A once. Open B cancels. **Two high E picks within 1.6 seconds** confirm the play.

**Hold F8 to disarm.** Switching windows pauses input. It resumes when you return to the selected game. **Stop listening** releases the microphone. **Quit controller** stops the local server.

[All exercises](docs/PLAYING.md#guitar-exercises) · [Turn and menu controls](docs/PLAYING.md#play-a-turn) · [Problems with input or mods](docs/DEVELOPMENT.md#troubleshooting)

## Adapt it for piano

The phrase matcher already accepts MIDI numbers and timestamps. The [piano example](docs/PIANO.md) feeds **C4 → E4 → G4** into that same matcher, then waits for a separate confirmation. Try the on-screen keys or a MIDI keyboard. This example stays in rehearsal. The guitar controller and its game bindings are unchanged.

From the source folder, run `node scripts/piano.mjs` with Node 22 or 24 and open the printed link. This standalone example runs without Windows, .NET or npm packages.

## Project notes

The browser processes audio locally. It stores preferences and practice stats in your browser. The optional Shaman calibration tool saves labeled WAVs on your PC. See [local data and dependencies](docs/DEVELOPMENT.md#local-data-and-dependencies) for paths and credits.

Crest is an independent project released under the [MIT License](LICENSE). Game files, loaders, drivers and personal recordings are excluded from the repo. The note detector retains the [fee[dB]ack contributors’ MIT notice](web/feedback-core.mjs).
