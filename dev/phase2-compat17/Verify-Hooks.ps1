param([string]$PandaJar='C:\MinecraftFK\dev\recette-versions\bot-loopback\work\1.8.9-MjHQXc\panda\cache\patched_1.8.8.jar')
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$jdk='C:\MinecraftFK\runtime\jdk-25\bin'
$java8='C:\Program Files (x86)\Common Files\Oracle\Java\java8path\java.exe'
if(-not (Test-Path -LiteralPath $PandaJar)){throw 'Panda 1.8.8 patched registry JAR missing'}
$run=Join-Path $root "build\hooks-$([guid]::NewGuid())"
New-Item -ItemType Directory -Force "$run\main","$run\test"|Out-Null
& "$jdk\javac.exe" -J-Xmx128m --release 8 -encoding UTF-8 -Xlint:-options -cp "$PandaJar" -d "$run\main" "$root\src\Legacy17Policy.java" "$root\src\Legacy17Listener.java"
if($LASTEXITCODE){throw 'Listener compile failed'}
& "$jdk\javac.exe" -J-Xmx128m --release 8 -encoding UTF-8 -Xlint:-options -cp "$run\main;$PandaJar" -d "$run\test" "$root\tests\HookChecks.java"
if($LASTEXITCODE){throw 'Fixture compile failed'}
foreach($java in @($java8,"$jdk\java.exe")){
  & $java -Xmx128m -cp "$run\main;$run\test;$PandaJar" shop.arcadialife.fk.compat17.HookChecks
  if($LASTEXITCODE){throw "Listener checks failed on $java"}
}
& "$jdk\jar.exe" cf "$root\build\ArcadiaCompat17-PandaListener.jar" -C "$run\main" .
if($LASTEXITCODE){throw 'Package failed'}
Get-FileHash -LiteralPath "$root\build\ArcadiaCompat17-PandaListener.jar" | Format-List Hash
