param([Parameter(Mandatory=$true)][string]$ClientId,[Parameter(Mandatory=$true)][string]$Logins)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$env:WRANGLER_SEND_METRICS='false'
$env:WRANGLER_HIDE_BANNER='true'
$env:WRANGLER_LOG='error'
$host.UI.RawUI.WindowTitle='Twitch Trader - Cloudflare private beta'
Write-Host "Twitch Trader - private beta setup"
Write-Host "Invited Twitch logins - $Logins"
Write-Host "This checks Twitch and replaces the beta Worker secret on Cloudflare."
$stage='input'
try {
  $secure=Read-Host 'New Twitch app Client Secret (masked)' -AsSecureString
  $secret=[Net.NetworkCredential]::new('',$secure).Password.Trim()
  if($ClientId -cnotmatch '^[a-z0-9]{30}$' -or $secret -cnotmatch '^[a-z0-9]{30}$'){throw 'format'}
  $stage='Twitch app authentication'
  $grant=Invoke-RestMethod -Method Post -Uri 'https://id.twitch.tv/oauth2/token' -MaximumRedirection 0 -Body @{client_id=$ClientId;client_secret=$secret;grant_type='client_credentials'}
  $headers=@{'Client-Id'=$ClientId;Authorization=('Bearer '+$grant.access_token)}
  $stage='Twitch invitation verification'
  $names=@($Logins.ToLowerInvariant().Split(',')|ForEach-Object {$_.Trim()}|Sort-Object -Unique)
  if(!$names.Count -or $names.Count -gt 20 -or ($names | Where-Object {$_ -cnotmatch '^[a-z0-9_]{1,25}$'})){throw 'names'}
  $people=(Invoke-RestMethod -Headers $headers -MaximumRedirection 0 -Uri ('https://api.twitch.tv/helix/users?login='+($names -join '&login='))).data
  $ids=@(foreach($login in $names){
    $person=@($people|Where-Object {$_.login -ceq $login})
    if($person.Count -ne 1 -or $person[0].id -notmatch '^[1-9][0-9]*$'){throw 'unverified'}
    [string]$person[0].id
  })
  $config=@{client=$ClientId;secret=$secret;ids=$ids}
  if(Test-Path .local/roster.json){
    $roster=@((Get-Content .local/roster.json -Raw|ConvertFrom-Json).top.login)
    if($roster.Count -eq 20 -and !($roster|Where-Object {$_ -cnotmatch '^[a-z0-9_]{1,25}$'})){$config.roster=$roster}
  }
  $stage='Cloudflare Worker secret upload'
  $config | ConvertTo-Json -Compress | & .\node_modules\.bin\wrangler.cmd secret put BETA_AUTH --config wrangler.jsonc *> $null
  if($LASTEXITCODE -ne 0){throw 'upload'}
  Write-Host 'Verified Twitch invites and saved the Cloudflare Worker secret.'
  Start-Sleep -Seconds 4
} catch {
  Write-Host "Setup failed during $stage. No credentials are shown."
  Read-Host 'Press Enter to close' | Out-Null
  exit 1
}
