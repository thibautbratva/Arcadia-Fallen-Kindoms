param([string]$SourceRoot='C:\MinecraftFK')
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$jdk="$SourceRoot\runtime\jdk-25"
$g="$SourceRoot\runtime\gradle-9.9.4\bin\gradle.bat"
$velocity="$SourceRoot\downloads\velocity-4.4.1-1.jar"
$paper="$SourceRoot\downloads\paper-26.3-277.jar"
$cache="$root\work\gradle"
$libs="$root\work\paperlibs"
New-Item -ItemType Directory -Force $libs | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive=[IO.Compression.ZipFile]::OpenRead($paper)
try {
    foreach ($entry in $archive.Entries) {
        if ($entry.FullName -match '^META-INF/libraries/.*\.jar$') {
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,"$libs\$($entry.Name)",$true)
        }
    }
} finally {$archive.Dispose()}
$prev=$env:JAVA_HOME
try {
    $env:JAVA_HOME=$jdk
    & $g --offline --no-daemon --max-workers=1 --console=plain --gradle-user-home $cache -p $PSScriptRoot "-PvelocityJar=$velocity" "-PpaperLibs=$libs" :common:jar :arcadia-guard:modern:jar :arcadia-proxy:jar
    if ($LASTEXITCODE) {throw 'Gradle failure'}
} finally {$env:JAVA_HOME=$prev}
