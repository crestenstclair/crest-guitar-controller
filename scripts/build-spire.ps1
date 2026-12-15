param([string]$Game = 'C:\Program Files (x86)\Steam\steamapps\common\Slay the Spire 2', [switch]$Install)
$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try{
 $lib=Join-Path $Game 'data_sts2_windows_x86_64'
 if(!(Test-Path "$lib\sts2.dll")){throw 'Install Slay the Spire 2 or pass -Game with its Steam folder.'}
 $sdk=dotnet --list-sdks|select -Last 1
 if($sdk -notmatch '^(\S+) \[(.*)\]'){throw 'Install the .NET SDK.'}
 $compiler=Join-Path $Matches[2] "$($Matches[1])\Roslyn\bincore\csc.dll"
 $refs=@('sts2.dll','GodotSharp.dll','netstandard.dll','mscorlib.dll') + @(Get-ChildItem "$lib\System*.dll" -Name | Where-Object {$_ -notlike "*.Native.dll"})
 $refs=$refs|%{"/r:$lib\$_"}
 New-Item -Force -ItemType Directory obj/spire|Out-Null
 dotnet $compiler /nologo /target:library /nostdlib /optimize+ /out:obj/spire/CrestSpire.dll @refs TrainProtocol.cs mod/spire/*.cs
 if($LASTEXITCODE){throw 'CrestSpire build failed'}
 if($Install){
   $dest=Join-Path $Game 'mods\CrestSpire'
   New-Item -ItemType Directory -Force $dest|Out-Null
   Copy-Item obj/spire/CrestSpire.dll,mod/spire/CrestSpire.json -Destination $dest -Force
   Write-Host "Installed CrestSpire in $dest"
 }
}finally{Pop-Location}
