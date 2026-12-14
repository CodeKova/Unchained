# Unchained Laya local sidecar provisioning & lifecycle manager (Windows PowerShell 5.1 / 7+)
# Strictly loopback-only (127.0.0.1), isolated venv in ~/.unchained/laya-venv.

[CmdletBinding()]
param(
    [Parameter(Position = 0, Mandatory = $true)]
    [ValidateSet('setup', 'start', 'stop', 'status')]
    [string]$Action,

    [string]$Venv = '',
    [string]$Model = '',
    [Alias('laya-version')]
    [string]$LayaVersion = '',
    [int]$Port = 0,
    [Alias('skip-model-download')]
    [switch]$SkipModelDownload,
    [switch]$Force,
    [switch]$Daemon
)

$ErrorActionPreference = 'Stop'

$UnchainedHome = Join-Path $HOME '.unchained'
$VenvPath = if ($Venv) { $Venv } elseif ($env:UNCHAINED_LAYA_VENV) { $env:UNCHAINED_LAYA_VENV } else { Join-Path $UnchainedHome 'laya-venv' }
$EffectiveVersion = if ($LayaVersion) { $LayaVersion } elseif ($env:LAYA_VERSION) { $env:LAYA_VERSION } else { '0.6.0' }
$EffectiveModel = if ($Model) { $Model } elseif ($env:LAYA_MODEL) { $env:LAYA_MODEL } else { 'laya-multilingual' }
$EffectiveRevision = if ($env:LAYA_REVISION) { $env:LAYA_REVISION } else { 'reviewed' }
$EffectiveHost = if ($env:LAYA_HOST) { $env:LAYA_HOST } else { '127.0.0.1' }
$EffectivePort = if ($Port -gt 0) { $Port } elseif ($env:LAYA_PORT) { [int]$env:LAYA_PORT } else { 8000 }
$IdleUnloadSeconds = if ($env:LAYA_IDLE_UNLOAD_SECONDS) { $env:LAYA_IDLE_UNLOAD_SECONDS } else { '300' }
$StartTimeoutSeconds = if ($env:LAYA_START_TIMEOUT_SECONDS) { [int]$env:LAYA_START_TIMEOUT_SECONDS } else { 180 }
$EffectiveDevice = if ($env:LAYA_DEVICE) { $env:LAYA_DEVICE } else { 'auto' }
$EffectiveExtraModels = if ($env:LAYA_EXTRA_MODELS) { $env:LAYA_EXTRA_MODELS } else { '' }
$EffectiveCudaIndexUrl = if ($env:LAYA_TORCH_CUDA_INDEX_URL) { $env:LAYA_TORCH_CUDA_INDEX_URL } else { 'https://download.pytorch.org/whl/cu124' }
$EnvFile = if ($env:LAYA_ENV_FILE) { $env:LAYA_ENV_FILE } else { Join-Path $UnchainedHome 'laya.env' }
$PidFile = if ($env:LAYA_PID_FILE) { $env:LAYA_PID_FILE } else { Join-Path $UnchainedHome 'laya.pid' }
$LogFile = if ($env:LAYA_LOG_FILE) { $env:LAYA_LOG_FILE } else { Join-Path $UnchainedHome 'laya.log' }

function Fail-Sidecar {
    param([string]$Message)
    [Console]::Error.WriteLine("[laya-sidecar] ERROR: $Message")
    exit 2
}

function Assert-LoopbackHost {
    if ($EffectiveHost -notin @('127.0.0.1', 'localhost', '::1')) {
        Fail-Sidecar "Refusing non-loopback LAYA_HOST '$EffectiveHost'. Only 127.0.0.1, localhost, or ::1 are allowed."
    }
}

function Assert-ValidPort {
    if ($EffectivePort -lt 1 -or $EffectivePort -gt 65535) {
        Fail-Sidecar "Invalid LAYA_PORT '$EffectivePort'. Expected integer 1..65535."
    }
}

