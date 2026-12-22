# Evdeki Windows PC'de bir kez çalıştırılır: ayrı klonu ve günde üç çalışmayı (08.20, 14.20, 20.20)
# kurar. PC o saatte kapalıysa açılınca çalışır. Kaldırmak için: kur.ps1 -Kaldir
param([switch]$Kaldir, [string]$NodeDir = '')

$ErrorActionPreference = 'Continue'
$TaskName = 'Ubigo ev toplayicisi'
$Dir = Join-Path $env:USERPROFILE 'ubigo-toplayici'
$Repo = 'https://github.com/Ryleak/ubigo.git'

if ($Kaldir) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Output "Zamanlama kaldırıldı; $Dir klasörü duruyor."
  exit 0
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Write-Output 'Eksik: git'; exit 1 }
if (-not $NodeDir) {
  $Node = Get-Command node -ErrorAction SilentlyContinue
  if ($Node) { $NodeDir = Split-Path $Node.Source }
  else {
    # Kurulum programı olmadan açılmış Node (ör. C:\Users\<ad>\tools\node-v24...) PATH'te görünmez.
    $NodeDir = Get-ChildItem (Join-Path $env:USERPROFILE 'tools') -Directory -Filter 'node-v*' -ErrorAction SilentlyContinue |
      Where-Object { Test-Path (Join-Path $_.FullName 'node.exe') } |
      Sort-Object { [version]($_.Name -replace '^node-v([\d.]+).*$', '$1') } -Descending |
      Select-Object -First 1 -ExpandProperty FullName
  }
}
if (-not $NodeDir) { Write-Output 'Node bulunamadı. Klasörünü ver: kur.ps1 -NodeDir C:\...\node'; exit 1 }
$env:Path = "$NodeDir;$env:Path"
if ([int]((node -p process.versions.node) -split '\.')[0] -lt 22) { Write-Output 'Node 22 ya da üstü gerekli.'; exit 1 }

if (-not (Test-Path (Join-Path $Dir '.git'))) {
  git clone --quiet -c core.autocrlf=false $Repo $Dir
  if ($LASTEXITCODE -ne 0) { Write-Output 'Depo indirilemedi.'; exit 1 }
}
Set-Location $Dir
if (-not (Test-Path 'scripts\ev\topla.ps1')) { Write-Output 'Toplayıcı henüz ana dalda değil; önce değişiklikler birleştirilmeli.'; exit 1 }

# İlk seferde GitHub giriş penceresi açılır; girişi Windows'un kendi kimlik kasası saklar.
git push --dry-run --quiet origin HEAD:main
if ($LASTEXITCODE -ne 0) { Write-Output 'Bu PC depoya yazamıyor: GitHub girişi yapılmadı ya da yetki yok.'; exit 1 }

New-Item -ItemType File -Path '.ev-toplayici' -Force | Out-Null
New-Item -ItemType Directory -Path '.ev-bin' -Force | Out-Null
corepack enable --install-directory "$Dir\.ev-bin" pnpm
if ($LASTEXITCODE -ne 0) { Write-Output 'pnpm hazırlanamadı.'; exit 1 }

$Log = Join-Path $Dir '.ev-toplayici.log'
$Command = "& '$Dir\scripts\ev\topla.ps1' -NodeDir '$NodeDir' *>> '$Log'; exit `$LASTEXITCODE"
$Action = New-ScheduledTaskAction -Execute 'powershell.exe' -WorkingDirectory $Dir `
  -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -Command `"$Command`""
$Triggers = '08:20', '14:20', '20:20' | ForEach-Object { New-ScheduledTaskTrigger -Daily -At $_ }
$Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit (New-TimeSpan -Hours 1)
try {
  Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Triggers -Settings $Settings -Force -ErrorAction Stop | Out-Null
} catch { Write-Output "Zamanlama kurulamadı: $_"; exit 1 }

Write-Output "Kuruldu: her gün 08.20, 14.20 ve 20.20. Kayıt dosyası: $Log"
Write-Output "Hemen çalıştırmak için: Start-ScheduledTask -TaskName '$TaskName'"
