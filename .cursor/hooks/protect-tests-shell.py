#!/usr/bin/env python3
"""Ask before shell commands that look like they modify test files."""

from __future__ import annotations

import json
import re
import shlex
import sys

TEST_IN_CMD = re.compile(
    r"(?:__tests__/|[^\s'\"]+\.(?:test|spec)\.(?:js|jsx|ts|tsx|mjs|cjs))",
    re.IGNORECASE,
)

ALLOW_TOKEN_TOUCH = re.compile(
    r"allow-test-edits|pending-test-edit",
    re.IGNORECASE,
)

MUTATING = re.compile(
    r"(?:^|[;&|]\s*)(?:rm|mv|cp|tee|sed|perl|python|node|cat|printf|echo)\b"
    r"|>\s*|>>\s*|truncate\b|install\b",
    re.IGNORECASE,
)


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload))
    sys.stdout.write("\n")


def parse_grant_details(command: str) -> tuple[list[str], str]:
    """Extract --file / --change from the grant command for the ask UI."""
    files: list[str] = []
    change = ""
    try:
        tokens = shlex.split(command)
    except ValueError:
        tokens = command.split()

    i = 0
    while i < len(tokens):
        token = tokens[i]
        if token == "--file" and i + 1 < len(tokens):
            files.append(tokens[i + 1])
            i += 2
            continue
        if token.startswith("--file="):
            files.append(token.split("=", 1)[1])
            i += 1
            continue
        if token == "--change" and i + 1 < len(tokens):
            change = tokens[i + 1]
            i += 2
            continue
        if token.startswith("--change="):
            change = token.split("=", 1)[1]
            i += 1
            continue
        i += 1
    return files, change


def grant_ask_message(command: str) -> str:
    files, change = parse_grant_details(command)
    if len(files) > 1:
        return (
            "Rejected: approve one test file at a time.\n"
            "Re-run grant with a single --file."
        )
    path = files[0] if files else "(not specified)"
    lines = [
        "Allow edit to this one test file for this prompt only?",
        "",
        f"File: {path}",
        f"Change: {change or '(not specified)'}",
        "",
        "Accept to unlock this file, Decline to keep it locked.",
    ]
    return "\n".join(lines)


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except json.JSONDecodeError:
        emit({"permission": "allow"})
        return 0

    command = str(payload.get("command") or "")
    if not command.strip():
        emit({"permission": "allow"})
        return 0

    mentions_tests = bool(TEST_IN_CMD.search(command))
    mentions_token = bool(ALLOW_TOKEN_TOUCH.search(command))
    looks_mutating = bool(MUTATING.search(command))

    if "clear-test-edit-allow.py" in command:
        emit({"permission": "allow"})
        return 0

    if "grant-test-edit-allow.py" in command:
        files, _change = parse_grant_details(command)
        if len(files) > 1:
            emit(
                {
                    "permission": "deny",
                    "user_message": (
                        "Grant blocked: approve one test file at a time "
                        "(single --file only)."
                    ),
                    "agent_message": (
                        "Do not pass multiple --file flags. "
                        "Run grant once per test file."
                    ),
                }
            )
            return 0
        emit(
            {
                "permission": "ask",
                "user_message": grant_ask_message(command),
                "agent_message": (
                    "Waiting for user Accept/Decline on granting test-edit access "
                    "for one file."
                ),
            }
        )
        return 0

    if mentions_token or (mentions_tests and looks_mutating):
        emit(
            {
                "permission": "ask",
                "user_message": (
                    "This shell command may change test files or the "
                    "test-edit allow token. Accept to run, Decline to block."
                ),
                "agent_message": (
                    "Shell command gated by protect-tests hook; waiting for "
                    "user approval."
                ),
            }
        )
        return 0

    emit({"permission": "allow"})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
