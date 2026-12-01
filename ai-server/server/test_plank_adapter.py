"""Fast unit and ASGI contract checks. No model is invoked by this suite."""
import csv
import json
import os
from dataclasses import replace
from pathlib import Path
import secrets
import shutil
import subprocess
from tempfile import TemporaryDirectory
from threading import Event, Thread
from time import sleep
import unittest
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient

from server.plank.api import create_plank_router
from server.plank.result import convert, sha256
from server.plank.runner import Config, InvalidVideo, PROTOTYPE_FILES, Runner

ENDPOINT = "/internal/analyze/precision/plank/v1"


def create_app(config, *, runner):
    app = FastAPI()
    app.include_router(create_plank_router(config, runner=runner))
    return app


def synthetic_archive(directory):
    item = {"set_id": 1, "start_status": "ONSET_UNCERTAIN", "end_status": "RIGHT_CENSORED_CLIP",
            "start_s": 0, "start_confirmation_s": 1, "end_candidate_s": None, "possible_same_set_as": None,
            "supported_candidate_s": 1.1, "continuity_withheld_s": 0, "posture_core_observed_s": 1,
            "partial_only_s": 0.1, "uncertain_s": 0.04}
    summary = {"schema": "motionbook-plank-research-v1", "sets": [item], "status": "SUPPORTED_SET_CANDIDATES",
               "analysis_mode": "SYNTHETIC_FIXTURE", "input": {"timestamp_source": "synthetic", "duration_s": 1.14},
               "model": {}, "state_counts": {"ACTIVE": 2}}
    (directory / "summary.json").write_text(json.dumps(summary), encoding="utf-8")
    (directory / "sets.csv").write_text("set_id\n1\n", encoding="utf-8")
    (directory / "frames.csv").write_text("frame,state\n0,ACTIVE\n1,ACTIVE\n", encoding="utf-8")
    (directory / "posture.csv").write_text(
        "set_id,side,feature,exercise_state,trust,value,stability,fixed,initial,expert,hold_reasons\n"
        "1,R,q,ACTIVE,OBSERVED_DEPENDENCIES,0.01,SMALL_VARIATION,IN_RANGE,IN_RANGE,NOT_ASSESSED,[]\n"
        "1,R,q,ACTIVE,OBSERVED_DEPENDENCIES,0.02,SMALL_VARIATION,IN_RANGE,IN_RANGE,NOT_ASSESSED,[]\n",
        encoding="utf-8",
    )
    (directory / "references.csv").write_text(
        "set_id,side,feature,reference,center,half_width\n"
        "1,R,q,fixed,0,0.02\n1,R,q,initial,0.01,0.02\n1,R,q,expert,,\n", encoding="utf-8",
    )
    (directory / "events.csv").write_text("set_id,side,feature,reference\n", encoding="utf-8")
    (directory / "inference.json").write_text("{}", encoding="utf-8")
    (directory / "raw-pose.jsonl").write_text("{}\n", encoding="utf-8")


