$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$jdk='C:\MinecraftFK\runtime\jdk-25\bin'
$shared='C:\MinecraftFK\phase1\plugins\common\src\main\java\shop\arcadialife\fk\common\Json.java'
$config='C:\MinecraftFK\dev\phase2-config-stats\src\main\java\shop\arcadialife\fk\core'
$match='C:\MinecraftFK\dev\phase2-rules\src\main\java\shop\arcadialife\fk\core\rules\Match.java'
$java8=(Get-Command java.exe).Source
$base=Join-Path $PSScriptRoot ('build\checks-'+[guid]::NewGuid().ToString('N'))
$classes=Join-Path $base 'classes'
[IO.Directory]::CreateDirectory($classes) | Out-Null
$sources=@(Get-ChildItem -LiteralPath .\src -Filter *.java -Recurse | ForEach-Object {$_.FullName})
& "$jdk\javac.exe" -J-Xmx128m --release 8 -encoding UTF-8 -Xlint:all,-options -Werror -d $classes $shared $match (Join-Path $config 'config\GameConfig.java') (Join-Path $config 'stats\StatsBook.java') @sources
if($LASTEXITCODE -ne 0){throw 'compilation failed'}
foreach($runtime in $java8, "$jdk\java.exe"){
    $testDir=Join-Path $base ([guid]::NewGuid().ToString('N'))
    [IO.Directory]::CreateDirectory($testDir) | Out-Null
    & $runtime -Xmx64m -cp $classes PauseChecks $testDir
    if($LASTEXITCODE -ne 0){throw 'pause-store checks failed'}
}
'OK '+$base