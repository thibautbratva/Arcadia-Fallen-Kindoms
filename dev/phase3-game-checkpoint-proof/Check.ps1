param([string]$JarBuild='C:\MinecraftFK\dev\phase2-product-build\build-7wq6d1')
$ErrorActionPreference='Stop'
$root='C:\MinecraftFK'
$jdk="$root\runtime\jdk-25\bin"
$java8='C:\Program Files\Java\jre1.8.0_503\bin\java.exe'
$out=Join-Path $PSScriptRoot ('proof-'+[Guid]::NewGuid().ToString('N'))
$classes=Join-Path $out 'classes'
[IO.Directory]::CreateDirectory($classes)|Out-Null
$fixture="$root\dev\phase2-config-stats\fixtures\game.example.json"
$store="$root\dev\phase2-pause-store\src\main\java\shop\arcadialife\fk\core\pause\PauseStore.java"
$legacy="$JarBuild\ArcadiaFK-Legacy-offline-QA.jar"; $modern="$JarBuild\ArcadiaFK-Modern-offline-QA.jar"
& "$jdk\javac.exe" -J-Xmx128m --release 8 -encoding UTF-8 -cp $legacy -d $classes $store "$PSScriptRoot\GameCheckpointProof.java"
if($LASTEXITCODE){throw 'Compile failed'}
$matrix=@(@($java8,$legacy,'legacy'),@("$jdk\java.exe",$legacy,'legacy'),@("$jdk\java.exe",$modern,'modern'))
foreach($run in $matrix){
 $save=Join-Path $out ([Guid]::NewGuid().ToString('N')); [IO.Directory]::CreateDirectory($save)|Out-Null
 & $run[0] -Xmx96m -cp "$classes;$($run[1])" GameCheckpointProof $fixture $save $run[2]
 if($LASTEXITCODE){throw 'Proof failed'}
}