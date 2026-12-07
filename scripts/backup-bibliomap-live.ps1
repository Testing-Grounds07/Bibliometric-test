param([Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference='Stop'
$privateRoot=[IO.Path]::GetFullPath('C:\Users\Austin\.bnr\bibliomap-live\backups\')
$backupPath=[IO.Path]::GetFullPath($Destination)
if (!$backupPath.StartsWith($privateRoot,[StringComparison]::OrdinalIgnoreCase) -or $backupPath -eq $privateRoot.TrimEnd('\')) {throw 'Choose a new private BiblioMap backup directory.'}
if (Test-Path -LiteralPath $backupPath) {throw 'The backup directory already exists.'}
$appRoot='C:\Users\Austin\Documents\Codex\Bibliometric-test'
$hostRoot='C:\Users\Austin\Documents\Codex\2026-10-07\ca\outputs\local-web-host'
$docker='C:\Users\Austin\AppData\Local\Programs\DockerDesktop\resources\bin\docker.exe'
$container='bibliomap-trial-neo4j'
$description=& $docker inspect $container | ConvertFrom-Json
if($LASTEXITCODE -ne 0 -or $description.Config.Image -ne 'neo4j:5.26.12-community') {throw 'Verify the current BiblioMap database image before backup.'}
$mount=$description.Mounts | Where-Object {$_.Destination -eq '/data'}
if($mount.Type -ne 'volume' -or $mount.Name -ne 'bibliomap-trial-neo4j-data') {throw 'The database data volume does not match the inspected BiblioMap volume.'}
$legacy=Get-NetTCPConnection -LocalPort 8094 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
$legacyProcess=if($legacy){Get-CimInstance Win32_Process -Filter "ProcessId=$($legacy.OwningProcess)"}
if($legacyProcess){
 $pidFile=Join-Path $appRoot '.trials\workspace-projects\service.pid'
 if(!(Test-Path -LiteralPath $pidFile) -or [int](Get-Content -LiteralPath $pidFile) -ne $legacyProcess.ProcessId -or $legacyProcess.CommandLine -notmatch 'scripts[\\/]workspace-projects-service\.mjs') {throw 'Port8094 is not owned by the recorded BiblioMap project service.'}
}
if(Get-NetTCPConnection -LocalPort 8086 -State Listen -ErrorAction SilentlyContinue) {throw 'Stop the protected service and drain its workers before taking this pre-cutover backup.'}
New-Item -ItemType Directory -Path $backupPath | Out-Null
$stopped=$false
$databaseReady=$true
try {
 if($legacyProcess){
  # Stop the verified service and its spawned scientific workers together.
  & taskkill.exe /PID $legacyProcess.ProcessId /T /F | Out-Null
  if($LASTEXITCODE -ne 0){throw 'Project writer process tree shutdown was not confirmed; no cold copy was attempted.'}
 }
 & $docker stop --time 60 $container | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Database shutdown failed.'}
 $stopped=$true
 # A cold copy includes both databases, transactions and system authentication.
 & $docker run --rm --user 0 --network none --mount "type=volume,source=$($mount.Name),target=/source,readonly" --mount "type=bind,source=$backupPath,target=/backup" --entrypoint bash 'neo4j:5.26.12-community' -c 'tar -czf /backup/neo4j-data.tar.gz -C /source .'
 if($LASTEXITCODE -ne 0){throw 'Cold database archive failed.'}
 Copy-Item -LiteralPath (Join-Path $hostRoot 'site\conservative-atlas') -Destination (Join-Path $backupPath 'site') -Recurse
 Copy-Item -LiteralPath (Join-Path $appRoot '.env.local') -Destination (Join-Path $backupPath 'legacy.env.private')
 $legacyArtifacts=Join-Path $backupPath 'legacy-artifacts';New-Item -ItemType Directory -Path $legacyArtifacts | Out-Null
 foreach($name in @('workspace-corpora','workspace-projects')){
  $source=Join-Path $appRoot ".trials\$name"
  if(Test-Path -LiteralPath $source){Copy-Item -LiteralPath $source -Destination (Join-Path $legacyArtifacts $name) -Recurse}
 }
 $runtimeConfig=Join-Path $appRoot '.trials\workspace-projects\runtime.json'
 if(Test-Path -LiteralPath $runtimeConfig){
  $runtimeValue=Get-Content -LiteralPath $runtimeConfig -Raw | ConvertFrom-Json
  if($runtimeValue.publicCollaborationMetadata){Copy-Item -LiteralPath $runtimeValue.publicCollaborationMetadata -Destination (Join-Path $legacyArtifacts 'collaboration-metadata.private')}
 }
 $protectedCopies=@{}
 foreach($name in @('artifacts','workspace','operator-workspace','config')){
  $source=Join-Path 'C:\Users\Austin\.bnr\bibliomap-live' $name
  if(Test-Path -LiteralPath $source){
   $protectedCopies[$name]=@(Get-ChildItem -LiteralPath $source -File -Recurse).Count
   Copy-Item -LiteralPath $source -Destination (Join-Path $backupPath "protected-$name") -Recurse
  }
 }
 $scripts=Join-Path $backupPath 'host';New-Item -ItemType Directory -Path $scripts | Out-Null
 Get-ChildItem -LiteralPath $hostRoot -File | Where-Object {$_.Extension -in @('.mjs','.ps1','.cmd') -or $_.Name -eq 'Public-URL.txt'} | ForEach-Object {Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $scripts $_.Name)}
 $archive=Get-Item -LiteralPath (Join-Path $backupPath 'neo4j-data.tar.gz')
 @{createdAt=[DateTime]::UtcNow.ToString('o');databaseImage=$description.Config.Image;dataVolume=$mount.Name;archiveBytes=$archive.Length;archiveSha256=(Get-FileHash -LiteralPath $archive.FullName -Algorithm SHA256).Hash;scope='Cold Neo4j data+system+transactions, hosted assets, legacy corpus scientific caches, private metadata/configuration and complete host script closure';protectedFileCounts=$protectedCopies} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $backupPath 'receipt.json') -Encoding utf8
 Write-Output "Matched pre-cutover backup saved: $backupPath"
} finally {
 if($stopped){
  $databaseReady=$false
  & $docker start $container | Out-Null
  for($attempt=0;$attempt -lt 30;$attempt++){
   & (Get-Command node.exe).Source "--env-file=$(Join-Path $appRoot '.env.local')" (Join-Path $PSScriptRoot 'check-live-database.mjs')
   if($LASTEXITCODE -eq 0){$databaseReady=$true;break}
   Start-Sleep -Seconds 1
  }
  if(!$databaseReady){throw 'Database recovery did not complete. Project service was not restarted; verify database readiness before restoring project access.'}
 }
 if($legacyProcess -and $databaseReady){& (Join-Path $appRoot 'scripts\start-workspace-projects.ps1')}
}
