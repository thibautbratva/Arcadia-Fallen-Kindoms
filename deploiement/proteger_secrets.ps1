# Restreint l'accès au dossier C:\MinecraftFK\secrets.
# Aujourd'hui, tous les utilisateurs Windows de la machine (groupe « Utilisateurs ») peuvent le lire.
# Après : seuls SYSTEM (tâches planifiées, bot), le groupe Administrateurs et le compte qui lance
# ce script (par défaut « admin ») y ont accès. Le contenu des fichiers n'est jamais lu ni affiché.
#
#   .\proteger_secrets.ps1             montre les droits actuels et ce qui serait changé
#   .\proteger_secrets.ps1 -Appliquer  sauvegarde les droits actuels puis applique les nouveaux
#   .\proteger_secrets.ps1 -Restaurer  revient aux droits hérités du disque (l'état d'origine)
#
# Attention : la session Codex tourne sous un compte du groupe « CodexSandboxUsers ». Si elle lit des
# jetons dans ce dossier, elle n'y aura plus accès après -Appliquer.
param([switch]$Appliquer, [switch]$Restaurer, [string]$Dossier = 'C:\MinecraftFK\secrets')
$ErrorActionPreference = 'Stop'

if (-not (Test-Path $Dossier -PathType Container)) { throw "Dossier introuvable : $Dossier" }
$sauvegarde = Join-Path (Split-Path -Parent $PSCommandPath) 'secrets_droits_avant.acl'
$compte = [System.Security.Principal.WindowsIdentity]::GetCurrent()
$sidCompte = $compte.User.Value

if ($Restaurer) {
  # Les droits d'origine sont uniquement hérités de C:\MinecraftFK : les remettre suffit.
  icacls $Dossier /reset /t /c | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "icacls /reset a échoué (code $LASTEXITCODE)." }
  Write-Output 'Droits d''origine (hérités) remis :'
  icacls $Dossier
  exit 0
}

Write-Output "Dossier : $Dossier"
Write-Output 'Droits actuels :'
icacls $Dossier
Write-Output ''
Write-Output 'Droits après protection (dossier, sous-dossiers et fichiers) :'
Write-Output '  AUTORITE NT\Système          contrôle total'
Write-Output '  BUILTIN\Administrateurs      contrôle total'
Write-Output "  $($compte.Name)  contrôle total"
Write-Output '  (BUILTIN\Utilisateurs et les droits hérités du disque sont retirés)'

if (-not $Appliquer) {
  Write-Output ''
  Write-Output 'Rien n''a été modifié. Relancer avec -Appliquer pour protéger le dossier.'
  exit 0
}

# Copie texte des droits actuels, pour mémoire (le retour en arrière se fait avec -Restaurer).
icacls $Dossier /save $sauvegarde /t /c | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Sauvegarde des droits impossible (code $LASTEXITCODE) : rien n'a été changé." }

# SID plutôt que noms (Windows en français) : S-1-5-18 = Système, S-1-5-32-544 = Administrateurs.
icacls $Dossier /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' "*${sidCompte}:(OI)(CI)F" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "icacls a échoué (code $LASTEXITCODE). Revenir en arrière : .\proteger_secrets.ps1 -Restaurer" }
# Les fichiers et sous-dossiers reprennent uniquement ces droits hérités.
Get-ChildItem $Dossier -Recurse -Force | ForEach-Object { icacls $_.FullName /reset | Out-Null }

Write-Output ''
Write-Output 'Droits appliqués :'
icacls $Dossier
Write-Output "Sauvegarde des anciens droits : $sauvegarde"
