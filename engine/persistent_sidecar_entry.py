"""Development-only persistent worker entry, no client values in argv."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from plivoile_engine.persistent_sidecar import main

if __name__ == "__main__":
    raise SystemExit(main())
