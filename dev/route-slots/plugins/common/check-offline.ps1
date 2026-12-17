Set-Location -LiteralPath $PSScriptRoot
$ErrorActionPreference='Stop'
$src = @(Get-ChildItem -LiteralPath 'src' -Recurse -Filter *.java | Select-Object -ExpandProperty FullName)
& 'C:\MinecraftFK\runtime\jdk-25\bin\javac.exe' --release 8 -Xlint:-options -encoding UTF-8 -d 'build\smoke' @src
if ($LASTEXITCODE) {exit $LASTEXITCODE}
& 'C:\MinecraftFK\runtime\jdk-25\bin\java.exe' -cp 'build\smoke' shop.arcadialife.fk.common.CommonChecks
if ($LASTEXITCODE) {exit $LASTEXITCODE}
& java -cp 'build\smoke' shop.arcadialife.fk.common.CommonChecks
if ($LASTEXITCODE) {exit $LASTEXITCODE}
$velocity='C:\MinecraftFK\downloads\velocity-4.4.1-1.jar'
$java='C:\MinecraftFK\runtime\jdk-25\bin'
& "$java\javac.exe" -proc:none -cp "$velocity;build\smoke" -d build\smoke VelocityInterop.java
if ($LASTEXITCODE) {exit $LASTEXITCODE}
& "$java\java.exe" -cp "$velocity;build\smoke" VelocityInterop
exit $LASTEXITCODE
