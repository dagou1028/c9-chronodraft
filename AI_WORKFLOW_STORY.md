# Best AI-Powered Workflow Story — Building C9 ChronoDraft with PyCharm 2026.1.1, JetBrains Air & Junie

> **Submission Artifact for the $1,000 Bonus Prize: Best AI-Powered Workflow Story**  
> **Main Project:** C9 ChronoDraft (Category 2 — LoL Macro Scouting & Hard Fearless Draft Management System)

## 1. The Real Engineering Bottleneck
Building a coach-grade Hard Fearless Draft platform on **745 compressed GRID `.jsonl.zst` series (1,741 games)** as a solo developer poses four traps that silently corrupt naive hackathon prototypes:
1. **Unordered Player Slots**: GRID's `team.players` array is *not* ordered `[TOP, JUNGLE, MID, BOT, SUPPORT]` (e.g., in LCS 2026 Playoffs `3000374`, Support sat in slot 0 and Top in slot 3).
2. **Event Stream Rollbacks & Multi-Session Feeds**: Abandoned remakes emit `series-!started-game`; series `2885343` restarts `sequenceNumber` at a second `grid-started-feed`; 18 LoL series end with `valid: false`.
3. **Small-Sample Pro Illusion**: A pro player going `1-0` on a pocket pick shows a raw `100%` win rate unless shrunk via Empirical Bayes priors.
4. **Strict License Redline**: Accidentally staging a single `.zst`, `meta/*.csv`, or `.duckdb` file into Git constitutes prohibited data redistribution.

## 2. How JetBrains Tooling + AI Agents Solved It
Rather than treating AI as a blind autocomplete box, we paired **PyCharm 2026.1.1** with explicit agent contracts (`.junie/guidelines.md` & `AGENTS.md`) modeled directly after Cloud9's own `stl-hackathon-2026-grid-starter/AGENTS.md`:

- **Step 1 — Contract-First Agent Guardrails (`.junie/guidelines.md`)**: Before generating parser logic, we encoded every GRID invariant (streaming `zstandard.open`, `!` rollbacks, `valid: false` rejection, zero raw file commits) into `.junie/guidelines.md` and added `scripts/verify_no_data_leak.py` as a PyCharm Run Configuration.
- **Step 2 — Telemetry-Driven Role Classification (Zero Hardcoding)**: After inspecting real Cloud9 Kia feeds in PyCharm, we collaborated with the agent to derive a deterministic 3-stage role classifier:
  1. Highest `neutralMinion` → `JUNGLE` (230+ vs 0–5 for laners)
  2. Lowest `minion` + highest `visionScore` → `SUPPORT`
  3. Median early-game `(y - x)` coordinate on Summoner's Rift (`player-completed-increaseLevel`, 0–9m) → `TOP` / `MID` / `BOT`, stabilized via cross-game player majority vote.
- **Step 3 — Parallel Verification Loop & Chronological Out-of-Sample Calibration (PyCharm `pytest` + `Vitest`)**:
  - Every GRID edge case (abandoned map rollback, 2-session invalid tail, trailing whitespace in player names like `"Loki "`) and our pure-Python L2 logistic calibration (`calibrate_draft_win_model`) were locked into synthetic `pytest` fixtures (`tests/test_etl_and_compliance.py`) executing **6/6 green in 0.35s** without touching the 1.4 GB raw repo.
  - All 745 `.zst` feeds streamed across 16 CPU workers in **~22–28 seconds** with **0 errors**, matching the exact `1,697` valid games count from `meta/games.csv` and yielding a strictly causal chronological out-of-sample backtest on **308 future pro games**: **`63.0%` Accuracy**, **`0.666` ROC-AUC**, and **Brier `0.2262`** vs `0.2485` baseline (`-9.0%` Brier error reduction).
  - In parallel, the 20-step LCS/LCK Draft Engine, Exact Bipartite Flex Role Matcher (`5!`), True 2-Ply Adversarial Lookahead, Continuous Convex Series Regret, and Calibrated Win-Probability Estimator were verified via **8/8 passing `Vitest` unit tests** (`web/src/engine/fearlessEngine.test.ts`).

## 3. Workflow Evidence Checklist (Capture in PyCharm Before Final Submission)
- [ ] **Screenshot 1**: PyCharm 2026.1.1 showing `.idea/runConfigurations/` executing `Pytest ETL & Analytics Suite` (6/6 green) alongside `Verify Zero GRID Data Leak` (`[PASS]`).
- [ ] **Screenshot 2**: Junie / JetBrains Air session in PyCharm reading `.junie/guidelines.md` and refactoring or adding an edge-case test (e.g., Hard Fearless Bo3 vs Bo5 regret sensitivity or a new early-macro metric).
- [ ] **Screenshot 3**: Live `C9 ChronoDraft` War Room side-by-side with PyCharm terminal showing `28.0s` 16-core ETL completion -> instant browser War Room update.
- [ ] **Optional Cross-Post**: Publish this story with the 3 screenshots on **Dev.to** or **LinkedIn** and link it directly in the Devpost Bonus Category field!
