@echo off
cd /d "%~dp0"
echo Twitch Trader - private local session. Close this window to stop.
echo Use your Twitch developer app details. Never enter your Twitch password.
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $id=Read-Host 'Twitch Client ID'; $secret=Read-Host 'Twitch Client Secret' -AsSecureString; @($id, [Net.NetworkCredential]::new('', $secret).Password) | node.exe local.ts --twitch; exit $LASTEXITCODE"
if errorlevel 1 pause
