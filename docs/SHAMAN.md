# WoW Forever · Enhancement Shaman

[Back to Crest](../README.md) · [Local rehearsal](http://127.0.0.1:49764/shaman.html) · [Optional installer](../scripts/setup-viiper.ps1)

This is a separate guitar-to-gamepad companion for the Windows **Forever** client. It uses a different recognizer from the deckbuilders. All client setup, controls and testing in the game belong to the player. An assistant can build the source and run the offline tests with the simulated pad.

## Rehearse first

1. Run **Start.cmd** and choose **WoW Shaman** in the header. You can also run `.\Start.cmd --shaman` for a separate [Shaman window](http://127.0.0.1:49767/shaman.html) alongside a deckbuilder session.
2. Select **Combat** or **Travel**, a tonic and a mode. Select a gesture to see its notes and suggested frets. Choose **Test selected gesture without guitar** to run a silent sample. This works without a driver or game.
3. For a guitar, choose your interface and channel. Use **Left / mono** for a mono source. For example, a FLOW 8 guitar on jack 6R uses Line 5/6 and **Right**. Click **Start listening** and check the pitch readout in rehearsal. **Mini view** keeps the legend and recent notes visible.

### Try these in C major

| Layer | Gesture | Intended action | Pad input |
| --- | --- | --- | --- |
| Combat | Strum G/B | Earth Shock | X |
| Combat | Pick B3 → D4 → G4 on the same frets | Target nearest enemy | Right bumper |
| Combat | Strum F | Healing Wave on yourself | Y |
| Combat | Pick the three F notes in order | Lightning Shield | B |
| Travel | Strum root-position C twice, with a gap | Toggle Auto Run | Left stick click |
| Travel | Strum the first or second inversion | Steer | Right stick |
| Travel | Repeat the low tonic | Short forward steps | Left stick |

Let the strings ring between picks. Change layers with **Travel** or **Combat**. The guide follows your tonic and mode. Strums and picked arpeggios use different gestures even when the frets are identical.

## Optional gamepad setup for the player

Only live gamepad output needs [VIIPER 0.9.0](https://github.com/Alia5/VIIPER/releases/tag/v0.9.0) and [usbip-win2 0.9.8.1](https://github.com/vadimgrn/usbip-win2/releases/tag/v.0.9.8.1). Review the installer before running it. It checks download hashes, unpacks the library into `%LOCALAPPDATA%\CrestGuitarController\VIIPER\0.9.0` and, if needed, verifies the driver installer signature and requests administrator approval. Windows may require a restart.

Run this once from the source folder in PowerShell on Windows x64.

```powershell
.\scripts\setup-viiper.ps1
```

With WoW closed, you can check Windows enumeration yourself using `.\Start.cmd --check-viiper`. This creates a real neutral virtual controller briefly. It is separate from the automated test suite.

When you are ready to play, choose **Start listening → Enable VIIPER**. In the game, enable the gamepad and assign the controls in the table. For the self-heal slot you can use a macro containing `/cast [@player] Healing Wave`. The companion checks for the foreground executable at `%ProgramFiles(x86)%\World of Warcraft\_forever_\Wow.exe`. Other paths and editions will not receive these gestures.

Hold **F8**, stop listening or close the companion to release the pad. The game owns its camera, bindings and Auto Run state. Turn off Auto Run in the game if it is still active.

## Calibrate expressions

Choose **Calibrate expressions**, select a move and choose **Record five takes**. Mute until **Play take 1 now** appears. Play one complete gesture, mute for at least two seconds and repeat when prompted. You can stop, resume, listen to or replace a take. Each attempt, including a miss, is stored as a labeled mono WAV under `%LOCALAPPDATA%\Crest Guitar Controller\recordings\shaman`.

**Check input gate against takes** replays the saved recordings at several thresholds. Apply the suggested gate to a new listening session. Keep personal recordings private.
