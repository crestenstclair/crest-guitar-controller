$ErrorActionPreference = "Stop"
Push-Location (Join-Path $PSScriptRoot "..")
try {
    dotnet publish -c Release -o out
    if ($LASTEXITCODE -ne 0) { throw "Publish failed" }
    dotnet out/CrestGuitarController.dll --test
    if ($LASTEXITCODE -ne 0) { throw "Host checks failed" }
    dotnet out/CrestGuitarController.dll --overlay-test
    if ($LASTEXITCODE -ne 0) { throw "Overlay checks failed" }
    $tests = Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' -File | Select-Object -ExpandProperty FullName
    if (!$tests) { throw "No tests found" }
    node --test @tests
    if ($LASTEXITCODE -ne 0) { throw "Tests failed" }
} finally { Pop-Location }
