import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Event
from time import monotonic, sleep
import unittest
from uuid import uuid4

from server.plank.narratives import Narratives, SIDECAR


class NarrativeLifecycleTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.analysis_id = uuid4()
        self.directory = self.root / str(self.analysis_id)
        self.directory.mkdir()
        self.terminal = self.directory / "result.json"
        self.terminal.write_text(json.dumps({
            "analysisId": str(self.analysis_id), "analysisMode": "PRECISION", "exerciseId": "PLANK",
            "jobStatus": "COMPLETED", "resultKind": "OBSERVATION", "resultSchemaVersion": 1,
            "algorithmVersion": "test-engine", "score": None,
        }))
        self.original = self.terminal.read_bytes()

    def service(self, explain):
        store = Narratives(self.root, explain=explain)
        self.addCleanup(store.close)
        return store

    @staticmethod
    def report(result, _runs):
        return {"evidenceLink": {"status": "RESPONSE_ONLY", "reason": "DETAIL_FILES_MISSING"},
                "explanations": [], "nextAttemptChecks": [], "userView": {},
                "performanceNarrative": {"summary": {}}}

    def await_status(self, store, status):
        deadline = monotonic() + 4
        while monotonic() < deadline:
            result = store.lookup(self.analysis_id, "summary")
            if result["status"] == status:
                return result
            sleep(.01)
        self.fail(f"Expected {status}, saw {result['status']}")

    def test_duplicate_requests_generate_once_and_restart_reuses_file(self):
        calls = []
        entered, resume = Event(), Event()

        def delayed(result, runs):
            calls.append(1)
            entered.set()
            resume.wait(3)
            return self.report(result, runs)

        store = self.service(delayed)
        try:
            self.assertEqual(store.lookup(self.analysis_id, "summary")["status"], "PENDING")
            self.assertTrue(entered.wait(2))
            for _ in range(5):
                self.assertEqual(store.lookup(self.analysis_id, "detail")["status"], "PENDING")
            self.assertFalse((self.directory / SIDECAR).exists())
        finally:
            resume.set()
        expected = self.await_status(store, "RESPONSE_ONLY")
        self.assertEqual(calls, [1])
        store.close()
        resumed = self.service(lambda *_: self.fail("Stored explanation must be reused"))
        self.assertEqual(resumed.lookup(self.analysis_id, "summary"), expected)
        self.assertEqual(self.terminal.read_bytes(), self.original)

    def test_failed_generation_is_independent_of_the_terminal_result(self):
        def fail(*_):
            raise RuntimeError("Controlled narrative failure")

        store = self.service(fail)
        self.assertEqual(store.lookup(self.analysis_id, "summary")["status"], "PENDING")
        self.assertEqual(self.await_status(store, "FAILED")["algorithmVersion"], "test-engine")
        self.assertEqual(self.terminal.read_bytes(), self.original)

    def test_interrupted_or_tampered_sidecar_is_regenerated(self):
        (self.directory / ".narrative-interrupted").write_text("partial temporary bytes")
        sidecar = self.directory / SIDECAR
        sidecar.write_text('{"record": {}, "sha256": "wrong"}')
        store = self.service(self.report)
        self.assertEqual(store.lookup(self.analysis_id, "summary")["status"], "PENDING")
        self.await_status(store, "RESPONSE_ONLY")
        self.assertEqual(self.terminal.read_bytes(), self.original)
        self.assertEqual(store.lookup(uuid4(), "summary"), {"status": "ABSENT"})

    def test_killed_worker_leaves_analysis_recoverable(self):
        child_code = """
from pathlib import Path
from sys import argv
from time import sleep
from uuid import UUID
from server.plank.narratives import Narratives
root, analysis_id = Path(argv[1]), UUID(argv[2])
def interrupted(*_):
    (root / 'entered').write_text('started')
    sleep(60)
store = Narratives(root, explain=interrupted)
store.enqueue(analysis_id)
sleep(60)
"""
        child = subprocess.Popen([sys.executable, "-B", "-c", child_code, str(self.root), str(self.analysis_id)])
        try:
            deadline = monotonic() + 5
            while not (self.root / "entered").exists() and monotonic() < deadline:
                sleep(.02)
            self.assertTrue((self.root / "entered").exists())
        finally:
            child.kill()
            child.wait(5)
        self.assertFalse((self.directory / SIDECAR).exists())
        self.assertEqual(self.terminal.read_bytes(), self.original)
        self.await_status(self.service(self.report), "RESPONSE_ONLY")

    def test_sidecar_for_old_algorithm_is_not_served_with_a_new_result(self):
        store = self.service(self.report)
        store.lookup(self.analysis_id, "summary")
        expected = self.await_status(store, "RESPONSE_ONLY")
        replacement = json.loads(self.original) | {"algorithmVersion": "other-engine"}
        self.terminal.write_text(json.dumps(replacement))
        self.assertEqual(store.lookup(self.analysis_id, "summary")["status"], "PENDING")
        latest = self.await_status(store, "RESPONSE_ONLY")
        self.assertEqual(latest["algorithmVersion"], "other-engine")
        self.assertNotEqual(latest["resultSha256"], expected["resultSha256"])


if __name__ == "__main__":
    unittest.main()
