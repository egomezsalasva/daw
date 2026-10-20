#!/usr/bin/env python3
"""Create a one-shot allow token for a single test file this prompt only.

Meant to be run via Shell so beforeShellExecution can show Accept / Decline.
Requires exactly one --file and a --change. Approve one file at a time.

Token is cleared when the agent stops or the user sends the next prompt.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

STATE = Path(__file__).resolve().parent / "state"
TOKEN = STATE / "allow-test-edits"


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Grant one-shot test-edit access for one file this prompt."
    )
    parser.add_argument(
        "--file",
        required=True,
        help="Single test file path to edit.",
    )
    parser.add_argument(
        "--change",
        required=True,
        help="Short description of the intended test change.",
    )
    args = parser.parse_args()

    path = args.file.strip()
    change = args.change.strip()
    if not path or not change:
        print("error: --file and --change are required", flush=True)
        return 1

    STATE.mkdir(parents=True, exist_ok=True)
    payload = {"file": path, "change": change}
    TOKEN.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print("Test edit allowed for this file only (this prompt).")
    print(f"file: {path}")
    print(f"change: {change}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
