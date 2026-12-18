param([string]$Serial, [switch]$Record, [int]$Port = 5180,
    [string]$ScrcpyDirectory = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../../tools/scrcpy/scrcpy-win64-v5.1')))
$ErrorActionPreference = 'Stop'
$adb = Join-Path $ScrcpyDirectory 'adb.exe'
$mirror = Join-Path $ScrcpyDirectory 'scrcpy.exe'
if (!(Test-Path -LiteralPath $adb) -or !(Test-Path -LiteralPath $mirror)) {
    throw 'Installer scrcpy portable depuis Genymobile/scrcpy ou préciser -ScrcpyDirectory.'
}
$devices = & $adb devices
if ($LASTEXITCODE -ne 0) { throw 'ADB indisponible. Relancer depuis votre terminal Windows habituel ; vérifier le mode développeur et la liaison USB du Quest.' }
$ready = @($devices | Select-String '^([^\s]+)\s+device$' | ForEach-Object { $_.Matches[0].Groups[1].Value })
if (!$Serial) {
    if ($ready.Count -ne 1) { throw 'Brancher et autoriser un seul Quest, ou préciser son numéro avec -Serial.' }
    $Serial = $ready[0]
}
if ($Serial -notin $ready) { throw "Ce casque n'est pas connecté et autorisé. Accepter la demande USB dans le casque." }
$model = (& $adb -s $Serial shell getprop ro.product.model | Out-String).Trim()
if ($model -notmatch 'Quest') { throw "Appareil détecté : $model. Ce lanceur est réservé au casque Quest." }
& $adb -s $Serial reverse "tcp:$Port" "tcp:$Port"
if ($LASTEXITCODE -ne 0) { throw "Le transfert du port $Port a échoué." }
$mirrorArgs = @('-s', $Serial, '--no-control', '--no-audio', '--max-size=1280', '--max-fps=30', '--window-title=WAM Aya - Quest')
if ($Record) {
    $captureDirectory = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../../outputs/VR-captures'))
    New-Item -ItemType Directory -Force -Path $captureDirectory | Out-Null
    $capturePath = Join-Path $captureDirectory ('WAM-Aya-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.mp4')
    $mirrorArgs += '--record=' + $capturePath
    Write-Output "Enregistrement demandé : $capturePath"
}
Write-Output "Dans le navigateur du Quest : http://localhost:$Port puis Guest, Temporary Session et entrée VR native."
& $mirror @mirrorArgs
