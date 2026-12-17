# Compile tous les plugins avec le JDK 25 du projet (le Java du système n'est pas modifié).
# Usage : .\build.ps1            (compile + tests)
#         .\build.ps1 -SansTests
param([switch]$SansTests)
$env:JAVA_HOME = "C:\MinecraftFK\runtime\jdk-25"
$taches = if ($SansTests) { @("assemble") } else { @("build") }
& "$PSScriptRoot\gradlew.bat" --console=plain @taches
exit $LASTEXITCODE
