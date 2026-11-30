$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$python = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
$uploadRoot = if ($env:MOTIONBOOK_UPLOAD_DIR) { $env:MOTIONBOOK_UPLOAD_DIR } else { Join-Path $repoRoot "backend\uploads" }
$prototype = $env:MOTIONBOOK_PLANK_PROTOTYPE_DIR
$model = if ($env:MOTIONBOOK_PLANK_MODEL) { $env:MOTIONBOOK_PLANK_MODEL } else { Join-Path $repoRoot "yolo26n-pose.pt" }
$ffprobe = if ($env:MOTIONBOOK_FFPROBE) { $env:MOTIONBOOK_FFPROBE } else { "ffprobe" }
$ffmpeg = if ($env:MOTIONBOOK_FFMPEG) { $env:MOTIONBOOK_FFMPEG } else { "ffmpeg" }
$port = if ($env:MOTIONBOOK_PLANK_PORT) { $env:MOTIONBOOK_PLANK_PORT } else { "8769" }

if (-not (Test-Path $python -PathType Leaf)) { throw "ai-server Python environment is missing: $python" }
if ([string]::IsNullOrWhiteSpace($env:MOTIONBOOK_PLANK_INTERNAL_KEY)) { throw "MOTIONBOOK_PLANK_INTERNAL_KEY is required." }
if ([string]::IsNullOrWhiteSpace($prototype) -or -not (Test-Path $prototype -PathType Container)) { throw "MOTIONBOOK_PLANK_PROTOTYPE_DIR must point to the unchanged PLANK research CLI directory." }
if (-not (Test-Path $model -PathType Leaf)) { throw "PLANK pose model is missing: $model" }
if (-not (Test-Path $uploadRoot -PathType Container)) { New-Item -ItemType Directory -Path $uploadRoot -Force | Out-Null }

& $python (Join-Path $PSScriptRoot "plank_service\app.py") --root $uploadRoot --shared-upload-root $uploadRoot --prototype $prototype --model $model --ffprobe $ffprobe --ffmpeg $ffmpeg --port $port
exit $LASTEXITCODE
