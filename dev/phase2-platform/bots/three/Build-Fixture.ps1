$ErrorActionPreference='Stop'
$p=$PSScriptRoot
$jdk='C:\MinecraftFK\runtime\jdk-25\bin'
$v='C:\MinecraftFK\downloads\velocity-4.4.1-1.jar'
$src='C:\MinecraftFK\dev\route-slots\plugins'
$f="$src\arcadia-proxy\src\main\java\shop\arcadialife\fk\proxy\ArcadiaProxy.java"
$f2="$src\arcadia-proxy\src\main\java\shop\arcadialife\fk\proxy\QaSlots.java"
$common="$src\common\src\main\java\shop\arcadialife\fk\common"
$tmp=Join-Path $p "work\build-$([guid]::NewGuid())"
New-Item -ItemType Directory -Force "$tmp\src","$tmp\classes","$p\build"|Out-Null
$r=[IO.File]::ReadAllText($f)
$old='private boolean onlineProxy(){return proxy!=null && proxy.getConfiguration().isOnlineMode();}'
if(-not $r.Contains($old) -or ([regex]::Matches($r,'player\.isOnlineMode\(\)').Count -ne 2)){throw 'Unexpected upstream guards, review fixture transformation'}
$r=$r.Replace('player.isOnlineMode()','synthetic(player)')
$r=$r.Replace($old,[IO.File]::ReadAllText("$p\FixtureGuard.java.txt"))
$r=$r.Replace('id="arcadiaproxy", name="ArcadiaProxy"','id="arcadiabotfixture", name="ArcadiaBotFixture"')
[IO.File]::WriteAllText("$tmp\src\ArcadiaProxy.java",$r,[Text.UTF8Encoding]::new($false))
$sources=@("$tmp\src\ArcadiaProxy.java",$f2)+(Get-ChildItem -LiteralPath $common -Filter *.java|ForEach-Object FullName)
& "$jdk\javac.exe" -J-Xmx128m -encoding UTF-8 -proc:none --release 25 -cp $v -d "$tmp\classes" @sources
if($LASTEXITCODE){throw 'Compile disposable fixture failed'}
$meta='{"id":"arcadiabotfixture","name":"ArcadiaBotFixture","version":"0.1.0","main":"shop.arcadialife.fk.proxy.ArcadiaProxy","authors":["Arcadia"]}'
[IO.File]::WriteAllText("$tmp\classes\velocity-plugin.json",$meta,[Text.UTF8Encoding]::new($false))
& "$jdk\jar.exe" cf "$p\build\ArcadiaProxy-LoopbackFixture.jar" -C "$tmp\classes" .
if($LASTEXITCODE){throw 'Packaging failed'}
Write-Output 'Loopback fixture compiled. Route and ACL source reused; only online identity predicate deliberately replaced for synthetic isolated profiles.'
