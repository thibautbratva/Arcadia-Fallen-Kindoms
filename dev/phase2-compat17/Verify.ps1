param([string]$PandaJar='C:\MinecraftFK\dev\recette-versions\bot-loopback\work\1.8.9-MjHQXc\panda\cache\patched_1.8.8.jar')
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$jdk='C:\MinecraftFK\runtime\jdk-25\bin'
$java8='C:\Program Files (x86)\Common Files\Oracle\Java\java8path\java.exe'
$run=Join-Path $root "build\run-$([guid]::NewGuid())"
New-Item -ItemType Directory -Force "$run\main","$run\test","$run\registry"|Out-Null
& "$jdk\javac.exe" -J-Xmx128m --release 8 -encoding UTF-8 -Xlint:-options -d "$run\main" "$root\src\Legacy17Policy.java"
if($LASTEXITCODE){throw 'Policy compile failed'}
& "$jdk\javac.exe" -J-Xmx128m --release 8 -encoding UTF-8 -Xlint:-options -cp "$run\main" -d "$run\test" "$root\tests\PolicyChecks.java"
if($LASTEXITCODE){throw 'Test compile failed'}
foreach($java in @($java8,"$jdk\java.exe")){
  & $java -Xmx128m -cp "$run\main;$run\test" shop.arcadialife.fk.compat17.PolicyChecks
  if($LASTEXITCODE){throw "Policy checks failed on $java"}
}
if(-not (Test-Path -LiteralPath $PandaJar)){throw 'Panda 1.8.8 patched registry JAR missing'}
& "$jdk\javac.exe" -J-Xmx128m -encoding UTF-8 -d "$run\registry" -cp "$run\main;$PandaJar" "$root\tests\PandaRegistryAudit.java"
if($LASTEXITCODE){throw 'Panda audit compile failed'}
& "$jdk\java.exe" -Xmx128m -cp "$run\main;$run\registry;$PandaJar" PandaRegistryAudit
if($LASTEXITCODE){throw 'Panda registry audit failed'}
& "$jdk\jar.exe" cf "$root\build\ArcadiaCompat17.jar" -C "$run\main" .
if($LASTEXITCODE){throw 'Package failed'}
Get-FileHash -LiteralPath "$root\build\ArcadiaCompat17.jar","$PandaJar" | Format-Table Hash,Path
