"""Development-only hybrid IPC entry; model paths are trusted host inputs."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

if __name__ == "__main__":
    from plivoile_engine.windows_job import contain_worker
    try:
        contain_worker()
    except Exception:
        sys.stdout.buffer.write(b'{"error":"analysis_failed"}\n')
        sys.stdout.buffer.flush()
        raise SystemExit(1) from None
    from plivoile_engine.hybrid_worker import main
    raise SystemExit(main())
