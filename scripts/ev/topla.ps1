# Evdeki Windows PC'de çalışır: GitHub'ın bulut sunucularını geri çeviren kaynakları ev ağından,
# aynı açık kimlikle (UbigoBot) okur ve ana dala yazar. macOS karşılığı topla.sh; gerekçe: docs/adr/0009.
# Yalnız bu işe ayrılmış klonda çalışır. -Deneme verilirse hiçbir şey göndermez.
param([string]$NodeDir = '', [switch]$Deneme)

# Windows PowerShell 5.1'de 'Stop', git'in stderr'e yazdığı bilgi satırını hata sayar; çıkış koduna bakılır.
$ErrorActionPreference = 'Continue'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $Root

if (-not (Test-Path '.ev-toplayici')) { Write-Output 'Bu klon ev toplayıcısına ayrılmamış (.ev-toplayici yok).'; exit 1 }
if ($NodeDir) { $env:Path = "$NodeDir;$Root\.ev-bin;$env:Path" }
$env:COREPACK_ENABLE_DOWNLOAD_PROMPT = '0'
# Zamanlanmış çalışmada kimse giriş penceresini yanıtlayamaz: beklemek yerine hata versin.
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'never'

function Invoke-Checked([string]$What, [scriptblock]$Command) {
  & $Command | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "$What başarısız (kod $LASTEXITCODE)" }
}

# Aynı anda iki çalışma birbirinin verisini ezmesin; çökmeden kalan kilit 3 saatte düşer.
$Lock = Join-Path $Root '.ev-toplayici.lock'
if ((Test-Path $Lock) -and (Get-Item $Lock).CreationTime -lt (Get-Date).AddHours(-3)) { Remove-Item $Lock -Force }
try { New-Item -ItemType Directory -Path $Lock -ErrorAction Stop | Out-Null }
catch { Write-Output 'Önceki çalışma sürüyor.'; exit 0 }

$Failed = 0
try {
  Write-Output "== $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
  # Yarıda kalan önceki çalışmanın veri artıkları atılır; kod değişikliğine dokunulmaz.
  Invoke-Checked 'Veri artıklarını geri alma' { git restore --staged --worktree -- data pipeline/review }
  Invoke-Checked 'Veri artıklarını temizleme' { git clean -fdq -- data pipeline/review }
  Invoke-Checked 'Güncel sürümü alma' { git pull --ff-only --quiet origin main }
  Invoke-Checked 'Paket kurulumu' { pnpm install --frozen-lockfile --silent }

  # Biri durursa öteki yine çalışır; ikisi meta.json'a yazdığı için peş peşe.
  foreach ($Job in 'pipeline:events', 'pipeline:cinema') {
    pnpm -s $Job --sources=home | Out-Host
    if ($LASTEXITCODE -ne 0) { $Failed = 1; git restore -- data/ankara }
    Invoke-Checked 'Veriyi hazırlama' { git add data pipeline/review }
  }
  Invoke-Checked 'Veri doğrulama' { pnpm -s data:validate }

  git diff --cached --quiet
  if ($LASTEXITCODE -eq 0) {
    Write-Output 'Değişiklik yok.'
  } elseif ($Deneme) {
    git diff --cached --stat | Out-Host
    Write-Output 'Deneme: gönderilmedi.'
  } else {
    Invoke-Checked 'Kaydetme' {
      git -c user.name=ubigo-data-bot -c user.email=ubigo-data-bot@users.noreply.github.com `
        commit --quiet -m '[data] Ankara etkinlik ve seans güncellemesi (ev ağı)'
    }
    # GitHub akışı aynı anda yazdıysa veri çakışabilir: bu tur bırakılır, sonraki tur güncelden başlar.
    try {
      Invoke-Checked 'Ana dalla birleştirme' {
        git -c user.name=ubigo-data-bot -c user.email=ubigo-data-bot@users.noreply.github.com `
          pull --rebase --quiet origin main
      }
      Invoke-Checked 'Veri doğrulama' { pnpm -s data:validate }
      Invoke-Checked 'Gönderme' { git push --quiet origin HEAD:main }
      Write-Output 'Gönderildi.'
    } catch {
      Write-Output "$_. Sonraki turda yeniden denenecek."
      if ((Test-Path '.git\rebase-merge') -or (Test-Path '.git\rebase-apply')) { git rebase --abort }
      git reset --quiet --keep '@{upstream}'
      $Failed = 1
    }
  }
} catch {
  Write-Output "HATA: $_"
  $Failed = 1
} finally {
  Remove-Item $Lock -Force -ErrorAction SilentlyContinue
}
exit $Failed
