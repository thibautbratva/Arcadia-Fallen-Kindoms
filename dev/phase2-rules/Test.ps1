$ErrorActionPreference = 'Stop'
$jdk = 'C:\MinecraftFK\runtime\jdk-25\bin'
$jre = 'C:\Program Files\Java\jre1.8.0_503\bin\java.exe'
$out = Join-Path $PSScriptRoot ('build\checks-' + [guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($out)
$files = @(Get-ChildItem (Join-Path $PSScriptRoot 'src') -Filter *.java -Recurse -File | ForEach-Object {$_.FullName})
& "$jdk\javac.exe" -J-Xmx128m --release 8 -encoding UTF-8 -Xlint:all,-options -Werror -d $out @files
if($LASTEXITCODE -ne 0){throw 'Compilation incorrecte'}
foreach($runtime in $jre, "$jdk\java.exe"){
    & $runtime -Xmx64m -cp $out shop.arcadialife.fk.core.rules.RuleChecks
    if($LASTEXITCODE -ne 0){throw 'Tests incorrects'}
}
& "$jdk\javap.exe" -verbose -classpath $out shop.arcadialife.fk.core.rules.Match | Select-String 'major version'
if($LASTEXITCODE -ne 0){throw 'Bytecode incorrect'}