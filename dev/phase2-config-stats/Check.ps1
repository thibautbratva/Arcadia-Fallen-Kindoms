$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$jdk='C:\MinecraftFK\runtime\jdk-25\bin'
$shared='C:\MinecraftFK\phase1\plugins\common\src\main\java\shop\arcadialife\fk\common\Json.java'
$java8=(Get-Command java.exe).Source
$classes=Join-Path $PSScriptRoot ('build\checks-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($classes) | Out-Null
$sources=@(Get-ChildItem -LiteralPath .\src -Filter *.java -Recurse | ForEach-Object {$_.FullName})
& "$jdk\javac.exe" -J-Xmx128m --release 8 -encoding UTF-8 -Xlint:all,-options -Werror -d $classes $shared @sources
if($LASTEXITCODE -ne 0){throw 'compilation failed'}
foreach($runtime in $java8, "$jdk\java.exe"){
    & $runtime -Xmx64m -cp $classes RestoreChecks
    if($LASTEXITCODE -ne 0){throw 'restore checks failed'}
    & $runtime -Xmx64m -cp $classes ConfigChecks
    if($LASTEXITCODE -ne 0){throw 'checks failed'}
    & $runtime -Xmx64m -cp $classes shop.arcadialife.fk.core.config.ApiChecks
    if($LASTEXITCODE -ne 0){throw 'HTTP checks failed'}
}
'OK '+$classes