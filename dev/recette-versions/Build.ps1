$ErrorActionPreference='Stop'
$root='C:\MinecraftFK'
$p=$PSScriptRoot
$jdk="$root\runtime\jdk-25\bin"
$jar="$root\downloads\velocity-4.4.1-1.jar"
$tmp=Join-Path $p "work\build-$([guid]::NewGuid())"
New-Item -ItemType Directory -Force "$tmp\main","$tmp\test","$p\build"|Out-Null
& "$jdk\javac.exe" -J-Xmx128m -encoding UTF-8 -proc:none --release 25 -cp $jar -d "$tmp\main" "$p\src\Recette.java"
if($LASTEXITCODE){throw 'Compile Recette failed'}
& "$jdk\javac.exe" -J-Xmx128m -encoding UTF-8 -proc:none --release 25 -cp "$jar;$tmp\main" -d "$tmp\test" "$p\src\RecetteChecks.java"
if($LASTEXITCODE){throw 'Compile RecetteChecks failed'}
& "$jdk\java.exe" -Xmx128m -cp "$jar;$tmp\main;$tmp\test" shop.arcadialife.fk.qa.RecetteChecks
if($LASTEXITCODE){throw 'RecetteChecks failed'}
Copy-Item -LiteralPath "$p\src\velocity-plugin.json" -Destination "$tmp\main\velocity-plugin.json"
& "$jdk\jar.exe" cf "$p\build\ArcadiaRecetteVersions.jar" -C "$tmp\main" .
if($LASTEXITCODE){throw 'Packaging failed'}
