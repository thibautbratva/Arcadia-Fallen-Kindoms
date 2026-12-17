$ErrorActionPreference='Stop'
$prev=$env:JAVA_HOME
try {
    $env:JAVA_HOME='C:\MinecraftFK\runtime\jdk-25'
    & 'C:\MinecraftFK\runtime\gradle-9.9.4\bin\gradle.bat' --offline --no-daemon --max-workers=1 --console=plain --gradle-user-home "$PSScriptRoot\build\gradle-home" '-Dorg.gradle.jvmargs=-Xmx192m -XX:MaxMetaspaceSize=192m' -p $PSScriptRoot build
    if ($LASTEXITCODE) {throw 'Erreur Gradle'}
} finally {$env:JAVA_HOME=$prev}