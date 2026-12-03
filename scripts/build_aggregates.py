#!/usr/bin/env python3
"""Multi-core CLI to stream GRID LoL .jsonl.zst feeds and build compliant aggregate JSONs."""
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

# Allow running directly via `python scripts/build_aggregates.py`
REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from etl.analytics import build_aggregate_bundle
from etl.grid_parser import ParsedGame, parse_lol_series_file


def _parse_worker(args: tuple[str, str, str, str, str]) -> list[ParsedGame]:
    fpath_str, series_id, event_name, stage, scheduled_start = args
    return parse_lol_series_file(
        Path(fpath_str),
        series_id=series_id,
        event_name=event_name,
        stage=stage,
        scheduled_start=scheduled_start,
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Build compliant C9 ChronoDraft aggregate JSON files from GRID LoL starter data."
    )
    default_data_dir = os.environ.get(
        "STL_DATA_DIR",
        str((REPO_ROOT.parent / "stl-hackathon-2026-grid-starter").resolve()),
    )
    parser.add_argument("--data-dir", type=Path, default=Path(default_data_dir), help="Path to stl-hackathon-2026-grid-starter")
    parser.add_argument("--output", type=Path, default=REPO_ROOT / "web" / "public" / "data", help="Output directory for aggregate JSON")
    parser.add_argument("--workers", type=int, default=min(16, max(1, (os.cpu_count() or 4) - 2)), help="Parallel CPU workers")
    parser.add_argument("--limit", type=int, default=0, help="Optional max series count for quick smoke runs (0 = all)")
    args = parser.parse_args()

    series_csv = args.data_dir / "lol" / "series.csv"
    if not series_csv.exists():
        print(f"[ERROR] Could not find {series_csv}. Set STL_DATA_DIR or pass --data-dir.", file=sys.stderr)
        return 1

    with series_csv.open(encoding="utf-8", newline="") as fh:
        rows = list(csv.DictReader(fh))

    if args.limit > 0:
        rows = rows[-args.limit:]

    tasks = []
    for r in rows:
        fpath = args.data_dir / r["file"]
        if fpath.exists():
            tasks.append((str(fpath), r["series_id"], r.get("event", ""), r.get("stage", ""), r.get("scheduled_start", "")))

    t0 = time.perf_counter()
    print(f"[ETL] Streaming {len(tasks)} LoL GRID .jsonl.zst series with {args.workers} CPU workers...")

    all_games: list[ParsedGame] = []
    errors = 0
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(_parse_worker, task) for task in tasks]
        done = 0
        for fut in as_completed(futures):
            done += 1
            try:
                all_games.extend(fut.result())
            except Exception as exc:
                errors += 1
                print(f"[WARN] Worker error: {exc}", file=sys.stderr)
            if done % 150 == 0 or done == len(tasks):
                print(f"  processed {done}/{len(tasks)} series -> {len(all_games)} valid games ({time.perf_counter() - t0:.1f}s)")

    print(f"[ETL] Aggregating {len(all_games)} valid games (errors={errors})...")
    bundle = build_aggregate_bundle(all_games)

    out_dir = args.output.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, payload in bundle.items():
        out_path = out_dir / f"{name}.json"
        out_path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        size_kb = out_path.stat().st_size / 1024.0
        try:
            rel_label = str(out_path.relative_to(REPO_ROOT))
        except ValueError:
            rel_label = str(out_path)
        print(f"  wrote {rel_label} ({size_kb:.1f} KB)")

    elapsed = time.perf_counter() - t0
    print(f"[DONE] Completed in {elapsed:.1f}s. Teams={bundle['meta_summary']['teamsCount']}, Champions={bundle['meta_summary']['championsCount']}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
