$ErrorActionPreference='Stop'
$root='C:\MinecraftFK'
$here=$PSScriptRoot
$jdk="$root\runtime\jdk-25\bin"
$common="$root\phase1\plugins\common\src\main\java\shop\arcadialife\fk\common"
$base="$here\work\$([guid]::NewGuid())"
$classes="$base\classes"
New-Item $classes -ItemType Directory -Force |Out-Null
$src=@("$common\Json.java","$common\AccessPolicy.java")+(Get-ChildItem "$here\shared\*.java" -File|ForEach-Object {$_.FullName})
& "$jdk\javac.exe" -J-Xmx128m -encoding UTF-8 -proc:none --release 25 -d $classes @src
if($LASTEXITCODE){throw 'shared compact API compile'}
& "$jdk\javac.exe" -J-Xmx128m -encoding UTF-8 -proc:none --release 25 -d "$base\checks" -cp $classes "$here\tests\EdgeChecks.java"
if($LASTEXITCODE){throw 'check compile'}
& "$jdk\java.exe" -Xmx96m -cp "$classes;$base\checks" shop.arcadialife.fk.edge.EdgeChecks
if($LASTEXITCODE){throw 'edge checks'}
$velocity="$root\downloads\velocity-4.4.1-1.jar"
$lib="$root\dev\phase2-platform\bots\work\26.3-bgy6kF\paper\libraries"
$api=((Get-ChildItem $lib -File -Recurse -Filter "*.jar").FullName -join ";")
$dist="$here\build"
New-Item $dist -ItemType Directory -Force | Out-Null
function Pack([string]$name,[string]$provider,[string]$cp,[string]$meta){
 $out="$base\$name"
 & "$jdk\javac.exe" -J-Xmx192m -encoding UTF-8 -proc:none --release 25 -cp "$classes;$cp" -d $out "$here\$provider\$name.java"
 if($LASTEXITCODE){throw "failed $name compile"}
 Copy-Item "$here\$provider\$meta" -Destination $out
 & "$jdk\jar.exe" --create --date=2026-01-01T00:00:00Z --file "$dist\$name-0.3.0-dev.jar" -C $out . -C $classes .
 if($LASTEXITCODE){throw "failed $name packaging"}
 (Get-FileHash "$dist\$name-0.3.0-dev.jar" -Algorithm SHA256).Hash+"  "+$name
}
Pack 'ArcadiaProxy' 'proxy' $velocity 'velocity-plugin.json'
Pack 'ArcadiaLobby' 'lobby' $api 'plugin.yml'
$qa="$base\checks"
& "$jdk\javac.exe" -J-Xmx128m -encoding UTF-8 -proc:none --release 25 -d $qa -cp "$dist\ArcadiaProxy-0.3.0-dev.jar;$velocity" "$here\tests\ProxyChecks.java"
if($LASTEXITCODE){throw 'proxy checks compile'}
& "$jdk\java.exe" -Xmx128m -cp "$qa;$dist\ArcadiaProxy-0.3.0-dev.jar;$velocity" shop.arcadialife.fk.edge.ProxyChecks
if($LASTEXITCODE){throw 'proxy event assertions'}
$fixture="$root\dev\phase3-integration\fixtures\lobby-proxy-ready.json"
& "$jdk\javac.exe" -J-Xmx128m -encoding UTF-8 -proc:none --release 25 -d $qa -cp "$classes" "$here\tests\Cross.java"
if($LASTEXITCODE){throw 'contract checks compile'}
& "$jdk\java.exe" -Xmx96m -cp "$qa;$classes" shop.arcadialife.fk.edge.Cross $fixture
if($LASTEXITCODE){throw 'contract checks'}
foreach($module in @('ArcadiaLobby','ArcadiaProxy')) {
 $entries=@(& "$jdk\jar.exe" tf "$dist\$module-0.3.0-dev.jar")
 if($LASTEXITCODE -or ($entries -match '(^|/)(QaSlots|Cross|EdgeChecks|ProxyChecks|FixtureGuard)|[.]env|[.]secret|(^|/)game[.]json|[.]java$')){throw 'packaging contamination'}
 if($entries -notcontains "shop/arcadialife/fk/edge/$module.class"){throw "missing $module"}
 $descriptor=if($module -eq 'ArcadiaProxy'){'velocity-plugin.json'}else{'plugin.yml'}
 if($entries -notcontains $descriptor){throw 'descriptor missing'}
}
"PASS two clean plugin packages, no fixture, sources or QA route"

