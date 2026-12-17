# Superviseur du bot Discord Arcadia FK.
# Lance le bot, écrit ses messages dans logs\bot-AAAA-MM-JJ.log et le relance s'il s'arrête.
#   - code 78 (configuration absente, jeton vide ou refusé) : nouvel essai dans 10 minutes ;
#   - autre arrêt : nouvel essai dans 5 s, puis 10 s, 20 s… jusqu'à 5 minutes au plus
#     (le délai revient à 5 s si le bot avait tourné plus de 10 minutes).
# Une seule copie peut tourner à la fois. Pour arrêter : arrêter la tâche planifiée
# « Arcadia FK - Bot Discord » (ou fermer cette fenêtre si lancé à la main).

$ErrorActionPreference = 'Stop'
$racine  = Split-Path -Parent $PSScriptRoot
$logs    = Join-Path $racine 'logs'
$donnees = Join-Path $racine 'data'
$pidFich = Join-Path $donnees 'bot.pid'
$node    = (Get-Command node -ErrorAction Stop).Source
New-Item -ItemType Directory -Force $logs, $donnees | Out-Null

$mutex = New-Object System.Threading.Mutex($false, 'Global\ArcadiaFK-BotDiscord')
if (-not $mutex.WaitOne(0)) { Write-Output 'Le bot tourne déjà (superviseur déjà lancé).'; exit 0 }

function Write-Journal([string]$texte) {
  $f = Join-Path $logs ('bot-{0:yyyy-MM-dd}.log' -f (Get-Date))
  $ligne = '{0:yyyy-MM-dd HH:mm:ss} [superviseur] {1}' -f (Get-Date), $texte
  [System.IO.File]::AppendAllText($f, $ligne + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding($false)))
}

function Remove-VieuxJournaux {
  Get-ChildItem $logs -Filter 'bot-*.log' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-14) } |
    Remove-Item -Force -ErrorAction SilentlyContinue
}

# Un bot resté orphelin d'un précédent superviseur (arrêt brutal) : on n'arrête que lui,
# après avoir vérifié que c'est bien notre node avec notre script.
function Stop-BotOrphelin {
  if (-not (Test-Path $pidFich)) { return }
  $ancien = 0
  [void][int]::TryParse((Get-Content $pidFich -Raw).Trim(), [ref]$ancien)
  if ($ancien -gt 0) {
    $p = Get-CimInstance Win32_Process -Filter "ProcessId = $ancien" -ErrorAction SilentlyContinue
    if ($p -and $p.Name -eq 'node.exe' -and $p.CommandLine -like '*src*index.ts*' -and $p.ExecutablePath -eq $node) {
      Write-Journal "Arrêt d'un ancien bot resté ouvert (PID $ancien)."
      Stop-Process -Id $ancien -Force -ErrorAction SilentlyContinue
    }
  }
  Remove-Item $pidFich -Force -ErrorAction SilentlyContinue
}

try {
  Stop-BotOrphelin
  $attente = 5
  while ($true) {
    Remove-VieuxJournaux
    $journal = Join-Path $logs ('bot-{0:yyyy-MM-dd}.log' -f (Get-Date))
    Write-Journal 'Démarrage du bot.'
    $debut = Get-Date

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'cmd.exe'
    # cmd redirige stdout et stderr du bot tels quels (UTF-8) à la fin du journal du jour.
    $psi.Arguments = '/d /c ""{0}" src\index.ts >> "{1}" 2>&1"' -f $node, $journal
    $psi.WorkingDirectory = $racine
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    Start-Sleep -Milliseconds 800
    $enfant = Get-CimInstance Win32_Process -Filter "ParentProcessId = $($proc.Id)" -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -eq 'node.exe' } | Select-Object -First 1
    if ($enfant) { Set-Content -Path $pidFich -Value $enfant.ProcessId -Encoding ascii }

    $proc.WaitForExit()
    $code = $proc.ExitCode
    Remove-Item $pidFich -Force -ErrorAction SilentlyContinue
    $duree = (Get-Date) - $debut

    if ($code -eq 78) {
      Write-Journal 'Arrêt pour erreur de configuration (code 78) : voir le message ci-dessus. Nouvel essai dans 10 minutes.'
      Start-Sleep -Seconds 600
      $attente = 5
      continue
    }
    if ($duree.TotalMinutes -ge 10) { $attente = 5 }
    Write-Journal ("Le bot s'est arrêté (code {0}) après {1:N0} s. Relance dans {2} s." -f $code, $duree.TotalSeconds, $attente)
    Start-Sleep -Seconds $attente
    $attente = [Math]::Min($attente * 2, 300)
  }
}
finally {
  $mutex.ReleaseMutex()
}
