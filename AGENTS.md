# AGENTS.md — C9 ChronoDraft

Project-level instructions for coding agents operating in **PyCharm 2026.1.1**, **Junie**, or local IDE sessions.

## Architecture
- `etl/` — Python 3.13 multi-core streaming ETL over GRID LoL `.jsonl.zst` feeds (`STL_DATA_DIR`).
- `scripts/` — CLI entrypoints (`build_aggregates.py`, `verify_no_data_leak.py`).
- `tests/` — `pytest` test suite covering GRID parser invariants & Empirical Bayes analytics.
- `web/` — Static React + TypeScript + Vite Fearless Draft & Early-14m Macro War Room (`Vitest` unit tests).

## Hard Rules
1. Follow `.junie/guidelines.md` for all GRID licensing and parsing invariants.
2. Never commit raw match files, `meta/*.csv`, or derived reconstructible databases.
3. Keep all algorithms explainable, deterministic, and runnable on CPU without external paid APIs.
