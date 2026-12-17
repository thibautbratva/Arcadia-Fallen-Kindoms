param([string]$SourceRoot='C:\MinecraftFK',[switch]$SkipBuild)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
if(-not $SkipBuild){& "$root\plugins\build.ps1" -SourceRoot $SourceRoot}
$java="$SourceRoot\runtime\jdk-25\bin\java.exe"
$v="$SourceRoot\downloads\velocity-4.4.1-1.jar"
$guard="$root\plugins\arcadia-guard\modern\build\libs\ArcadiaGuard-Paper-0.1.0.jar"
$proxy="$root\plugins\arcadia-proxy\build\libs\ArcadiaProxy-0.1.0.jar"
$libs="$root\work\paperlibs"
$test=New-Item -ItemType Directory ("$root\work\test-"+[guid]::NewGuid())
Push-Location $test.FullName
try{
  & $java -Xmx192m -cp "$guard;$libs\*" "$PSScriptRoot\GuardTest.java"
  if($LASTEXITCODE){throw 'GuardTest failed'}
  & $java -Xmx192m -cp "$proxy;$v" "$PSScriptRoot\ProxyTest.java"
  if($LASTEXITCODE){throw 'ProxyTest failed'}
  & $java -Xmx192m -cp "$v;$libs\snakeyaml-2.2.jar" "$PSScriptRoot\Offline.java" $root
  if($LASTEXITCODE){throw 'Offline failed'}
}finally{Pop-Location}
