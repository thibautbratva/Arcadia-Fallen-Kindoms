param(
 [string]$PandaJar='C:\Users\admin\ArcadiaFK-Reprise-LegacyGuard\work\panda\cache\patched_1.8.8.jar',
 [string]$PaperLibs='C:\MinecraftFK\dev\recette-versions\bot-loopback\work\1.8.9-MjHQXc\paper\libraries',
 [string]$Java8='C:\Program Files\Java\jre1.8.0_503\bin\java.exe'
)
$ErrorActionPreference='Stop'
$root='C:\MinecraftFK'
$gradle="$root\runtime\gradle-9.9.4\bin\gradle.bat"
foreach($p in $PandaJar,$PaperLibs,$Java8,$gradle){if(!(Test-Path -LiteralPath $p)){throw "Missing: $p"}}
foreach($lib in 'paper-api-26.3.build.277-stable.jar','guava-33.6.0-jre.jar'){
 if(!(Get-ChildItem -LiteralPath $PaperLibs -Filter $lib -File -Recurse)){throw "Missing library: $lib"}
}
$prev=$env:JAVA_HOME
try {
 $env:JAVA_HOME="$root\runtime\jdk-25"
 & $gradle --offline --no-daemon --max-workers=1 --console=plain --gradle-user-home "$PSScriptRoot\work\gradle" -p $PSScriptRoot "-PpandaJar=$PandaJar" "-PpaperLibs=$PaperLibs" "-Pjava8=$Java8" --rerun-tasks check
 if($LASTEXITCODE){throw 'Gradle checks failed'}
 Get-ChildItem "$PSScriptRoot\platform-*\build\libs\ArcadiaFK*.jar","$PSScriptRoot\build\qa\ArcadiaFK*.jar" | Get-FileHash -Algorithm SHA256 | Format-List Hash,Path
} finally {$env:JAVA_HOME=$prev}