function Find-CompatiblePython {
    $candidates = @(
        @{ Cmd = 'py'; Prefix = @('-3') },
        @{ Cmd = 'python'; Prefix = @() },
        @{ Cmd = 'python3'; Prefix = @() }
    )
    foreach ($cand in $candidates) {
        $cmdInfo = Get-Command $cand.Cmd -ErrorAction SilentlyContinue
        if (-not $cmdInfo) { continue }
        $argsList = @()
        $argsList += $cand.Prefix
        $argsList += @('-c', 'import sys; raise SystemExit(0 if (3, 10) <= sys.version_info[:2] < (3, 14) else 1)')
        & $cand.Cmd @argsList *> $null
        if ($LASTEXITCODE -eq 0) {
            return $cand
        }
    }
    return $null
}

function Test-PortInUse {
    param([int]$TargetPort)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect('127.0.0.1', $TargetPort, $null, $null)
        $connected = $async.AsyncWaitHandle.WaitOne(300, $false)
        if ($connected -and $client.Connected) {
            $client.EndConnect($async)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Protect-EnvFileAcl {
    param([string]$Path)
    $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    & icacls $Path /inheritance:r /grant:r "${currentUser}:(R,W)" *> $null
}

function Ensure-EnvFile {
    $dir = Split-Path -Parent $EnvFile
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
    }
    if ((Test-Path $EnvFile) -and (-not $Force)) {
        Protect-EnvFileAcl -Path $EnvFile
        Write-Output "[laya-sidecar] Preserving existing $EnvFile (use --force to rotate LAYA_API_KEY)."
        return
    }

    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    $apiKey = ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
    Set-Content -Path $EnvFile -Value "LAYA_API_KEY=$apiKey" -Encoding Ascii -NoNewline
    Protect-EnvFileAcl -Path $EnvFile
    Write-Output "[laya-sidecar] Protected $EnvFile written (user-only ACL)."
}

function Import-LayaEnvFile {
    if (-not (Test-Path $EnvFile)) { return }
    foreach ($line in Get-Content -Path $EnvFile -Encoding Ascii) {
        $trimmed = $line.Trim()
        if ($trimmed -match '^LAYA_API_KEY=(.+)$') {
            $val = $Matches[1].Trim().Trim('"').Trim("'")
            $env:LAYA_API_KEY = $val
        }
    }
}

function Detect-NvidiaGpu {
    $smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
    if (-not $smi) { return '' }
    try {
        $gpuName = (& nvidia-smi --query-gpu=name --format=csv,noheader 2>$null | Select-Object -First 1)
        if ($LASTEXITCODE -eq 0 -and $gpuName) {
            return "$gpuName".Trim()
        }
    } catch {
        return ''
    }
    return ''
}

function Resolve-EffectiveDevice {
    param([string]$PythonExe)
    if ($EffectiveDevice -and $EffectiveDevice -ne 'auto') {
        return $EffectiveDevice
    }
    if (-not (Test-Path $PythonExe)) {
        return 'cpu'
    }
    try {
        $detected = (& $PythonExe -c "import torch; print('cuda' if torch.cuda.is_available() else 'cpu')" 2>$null | Select-Object -First 1)
        if ($LASTEXITCODE -eq 0 -and ($detected -eq 'cuda' -or $detected -eq 'cpu')) {
            return $detected
        }
    } catch {
        return 'cpu'
    }
    return 'cpu'
}

function Invoke-Setup {
    Assert-LoopbackHost
    Assert-ValidPort

    $py = Find-CompatiblePython
    if (-not $py) {
        Fail-Sidecar 'Python >=3.10,<3.14 is required.'
    }

    if (-not (Test-Path $UnchainedHome)) {
        New-Item -ItemType Directory -Path $UnchainedHome -Force | Out-Null
    }

    $pkgSpec = "laya[serve]==$EffectiveVersion"
    $venvPython = Join-Path $VenvPath 'Scripts\python.exe'
    $uvCmd = Get-Command uv -ErrorAction SilentlyContinue
    $gpuName = Detect-NvidiaGpu
    $tryCuda = ($gpuName -ne '') -and ($EffectiveDevice -ne 'cpu')

    if ($uvCmd) {
        Write-Output "[laya-sidecar] Provisioning $VenvPath with uv ($pkgSpec)..."
        & uv venv $VenvPath
        if ($LASTEXITCODE -ne 0) { Fail-Sidecar 'uv venv failed.' }
        if ($tryCuda) {
            Write-Output "[laya-sidecar] NVIDIA GPU detected ($gpuName); attempting CUDA PyTorch wheels..."
            & uv pip install --python $venvPython --index-url $EffectiveCudaIndexUrl torch
            if ($LASTEXITCODE -ne 0) {
                Write-Output '[laya-sidecar] CUDA wheel install failed; falling back cleanly to CPU wheels.'
            }
        }
        & uv pip install --python $venvPython $pkgSpec
        if ($LASTEXITCODE -ne 0) { Fail-Sidecar "uv pip install $pkgSpec failed." }
    } else {
        Write-Output "[laya-sidecar] Provisioning $VenvPath with python -m venv ($pkgSpec)..."
        $venvArgs = @()
        $venvArgs += $py.Prefix
        $venvArgs += @('-m', 'venv', $VenvPath)
        & $py.Cmd @venvArgs
        if ($LASTEXITCODE -ne 0) { Fail-Sidecar 'python -m venv failed.' }
        & $venvPython -m pip install --upgrade pip
        if ($tryCuda) {
            Write-Output "[laya-sidecar] NVIDIA GPU detected ($gpuName); attempting CUDA PyTorch wheels..."
            & $venvPython -m pip install --index-url $EffectiveCudaIndexUrl torch
            if ($LASTEXITCODE -ne 0) {
                Write-Output '[laya-sidecar] CUDA wheel install failed; falling back cleanly to CPU wheels.'
            }
        }
        & $venvPython -m pip install $pkgSpec
        if ($LASTEXITCODE -ne 0) { Fail-Sidecar "pip install $pkgSpec failed." }
    }

    Ensure-EnvFile

    if (-not $SkipModelDownload) {
        Write-Output "[laya-sidecar] Pre-downloading Apache-2.0 model '$EffectiveModel' (revision: $EffectiveRevision)..."
        $env:LAYA_MODEL = $EffectiveModel
        $env:LAYA_REVISION = $EffectiveRevision
        $preloadCode = @'
import os
from laya import DEFAULT_MODELS, load
model = os.environ["LAYA_MODEL"]
revision = os.environ["LAYA_REVISION"]
alias = model[5:] if model.startswith("laya-") else model
repo, subfolder = DEFAULT_MODELS.get(alias, DEFAULT_MODELS["multilingual"])
try:
    load(repo, subfolder=subfolder, revision=revision)
except Exception as exc:
    print(f"[laya-sidecar] Model pre-download note: {exc}")
'@
        & $venvPython -c $preloadCode
    } else {
        Write-Output '[laya-sidecar] Skipping model pre-download (--skip-model-download).'
    }

    Write-Output '[laya-sidecar] Setup complete.'
}

function Invoke-Start {
    Assert-LoopbackHost
    Assert-ValidPort

    $serveBin = Join-Path $VenvPath 'Scripts\laya-serve.exe'
    if (-not (Test-Path $serveBin)) {
        Fail-Sidecar "laya-serve.exe not found at $serveBin. Run 'unchained laya setup' first."
    }

    if (Test-PortInUse -TargetPort $EffectivePort) {
        Fail-Sidecar "Port $EffectivePort on 127.0.0.1 is already in use."
    }

    Import-LayaEnvFile
    $venvPython = Join-Path $VenvPath 'Scripts\python.exe'
    $resolvedDevice = Resolve-EffectiveDevice -PythonExe $venvPython
    $env:LAYA_HOST = '127.0.0.1'
    $env:LAYA_PORT = "$EffectivePort"
    $env:LAYA_MODEL = $EffectiveModel
    $env:LAYA_REVISION = $EffectiveRevision
    $env:LAYA_IDLE_UNLOAD_SECONDS = $IdleUnloadSeconds
    $env:LAYA_DEVICE = $resolvedDevice
    if ($EffectiveExtraModels) {
        $env:LAYA_EXTRA_MODELS = $EffectiveExtraModels
    }
    Write-Output "[laya-sidecar] Effective device: $resolvedDevice"

    $pidDir = Split-Path -Parent $PidFile
    if (-not (Test-Path $pidDir)) { New-Item -ItemType Directory -Path $pidDir -Force | Out-Null }

    if ($Daemon) {
        $proc = Start-Process -FilePath $serveBin -ArgumentList @('--host', '127.0.0.1', '--port', "$EffectivePort") -RedirectStandardOutput $LogFile -RedirectStandardError "${LogFile}.err" -WindowStyle Hidden -PassThru
        Set-Content -Path $PidFile -Value "$($proc.Id)" -Encoding Ascii

        $maxWait = $StartTimeoutSeconds
        for ($i = 0; $i -lt $maxWait; $i++) {
            if ($proc.HasExited) {
                Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
                Fail-Sidecar "Laya sidecar exited prematurely. Check $LogFile."
            }
            try {
                $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$EffectivePort/health" -TimeoutSec 2 -UseBasicParsing
                if ($resp.StatusCode -eq 200) {
                    Write-Output "[laya-sidecar] Started daemon (PID $($proc.Id)) on http://127.0.0.1:$EffectivePort."
                    return
                }
            } catch {
                Start-Sleep -Seconds 1
            }
        }

        Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
        Fail-Sidecar "Timed out waiting ${maxWait}s for /health on http://127.0.0.1:$EffectivePort."
    } else {
        & $serveBin --host 127.0.0.1 --port "$EffectivePort"
        exit $LASTEXITCODE
    }
}

function Invoke-Stop {
    if (-not (Test-Path $PidFile)) {
        Write-Output "[laya-sidecar] No PID file found at $PidFile."
        return
    }

    $rawPid = (Get-Content -Path $PidFile -Raw).Trim()
    $parsedPid = 0
    if (-not [int]::TryParse($rawPid, [ref]$parsedPid) -or $parsedPid -le 0) {
        Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
        Write-Output '[laya-sidecar] Removed invalid PID file.'
        return
    }

    $proc = Get-Process -Id $parsedPid -ErrorAction SilentlyContinue
    if ($proc) {
        if ($proc.ProcessName -notmatch 'laya|python') {
            Fail-Sidecar "PID $parsedPid ($($proc.ProcessName)) does not appear to be a Laya process. Refusing to stop."
        }
        Stop-Process -Id $parsedPid -Force -ErrorAction SilentlyContinue
        Write-Output "[laya-sidecar] Stopped Laya sidecar (PID $parsedPid)."
    } else {
        Write-Output "[laya-sidecar] PID $parsedPid is not running (stale PID file)."
    }

    Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
}

function Invoke-Status {
    $serveBin = Join-Path $VenvPath 'Scripts\laya-serve.exe'
    $installed = if (Test-Path $serveBin) { 'true' } else { 'false' }
    $pidState = 'missing'
    $pidVal = 'none'
    if (Test-Path $PidFile) {
        $rawPid = (Get-Content -Path $PidFile -Raw).Trim()
        $parsedPid = 0
        if ([int]::TryParse($rawPid, [ref]$parsedPid) -and (Get-Process -Id $parsedPid -ErrorAction SilentlyContinue)) {
            $pidState = 'running'
            $pidVal = "$parsedPid"
        } else {
            $pidState = 'stale'
            $pidVal = $rawPid
        }
    }
    Write-Output "installed=$installed pid=$pidVal pidState=$pidState endpoint=http://127.0.0.1:$EffectivePort"
}

switch ($Action) {
    'setup' { Invoke-Setup }
    'start' { Invoke-Start }
    'stop' { Invoke-Stop }
    'status' { Invoke-Status }
}
