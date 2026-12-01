"""Operating-system process-tree cleanup checks for the PLANK runner."""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
import unittest

from server.plank.process import run_analysis


class ProcessCleanupTests(unittest.TestCase):
    @unittest.skipUnless(os.name == "nt", "Windows Job Object behavior is Windows-only")
    def test_windows_timeout_terminates_cli_and_descendant_processes(self):
        with TemporaryDirectory() as directory:
            marker = Path(directory) / "child.pid"
            script = (
                "import subprocess,sys,time,pathlib; "
                "child=subprocess.Popen([sys.executable,'-c','import time; time.sleep(30)']); "
                "pathlib.Path(sys.argv[1]).write_text(str(child.pid)); "
                "time.sleep(30)"
            )
            with self.assertRaises(subprocess.TimeoutExpired):
                run_analysis(
                    [sys.executable, "-c", script, str(marker)],
                    timeout=0.75,
                    cwd=directory,
                    env=os.environ.copy(),
                )
            self.assertTrue(marker.exists())
            child_pid = int(marker.read_text())
            import ctypes
            from ctypes import wintypes

            kernel = ctypes.WinDLL("kernel32", use_last_error=True)
            kernel.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
            kernel.OpenProcess.restype = wintypes.HANDLE
            kernel.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
            kernel.WaitForSingleObject.restype = wintypes.DWORD
            kernel.CloseHandle.argtypes = (wintypes.HANDLE,)

            def is_running(pid):
                handle = kernel.OpenProcess(0x00100000, False, pid)
                if not handle:
                    error = ctypes.get_last_error()
                    if error == 5:
                        raise OSError(error, "Access denied while checking the PLANK child process.")
                    return False
                try:
                    return kernel.WaitForSingleObject(handle, 0) == 0x00000102
                finally:
                    kernel.CloseHandle(handle)

            deadline = time.monotonic() + 5
            while time.monotonic() < deadline and is_running(child_pid):
                time.sleep(0.1)
            self.assertFalse(is_running(child_pid), f"PLANK descendant process {child_pid} survived timeout cleanup")

    @unittest.skipUnless(os.name != "nt", "POSIX process-group behavior is POSIX-only")
    def test_posix_timeout_terminates_cli_and_descendant_processes(self):
        with TemporaryDirectory() as directory:
            marker = Path(directory) / "child.pid"
            script = (
                "import subprocess,sys,time,pathlib; "
                "child=subprocess.Popen([sys.executable,'-c','import time; time.sleep(30)']); "
                "pathlib.Path(sys.argv[1]).write_text(str(child.pid)); "
                "time.sleep(30)"
            )
            with self.assertRaises(subprocess.TimeoutExpired):
                run_analysis(
                    [sys.executable, "-c", script, str(marker)],
                    timeout=0.75,
                    cwd=directory,
                    env=os.environ.copy(),
                )
            self.assertTrue(marker.exists())
            child_pid = int(marker.read_text())
            def is_running(pid):
                stat = Path(f"/proc/{pid}/stat")
                if stat.exists():
                    fields = stat.read_text().split()
                    return len(fields) > 2 and fields[2] != "Z"
                try:
                    os.kill(pid, 0)
                    return True
                except ProcessLookupError:
                    return False

            deadline = time.monotonic() + 5
            while time.monotonic() < deadline and is_running(child_pid):
                time.sleep(0.1)
            self.assertFalse(is_running(child_pid), f"PLANK descendant process {child_pid} survived timeout cleanup")


if __name__ == "__main__":
    unittest.main()
