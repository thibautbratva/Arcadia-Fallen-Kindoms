param([string]$SourceRoot='C:\MinecraftFK')
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$jdk="$SourceRoot\runtime\jdk-25\bin"
$v="$SourceRoot\downloads\velocity-4.4.1-1.jar"
$run=Join-Path $PSScriptRoot ("build\run-"+[guid]::NewGuid().ToString('N'))
$classes=Join-Path $run 'main'
$tests=Join-Path $run 'test'
New-Item -ItemType Directory -Force -Path $classes,$tests | Out-Null
$common=@(Get-ChildItem 'plugins\common\src\main\java' -Recurse -Filter *.java | Select-Object -ExpandProperty FullName)
$proxy=@(Get-ChildItem 'plugins\arcadia-proxy\src\main\java' -Recurse -Filter *.java | Select-Object -ExpandProperty FullName)
& "$jdk\javac.exe" --release 8 -Xlint:-options -encoding UTF-8 -proc:none -d $classes @common
if($LASTEXITCODE){throw 'Compilation common échouée'}
& "$jdk\javac.exe" -encoding UTF-8 -proc:none -cp "$v;$classes" -d $classes @proxy
if($LASTEXITCODE){throw 'Compilation ArcadiaProxy échouée'}
$jar=Join-Path $PSScriptRoot 'build\ArcadiaProxy-0.1.0.jar'
& "$jdk\jar.exe" cf $jar -C $classes . -C 'plugins\arcadia-proxy\src\main\resources' velocity-plugin.json
if($LASTEXITCODE){throw 'Assemblage ArcadiaProxy échoué'}
& "$jdk\javac.exe" -encoding UTF-8 -proc:none -cp "$v;$jar" -d $tests 'tests\RouteChecks.java'
if($LASTEXITCODE){throw 'Compilation des fixtures échouée'}
& "$jdk\java.exe" -Xmx192m -cp "$v;$jar;$tests" shop.arcadialife.fk.proxy.RouteChecks $tests
if($LASTEXITCODE){throw 'Recette hors serveur échouée'}
& "$jdk\java.exe" -Xmx192m -cp "$v;$jar" "$SourceRoot\phase1\tests\ProxyTest.java"
if($LASTEXITCODE){throw 'Recette bootstrap phase1 échouée'}
$entries=& "$jdk\jar.exe" tf $jar
if($LASTEXITCODE -or $entries -notcontains 'velocity-plugin.json' -or ($entries -match 'RouteChecks|^com/velocitypowered/')){throw 'Entrées JAR inattendues'}
Get-FileHash -LiteralPath $jar | Format-List Hash,Path
