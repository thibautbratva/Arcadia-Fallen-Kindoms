# Démarrage automatique du bot Discord Arcadia FK avec Windows (tâche planifiée).
#
#   .\installer-tache.ps1               montre ce qui serait fait, sans rien changer
#   .\installer-tache.ps1 -Installer    crée (ou met à jour) la tâche et la démarre
#   .\installer-tache.ps1 -Desinstaller arrête et supprime la tâche
#
# La tâche s'appelle « Arcadia FK - Bot Discord ». Elle ne touche à aucune autre tâche
# (en particulier pas à « ArcadiaZ - Sauvegarde » ni à « Reboot » d'Arma).
# À lancer dans un PowerShell ouvert « en tant qu'administrateur ».

param([switch]$Installer, [switch]$Desinstaller)
$ErrorActionPreference = 'Stop'

$nom     = 'Arcadia FK - Bot Discord'
$script  = Join-Path $PSScriptRoot 'lancer-bot.ps1'
$racine  = Split-Path -Parent $PSScriptRoot
$arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}"' -f $script

if ($Installer -and $Desinstaller) { throw 'Choisir -Installer OU -Desinstaller.' }

$existante = Get-ScheduledTask -TaskName $nom -ErrorAction SilentlyContinue

if ($Desinstaller) {
  if (-not $existante) { Write-Output "La tâche « $nom » n'existe pas."; exit 0 }
  Stop-ScheduledTask -TaskName $nom -ErrorAction SilentlyContinue
  # Le superviseur arrêté, on arrête aussi le bot qu'il avait lancé (et seulement lui).
  $pidFich = Join-Path $racine 'data\bot.pid'
  if (Test-Path $pidFich) {
    $id = [int](Get-Content $pidFich -Raw).Trim()
    $p = Get-CimInstance Win32_Process -Filter "ProcessId = $id" -ErrorAction SilentlyContinue
    if ($p -and $p.Name -eq 'node.exe' -and $p.CommandLine -like '*src*index.ts*') { Stop-Process -Id $id -Force }
    Remove-Item $pidFich -Force -ErrorAction SilentlyContinue
  }
  Unregister-ScheduledTask -TaskName $nom -Confirm:$false
  Write-Output "Tâche « $nom » supprimée."
  exit 0
}

Write-Output "Tâche          : $nom"
Write-Output "Programme      : powershell.exe $arguments"
Write-Output "Dossier        : $racine"
Write-Output "Compte         : SYSTEM (aucun mot de passe stocké)"
Write-Output "Déclencheur    : au démarrage de Windows, après 1 minute"
Write-Output "Durée          : illimitée ; relancée 3 fois (toutes les minutes) si elle s'arrête"
Write-Output "Journaux       : $racine\logs\bot-AAAA-MM-JJ.log (14 jours gardés)"
if ($existante) { Write-Output "État actuel    : déjà installée ($($existante.State))" } else { Write-Output 'État actuel    : pas installée' }

if (-not $Installer) {
  Write-Output ''
  Write-Output 'Rien n''a été modifié. Relancer avec -Installer pour créer la tâche.'
  exit 0
}

$action    = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments -WorkingDirectory $racine
$trigger   = New-ScheduledTaskTrigger -AtStartup
$trigger.Delay = 'PT1M'
$principal = New-ScheduledTaskPrincipal -UserId 'S-1-5-18' -LogonType ServiceAccount -RunLevel Highest
$reglages  = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
  -MultipleInstances IgnoreNew -StartWhenAvailable

Register-ScheduledTask -TaskName $nom -Action $action -Trigger $trigger -Principal $principal -Settings $reglages `
  -Description 'Bot Discord Arcadia Fallen Kingdoms (C:\MinecraftFK\discord-bot). Superviseur : scripts\lancer-bot.ps1.' -Force | Out-Null
Start-ScheduledTask -TaskName $nom
Write-Output ''
Write-Output "Tâche « $nom » installée et démarrée."
