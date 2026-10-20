#!/usr/bin/env python3
"""Block agent edits to test files unless a one-file allow token matches.

preToolUse does not reliably enforce permission=ask today, so this hook
denies by default. After a deny, the agent should run grant-test-edit-allow.py
for exactly one file so beforeShellExecution can show Accept / Decline.

The token is per file and per prompt (not time-based). It is cleared on agent
stop and on the next user prompt.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ALLOW_TOKEN = Path(__file__).resolve().parent / "state" / "allow-test-edits"

TEST_PATH = re.compile(
    r"(?:^|/)(?:__tests__/|.*\.(?:test|spec)\.(?:js|jsx|ts|tsx|mjs|cjs)$)",
    re.IGNORECASE,
)


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload))
    sys.stdout.write("\n")


def norm_path(path: str) -> str:
    return Path(path.replace("\\", "/")).as_posix().lstrip("./").lower()


def paths_match(left: str, right: str) -> bool:
    a = norm_path(left)
    b = norm_path(right)
    if not a or not b:
        return False
    return a == b or a.endswith("/" + b) or b.endswith("/" + a)


def read_allow() -> dict | None:
    try:
        raw = ALLOW_TOKEN.read_text(encoding="utf-8").strip()
        if not raw:
            return None
        # Legacy presence-only token
        if raw == "1":
            return None
        data = json.loads(raw)
        if not isinstance(data, dict):
            return None
        file_path = data.get("file")
        if not isinstance(file_path, str) or not file_path.strip():
            return None
        return {
            "file": file_path.strip(),
            "change": str(data.get("change") or "").strip(),
        }
    except (OSError, json.JSONDecodeError, TypeError):
        return None


def extract_paths(tool_input) -> list[str]:
    paths: list[str] = []
    data = tool_input
    if isinstance(data, str):
        try:
            data = json.loads(data)
        except json.JSONDecodeError:
            return paths
    if not isinstance(data, dict):
        return paths
    for key in ("path", "file_path", "filePath", "target_path"):
        value = data.get(key)
        if isinstance(value, str) and value:
            paths.append(value)
    return paths


def is_test_path(path: str) -> bool:
    normalized = path.replace("\\", "/")
    return bool(TEST_PATH.search(normalized))


def deny_for(path: str, extra: str = "") -> None:
    emit(
        {
            "permission": "deny",
            "user_message": (
                f"Test file edit blocked: {path}. "
                "Approve the next shell prompt for this one file only."
                + (f" {extra}" if extra else "")
            ),
            "agent_message": (
                "Test file edit was blocked by the protect-tests hook. "
                "Ask for exactly one file at a time:\n"
                "python3 .cursor/hooks/grant-test-edit-allow.py "
                f"--file {path!r} "
                "--change 'one-sentence description of the edit'\n"
                "Do not pass multiple --file flags. "
                "If they Accept, retry only that file. If they Decline/Skip, "
                "do not edit tests and fix product code instead. "
                "For another test file, run grant again after this one."
            ),
        }
    )


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except json.JSONDecodeError:
        emit(
            {
                "permission": "deny",
                "user_message": "protect-tests hook received invalid JSON.",
                "agent_message": "protect-tests hook failed to parse input; edit blocked.",
            }
        )
        return 0

    paths = extract_paths(payload.get("tool_input"))
    test_paths = [path for path in paths if is_test_path(path)]
    if not test_paths:
        emit({"permission": "allow"})
        return 0

    if len(test_paths) > 1:
        deny_for(test_paths[0], "One test file per edit.")
        return 0

    target = test_paths[0]
    allowed = read_allow()
    if allowed and paths_match(target, allowed["file"]):
        emit({"permission": "allow"})
        return 0

    if allowed:
        deny_for(
            target,
            f"Current allow is only for {allowed['file']}.",
        )
        return 0

    deny_for(target)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
