[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Destination,
  [Parameter(Mandatory)][string]$NodeZip,
  [Parameter(Mandatory)][string]$NodeChecksums
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$zip = (Resolve-Path -LiteralPath $NodeZip).Path
$checksums = (Resolve-Path -LiteralPath $NodeChecksums).Path
$archiveName = [IO.Path]::GetFileName($zip)
if ($archiveName -notmatch '^node-v24\.\d+\.\d+-win-x64\.zip$') {
  throw 'Provide a Node.js 24 Windows x64 archive from the official release.'
}
$pattern = '(?m)^([a-fA-F0-9]{64})\s+\*?' + [regex]::Escape($archiveName) + '\s*$'
$expected = [regex]::Match((Get-Content -LiteralPath $checksums -Raw), $pattern).Groups[1].Value
if (!$expected -or (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expected) {
  throw 'Node.js archive SHA-256 does not match the official checksums.'
}

Push-Location -LiteralPath $repo
try {
  $dirty = git status --porcelain
  if ($LASTEXITCODE -ne 0 -or $dirty) { throw 'Build the test ZIP from a clean Git commit.' }
  $sha = git rev-parse HEAD
  if ($LASTEXITCODE -ne 0) { throw 'Cannot identify the source commit.' }
  $version = (Get-Content -LiteralPath package.json -Raw | ConvertFrom-Json).version
  $destinationPath = (New-Item -Type Directory -Force -Path $Destination).FullName
  $output = Join-Path $destinationPath "Morning_Grove_Pet_Run_Windows_Test_v$version.zip"
  if (Test-Path -LiteralPath $output) { throw "Package already exists at $output" }

  npm run verify
  if ($LASTEXITCODE -ne 0) { throw 'Project verification failed.' }
  $temp = New-Item -Type Directory -Path (Join-Path ([IO.Path]::GetTempPath()) "grove-package-$([guid]::NewGuid())")
  $stage = New-Item -Type Directory -Path (Join-Path $temp.FullName 'app')
  $runtime = New-Item -Type Directory -Path (Join-Path $stage.FullName runtime)
  $licenses = New-Item -Type Directory -Path (Join-Path $stage.FullName licenses)
  $modules = New-Item -Type Directory -Path (Join-Path $stage.FullName node_modules)
  Expand-Archive -LiteralPath $zip -DestinationPath (Join-Path $temp.FullName 'node')
  $official = Join-Path (Join-Path $temp.FullName 'node') ([IO.Path]::GetFileNameWithoutExtension($zip))
  Copy-Item -LiteralPath (Join-Path $official 'node.exe') -Destination $runtime.FullName
  Copy-Item -LiteralPath (Join-Path $official 'LICENSE') -Destination (Join-Path $licenses.FullName 'node-LICENSE')
  Copy-Item -LiteralPath dist -Destination $stage.FullName -Recurse
  $tracked = git -c core.quotePath=false ls-files -- packages services docs
  if ($LASTEXITCODE -ne 0) { throw 'Cannot enumerate package sources.' }
  foreach ($file in $tracked) {
    $target = Join-Path $stage.FullName $file
    $null = New-Item -Type Directory -Force -Path (Split-Path -Parent $target)
    Copy-Item -LiteralPath $file -Destination $target
  }
  Copy-Item -LiteralPath README.md,scripts/windows/launcher.mjs,scripts/windows/Start_Game.cmd -Destination $stage.FullName
  Copy-Item -LiteralPath node_modules/ws -Destination $modules.FullName -Recurse
  foreach ($library in @('ws','phaser','react','react-dom','scheduler','eventemitter3')) {
    $license = Get-ChildItem -LiteralPath "node_modules/$library" -Filter 'LICENSE*' -File | Select-Object -First 1
    if (!$license) { throw "Missing license for $library" }
    Copy-Item -LiteralPath $license.FullName -Destination (Join-Path $licenses.FullName "$library-$($license.Name)")
  }
  @{name='morning-grove-pet-run-windows-test';version=$version;private=$true;type='module'} |
    ConvertTo-Json | Set-Content -LiteralPath (Join-Path $stage.FullName 'package.json') -Encoding utf8NoBOM
  @{version=$version;sourceCommit=$sha;nodeArchive=$archiveName;nodeArchiveSha256=$expected.ToLowerInvariant();test=$true} |
    ConvertTo-Json | Set-Content -LiteralPath (Join-Path $stage.FullName 'RELEASE.json') -Encoding utf8NoBOM
  Compress-Archive -Path (Join-Path $stage.FullName '*') -DestinationPath $output -CompressionLevel Optimal
  $hash=(Get-FileHash -LiteralPath $output -Algorithm SHA256).Hash.ToLowerInvariant()
  "$hash  $([IO.Path]::GetFileName($output))" | Set-Content -LiteralPath "$output.sha256" -Encoding ascii
  Get-Item -LiteralPath $output | Select-Object FullName,Length
  Write-Output "SHA-256 $hash"
} finally {
  Pop-Location
}
