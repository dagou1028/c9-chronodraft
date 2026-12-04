# Best AI-Powered Workflow Story — Building C9 ChronoDraft with PyCharm 2026.1.1 & Junie Guidelines

> **Submission Artifact for the $1,000 Bonus Prize: Best AI-Powered Workflow Story**  
> **Main Project:** C9 ChronoDraft (Category 2 — LoL Macro Scouting & Hard Fearless Draft Management System)

## 1. The Real Engineering Bottleneck
Building a coach-grade Hard Fearless Draft platform on **745 compressed GRID `.jsonl.zst` LoL series (`1,741` game rows in `meta/games.csv`: `1,697` `session_valid=True` + `44` `session_valid=False`)** as a solo developer poses four traps that silently corrupt naive hackathon prototypes:
1. **Unordered Player Slots**: GRID's `team.players` array is *not* ordered `[TOP, JUNGLE, MID, BOT, SUPPORT]` (e.g., in LCS 2026 Playoffs `3000374`, Support sat in slot 0 and Top in slot 3).
2. **Event Stream Rollbacks & Multi-Session Feeds**: Abandoned remakes emit `series-!started-game`; series `2885343` restarts `sequenceNumber` at a second `grid-started-feed`; `18` LoL series contain `session_valid=False` sessions (yielding `728` series with valid sessions and `1` multi-session overlap).
3. **Small-Sample Pro Illusion**: A pro player going `1-0` on a pocket pick shows a raw `100%` win rate unless shrunk via Empirical Bayes priors.
4. **Strict License Redline**: Accidentally staging a single `.zst`, `meta/*.csv`, or `.duckdb` file into Git constitutes prohibited data redistribution.

## 2. How JetBrains Tooling + Contract-First AI Agents Solved It
Rather than treating AI as a blind autocomplete box, we paired **PyCharm 2026.1.1** with explicit repo-level agent contracts (`.junie/guidelines.md` & `AGENTS.md`) modeled directly after Cloud9's own `stl-hackathon-2026-grid-starter/AGENTS.md`, combining AI coding agents for rapid implementation with PyCharm Run Configurations and automated `pytest`/`Vitest` verification loops (keeping the repository natively Junie-ready):

- **Step 1 — Contract-First Agent Guardrails (`.junie/guidelines.md`)**: Before writing parser logic, we encoded every GRID invariant (streaming `zstandard.open`, `!` rollbacks, `valid: false` rejection, zero raw file commits) into `.junie/guidelines.md` and wired `scripts/verify_no_data_leak.py` + `Pytest_Suite` into `.idea/runConfigurations/` for 1-click PyCharm execution.
- **Step 2 — Telemetry-Driven Role Classification (Zero Hardcoding)**: After inspecting real Cloud9 Kia feeds, we derived a deterministic 3-stage role classifier locked into unit tests:
  1. Highest `neutralMinion` → `JUNGLE` (230+ vs 0–5 for laners)
  2. Lowest `minion` + highest `visionScore` → `SUPPORT`
  3. Median early-game `(y - x)` coordinate on Summoner's Rift (`player-completed-increaseLevel`, 0–9m) → `TOP` / `MID` / `BOT`, stabilized via cross-game player majority vote.
- **Step 3 — Parallel Verification Loop & Dual Out-of-Sample Calibration (PyCharm `pytest` + `Vitest`)**:
  - Every GRID edge case (abandoned map rollback, 2-session invalid tail, trailing whitespace like `"Loki "`, Riot stage test accounts like G2's `"LECTest1"`) and our pure-Python Causal Elo + L2 logistic calibration (`calibrate_draft_win_model`) were locked into synthetic `pytest` fixtures (`tests/test_etl_and_compliance.py`) executing **7/7 green in 0.36s** without touching the 1.4 GB raw repo.
  - All 745 `.zst` feeds streamed across 16 CPU workers in **~29.5 seconds** with **0 errors**, matching the exact `1,697` valid games count and delivering **dual strictly causal out-of-sample validation** on **308 future pro games**:
    - **Win Probability**: **`66.2%` Accuracy** (vs `55.8%` base rate), **`0.688` ROC-AUC**, **Brier `0.2198`** vs `0.2485` baseline (**`-11.5%`** error reduction), **ECE `0.0335`**, with a monotonic 4-stage ablation (`55.8% → 62.0% → 64.6% → 66.2%`).
    - **Pro Coach Pick Alignment (`3,080` Future Pro Picks)**: **`46.8%` Top-5 Recall** vs `35.0%` Meta-Only baseline (**`+11.8 pp`**), **MRR `0.294`** (`+40.0%`), and **`50.1%` Top-5 Recall on Game 3+ Hard Fearless picks** (`900` picks).
  - In parallel, the 20-step Draft Engine, Exact `5!` Bipartite Flex Matcher, True 2-Ply Adversarial Lookahead, Softmax Counterfactual Ban `ΔWP`, Snake Double-Pick Combo Lookahead, and Score-Aware Markov Series Regret (`1-1` `1.50g` vs `2-0` `0.75g`) were verified via **10/10 passing `Vitest` unit tests** (`web/src/engine/fearlessEngine.test.ts` — **`17/17` total tests**).

## 3. Verified PyCharm 2026.1.1 Workflow Evidence
1. **PyCharm Run Configuration — `Pytest ETL & Analytics Suite` (`7/7` green):**
   ![PyCharm Pytest ETL and Analytics Suite with seven passing tests](docs/screenshots/01_pycharm_run_configs_green.png)
2. **PyCharm Run Configuration — `Verify Zero GRID Data Leak` (`[PASS]`):**
   ![PyCharm Verify Zero GRID Data Leak run configuration with a passing result](docs/screenshots/01_pycharm_grid_leak_gate.png)
3. **End-to-End Verification Log (`17/17` tests + zero leaks) in PyCharm Side-by-Side with Live `Stage Mode` War Room:**
   ![Side-by-side screenshots of the passing verification log open in PyCharm and the live ChronoDraft War Room in Chrome with Stage Mode on](docs/screenshots/03_pycharm_and_live_warroom.png)
4. **Full Technical Case Study:** See [DEVTO_WORKFLOW_ARTICLE.md](DEVTO_WORKFLOW_ARTICLE.md) for the complete Before/After GRID engineering breakdown, 4-stage causal ablation table, and 3,080-pick Pro Alignment backtest.
