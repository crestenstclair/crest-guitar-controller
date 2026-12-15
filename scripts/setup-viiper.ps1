# Run once per Windows x64 PC. Both downloads are pinned to official releases.
[CmdletBinding()]
param([switch]$LibraryOnly)
$ErrorActionPreference = 'Stop'
if ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') { throw 'This build requires Windows x64.' }
$release = 'https://github.com/Alia5/VIIPER/releases/download/v0.9.0'
$driverRelease = 'https://github.com/vadimgrn/usbip-win2/releases/download/v.0.9.8.1'
function Get-VerifiedFile($url, $path, $sha) {
    if (!(Test-Path -LiteralPath $path) -or (Get-FileHash -LiteralPath $path).Hash -ne $sha) {
        Invoke-WebRequest -Uri $url -OutFile $path
    }
    if ((Get-FileHash -LiteralPath $path).Hash -ne $sha) { throw "Release checksum mismatch for $path" }
}
$zip = Join-Path $env:TEMP 'crest-libVIIPER-0.9.0.zip'
Get-VerifiedFile "$release/viiper-libVIIPER-windows-amd64.zip" $zip '341180d887a6d04f2b42a5d10c7743a9c84125272d99dfe5cf76a2a15ca1167c'
$dest = Join-Path $env:LOCALAPPDATA 'CrestGuitarController\VIIPER\0.9.0'
Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
Write-Output "Installed libVIIPER 0.9.0 in $dest"
if (!$LibraryOnly -and !(Get-PnpDevice -PresentOnly | Where-Object { $_.Status -eq 'OK' -and $_.HardwareID -contains 'ROOT\USBIP_WIN2\UDE' })) {
    $installer = Join-Path $env:TEMP 'USBip-0.9.8.1-x64.exe'
    Get-VerifiedFile "$driverRelease/USBip-0.9.8.1-x64.exe" $installer '38cad6d4432b52d5bb9409d9ad03b72fdffc4ada4cd3a48fbeca1a2752a8518a'
    if ((Get-AuthenticodeSignature $installer).Status -ne 'Valid') { throw 'Windows could not verify the installer signature.' }
    $p = Start-Process $installer -Verb RunAs -ArgumentList '/NORESTART','/COMPONENTS=main,client' -PassThru -Wait
    if ($p.ExitCode -ne 0) { throw "USBip setup returned $($p.ExitCode)." }
}
