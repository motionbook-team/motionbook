# MotionBook PLANK internal service

The PLANK analyzer runs as a separate local FastAPI process. It does not register PLANK in the shared score-producing analyzer and does not change the PUSHUP or SQUAT analyzers.

## Runtime contract

- Spring calls POST /internal/analyze/precision/plank/v1.
- The service binds to 127.0.0.1:8769.
- Spring and this process must see the same upload directory.
- The service writes analysis artifacts under backend/uploads/runs/{analysisId}/analysis.
- The request contains server-generated relative storage keys only. It never accepts a client path or URL.
- The internal key is supplied through MOTIONBOOK_PLANK_INTERNAL_KEY.
- The CLI is limited to 240 seconds, CPU execution, 4 threads, 200 MiB and 600 seconds of source video.

## Required research runtime

Set MOTIONBOOK_PLANK_PROTOTYPE_DIR to the directory containing the unchanged PLANK research CLI files:

- analyze_plank.py
- observations.py
- posture.py
- render.py
- research_logic.py
- segmentation.py
- video_io.py

The prototype directory and model checkpoint are not included in this repository handoff. The current repository contains yolo26n-pose.pt; by default the launcher uses that file. If the original research prototype is not present, the service cannot start and no PLANK inference can run.

## Start

From the repository root, set the same MOTIONBOOK_PLANK_INTERNAL_KEY for Spring and this process, set MOTIONBOOK_PLANK_PROTOTYPE_DIR, then run:

    .\ai-server\run-plank-service.ps1

Optional settings:

- MOTIONBOOK_PLANK_PORT (default 8769)
- MOTIONBOOK_PLANK_MODEL
- MOTIONBOOK_UPLOAD_DIR (default backend\uploads)
- MOTIONBOOK_FFMPEG
- MOTIONBOOK_FFPROBE

The existing AI service remains on port 8000. The PLANK process is separate and local-only.
