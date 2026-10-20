#!/usr/bin/env python3
"""Remove the one-shot test-edit allow token (end of prompt / stop)."""

from __future__ import annotations

from pathlib import Path

STATE = Path(__file__).resolve().parent / "state"
TOKEN = STATE / "allow-test-edits"
PENDING = STATE / "pending-test-edit.json"


def main() -> int:
    for path in (TOKEN, PENDING):
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
