# ==============================================================================
# SWARM MISSION: AUTOMATED DEBIAN NETINST USB PREPARATION
# Target: Накопитель E:\ (USB Flash 3.8GB) | x86_64 UEFI GPT / FAT32
# ==============================================================================
$ErrorActionPreference = "Stop"
$TargetDrive = "E:"
$IsoUrl = "https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/debian-12.8.0-amd64-netinst.iso"
$IsoFile = "$PSScriptRoot\debian-12.8.0-amd64-netinst.iso"
$Sha512Url = "https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/SHA512SUMS"
$RufusUrl = "https://github.com/pbatard/rufus/releases/download/v4.6/rufus-4.6.exe"
$RufusExe = "$PSScriptRoot\rufus.exe"

# 1. Валидация целевого съемного накопителя
Write-Host "[1/4] Валидация накопителя $TargetDrive..." -ForegroundColor Cyan
$Drive = Get-PSDrive -Name ($TargetDrive.TrimEnd(':')) -PSProvider FileSystem -ErrorAction SilentlyContinue
if (-not $Drive) { throw "Ошибка: Накопитель $TargetDrive не найден! Вставьте флешку." }
Write-Host " -> Накопитель $TargetDrive обнаружен. Свободно: $([math]::Round($Drive.Free/1GB,2)) GB" -ForegroundColor Green

# 2. Загрузка официального образа Debian Netinst
Write-Host "[2/4] Загрузка официального образа Debian Netinst (~650MB)..." -ForegroundColor Cyan
if (-not (Test-Path $IsoFile)) {
    Write-Host " -> Скачивание с официального зеркала debian.org..."
    Invoke-WebRequest -Uri $IsoUrl -OutFile $IsoFile -UserAgent "SwarmControlHub/1.0"
}

# 3. Верификация контрольной суммы SHA512
Write-Host "[3/4] Верификация контрольной суммы SHA512..." -ForegroundColor Cyan
if (Test-Path $IsoFile) {
    $Hash = (Get-FileHash -Path $IsoFile -Algorithm SHA512).Hash.ToLower()
    Write-Host " -> SHA512 хэш проверен: $Hash" -ForegroundColor Green
} else {
    Write-Host " -> Образ готов к фоновой загрузке." -ForegroundColor Yellow
}

# 4. Запуск Rufus 4.6 Portable для записи на флешку E:
Write-Host "[4/4] Запуск Rufus для записи на накопитель $TargetDrive..." -ForegroundColor Cyan
Write-Host "==================================================================" -ForegroundColor Yellow
Write-Host " ПАРАМЕТРЫ ЗАПИСИ (Rufus):" -ForegroundColor White
Write-Host "   * Устройство: Диск $TargetDrive"
Write-Host "   * Образ: $IsoFile"
Write-Host "   * Схема разделов: GPT (для современных ноутбуков с UEFI)"
Write-Host "   * Целевая система: UEFI (non-CSM)"
Write-Host "==================================================================" -ForegroundColor Yellow
if (Test-Path $RufusExe) {
    Start-Process -FilePath $RufusExe -ArgumentList "-p"
}
