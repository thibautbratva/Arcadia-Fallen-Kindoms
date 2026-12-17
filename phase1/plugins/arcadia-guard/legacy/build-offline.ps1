param(
    [string]$PandaJar = '',
    [string]$Jdk = 'C:\MinecraftFK\runtime\jdk-25'
)
$ErrorActionPreference='Stop'
$root=Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')
if (!$PandaJar) { $PandaJar=Join-Path $root 'work\panda\cache\patched_1.8.8.jar' }
$PandaJar=(Resolve-Path -LiteralPath $PandaJar).Path
$common=Join-Path $PSScriptRoot '../../common/src/main/java'
if (!(Test-Path -LiteralPath $common)) { $common=Join-Path $PSScriptRoot '../../common/main/java' }
Set-Location -LiteralPath $PSScriptRoot
$runId=[guid]::NewGuid().ToString('N')
$build=Join-Path $PSScriptRoot "build\offline\$runId"
$main=Join-Path $build 'main'
$checks=Join-Path $build 'checks'
New-Item -ItemType Directory -Force -Path $main,$checks | Out-Null
$javac=Join-Path $Jdk 'bin\javac.exe'
$java25=Join-Path $Jdk 'bin\java.exe'
$jar=Join-Path $Jdk 'bin\jar.exe'
$src=@(Get-ChildItem $common,'src\main\java' -Recurse -Filter *.java | Select-Object -ExpandProperty FullName)
& $javac --release 8 -Xlint:-options -encoding UTF-8 -proc:none -cp $PandaJar -d $main @src
if ($LASTEXITCODE) {exit $LASTEXITCODE}
$test=@(Get-ChildItem 'src\checks\java' -Recurse -Filter *.java | Select-Object -ExpandProperty FullName)
& $javac --release 8 -Xlint:-options -encoding UTF-8 -proc:none -cp "$PandaJar;$main" -d $checks @test
if ($LASTEXITCODE) {exit $LASTEXITCODE}
$cls='shop.arcadialife.fk.guard.legacy.GuardChecks'
& java -cp "$PandaJar;$main;$checks" $cls $checks
if ($LASTEXITCODE) {exit $LASTEXITCODE}
& $java25 -cp "$PandaJar;$main;$checks" $cls $checks
if ($LASTEXITCODE) {exit $LASTEXITCODE}
$out=Join-Path $build 'ArcadiaGuard-PandaSpigot-0.1.0.jar'
& $jar cf $out -C $main . -C 'src\main\resources' plugin.yml
if ($LASTEXITCODE) {exit $LASTEXITCODE}
& $java25 -cp "$PandaJar;$out;$checks" $cls $checks
if ($LASTEXITCODE) {exit $LASTEXITCODE}
$entries=& $jar tf $out
if ($LASTEXITCODE) {exit $LASTEXITCODE}
if ($entries -notcontains 'plugin.yml' -or ($entries -match '^(org/bukkit/|net/minecraft/|com/google/|.*GuardChecks.class)')) {throw 'JAR mal empaquete'}
Get-FileHash -LiteralPath $out | Format-List Hash,Path
