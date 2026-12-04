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
   - **Ply-2 Minimax Lookahead + Snake Double-Pick & Counterfactual Ban ΔWP:** Simulates the opponent's optimal reply, computes **Softmax + Role-VORP `+X.X% WP`** across every threatening Ban card, and previews **Snake Double-Pick combos** on `R1`, `B2`, and `B4`.
   - **Score-Aware Markov Hard Fearless Series Regret:** Uses exact recursive Markov expected remaining games conditioned on live Bo3/Bo5 match score (`1-1` `E[rem]=1.50g` vs `2-0` match point `0.75g` — clickable game winner pills in the Horizon Ribbon).
   - **Interactive 7-Factor Inspector (`i`):** Every card decomposes its score transparently (`Meta/Mastery`, `Synergy`, `Counter`, `Comp Balance`, `Pool Pinch`, `2-Ply Lookahead`, `Series Regret`).
3. **Dual Out-of-Sample Quantitative Validation (`308` Strictly Future Holdout Games & `3,080` Future Pro Picks):**
   - **Calibrated Win Probability (Causal Elo + L2 Logistic, Zero Train–Serve Skew):** **`66.2%` Accuracy** (vs `55.8%` Blue base rate, `+10.4 pp`), **`0.688` ROC-AUC**, **Brier `0.2198` vs `0.2485` baseline** (`-11.5%` error reduction), and **5-bin ECE `0.0335`** across a monotonic 4-stage strictly causal ablation (`55.8% → 62.0% → 64.6% → 66.2%`).
   - **Pro Coach Pick Alignment Backtest (`3,080` Future Pro Picks):** **`46.8%` Top-5 Recall** vs `35.0%` Meta-Only baseline (`+11.8 pp` / `+33.7%` relative), **`65.8%` Top-10 Recall**, **MRR `0.294`** (`+40.0%` relative), and **`50.1%` Top-5 Recall on Game 3+ Deep Hard Fearless picks** (`900` picks, vs `36.9%` Meta baseline).
4. **Draft → First-14-Minute Macro Bridge & Zero-Scroll Stage Mode:** Links live 5-axis team composition profiles directly to GRID early-game telemetry (`14m Gold Diff`, `First VoidGrub %`, `First Drake %`, `First Blood %`) and a pure-vector **12×12 SVG Summoner's Rift Tactical Radar** (`0–10m` kill & death zones, zero copyrighted Riot art). Toggle **Stage Mode** for a zero-scroll 3-minute intermission coach desk (`1280×800` & `1440×900` verified) with a 30s rehearsal clock and 1-click Markdown Coach Brief export.

## How We Built It (with PyCharm 2026.1.1, JetBrains Air & Junie)
- **Streaming Python 3.13 ETL (`etl/grid_parser.py`, `etl/analytics.py`):** Streams all **745 `.jsonl.zst` LoL series** across 16 CPU cores in **~29 seconds** without ever decompressing raw feeds to disk, producing exact aggregates for **1,697 validated games** across **44 teams** and **156 champions**.
- **Contract-First Agent Guardrails (`.junie/guidelines.md` & `.idea/runConfigurations/`):** Encoded every GRID parsing invariant (`series-!started-game` rollbacks, multi-session feed resets like `2885343`, `valid: false` filtering, Riot tournament-realm test account filtering like `LECTest1`, 3-stage telemetry role classification for unordered `team.players`, and zero raw data commit rules) directly into `.junie/guidelines.md` and PyCharm Run Configurations.
- **Zero-Data-Leak Compliance & CI:** `scripts/verify_no_data_leak.py` runs locally and inside `.github/workflows/deploy-pages.yml` alongside `7` `pytest` fixtures and `10` `Vitest` engine tests (`17/17` total) before deploying the static React 19 + TypeScript + Vite War Room to GitHub Pages.

## Challenges We Ran Into
1. **Unordered GRID Player Arrays, Stream Rollbacks & Stage Test Accounts:** GRID's `team.players` array does not follow `[TOP, JUNGLE, MID, BOT, SUPPORT]` order, remakes emit `series-!started-game` events or restart `sequenceNumber` mid-file, and emergency Riot tournament-realm accounts (`LECTest1`) temporarily replaced starters like G2's `BrokenBlade` in late-split feeds. We built a deterministic 3-stage telemetry role classifier plus placeholder-account starter filtering verified against synthetic `pytest` fixtures.
2. **Small-Sample Pro Illusion, Greedy Flex Traps & Train–Serve Skew:** Raw `1-0` pocket picks distorted win rates, greedy role assignment broke when a Flex pick preceded a single-role pick, and un-decayed team win rates missed split momentum. Empirical Bayes shrinkage, exact `5!` maximum-weight bipartite matching, and causal online Elo + exponentially decayed 14m macro aligned 1-to-1 between training and browser inference boosted OOS accuracy to **`66.2%` (`0.688` AUC)**.

## Built With
`Python 3.13`, `PyCharm 2026.1.1`, `JetBrains Air`, `Junie`, `React 19`, `TypeScript`, `Vite`, `Vitest`, `pytest`, `zstandard`, `GitHub Actions`, `GitHub Pages`, `GRID Esports Data`
