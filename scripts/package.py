"""Package a previously verified Release build and its matching source tree."""
from pathlib import Path
import sys
import zipfile
import hashlib
root = Path(__file__).resolve().parents[1]
dest = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'Crest-Guitar-Controller-Windows-0.4.zip'
build = Path(sys.argv[2]) if len(sys.argv) > 2 else root / 'out'
files = {}
def add(source, target):
    data = source.read_bytes()
    if source.suffix == '.cmd':
        data = data.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
    files[target] = data

add(root/'Start.cmd', 'Start.cmd')
files['README.md'] = b"""# Crest Guitar Controller for Windows

Extract the entire ZIP and double-click **Start.cmd**. Install the x64 ASP.NET Core
and Windows Desktop runtimes for .NET 10, or install the [full .NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0).
Choose **Test without guitar** and **Play answer** in the local controller.

Read the [full guide](source/README.md), [setup prompt](source/SETUP.md) or
[piano example](source/docs/PIANO.md). Run source commands from the source folder.
The prebuilt CrestSpire mod is under mods/CrestSpire. Copy that folder into
the game's mods folder while Slay the Spire 2 is closed. Monster Train 2
requires a local build against your installed game.
"""
add(root/'scripts'/'setup-viiper.ps1','scripts/setup-viiper.ps1')
for name in ['CrestGuitarController.dll','CrestGuitarController.deps.json','CrestGuitarController.runtimeconfig.json','bindings.json']:
    add(build/name, 'app/'+name)
web_files = sorted(f for f in (root/'web').iterdir() if f.suffix in {'.mjs', '.css', '.html', '.svg'})
for file in web_files:
    add(build/'web'/file.name, 'app/web/'+file.name)
    assert files['app/web/'+file.name] == file.read_bytes()
assert files['app/bindings.json'] == (root/'bindings.json').read_bytes()
for name in ['CrestGuitarController.csproj', 'Program.cs', 'ShamanPad.cs', 'ShamanCalibration.cs', 'Overlay.cs', 'Fretboard.cs', 'Tracking.cs', 'Controller.cs', 'TrainBridge.cs', 'TrainProtocol.cs', 'bindings.json', 'README.md', 'Start.cmd', '.gitignore']:
    add(root/name, 'source/'+name)
for name in ['.gitattributes', 'SETUP.md', '.github/workflows/windows.yml',
             'docs/PLAYING.md', 'docs/PIANO.md', 'docs/DEVELOPMENT.md', 'docs/SHAMAN.md',
             'docs/rehearsal.png', 'docs/piano.png', 'mod/spire/CrestSpire.json']:
    add(root/name, 'source/'+name)
if (root/'LICENSE').is_file():
    add(root/'LICENSE', 'LICENSE')
    add(root/'LICENSE', 'source/LICENSE')
for file in web_files:
    add(file, 'source/web/'+file.name)
for pattern in ['scripts/*.ps1', 'scripts/*.py', 'scripts/*.cjs', 'scripts/*.mjs',
                'tests/*.test.mjs', 'mod/*.cs', 'mod/spire/*.cs']:
    for file in sorted(root.glob(pattern)):
        add(file, 'source/'+file.relative_to(root).as_posix())
add(root/'obj'/'spire'/'CrestSpire.dll','mods/CrestSpire/CrestSpire.dll')
add(root/'mod'/'spire'/'CrestSpire.json','mods/CrestSpire/CrestSpire.json')
files['SHA256SUMS.txt'] = ''.join(hashlib.sha256(v).hexdigest()+'  '+k+'\n' for k,v in sorted(files.items())).encode()
with zipfile.ZipFile(dest,'w',compression=zipfile.ZIP_DEFLATED) as z:
    for name,data in files.items():
        z.writestr('Crest-Guitar-Controller/'+name,data)
with zipfile.ZipFile(dest) as z:
    assert z.testzip() is None
print(dest,len(files),'files')
