$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if(Get-Process java,javaw -ErrorAction SilentlyContinue){throw 'Une recette Java tourne déjà : attendre sa fin.'}
if(netstat -ano| Select-String '127\.0\.0\.1:35911 .*LISTENING'){throw 'Port 35911 occupé'}
if(!(Get-Content eula.txt -ErrorAction Stop|Select-String '^eula=true$')){throw 'Validation EULA du profil local requise'}
if(!((Get-Content server.properties)-contains 'server-ip=127.0.0.1')){throw 'Test exclusivement loopback'}
foreach($f in 'spigot.yml','paper.yml'){
 $s=Get-Content $f -Raw
 Set-Content $f ($s.Replace('verbose: true','verbose: false').Replace('keep-spawn-loaded: true','keep-spawn-loaded: false'))
}
$p=Start-Process java.exe -ArgumentList '-Xms384m','-Xmx768m','-Dterminal.jline=false','-Dterminal.ansi=false','-jar','cache\patched_1.8.8.jar','nogui' -RedirectStandardOutput "$PSScriptRoot\candidate.log" -RedirectStandardError "$PSScriptRoot\candidate-error.log" -WindowStyle Hidden -PassThru
if(-not $p.WaitForExit(240000)){Stop-Process -Id $p.Id -ErrorAction Stop;if(-not $p.WaitForExit(5000)){throw "Arrêt du JVM non confirmé"};throw 'Generation interrompue au bout de 240 s'}
$log=Get-Content logs\latest.log
if(($log|Select-String '\[FKMap\] CANDIDATE ').Count -ne 4 -or ($log|Select-String '\[FKMap\] BASE ').Count -ne 4 -or ($log|Select-String '\[FKMap\] SAMPLES ').Count -ne 4 -or !($log|Select-String '\[FKMap\] PASS ')){throw 'Validation incomplete : consulter logs/latest.log'}
$log|Select-String '\[FKMap\] (CANDIDATE|BASE|PASS|SAMPLES) '

