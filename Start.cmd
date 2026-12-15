@echo off
setlocal
cd /d "%~dp0"
where dotnet >nul 2>nul
if errorlevel 1 goto needruntime
dotnet --list-runtimes | findstr /I /C:"Microsoft.AspNetCore.App 10." >nul
if errorlevel 1 goto needruntime
dotnet --list-runtimes | findstr /I /C:"Microsoft.WindowsDesktop.App 10." >nul
if errorlevel 1 goto needruntime
if exist "CrestGuitarController.csproj" (
  dotnet run --project CrestGuitarController.csproj -c Release --no-launch-profile -- %*
) else if exist "app\CrestGuitarController.dll" (
  dotnet "app\CrestGuitarController.dll" %*
) else (
  echo Extract the whole download before running Start.cmd.
  pause
  exit /b 1
)
if errorlevel 1 (
  echo Launch failed. Check the error above and the runtime section in README.md.
  pause
  exit /b 1
)
exit /b 0
:needruntime
echo Install .NET SDK 10 for source or ASP.NET Core and Windows Desktop runtimes 10 x64 for the packaged app.
echo https://dotnet.microsoft.com/en-us/download/dotnet/10.0
echo The regular Desktop Runtime alone does not include ASP.NET Core.
pause
exit /b 1
