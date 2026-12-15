# Set up Crest Guitar Controller

**For the player** — Give a coding assistant [this link](https://github.com/crestenstclair/crest-guitar-controller/blob/main/SETUP.md) and tell it which games you own. You can also follow the [manual quick start](README.md#try-it-without-a-guitar).

**For the assistant** — Help me install and verify Crest locally. Start with a working rehearsal and let me do the playing. Follow the steps below.

## 1. Choose the setup

Ask one short question if my goal is unclear. Offer virtual guitar, piano rehearsal, Slay the Spire 2, Monster Train 2, or the optional WoW Forever Shaman companion. I can choose more than one. Ask for a game folder only if you cannot find it. Do not assume I own every game or have a particular audio interface.

- Leave all game clients under my control. Never start, close, focus, type into, automate or send input to a game, including during tests. Never run commands in WoW or operate it indirectly. Give me the manual steps instead.
- Do not enable live controls, open my microphone, connect a physical MIDI device, create a virtual controller or change my bindings. Use test mode or synthetic input for verification.
- Show the destination and scope of any install before writing to a game folder, installing software or a driver, or requesting elevation. Get my approval for those changes. Preserve existing files and settings. Never change system-wide execution policy.

## 2. Locate or get the source

Use the checkout I provided if it contains `CrestGuitarController.csproj`, `bindings.json`, `web/` and `scripts/`. Check for local changes and preserve them. Otherwise clone into an unused folder or extract the [source ZIP](https://github.com/crestenstclair/crest-guitar-controller/archive/refs/heads/main.zip). Read the local README and inspect the scripts you plan to run.

```powershell
git clone https://github.com/crestenstclair/crest-guitar-controller.git
Set-Location crest-guitar-controller
```

**Piano only** can skip the Windows host. Follow [Piano & MIDI](docs/PIANO.md) and run the isolated tests if Node is available. For any other choice, check Windows x64, desktop Chrome or Edge, and `dotnet --list-sdks` for a 10.x SDK. If missing, offer the [Microsoft .NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0). A runtime alone cannot build the source. On other platforms, explain the Windows requirement and offer the standalone piano example.

## 3. Verify offline

From the source root, use **one** of these paths. No installed games or drivers are needed.

- With Node 22 or 24 available, run `.\scripts\verify.ps1`. Expect a successful publish, host and offscreen overlay checks, and zero failed tests. The mock host needs port 49765. If it is occupied, identify the conflict and leave the existing process alone.
- Without Node, run the three commands below, checking that each succeeds. Report the JavaScript and HTTP tests as skipped.

```powershell
dotnet publish .\CrestGuitarController.csproj -c Release -o out
dotnet .\out\CrestGuitarController.dll --test
dotnet .\out\CrestGuitarController.dll --overlay-test
```

For virtual guitar, proceed to the handoff. For games, handle only the profiles I chose.

## 4. Prepare the selected integrations

Look for the game under `steamapps\common` in the default Steam installation and in libraries listed in Steam’s `steamapps\libraryfolders.vdf`. I can also use Steam → Manage → Browse local files. Resolve the path by checking the file below, then substitute the actual folder for the example.

| Game | File beneath the game folder | Build only |
| --- | --- | --- |
| Slay the Spire 2 | `data_sts2_windows_x86_64\sts2.dll` | `.\scripts\build-spire.ps1 -Game 'D:\SteamLibrary\steamapps\common\Slay the Spire 2'` |
| Monster Train 2 | `MonsterTrain2_Data\Managed\Assembly-CSharp.dll` | `.\scripts\build-mod.ps1 -Game 'D:\SteamLibrary\steamapps\common\Monster Train 2'` |

1. Build the requested mod first. Monster Train may download and verify the pinned BepInEx archive under `obj\bepinex`. If a digest or build fails, stop that installation and report the error. Keep working on any independent profiles.
2. Explain [the files the installer writes](docs/DEVELOPMENT.md#game-mods). If an existing Crest mod would be replaced, preserve a copy outside the game folder first. Never replace an unrelated loader. Wait for my install approval and for me to close the game myself.
3. Repeat the successful build command with `-Install` appended. Verify the installed DLL matches the one in `obj\spire` or `obj\mod` using `Get-FileHash`. Check the Spire manifest or Train loader is present. Tell me how to remove the plugin.
4. **WoW Shaman** has no Steam mod. Point me to the [separate manual guide](docs/SHAMAN.md). Explain the optional VIIPER library, USBip driver, elevation and possible reboot. Leave the installer, pad, bindings and all client steps to me. Do not run `--check-viiper` or any live input test.

## 5. Hand off to me

Report the source path, what passed or was skipped, installed files, backups and any remaining manual steps. Distinguish a successful build from testing in a real game.

- **Guitar** — Have me double-click `Start.cmd`, leave the console open, and open [Crest](http://127.0.0.1:49764/). Ask me to select **Find the Note → Test without guitar → Play answer** and look for **Card 1 correct**.
- **Deckbuilders** — Give me the selected game's first-launch instructions and the [first-card check](README.md#play-your-first-card). Explain that changing focus only pauses input and holding **F8** disarms it.
- **Piano or Shaman** — Give me the relevant rehearsal URL and one example gesture from its guide. Stop with all game output disabled.
