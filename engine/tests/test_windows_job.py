import subprocess
import sys
import unittest


class JobTests(unittest.TestCase):
    @unittest.skipUnless(sys.platform == "win32", "Windows Job Objects")
    def test_worker_exit_terminates_descendant(self):
        import ctypes as c
        from ctypes import wintypes as w

        script = (
            "from plivoile_engine.windows_job import contain_worker; "
            "import subprocess,sys; contain_worker(); "
            "p=subprocess.Popen([sys.executable,'-c','import time; time.sleep(60)'],"
            "stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); "
            "print(p.pid,flush=True); input()"
        )
        with subprocess.Popen([sys.executable, "-c", script], stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              text=True) as parent:
            kernel = c.WinDLL("kernel32", use_last_error=True)
            kernel.OpenProcess.argtypes = (w.DWORD, w.BOOL, w.DWORD)
            kernel.OpenProcess.restype = w.HANDLE
            kernel.WaitForSingleObject.argtypes = (w.HANDLE, w.DWORD)
            kernel.WaitForSingleObject.restype = w.DWORD
            kernel.CloseHandle.argtypes = (w.HANDLE,)
            kernel.CloseHandle.restype = w.BOOL
            try:
                line = parent.stdout.readline()
                self.assertTrue(line.strip().isdigit())
                handle = kernel.OpenProcess(0x00100000, False, int(line))
                self.assertTrue(handle)
                try:
                    self.assertEqual(kernel.WaitForSingleObject(handle, 0), 258)
                    parent.kill()
                    parent.wait(timeout=10)
                    self.assertEqual(kernel.WaitForSingleObject(handle, 10000), 0)
                finally:
                    kernel.CloseHandle(handle)
            finally:
                if parent.poll() is None:
                    parent.kill()
                    parent.wait(timeout=10)
