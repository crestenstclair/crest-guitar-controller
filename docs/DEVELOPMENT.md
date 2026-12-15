# Building and testing Crest

[Quick start](../README.md) · [Playing guide](PLAYING.md) · [Piano example](PIANO.md) · [Shaman companion](SHAMAN.md)

## How a note becomes a card

| Component | Responsibility |
| --- | --- |
| [input.mjs](../web/input.mjs) and [worker.mjs](../web/worker.mjs) | Capture one audio channel, keep time and stream blocks to the recognizer. |
| [engine.mjs](../web/engine.mjs) | `Listener` detects attacks and pitches. `Matcher` scores the current phrase, including timing and retry rules. The [piano example](PIANO.md) starts at the matcher. |
| [exercises.mjs](../web/exercises.mjs), [drills.mjs](../web/drills.mjs) and [session.mjs](../web/session.mjs) | Deal prompts, keep them attached to cards, choose legal actions and build the overlay. |
| [app.mjs](../web/app.mjs) and [Program.cs](../Program.cs) | Handle rehearsal, current sessions, focus, input freshness and the disarm key. [bindings.json](../bindings.json) holds default keyboard mappings. |
| [TrainBridge.cs](../TrainBridge.cs) and [TrainProtocol.cs](../TrainProtocol.cs) | Carry state and commands over named pipes between the Windows host and the [two game mods](../mod/). |
| [ShamanPad.cs](../ShamanPad.cs) and [shaman-music.mjs](../web/shaman-music.mjs) | Handle the separate Shaman gesture recognizer and optional VIIPER output. |

## Offline checks

