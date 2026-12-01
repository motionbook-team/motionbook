"""Isolated filesystem and subprocess boundary for the existing PLANK CLI."""
from dataclasses import dataclass
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic

from .process import run_analysis
from .result import convert, response_base, sha256

FORMATS = (".mp4", ".mov", ".webm")
PROTOTYPE_FILES = ("analyze_plank.py", "observations.py", "posture.py", "render.py",
                   "research_logic.py", "segmentation.py", "video_io.py")


class RunError(Exception):
    def __init__(self, status, code, message, retryable=False):
        super().__init__(message)
        self.status = status
        self.payload = {"code": code, "message": message, "retryable": retryable}


class InvalidVideo(ValueError):
    pass


@dataclass(frozen=True)
class Config:
    root: Path
    prototype: Path
    model: Path
    ffprobe: Path
    ffmpeg: Path
    internal_key: str
    timeout: float = 240
    threads: int = 4
    max_bytes: int = 200 * 1024 * 1024
    max_seconds: float = 600
    shared_upload_root: Path | None = None


@dataclass(frozen=True)
class InputVideo:
    path: Path
    expected_sha256: str | None = None


@dataclass(frozen=True)
class Job:
    root: Path
    user: InputVideo
    reference: InputVideo | None
    deadline: float

    def remaining(self):
        remaining = self.deadline - monotonic()
        if remaining <= 0:
            raise subprocess.TimeoutExpired("plank analysis", 0)
        return remaining


def strict_directory(root, name):
    directory = root / name
    directory.mkdir(exist_ok=True)
    if directory.resolve() != directory:
        raise ValueError("Isolated subdirectory must not be a link")
    return directory


def probe_video(binary, video, max_seconds, timeout):
    completed = subprocess.run(
        [str(binary), "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height:format=duration", "-of", "json", str(video)],
        capture_output=True, check=False, timeout=min(15, timeout),
    )
    try:
        parsed = json.loads(completed.stdout)
        stream = parsed["streams"][0]
        duration = float(parsed["format"]["duration"])
        if (completed.returncode or not math.isfinite(duration) or not 0 < duration <= max_seconds
                or stream["width"] <= 0 or stream["height"] <= 0):
            raise InvalidVideo()
    except (ValueError, KeyError, IndexError, TypeError) as error:
        raise InvalidVideo() from error


