# Junie Project Guidelines — C9 ChronoDraft

This repository is developed and verified in **PyCharm 2026.1.1** (with **Junie** guidelines and Run Configurations) for the **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026** (Category 2: League of Legends Macro Scouting & Draft Management System).

## Mandatory Data Compliance Rules
1. **NEVER commit proprietary GRID data**: never stage or commit `stl-hackathon-2026-grid-starter/`, `*.zst`, `*.jsonl`, `meta/*.csv`, `*.sqlite`, `*.parquet`, or `*.duckdb`.
2. External read-only data path must default to `STL_DATA_DIR` (fallback: `../stl-hackathon-2026-grid-starter`).
3. Only **aggregate statistics** (team/player/champion priors, synergy/counter matrices, 0-15m early macro heat-grid bins) and tiny judge-demo summaries may live under `web/public/data/`.
4. Run `python scripts/verify_no_data_leak.py` before every commit.

## GRID Feed Parsing Invariants
- Stream `.zst` files line-by-line via `zstandard.open(..., "rt", encoding="utf-8")`. Never decompress the corpus to disk.
- Check `session_valid` / final `seriesState.valid` before including match results in analytics (18 LoL series are marked invalid).
- Handle multi-session files (e.g., series `2885343`) where `sequenceNumber` resets at `grid-started-feed`.
- Honor `!`-prefixed rollback events (e.g., `series-!started-game`, `team-!picked-character`, `team-!banned-character`).
- Merge partial `seriesState` snapshots into the latest `includesFullState: true` snapshot; never treat omitted fields as deletions.
- Join all entities on string `(title, id)`, never display names.

## Quality Bar
- Python ETL: type hints, dataclasses, deterministic outputs, `pytest` coverage for rollback events, multi-session feeds, invalid series filtering, and Empirical Bayes shrinkage.
- Frontend: React + TypeScript + Vite (`web/`), zero paid APIs, zero copyrighted Riot/Cloud9 artwork, `Vitest` coverage for 20-step LCS/LCK draft order, Hard Fearless lockout across Games 1-5, Pool Cliff detection, and 2-Ply Fearless Regret scoring.
