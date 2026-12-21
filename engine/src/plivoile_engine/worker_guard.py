"""Reduce accidental I/O by the trusted Python worker. Not a native sandbox."""
import sys


def restrict_network(event, _args):
    if event.startswith(("socket.", "subprocess.", "os.spawn", "os.exec",
                         "os.startfile", "os.fork")) or event in {
        "os.system", "os.posix_spawn", "_winapi.CreateProcess",
    }:
        raise PermissionError("Worker operation refused.")


def restrict_files(event, _args):
    # After loading the packaged model only inherited IPC streams are needed.
    if event in {
        "open", "os.chdir", "os.listdir", "os.scandir", "os.mkdir", "os.remove",
        "os.rename", "os.rmdir", "os.truncate", "os.chmod", "os.link",
        "os.symlink", "os.utime", "shutil.copyfile", "shutil.rmtree",
    }:
        raise PermissionError("Worker operation refused.")


def install(hook):
    # A previous hook can prevent registration. Fail closed if our probe passes.
    sys.addaudithook(hook)
    try:
        sys.audit("open" if hook is restrict_files else "socket.__new__")
    except PermissionError:
        return
    raise RuntimeError("Worker guard unavailable.")
