# Devpost Submission Copy — C9 ChronoDraft (Ready to Paste)

> Copy-paste these sections directly into the Devpost submission form for **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026** (Category 2 + Bonus: Best AI-Powered Workflow Story).

---

## Tagline (≤ 60 chars)
`Deterministic Hard Fearless Bo5 War Room & 14m Macro Bridge`

## Links to Paste
- **Live Interactive Demo (GitHub Pages):** `https://dagou1028.github.io/c9-chronodraft/`
- **Public GitHub Repository (MIT):** `https://github.com/dagou1028/c9-chronodraft`
- **Demo Video (YouTube):** *(paste your uploaded link of `c9-chronodraft-demo.mp4`)*
- **Bonus Workflow Story:** `https://github.com/dagou1028/c9-chronodraft/blob/main/AI_WORKFLOW_STORY.md` *(plus publish-ready Dev.to case study: `https://github.com/dagou1028/c9-chronodraft/blob/main/DEVTO_WORKFLOW_ARTICLE.md`)*

---

## Inspiration
Hard Fearless Draft permanently locks out all 10 played champions after every game in a Bo3 or Bo5 series. By Game 3, traditional coach spreadsheets and static pick-rate tier lists break down: coaches lose track of *individual player* champion-pool depletion, miss Phase 2 pinch bans, and burn their own Game 4–5 flex depth too early. We built **C9 ChronoDraft** to give Cloud9 Kia's coaching staff a deterministic, zero-latency, fully explainable Hard Fearless War Room grounded in real 2025–2026 GRID esports telemetry.

## What It Does
1. **Hard Fearless Series Horizon & Per-Player Pool Cliff Monitor (G1–G5):** Tracks the official 20-step LCS/LCK draft order, burns all 10 played champions after each map into the **Fearless Vault**, and computes live `SAFE / WARNING (≤2) / CRITICAL (≤1)` comfort-pool cliff alerts for every role on both rosters. Includes a 1-click **Sim G1–G2 Burn** button for instant deep-series evaluation.
2. **True 2-Ply Adversarial Fearless Regret Engine (<8ms Client-Side, $0 API Cost):**
   - **Exact Bipartite Role Assignment (`5! = 120` permutations):** Solves Flex-pick role assignment globally so early multi-role picks (`Aurora`, `Wukong`) preserve lane disguise.
   - **Ply-2 Minimax Opponent Best-Response Lookahead:** Simulates the opponent's optimal counter-reply for shortlisted bans and picks, surfacing exact predicted enemy replies, counter-exposure risks, and Phase 2 ban best-response drops.
   - **Continuous Convex Hard Fearless Series Regret:** Penalizes burning a player's scarce comfort depth early based on expected remaining games in `Bo3` vs `Bo5` and marginal replacement mastery drop.
   - **Interactive 7-Factor Inspector (`i`):** Every card decomposes its score transparently (`Meta/Mastery`, `Synergy`, `Counter`, `Comp Balance`, `Pool Pinch`, `2-Ply Lookahead`, `Series Regret`).
3. **Chronologically Calibrated Live Draft Win Probability:** An L2-regularized Logistic Regression model trained strictly causally on 1,229 earlier GRID pro games and validated on **308 strictly future holdout games** (**`63.0%` Accuracy**, **`0.666` ROC-AUC**, **Brier `0.2262` vs `0.2485` baseline** — `-9.0%` Brier error reduction). Updates live on every pick with percentage-point driver attribution (`Team/Macro`, `Side`, `Draft EB`, `Mastery`, `Synergy`, `Counter`).
4. **Draft → First-14-Minute Macro Bridge & Zero-Scroll Stage Mode:** Links live 5-axis team composition profiles directly to GRID early-game telemetry (`14m Gold Diff`, `First VoidGrub %`, `First Drake %`, `First Blood %`) and a pure-vector **12×12 SVG Summoner's Rift Tactical Radar** (`0–10m` kill & death zones, zero copyrighted Riot art). Toggle **Stage Mode** for a zero-scroll 3-minute intermission coach desk with a 30s rehearsal clock and 1-click Markdown / print-ready Coach Brief export.

## How We Built It (with PyCharm 2026.1.1, JetBrains Air & Junie)
- **Streaming Python 3.13 ETL (`etl/grid_parser.py`, `etl/analytics.py`):** Streams all **745 `.jsonl.zst` LoL series** across 16 CPU cores in **~21–28 seconds** without ever decompressing raw feeds to disk, producing exact aggregates for **1,697 validated games** across **44 teams** and **156 champions**.
- **Contract-First Agent Guardrails (`.junie/guidelines.md` & `.idea/runConfigurations/`):** Encoded every GRID parsing invariant (`series-!started-game` rollbacks, multi-session feed resets like `2885343`, `valid: false` filtering, 3-stage telemetry role classification for unordered `team.players`, and zero raw data commit rules) directly into `.junie/guidelines.md` and PyCharm Run Configurations.
- **Zero-Data-Leak Compliance & CI:** `scripts/verify_no_data_leak.py` runs locally and inside `.github/workflows/deploy-pages.yml` alongside `6` `pytest` fixtures and `8` `Vitest` engine tests before deploying the static React 19 + TypeScript + Vite War Room to GitHub Pages.

## Challenges We Ran Into
1. **Unordered GRID Player Arrays & Stream Rollbacks:** GRID's `team.players` array does not follow `[TOP, JUNGLE, MID, BOT, SUPPORT]` order, and remakes emit `series-!started-game` events or restart `sequenceNumber` mid-file. We built a deterministic 3-stage telemetry role classifier (neutral minion count → low CS + vision score → median 0–9m `y - x` map coordinates + cross-game majority vote) verified against synthetic `pytest` edge cases.
2. **Small-Sample Pro Illusion & Greedy Flex Traps:** Raw `1-0` pocket picks distorted win rates, and greedy role assignment broke when a Flex pick preceded a single-role pick. Empirical Bayes Beta-Binomial shrinkage and exact `5!` maximum-weight bipartite matching eliminated both failure modes cleanly.

## Built With
`Python 3.13`, `PyCharm 2026.1.1`, `JetBrains Air`, `Junie`, `React 19`, `TypeScript`, `Vite`, `Vitest`, `pytest`, `zstandard`, `GitHub Actions`, `GitHub Pages`, `GRID Esports Data`
