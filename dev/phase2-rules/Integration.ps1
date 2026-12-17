$ErrorActionPreference = 'Stop'
$jdk = 'C:\MinecraftFK\runtime\jdk-25\bin'
$jre = 'C:\Program Files\Java\jre1.8.0_503\bin\java.exe'
$out = Join-Path $PSScriptRoot ('build\binding-' + [guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($out)
$dev = Split-Path $PSScriptRoot
$roots = @("$PSScriptRoot\src\main\java", "$PSScriptRoot\integration\src",
           "$dev\phase2-platform\core-spi\src\main\java",
           "$dev\phase2-config-stats\src\main\java")
$files = @(Get-ChildItem -LiteralPath $roots -Filter *.java -Recurse -File | ForEach-Object {$_.FullName})
$files += 'C:\MinecraftFK\phase1\plugins\common\src\main\java\shop\arcadialife\fk\common\Json.java'
& "$jdk\javac.exe" -J-Xmx128m --release 8 -encoding UTF-8 -Xlint:all,-options -Werror -d $out @files
if($LASTEXITCODE -ne 0){throw 'Compilation incorrecte'}
foreach($runtime in $jre, "$jdk\java.exe"){
    & $runtime -Xmx64m -cp $out shop.arcadialife.fk.core.binding.BindingChecks "$dev\phase2-config-stats\fixtures\game.example.json"
    if($LASTEXITCODE -ne 0){throw 'Tests incorrects'}
}