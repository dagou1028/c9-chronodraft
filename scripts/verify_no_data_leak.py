#!/usr/bin/env python3
"""Verify that no proprietary GRID data files or derived databases are tracked or staged in Git."""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

FORBIDDEN_PATTERNS = [
    re.compile(r"\.(zst|jsonl|parquet|sqlite|sqlite3|duckdb)$", re.IGNORECASE),
    re.compile(r"(^|/)stl-hackathon-2026-grid-starter(/|$)", re.IGNORECASE),
    re.compile(r"(^|/)meta/.*\.csv$", re.IGNORECASE),
    re.compile(r"(^|/)lol/events_.*\.zst$", re.IGNORECASE),
    re.compile(r"(^|/)val/events_.*\.zst$", re.IGNORECASE),
    re.compile(r"(^|/)series\.csv$", re.IGNORECASE),
]


def check_paths(paths: list[str]) -> list[str]:
    violations: list[str] = []
    for raw in paths:
        norm = raw.replace("\\", "/").strip()
        if not norm:
            continue
        for pat in FORBIDDEN_PATTERNS:
            if pat.search(norm):
                violations.append(norm)
                break
    return violations


def run_git(repo_root: Path, args: list[str]) -> list[str]:
    proc = subprocess.run(
        ["git", *args],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=True,
    )
    return [line.strip() for line in proc.stdout.splitlines() if line.strip()]


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    tracked = run_git(repo_root, ["ls-files"])
    staged = run_git(repo_root, ["diff", "--cached", "--name-only"])
    untracked = run_git(repo_root, ["ls-files", "--others", "--exclude-standard"])
    all_files = sorted(set(tracked) | set(staged) | set(untracked))
    violations = check_paths(all_files)
    if violations:
        print("[FAIL] Forbidden GRID data files detected in git index/staging/working tree:")
        for v in violations:
            print(f"  - {v}")
        return 1
    print(f"[PASS] Checked {len(all_files)} candidate/tracked files. Zero GRID data leaks.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