class Stage1Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = os.environ.get("PLANK_ARCHIVE_ANALYSIS")
        if root:
            cls.archive = Path(root).resolve(strict=True)
        else:
            temp = TemporaryDirectory()
            cls.addClassCleanup(temp.cleanup)
            cls.archive = Path(temp.name)
            synthetic_archive(cls.archive)

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        proto = self.root / "prototype"
        proto.mkdir()
        for name in PROTOTYPE_FILES:
            (proto / name).write_text("# frozen stub for a subprocess contract test\n", encoding="utf-8")
        binaries = [self.root / p for p in ("model.pt", "ffprobe.exe", "ffmpeg.exe")]
        for file in binaries:
            file.write_bytes(b"stub")
        self.cfg = Config(self.root / "store", proto, *binaries, secrets.token_hex(16))
        self.key = {"X-Plank-Internal-Key": self.cfg.internal_key}
        self.calls = []
        self.failure = None
        self.blocked = None
        self.engine = Runner(self.cfg, process=self.process, probe=self.probe)
        self.app = create_app(self.cfg, runner=self.engine)
        self.client = TestClient(self.app)
        self.addCleanup(self.client.close)
        self.uid = self.video("submissions", b"user specimen")
        self.body = {"schemaVersion": 1, "analysisId": str(uuid4()), "uploadId": self.uid, "exerciseId": "PLANK"}

    def video(self, storage, data):
        uid = str(uuid4())
        (self.cfg.root / storage / (uid + ".mp4")).write_bytes(data)
        return uid

    def submit(self, **changes):
        return self.client.post(ENDPOINT, headers=self.key, json=self.body | changes)

    def paired(self, data):
        return {"referenceId": str(uuid4()), "uploadId": self.video("references", data)}

    @staticmethod
    def probe(_binary, file, _duration, _timeout):
        if file.read_bytes() == b"invalid video":
            raise InvalidVideo()

    def process(self, command, **_kwargs):
        self.calls.append(command)
        out = Path(command[command.index("--output") + 1])
        user = Path(command[command.index("--video") + 1])
        if self.blocked:
            self.blocked[0].set()
            assert self.blocked[1].wait(10)
        if self.failure == "timeout":
            out.mkdir()
            (out / "partial.mp4").write_bytes(b"partial test output")
            raise subprocess.TimeoutExpired("private stub", 0.1)
        if self.failure == "all":
            raise subprocess.CalledProcessError(1, command, stderr=b"private stub detail")
        reference = Path(command[command.index("--reference-video") + 1]) if "--reference-video" in command else None
        if self.failure == "reference-only" and reference:
            out.mkdir()
            for name in ("inference.json", "raw-pose.jsonl"):
                shutil.copyfile(self.archive / name, out / name)
            raise subprocess.CalledProcessError(1, command)
        out.mkdir()
        for name in ("summary.json", "sets.csv", "frames.csv", "posture.csv", "references.csv", "events.csv"):
            shutil.copyfile(self.archive / name, out / name)
        if "--no-render" not in command:
            (out / "analysis.mp4").write_bytes(b"test placeholder; no video inference")
        summary = json.loads((out / "summary.json").read_text(encoding="utf-8"))
        summary["input"]["sha256"] = sha256(user)
        summary["model"]["sha256"] = self.engine.model_sha
        if "--regression-cache" in command:
            summary["analysis_mode"] = "REPLAY_EXISTING_COORDINATES"
        if reference:
            summary["experiential_reference"] = {"status": "REFERENCE_UNUSABLE", "sha256": sha256(reference)}
        (out / "summary.json").write_text(json.dumps(summary), encoding="utf-8")

    def test_saved_output_keeps_fixed_and_initial_when_expert_absent(self):
        r = convert(self.archive, uuid4(), "fixture-v1", {}, {"processingStatus": "NOT_REQUESTED", "reason": None})
        s = r["plankDetails"]["sets"][0]
        self.assertIsNone(r["score"])
        self.assertEqual(r["jobStatus"], "COMPLETED")
        self.assertEqual(s["alignment"]["fixed"]["status"], "AVAILABLE")
        self.assertEqual(s["alignment"]["initial"]["status"], "AVAILABLE")
        self.assertEqual(s["alignment"]["expert"]["status"], "WITHHELD")
        self.assertGreater(s["observation"]["uncertainSeconds"], 0)
        self.assertTrue(r["plankDetails"]["mandatoryHolds"])
        self.assertTrue(r["plankDetails"]["feedbackEvidence"][0]["evidence"])
        self.assertIn("FEATURE_TIMELINE", {a["key"] for a in r["artifacts"]})
        self.assertNotIn(str(self.archive), json.dumps(r))

    def test_expert_samples_require_direct_observation_and_valid_range(self):
        result = self.submit().json()
        run = self.cfg.root / "runs" / self.body["analysisId"] / "analysis"
        with (run / "posture.csv").open(encoding="utf-8-sig", newline="") as f:
            rows = list(csv.DictReader(f))
        matches = [row for row in rows if row["set_id"] == "1" and row["side"] == "R" and row["feature"] == "q"
                   and row["exercise_state"] in {"ACTIVE", "START_CANDIDATE"}][:2]
        self.assertEqual(len(matches), 2)
        for r, trust in zip(matches, ("ESTIMATED_DEPENDENCY", "OBSERVED_DEPENDENCIES"), strict=True):
            r["trust"], r["expert"] = trust, "IN_RANGE"
        with (run / "posture.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        with (run / "references.csv").open(encoding="utf-8-sig", newline="") as f:
            refs = list(csv.DictReader(f))
        definition = next(r for r in refs if r["set_id"] == "1" and r["side"] == "R" and r["feature"] == "q"
                          and r["reference"] == "expert")
        definition.update(center="0", half_width="0.1")
        with (run / "references.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(refs[0]))
            writer.writeheader()
            writer.writerows(refs)
        ref = {"processingStatus": "PROCESSED", "reason": None}
        model = convert(run, result["analysisId"], "test", {}, ref)
        self.assertEqual(model["plankDetails"]["referenceComparison"]["comparableSetChannelCount"], 1)
        channel = next(r for r in model["plankDetails"]["sets"][0]["alignment"]["expert"]["channels"]
                       if r["side"] == "R" and r["feature"] == "q")
        self.assertEqual(channel["observedCounts"], {"IN_RANGE": 1})
        self.assertEqual(model["plankDetails"]["referenceComparison"]["cameraCompatibility"], "NOT_ESTABLISHED")

    def test_request_and_auth_errors_are_sanitized(self):
        for kwargs, code in (({"json": self.body}, 401),
                             ({"json": self.body | {"exerciseId": "SQUAT"}, "headers": self.key}, 422),
                             ({"json": self.body | {"userVideoPath": "private-test-marker"}, "headers": self.key}, 422),
                             ({"json": self.body | {"uploadId": str(uuid4())}, "headers": self.key}, 404),
                             ({"json": self.body | {"goalSeconds": -1}, "headers": self.key}, 422),
                             ({"json": self.body | {"reference": {"referenceId": str(uuid4()), "uploadId": str(uuid4())}},
                               "headers": self.key}, 404)):
            with self.subTest(code=code):
                result = self.client.post(ENDPOINT, **kwargs)
                self.assertEqual(result.status_code, code)
                self.assertNotIn("private-test-marker", result.text)
        self.assertFalse(self.calls)

    def test_corrupt_user_video_is_a_failed_job(self):
        reply = self.submit(uploadId=self.video("submissions", b"invalid video"))
        self.assertEqual(reply.status_code, 422)
        self.assertEqual(reply.json()["jobStatus"], "FAILED")
        self.assertEqual(reply.json()["error"]["code"], "INVALID_USER_VIDEO")
        self.assertFalse(self.calls)

    def test_same_content_reference_is_withheld_without_losing_user_observation(self):
        result = self.submit(reference=self.paired(b"user specimen")).json()
        self.assertEqual(result["jobStatus"], "COMPLETED")
        self.assertEqual(result["plankDetails"]["referenceComparison"]["reason"], "SAME_VIDEO_CONTENT")
        self.assertNotIn("--reference-video", self.calls[0])

    def test_invalid_reference_leaves_user_observation(self):
        result = self.submit(reference=self.paired(b"invalid video")).json()
        self.assertEqual(result["jobStatus"], "COMPLETED")
        self.assertEqual(result["plankDetails"]["referenceComparison"]["reason"], "REFERENCE_VIDEO_UNREADABLE_OR_OUTSIDE_LIMITS")
        self.assertNotIn("--reference-video", self.calls[0])

    def test_reference_subprocess_failure_replays_completed_user_observation(self):
        self.failure = "reference-only"
        result = self.submit(reference=self.paired(b"reference specimen")).json()
        self.assertEqual(result["jobStatus"], "COMPLETED")
        self.assertEqual(result["plankDetails"]["referenceComparison"]["reason"], "REFERENCE_RUN_DID_NOT_COMPLETE")
        self.assertEqual(result["plankDetails"]["provenance"]["observationMode"], "REPLAY_EXISTING_COORDINATES")
        self.assertIn("--reference-video", self.calls[0])
        self.assertIn("--regression-cache", self.calls[1])
        root = self.cfg.root / "runs" / self.body["analysisId"]
        self.assertEqual({p.name for p in root.iterdir()}, {"analysis", "result.json"})

    def test_subprocess_failure_is_not_not_comparable(self):
        self.failure = "all"
        reply = self.submit()
        self.assertEqual(reply.status_code, 500)
        self.assertEqual(reply.json()["jobStatus"], "FAILED")
        self.assertEqual(reply.json()["error"]["code"], "ANALYSIS_EXECUTION_FAILED")
        self.assertIsNone(reply.json()["score"])
        self.assertNotIn("private stub detail", reply.text)
        self.assertFalse(reply.json()["artifacts"])

    def test_timeout_is_terminal_and_drops_partial_artifacts(self):
        self.failure = "timeout"
        response = self.submit()
        self.assertEqual(response.status_code, 504)
        self.assertEqual(response.json()["jobStatus"], "FAILED")
        self.assertFalse(response.json()["error"]["retryable"])
        self.assertEqual(self.submit().status_code, 409)
        run = self.engine.runs / self.body["analysisId"]
        self.assertEqual({p.name for p in run.iterdir()}, {"result.json"})

    def test_artifacts_are_isolated_and_repeat_id_is_rejected(self):
        render = self.submit(render=True).json()
        new_id = str(uuid4())
        no_render = self.submit(analysisId=new_id).json()
        self.assertIn("ANNOTATED_VIDEO", {a["key"] for a in render["artifacts"]})
        self.assertNotIn("ANNOTATED_VIDEO", {a["key"] for a in no_render["artifacts"]})
        self.assertEqual(self.submit().status_code, 409)
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(self.client.get(f"/api/analyses/{new_id}/artifacts/FEATURE_TIMELINE").status_code, 404)
        self.assertFalse((self.cfg.root / "runs" / new_id / "analysis" / "analysis.mp4").exists())

    def test_busy_request_does_not_reserve_job_id(self):
        self.blocked = Event(), Event()
        outcomes = []
        active = Thread(target=lambda: outcomes.append(self.submit().status_code))
        active.start()
        try:
            self.assertTrue(self.blocked[0].wait(10))
            existing = self.submit()
            self.assertEqual(existing.status_code, 409)
            self.assertFalse(existing.json()["error"]["retryable"])
            pending_id = str(uuid4())
            response = self.submit(analysisId=pending_id)
            self.assertEqual(response.status_code, 503)
            self.assertTrue(response.json()["error"]["retryable"])
            self.assertFalse((self.cfg.root / "runs" / pending_id).exists())
        finally:
            self.blocked[1].set()
            active.join(10)
        self.assertEqual(outcomes, [200])

    def test_failed_job_cannot_be_reused_or_overwrite_another_job(self):
        success = self.submit().json()
        complete = self.engine.runs / success["analysisId"] / "result.json"
        digest = sha256(complete)
        self.failure = "all"
        failed = str(uuid4())
        self.assertEqual(self.submit(analysisId=failed).status_code, 500)
        self.assertEqual(self.submit(analysisId=failed).status_code, 409)
        self.assertEqual(sha256(complete), digest)

    def test_expired_deadline_during_preflight_leaves_no_workdir(self):
        self.engine.config = replace(self.cfg, timeout=.01)
        self.engine.probe = lambda *_: sleep(.03)
        result = self.submit()
        self.assertEqual(result.status_code, 504)
        self.assertFalse(self.calls)
        self.assertEqual({x.name for x in (self.engine.runs / self.body["analysisId"]).iterdir()}, {"result.json"})

    def test_timeout_budget_includes_user_video_hashing(self):
        self.engine.config = replace(self.cfg, timeout=.01)
        original = self.engine.input_hash

        def slow_hash(video):
            sleep(.03)
            return original(video)

        self.engine.input_hash = slow_hash
        result = self.submit()
        self.assertEqual(result.status_code, 504)
        self.assertEqual(result.json()["error"]["code"], "ANALYSIS_TIMEOUT")
        self.assertFalse(self.calls)
        self.assertEqual({x.name for x in (self.engine.runs / self.body["analysisId"]).iterdir()}, {"result.json"})

    def test_timeout_budget_starts_before_shared_file_resolution(self):
        shared, _files = self.shared_request()
        self.engine.config = replace(self.engine.config, timeout=.01)
        original = self.engine.shared_video

        def slow_resolution(spec, folder, uid):
            sleep(.03)
            return original(spec, folder, uid)

        self.engine.shared_video = slow_resolution
        result = self.submit(**shared)
        self.assertEqual(result.status_code, 504)
        self.assertEqual(result.json()["error"]["code"], "ANALYSIS_TIMEOUT")
        self.assertFalse(self.calls)
        self.assertEqual({x.name for x in (self.engine.runs / self.body["analysisId"]).iterdir()}, {"result.json"})

    def shared_request(self, user=b"already stored user", reference=b"already stored reference"):
        shared = self.root / "existing-uploads"
        shared.mkdir()
        self.cfg = replace(self.cfg, shared_upload_root=shared)
        self.engine = Runner(self.cfg, process=self.process, probe=self.probe)
        self.client = TestClient(create_app(self.cfg, runner=self.engine))
        self.addCleanup(self.client.close)
        ref_id = str(uuid4())
        user_key, ref_key = f"submissions/precision/{self.uid}.mp4", f"references/{ref_id}.mp4"
        files = [shared / user_key, shared / ref_key]
        specs = []
        for file, data, key in zip(files, (user, reference), (user_key, ref_key), strict=True):
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(data)
            specs.append({"storageKey": key, "sizeBytes": len(data), "sha256": sha256(file)})
        return {"userFile": specs[0], "reference": {"referenceId": ref_id, "file": specs[1]}}, files

    def test_shared_storage_passes_original_files_without_copying(self):
        shared, files = self.shared_request()
        expected = [sha256(file) for file in files]
        reply = self.submit(**shared)
        self.assertEqual(reply.status_code, 200)
        result = reply.json()
        self.assertEqual(result["plankDetails"]["provenance"]["inputMode"], "SHARED_STORAGE")
        self.assertEqual(result["plankDetails"]["referenceComparison"]["reason"], "REFERENCE_OBSERVATIONS_INSUFFICIENT")
        self.assertEqual(self.calls[0][self.calls[0].index("--video") + 1], str(files[0].resolve()))
        self.assertEqual(self.calls[0][self.calls[0].index("--reference-video") + 1], str(files[1].resolve()))
        self.assertFalse(list(self.engine.references.iterdir()))
        self.assertFalse(list(self.engine.runs.rglob("*.mp4")))
        self.assertEqual([sha256(file) for file in files], expected)
        self.assertNotIn("existing-uploads", reply.text)

    def test_wrong_layout_and_identity_are_rejected(self):
        shared, _ = self.shared_request()
        for key in (f"references/{self.uid}.mp4", f"submissions/precision/{uuid4()}.mp4",
                    f"submissions/precision/../{self.uid}.mp4"):
            with self.subTest(key=key):
                spec = shared["userFile"] | {"storageKey": key}
                reply = self.submit(**(shared | {"userFile": spec}))
                self.assertEqual(reply.status_code, 422)
                self.assertEqual(reply.json()["error"]["code"], "INVALID_STORAGE_KEY")
        self.assertFalse(self.calls)

    def test_mixed_and_dual_storage_modes_are_rejected(self):
        shared, _ = self.shared_request()
        bad_ref = shared["reference"] | {"uploadId": str(uuid4())}
        self.assertEqual(self.submit(**(shared | {"reference": bad_ref})).status_code, 422)
        self.assertEqual(self.submit(reference=shared["reference"]).status_code, 422)
        self.assertFalse(self.calls)

    def test_shared_size_and_hash_mismatch(self):
        shared, _ = self.shared_request()
        bad_size = shared["userFile"] | {"sizeBytes": 1}
        bad_hash = shared["userFile"] | {"sha256": "0" * 64}
        for spec in (bad_size, bad_hash):
            reply = self.submit(**(shared | {"userFile": spec}))
            self.assertEqual(reply.status_code, 409)
            self.assertEqual(reply.json()["error"]["code"], "VIDEO_METADATA_MISMATCH")
        self.assertFalse(self.calls)

    def test_shared_unconfigured_and_missing_file_are_distinct(self):
        shared, files = self.shared_request()
        root = self.engine.shared_root
        self.engine.shared_root = None
        reply = self.submit(**shared)
        self.assertEqual(reply.status_code, 503)
        self.assertEqual(reply.json()["error"]["code"], "SHARED_STORAGE_UNAVAILABLE")
        self.engine.shared_root = root
        files[1].unlink()
        reply = self.submit(**shared)
        self.assertEqual(reply.status_code, 404)
        self.assertEqual(reply.json()["error"]["code"], "VIDEO_NOT_AVAILABLE")
        self.assertFalse(self.calls)

    def test_shared_reference_link_outside_root_is_rejected(self):
        shared = self.root / "shared"
        user_root = shared / "submissions" / "precision"
        user_root.mkdir(parents=True)
        outside = self.root / "outside"
        outside.mkdir()
        ref_id = uuid4()
        (user_root / f"{self.uid}.mp4").write_bytes(b"fixture user")
        (outside / f"{ref_id}.mp4").write_bytes(b"fixture reference")
        link = shared / "references"
        if os.name == "nt":
            import _winapi
            _winapi.CreateJunction(str(outside), str(link))
        else:
            link.symlink_to(outside, target_is_directory=True)
        self.engine.shared_root = shared.resolve()
        reply = self.submit(userFile={"storageKey": f"submissions/precision/{self.uid}.mp4"},
                            reference={"referenceId": str(ref_id),
                                       "file": {"storageKey": f"references/{ref_id}.mp4"}})
        self.assertEqual(reply.status_code, 422)
        self.assertEqual(reply.json()["error"]["code"], "INVALID_STORAGE_KEY")
        self.assertFalse(self.calls)


if __name__ == "__main__":
    unittest.main()
