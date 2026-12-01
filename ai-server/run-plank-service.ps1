$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$python = if ($env:MOTIONBOOK_PYTHON) { $env:MOTIONBOOK_PYTHON } else { Join-Path $PSScriptRoot ".venv\Scripts\python.exe" }
$prototype = $env:MOTIONBOOK_PLANK_PROTOTYPE_DIR
$expectedPrototype = (Resolve-Path (Join-Path $PSScriptRoot "server\plank\engine")).Path
$modelValue = if ($env:MOTIONBOOK_POSE_MODEL) { $env:MOTIONBOOK_POSE_MODEL } elseif ($env:MOTIONBOOK_PLANK_MODEL) { $env:MOTIONBOOK_PLANK_MODEL } else { Join-Path $repoRoot "yolo26n-pose.pt" }
$model = if ([System.IO.Path]::IsPathRooted($modelValue)) { $modelValue } else { Join-Path $repoRoot $modelValue }
$uploadValue = if ($env:MOTIONBOOK_AI_UPLOAD_ROOT) { $env:MOTIONBOOK_AI_UPLOAD_ROOT } else { Join-Path $repoRoot "backend\uploads" }
$uploadRoot = if ([System.IO.Path]::IsPathRooted($uploadValue)) { $uploadValue } else { Join-Path $repoRoot $uploadValue }
$ffprobeValue = if ($env:MOTIONBOOK_FFPROBE) { $env:MOTIONBOOK_FFPROBE } else { "ffprobe" }
$ffmpegValue = if ($env:MOTIONBOOK_FFMPEG) { $env:MOTIONBOOK_FFMPEG } else { "ffmpeg" }
$ffprobe = if ([System.IO.Path]::IsPathRooted($ffprobeValue) -and (Test-Path $ffprobeValue -PathType Leaf)) {
    (Resolve-Path $ffprobeValue).Path
} else {
    (Get-Command $ffprobeValue -ErrorAction Stop).Source
}
$ffmpeg = if ([System.IO.Path]::IsPathRooted($ffmpegValue) -and (Test-Path $ffmpegValue -PathType Leaf)) {
    (Resolve-Path $ffmpegValue).Path
} else {
    (Get-Command $ffmpegValue -ErrorAction Stop).Source
}
$port = if ($env:MOTIONBOOK_PLANK_PORT) { $env:MOTIONBOOK_PLANK_PORT } else { "8769" }
$expectedHash = "f274c30e83da1ccd825550b281df9b2b333189b67a5032af678e15ba6a844e2b"

if (-not (Test-Path $python -PathType Leaf)) { throw "AI Python environment is missing: $python. Set MOTIONBOOK_PYTHON or create ai-server/.venv." }
if ([string]::IsNullOrWhiteSpace($env:MOTIONBOOK_PLANK_INTERNAL_KEY)) { throw "MOTIONBOOK_PLANK_INTERNAL_KEY is required." }
if ([string]::IsNullOrWhiteSpace($prototype) -or -not (Test-Path $prototype -PathType Container)) { throw "MOTIONBOOK_PLANK_PROTOTYPE_DIR must point to the verified PLANK engine directory." }
$prototypePath = (Resolve-Path $prototype).Path
if (-not [string]::Equals($prototypePath, $expectedPrototype, [StringComparison]::OrdinalIgnoreCase)) {
    throw "MOTIONBOOK_PLANK_PROTOTYPE_DIR must resolve to $expectedPrototype"
}
if (-not (Test-Path $model -PathType Leaf)) { throw "PLANK pose model is missing: $model" }
if (-not (Test-Path $uploadRoot -PathType Container)) { New-Item -ItemType Directory -Path $uploadRoot -Force | Out-Null }

$hashScript = @'
import hashlib
import pathlib
import sys
root = pathlib.Path(sys.argv[1])
digest = hashlib.sha256()
for name in sys.argv[2:]:
    digest.update(name.encode() + bytes([0]) + bytes.fromhex(hashlib.sha256((root / name).read_bytes()).hexdigest()))
print(digest.hexdigest())
'@
$actualHash = (& $python -c $hashScript $prototypePath analyze_plank.py observations.py posture.py render.py research_logic.py segmentation.py video_io.py | Select-Object -Last 1).Trim()
if ($LASTEXITCODE -ne 0) { throw "Could not calculate the PLANK engine fingerprint." }
if ($actualHash -ne $expectedHash) { throw "PLANK engine fingerprint mismatch. Expected $expectedHash; received $actualHash." }

$env:MOTIONBOOK_PLANK_ENABLED = "1"
$env:MOTIONBOOK_AI_UPLOAD_ROOT = $uploadRoot
$env:MOTIONBOOK_PLANK_RUN_ROOT = $uploadRoot
$env:MOTIONBOOK_POSE_MODEL = $model
$env:MOTIONBOOK_FFMPEG = $ffmpeg
$env:MOTIONBOOK_FFPROBE = $ffprobe
Set-Location $PSScriptRoot
Write-Host "PLANK engine SHA-256: $actualHash"
Write-Host "Starting isolated PLANK adapter on 127.0.0.1:$port"
& $python -m uvicorn server.plank_app:app --host 127.0.0.1 --port $port --workers 1 --no-access-log
if ($LASTEXITCODE -ne 0) { throw "PLANK service exited with code $LASTEXITCODE." }