Use PowerShell at the source root on Windows x64 with the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) and [Node.js](https://nodejs.org/) 22 or 24. The host uses the ASP.NET Core and Windows Desktop frameworks. No game, hardware, npm install or driver is needed for the main checks.

```powershell
.\scripts\verify.ps1
```

This publishes to `out/`, checks the input rules and native structure layout, renders the overlay offscreen, and runs every `tests/*.test.mjs` file. The isolated `--test-host` on port 49765 uses simulated output and no game bridges. The [Windows workflow](../.github/workflows/windows.yml) runs these checks on pushes and pull requests. Proprietary game assemblies stay on your machine.

For the audio-free piano tests alone, run `node --test tests/piano.test.mjs` on any platform.

### Optional browser checks

After verification, use installed Chrome and `playwright-core`. These checks use generated audio and an isolated host. Run them one at a time because each uses port 49765.

```powershell
npm install --no-save --package-lock=false playwright-core@1.65.1
node scripts/verify-exercises.cjs
$env:CREST_EXERCISE_GAME = 'spire'
node scripts/verify-exercises.cjs
Remove-Item Env:CREST_EXERCISE_GAME
node scripts/verify-shaman-calibration.cjs
```

The optional `node scripts/verify-recordings.cjs` check also downloads individual [Tone.js instrument samples](https://github.com/nbrosowsky/tonejs-instruments). It assembles recorded guitar phrases for a simulated microphone. The check exercises calibration, navigation, targeting and confirmation without a live game.

For offline hand detection, run `dotnet out/CrestGuitarController.dll --detect PATH_TO_JPGS`. Prefix Monster Train 2 images with `2742830` and Slay the Spire 2 images with `2868840`. The output lists estimated card counts and horizontal positions normalized to a 540-pixel frame height.

## Game mods

Close the selected game before installing, updating or removing its mod. Find the folder in Steam under **Manage → Browse local files**. Omit `-Game` for the default library under `C:\Program Files (x86)\Steam\steamapps\common`. The examples below **only build**. Append `-Install` to the relevant command to write to the game folder. Back up any existing Crest mod you want to keep first.

### Slay the Spire 2

```powershell
.\scripts\build-spire.ps1 -Game 'D:\SteamLibrary\steamapps\common\Slay the Spire 2'
```

The compiler references the game's `data_sts2_windows_x86_64` directory. The install step copies `obj\spire\CrestSpire.dll` and [CrestSpire.json](../mod/spire/CrestSpire.json) into `mods\CrestSpire`. Enable the game's native mod loader and relaunch if it exits. Use single-player and expect a separate modded save profile. To disable, move that mod folder outside `mods`.

### Monster Train 2

```powershell
.\scripts\build-mod.ps1 -Game 'D:\SteamLibrary\steamapps\common\Monster Train 2'
```

The compiler uses `MonsterTrain2_Data\Managed` and the installed BepInEx loader. With no loader present, the script downloads [BepInEx 5.4.23.6 x64](https://github.com/BepInEx/BepInEx/releases/tag/v5.4.23.6) into `obj\bepinex` and checks its SHA-256 digest. Installation adds `winhttp.dll`, `doorstop_config.ini`, `.doorstop_version` and `BepInEx\` if required. The script stops if those paths conflict with another loader.

The plugin goes from `obj\mod\CrestTrain.dll` to `BepInEx\plugins\CrestTrain\CrestTrain.dll`. To disable Crest, move only the CrestTrain folder outside the plugins directory. Other plugins may rely on the loader.

### Package a Windows ZIP

After `verify.ps1` and a successful `build-spire.ps1`, run `python scripts/package.py out/Crest-Windows.zip` with Python 3. The archive contains the framework-dependent app, launcher, source, guides, compiled CrestSpire mod and checksums. It excludes Steam assemblies, BepInEx, drivers and recordings. Monster Train 2 still requires a local build. Extract the whole archive. A packaged app needs both the x64 ASP.NET Core and Windows Desktop **10** runtimes, or the full SDK.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Launcher exits or cannot build | Run `dotnet --list-sdks` and `dotnet --list-runtimes` in a new terminal. The source launcher needs the SDK. Use the folder containing the project file. |
| PowerShell blocks a script | Review the script and the origin of your download. If Windows marked a trusted file as downloaded, check that file's Properties → Unblock. Respect managed policies. |
| Browser cannot connect | Keep the terminal open and use the exact loopback address it prints. Use a single controller tab. Ports 49764 and 49767 are the main and separate Shaman servers. |
| No signal or wrong octave | Choose the dry interface channel, mute during gate calibration and check low E for E2. Stop listening before changing devices. Lower the gate for missed notes and reduce interface gain if clipping. |
| No labels | Verify the selected profile, **Hand overlay → Show**, mod directory and game version. For Monster Train try borderless or windowed mode. Rebuild the mod after incompatible game updates. |
| Card stays selected | A card needs separate confirmation. Check the game is focused and the target is legal. Pick high E twice within 1.6 seconds. Open B cancels. |
| Piano shows a blank keyboard | Use `node scripts/piano.mjs` and the address it prints. Opening the HTML file directly bypasses the local module server. |

## Local data and dependencies

- The browser stores device preferences, exercise settings, mappings and practice stats in local storage. The host may save the overlay preview at `%LOCALAPPDATA%\CrestGuitarController\train-preview.json`. Automatic hand detection processes game imagery locally.
- The optional Shaman recorder writes labeled WAVs under `%LOCALAPPDATA%\Crest Guitar Controller\recordings\shaman`. The optional [VIIPER and USBip setup](SHAMAN.md) is independent of deckbuilder and piano practice.
- Crest uses the YIN and FFT routines from the MIT-licensed fee[dB]ack note-detection plugin, formerly Slopsmith. The Shaman recognizer also uses HPS and per-string chord scoring. The [source revision](https://github.com/kipcd/feedBack-plugin-notedetect/blob/412433de3b2ff88f8367efe3f626bf8d2b26bde9/screen.js) and [MIT notice](../web/feedback-core.mjs) are retained in the module.

Offline checks cannot establish timing on your physical instrument or overlay alignment in a live game. Verify those manually in rehearsal.
