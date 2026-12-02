"""A derived PLANK artifact with a lifecycle independent of the analysis job."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import logging
from tempfile import NamedTemporaryFile
from threading import Lock
from uuid import UUID

from .explanation.performance_archive import ARCHIVE_FILES
from .explanation.performance_explanation import canonical
from .explanation.performance_same_run import explained_same_run
from .result import sha256 as file_sha256


SCHEMA = "motionbook.plank.performance-narrative.v1"
SIDECAR = "performance-narrative-v1.json"
LOGGER = logging.getLogger(__name__)


def fixed_path(parent, name):
    path = parent / name
    if path.resolve() != path or path.is_symlink():
        raise ValueError("Unsafe PLANK narrative path")
    return path


def hash_json(value):
    return sha256(canonical(value).encode()).hexdigest()


def write_atomically(target, record):
    with NamedTemporaryFile(dir=target.parent, prefix=".narrative-", delete=False) as temp:
        source = type(target)(temp.name)
        try:
            temp.write(canonical(record).encode())
            temp.close()
            source.replace(target)
        finally:
            source.unlink(missing_ok=True)


class Narratives:
    def __init__(self, runs, *, explain=explained_same_run):
        self.runs = runs.resolve()
        self.explain = explain
        self.active = set()
        self.lock = Lock()
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="plank-narrative")

    def close(self):
        self.executor.shutdown(wait=True, cancel_futures=True)

    def published(self, analysis_id):
        if not isinstance(analysis_id, UUID):
            raise TypeError("Analysis ID must be a UUID")
        directory = fixed_path(self.runs, str(analysis_id))
        terminal = fixed_path(directory, "result.json")
        if not terminal.is_file():
            return None
        raw = terminal.read_bytes()
        result = json.loads(raw)
        if (result.get("analysisId") != str(analysis_id) or result.get("exerciseId") != "PLANK"
                or result.get("analysisMode") != "PRECISION" or result.get("resultKind") != "OBSERVATION"
                or result.get("resultSchemaVersion") != 1 or "score" not in result or result["score"] is not None
                or result.get("jobStatus") not in ("COMPLETED", "NOT_COMPARABLE")
                or not isinstance(result.get("algorithmVersion"), str) or not result["algorithmVersion"]):
            return None
        provenance = (result.get("plankDetails") or {}).get("provenance") or {}
        return directory, result, {"analysisId": str(analysis_id), "algorithmVersion": result["algorithmVersion"],
                                   "resultSha256": sha256(raw).hexdigest(), "schema": SCHEMA,
                                   "userUploadId": provenance.get("userUploadId"),
                                   "videoSha256": provenance.get("videoSha256")}

    @staticmethod
    def snapshot(directory):
        try:
            analysis = fixed_path(directory, "analysis")
            return {name: file_sha256(path) if (path := fixed_path(analysis, name)).is_file() else None
                    for name in ARCHIVE_FILES}
        except (OSError, RuntimeError, ValueError):
            return None

    def enqueue(self, analysis_id):
        with self.lock:
            if analysis_id in self.active or len(self.active) >= 8:
                return
            self.active.add(analysis_id)
            try:
                self.executor.submit(self.generate, analysis_id)
            except RuntimeError:
                self.active.discard(analysis_id)

    def generate(self, analysis_id):
        try:
            published = self.published(analysis_id)
            if published is None:
                return
            directory, result, identity = published
            inputs = self.snapshot(directory)
            target = fixed_path(directory, SIDECAR)
            try:
                report = self.explain(result, self.runs)
                state = ("READY" if report["evidenceLink"]["status"] == "BOUND_TO_SERVER_RUN"
                         else "RESPONSE_ONLY")
            except Exception:
                LOGGER.warning("PLANK narrative generation failed")
                report, state = None, "FAILED"
            confirmed = self.published(analysis_id)
            if confirmed is None or confirmed[2] != identity or self.snapshot(directory) != inputs:
                return
            record = {"identity": identity, "inputs": inputs, "status": state, "report": report}
            write_atomically(target, {"record": record, "sha256": hash_json(record)})
        except (OSError, RuntimeError, ValueError, TypeError):
            LOGGER.warning("PLANK narrative publication unavailable")
        finally:
            with self.lock:
                self.active.discard(analysis_id)

    def lookup(self, analysis_id, view):
        published = self.published(analysis_id)
        if published is None:
            return {"status": "ABSENT"}
        directory, _, identity = published
        try:
            envelope = json.loads(fixed_path(directory, SIDECAR).read_bytes())
            record = envelope["record"]
            if (envelope["sha256"] == hash_json(record) and record["identity"] == identity
                    and record["inputs"] == self.snapshot(directory)):
                status, report = record["status"], record["report"]
                payload = {"status": status, **identity}
                if status == "FAILED":
                    return payload
                if status in ("READY", "RESPONSE_ONLY"):
                    payload["evidenceLink"] = report["evidenceLink"]
                    if view == "detail":
                        payload["detail"] = report
                    else:
                        narrative = report["performanceNarrative"]
                        payload["summary"] = narrative["summary"]
                        payload["userView"] = report["userView"]
                        payload["items"] = [{key: item[key] for key in (
                            "id", "axis", "type", "timeRange", "availability", "presentation", "referenceBases")}
                            for item in report["explanations"]]
                        payload["nextAttemptChecks"] = report["nextAttemptChecks"]
                    return payload
        except (OSError, RuntimeError, ValueError, KeyError, TypeError):
            pass
        self.enqueue(analysis_id)
        return {"status": "PENDING", **identity}