class Runner:
    def __init__(self, config, *, process=run_analysis, probe=probe_video):
        self.config = config
        self.process = process
        self.probe = probe
        if not config.internal_key or config.threads < 1 or not math.isfinite(config.timeout) or config.timeout <= 0:
            raise ValueError("A local key and valid runtime limits are required")
        root = config.root.resolve()
        root.mkdir(parents=True, exist_ok=True)
        self.uploads = strict_directory(root, "submissions")
        self.references = strict_directory(root, "references")
        self.runs = strict_directory(root, "runs")
        self.shared_root = config.shared_upload_root.resolve(strict=True) if config.shared_upload_root else None
        if self.shared_root and not self.shared_root.is_dir():
            raise ValueError("Shared upload root must be a directory")
        self.prototype = config.prototype.resolve(strict=True)
        self.model = config.model.resolve(strict=True)
        self.ffprobe = config.ffprobe.resolve(strict=True)
        self.ffmpeg = config.ffmpeg.resolve(strict=True)
        if not all(path.is_file() for path in (self.model, self.ffprobe, self.ffmpeg)):
            raise ValueError("Missing local model or binary")
        digest = hashlib.sha256()
        for name in PROTOTYPE_FILES:
            digest.update(name.encode() + b"\0" + bytes.fromhex(sha256(self.prototype / name)))
        self.prototype_sha = digest.hexdigest()
        self.model_sha = sha256(self.model)
        self.algorithm_version = f"plank-research-v1+sha256.{self.prototype_sha}"

    def video(self, base, uid):
        matches = [base / (str(uid) + suffix) for suffix in FORMATS if (base / (str(uid) + suffix)).is_file()]
        if not matches:
            raise RunError(404, "VIDEO_NOT_AVAILABLE", "요청한 영상이 준비되지 않았습니다.")
        if len(matches) != 1 or matches[0].resolve() != matches[0]:
            raise RunError(422, "INVALID_VIDEO_REGISTRATION", "영상 등록 정보를 확인할 수 없습니다.")
        return InputVideo(matches[0])

    def shared_video(self, spec, folder, uid):
        if self.shared_root is None:
            raise RunError(503, "SHARED_STORAGE_UNAVAILABLE", "공유 영상 저장소가 설정되지 않았습니다.")
        keys = {f"{folder}/{uid}{suffix}" for suffix in FORMATS}
        if spec.storageKey not in keys:
            raise RunError(422, "INVALID_STORAGE_KEY", "영상 파일 참조가 등록 정보와 일치하지 않습니다.")
        expected = self.shared_root / spec.storageKey
        resolved = expected.resolve()
        if resolved != expected or not resolved.is_relative_to(self.shared_root):
            raise RunError(422, "INVALID_STORAGE_KEY", "영상 파일 참조를 확인할 수 없습니다.")
        if not resolved.is_file():
            raise RunError(404, "VIDEO_NOT_AVAILABLE", "요청한 영상이 준비되지 않았습니다.")
        if spec.sizeBytes is not None and resolved.stat().st_size != spec.sizeBytes:
            raise RunError(409, "VIDEO_METADATA_MISMATCH", "영상 크기가 등록 정보와 일치하지 않습니다.")
        return InputVideo(resolved, spec.sha256)

    @staticmethod
    def input_hash(video):
        digest = sha256(video.path)
        if video.expected_sha256 and digest != video.expected_sha256:
            raise RunError(409, "VIDEO_METADATA_MISMATCH", "영상 해시가 등록 정보와 일치하지 않습니다.")
        return digest

    def check_video(self, video, job):
        job.remaining()
        if not 0 < video.stat().st_size <= self.config.max_bytes:
            raise InvalidVideo()
        self.probe(self.ffprobe, video, self.config.max_seconds, job.remaining())
        job.remaining()

    def invoke(self, request, job, output, reference=None, replay=None):
        command = [
            sys.executable, "-B", str(self.prototype / "analyze_plank.py"), "--video", str(job.user.path),
            "--output", str(output), "--model", str(self.model), "--ffprobe", str(self.ffprobe),
            "--ffmpeg", str(self.ffmpeg), "--device", "cpu", "--threads", str(self.config.threads),
            "--image-size", "640", "--exercise", "auto",
        ]
        if not request.render:
            command.append("--no-render")
        if request.goalSeconds is not None:
            command.extend(("--goal-seconds", str(request.goalSeconds)))
        if reference:
            command.extend(("--reference-video", str(reference)))
        if replay:
            command.extend(("--regression-cache", str(replay)))
        environment = os.environ.copy()
        environment.pop("MOTIONBOOK_PLANK_INTERNAL_KEY", None)
        environment["YOLO_CONFIG_DIR"] = str(output.parent / "yolo-config")
        environment["MPLCONFIGDIR"] = str(output.parent / "matplotlib-config")
        self.process(command, timeout=job.remaining(), cwd=output.parent, env=environment)

    def prepare_reference(self, user_sha, request, job):
        video = job.reference
        if video is None:
            return {"processingStatus": "NOT_REQUESTED", "reason": None}, None
        path = video.path
        meta = {"referenceId": str(request.reference.referenceId), "videoSha256": None,
                "policyId": "EXISTING_FOREARM_DIRECT_EMPIRICAL_P10_P90_V1",
                "processingStatus": "PROCESSED", "reason": None}
        job.remaining()
        if not 0 < path.stat().st_size <= self.config.max_bytes:
            return meta | {"processingStatus": "WITHHELD", "reason": "REFERENCE_VIDEO_UNREADABLE_OR_OUTSIDE_LIMITS"}, None
        ref_sha = self.input_hash(video)
        job.remaining()
        meta["videoSha256"] = ref_sha
        if user_sha == ref_sha:
            return meta | {"processingStatus": "WITHHELD", "reason": "SAME_VIDEO_CONTENT"}, None
        try:
            self.check_video(path, job)
        except (InvalidVideo, subprocess.TimeoutExpired):
            return meta | {"processingStatus": "WITHHELD", "reason": "REFERENCE_VIDEO_UNREADABLE_OR_OUTSIDE_LIMITS"}, None
        return meta, path

    def successful_result(self, request, job):
        self.check_video(job.user.path, job)
        user_sha = self.input_hash(job.user)
        job.remaining()
        reference, optional_reference = self.prepare_reference(user_sha, request, job)
        job.remaining()
        provenance = {"userUploadId": str(request.uploadId), "videoSha256": user_sha,
                      "prototypeSha256": self.prototype_sha, "modelCheckpointSha256": self.model_sha,
                      "policyId": "EXISTING_STRICT_AUTO_V1", "inputTranscoded": False}
        if request.userFile:
            provenance["inputMode"] = "SHARED_STORAGE"
        with TemporaryDirectory(prefix="working-", dir=job.root) as temp:
            attempt = Path(temp) / "analysis"
            selected = attempt
            try:
                self.invoke(request, job, attempt, optional_reference)
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
                if not optional_reference or not all((attempt / name).is_file()
                                                    for name in ("inference.json", "raw-pose.jsonl")):
                    raise
                # The CLI verifies that the cached user observation belongs to this exact upload.
                selected = Path(temp) / "user-replay"
                self.invoke(request, job, selected, replay=attempt)
                reference |= {"processingStatus": "WITHHELD", "reason": "REFERENCE_RUN_DID_NOT_COMPLETE"}
            summary = json.loads((selected / "summary.json").read_text(encoding="utf-8-sig"))
            job.remaining()
            if (summary["input"]["sha256"] != user_sha or summary["model"]["sha256"] != self.model_sha):
                raise ValueError("Analysis provenance mismatch")
            if optional_reference and reference["processingStatus"] == "PROCESSED":
                actual_ref = summary["experiential_reference"]
                if actual_ref["sha256"] != reference["videoSha256"]:
                    raise ValueError("Reference video provenance mismatch")
                status = actual_ref["status"]
                if status == "REFERENCE_UNUSABLE":
                    reference |= {"processingStatus": "WITHHELD", "reason": "REFERENCE_OBSERVATIONS_INSUFFICIENT"}
                elif status != "EMPIRICAL_SUPPLIED_RANGE":
                    raise ValueError("Unexpected processed reference status")
            provenance["timestampSource"] = summary["input"]["timestamp_source"]
            provenance["observationMode"] = summary["analysis_mode"]
            job.remaining()
            result = convert(selected, request.analysisId, self.algorithm_version, provenance, reference)
            job.remaining()
            selected.replace(job.root / "analysis")
            job.remaining()
            return result

    def ensure_unclaimed(self, analysis_id):
        run_dir = self.runs / str(analysis_id)
        if run_dir.exists() or run_dir.is_symlink():
            raise RunError(409, "ANALYSIS_ID_ALREADY_USED", "이미 사용한 분석 ID입니다.")
        return run_dir

    def reserve(self, request):
        # Start the single 240-second budget after admission, before any per-request
        # file resolution or metadata checks. BUSY requests never reserve an ID.
        deadline = monotonic() + self.config.timeout
        run_dir = self.ensure_unclaimed(request.analysisId)
        ref = None
        if request.userFile:
            user = self.shared_video(request.userFile, "submissions/precision", request.uploadId)
            if request.reference:
                ref = self.shared_video(request.reference.file, "references", request.reference.referenceId)
        else:
            user = self.video(self.uploads, request.uploadId)
            if request.reference:
                ref = self.video(self.references, request.reference.uploadId)
        try:
            run_dir.mkdir()
        except FileExistsError:
            raise RunError(409, "ANALYSIS_ID_ALREADY_USED", "이미 사용한 분석 ID입니다.") from None
        return Job(run_dir, user, ref, deadline)

    def run(self, request, job):
        try:
            result = self.successful_result(request, job)
            self.publish(job.root, result, job=job)
            return 200, result
        except RunError as error:
            status = error.status
            code, text = error.payload["code"], error.payload["message"]
        except InvalidVideo:
            status = 422
            code, text = "INVALID_USER_VIDEO", "지원 형식의 영상 파일을 확인해 주세요."
        except subprocess.TimeoutExpired:
            status = 504
            code, text = "ANALYSIS_TIMEOUT", "분석 제한 시간을 초과했습니다."
        except (subprocess.CalledProcessError, OSError, ValueError, KeyError, TypeError):
            status = 500
            code, text = "ANALYSIS_EXECUTION_FAILED", "분석을 완료하지 못했습니다."
        result = response_base(request.analysisId, self.algorithm_version) | {
            "jobStatus": "FAILED", "error": {"code": code, "message": text, "retryable": False},
            "feedback": [], "plankDetails": None, "artifacts": [],
        }
        self.publish(job.root, result)
        return status, result

    @staticmethod
    def publish(directory, result, *, job=None):
        temporary = directory / "result.json.tmp"
        temporary.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        if job is not None:
            job.remaining()
        temporary.replace(directory / "result.json")
