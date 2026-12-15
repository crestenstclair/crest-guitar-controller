param([string]$Game = 'C:\Program Files (x86)\Steam\steamapps\common\Monster Train 2', [switch]$Install)
$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  $lib=Join-Path $Game 'MonsterTrain2_Data\Managed'
  if(!(Test-Path "$lib\Assembly-CSharp.dll")){throw 'Point -Game at the installed Monster Train 2 directory.'}
  $loader=Join-Path $Game 'BepInEx\core\BepInEx.dll'
  if(!(Test-Path $loader)){
    $cache=Join-Path $PWD 'obj\bepinex'
    $zip=Join-Path $cache 'bep.zip'
    New-Item -ItemType Directory -Force $cache|Out-Null
    if(!(Test-Path $zip)){
      Invoke-WebRequest 'https://github.com/BepInEx/BepInEx/releases/download/v5.4.23.6/BepInEx_win_x64_5.4.23.6.zip' -OutFile $zip
    }
    if((Get-FileHash $zip).Hash -ne '6c57a714a892efb4e9e1fef63d608a3391f30ec984031c465404e4ee381a0755'){throw 'Unexpected BepInEx archive digest'}
    $src=Join-Path $cache 'unpacked'
    Expand-Archive -LiteralPath $zip -DestinationPath $src -Force
    $loader=Join-Path $src 'BepInEx\core\BepInEx.dll'
  }
  $sdk=(dotnet --list-sdks | Select-Object -Last 1)
  if($sdk -notmatch '^(\S+) \[(.*)\]'){throw 'Install the .NET SDK first.'}
  $compiler=Join-Path $Matches[2] "$($Matches[1])\Roslyn\bincore\csc.dll"
  $refs=@('mscorlib','System','System.Core','netstandard','Newtonsoft.Json','Assembly-CSharp','Assembly-CSharp-firstpass','UnityEngine','UnityEngine.CoreModule','UnityEngine.TextRenderingModule','UnityEngine.IMGUIModule','UnityEngine.JSONSerializeModule','UnityEngine.UI','UnityEngine.UIModule','UnityEngine.InputLegacyModule','Unity.TextMeshPro') | ForEach-Object {"/r:$lib\$_.dll"}
  New-Item -ItemType Directory -Force 'obj\mod'|Out-Null
  dotnet $compiler /nologo /target:library /nostdlib /optimize+ /out:obj\mod\CrestTrain.dll "/r:$loader" @refs TrainProtocol.cs mod\CrestTrain.cs mod\ActionOverlay.cs
  if($LASTEXITCODE){throw 'CrestTrain compile failed'}
  if($Install){
    if($src){
      $files=@('winhttp.dll','doorstop_config.ini','.doorstop_version','BepInEx')
      foreach($name in $files){if(Test-Path (Join-Path $Game $name)){throw "Existing $name found. Refusing to overwrite another loader."}}
      foreach($name in $files){Copy-Item -LiteralPath (Join-Path $src $name) -Destination $Game -Recurse}
    }
    $target=Join-Path $Game 'BepInEx\plugins\CrestTrain'
    New-Item -ItemType Directory -Force $target|Out-Null
    Copy-Item 'obj\mod\CrestTrain.dll' -Destination $target -Force
    Write-Host "Installed CrestTrain in $target. Restart Monster Train 2 to load it."
  }
}finally{Pop-Location}
