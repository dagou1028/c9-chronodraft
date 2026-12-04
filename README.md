# C9 ChronoDraft — Hard Fearless Draft & Early-14m Macro War Room

> **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026** — Category 2 (League of Legends: Macro Scouting & Draft Management System) + Bonus: Best AI-Powered Workflow Story.

**C9 ChronoDraft** replaces coach spreadsheets with a deterministic, explainable **Bo3/Bo5 Hard Fearless Series War Room** built directly from **1,697 validated professional League of Legends games (745 GRID series across LCS, LCK, LEC, LTA 2025–2026)**, featuring **Cloud9 Kia's 2026 LCS Split 1–3 rosters**.

---

## Core Capabilities

1. **Hard Fearless Series Horizon & Pool Cliff Alerts (G1 → G5)**
   - Tracks the official 20-step LCS/LCK Ban/Pick order and permanently burns all 10 played champions after each game.
   - Computes real-time **Pool Cliff Alerts** (`SAFE` / `WARNING ≤2` / `CRITICAL ≤1`) per role across both rosters so coaches spot champion-pool depletion before Game 3–5 arrives.
   - Includes a 1-click **Sim G1–G2 Burn** button for instant deep-series evaluation.

2. **True 2-Ply Adversarial Fearless Regret Engine + Calibrated Win Probability (<8ms Client-Side, Zero Paid APIs)**
   - **Exact Maximum-Weight Bipartite Role Assignment (`5! = 120` permutations, `<0.05ms`)** solves multi-role Flex picks globally so early flexes (`Aurora TOP/MID`, `Wukong JUNGLE/TOP`) retain lane disguise and never trap later single-role picks.
   - **Chronological Out-of-Sample Calibrated Win-Probability Model** (L2-regularized Logistic Regression trained strictly causally on 1,229 earlier GRID games and evaluated on **308 strictly future holdout pro games**: **`63.0%` Accuracy**, **`0.666` ROC-AUC**, **Brier Score `0.2262`** vs `0.2485` baseline — `-9.0%` Brier error reduction).
   - **True Ply-2 Opponent Best-Response Lookahead** simulates the enemy's optimal counter-reply for every shortlisted Ban/Pick (attenuating counter exposure for disguised Flex picks and rewarding Phase 2 bans that collapse enemy best-response EV), paired with **Continuous Convex Hard Fearless Series Regret** (`Bo3` vs `Bo5` horizon discounting).
   - Every recommendation card shows `+X.X% WP` shift, `↳ 2-Ply Reply` preview, plain-English tactical badges, and an interactive `i` 7-factor numerical inspector.

3. **Draft-to-First-14-Minute Macro Bridge**
   - Connects live draft composition profiles (`Carry`, `Frontline`, `Engage`, `Vision`, `Early Spike`) directly to each team's GRID early-game telemetry: **14m Gold Diff**, **First Blood %**, **First VoidGrub vs First Drake priority**, **Top/Mid/Bot turret plate bias**, and a **pure vector SVG Summoner's Rift Tactical Radar** (`12×12` binned 0–10m Kill & Death zones, zero copyrighted Riot art).
   - **1-Click Stage Mode** strips pre-match clutter down to a 3-minute intermission coach desk, plus **1-Click Markdown Coach Brief Export**.

---

## Architecture & Zero-Data-Leak Compliance

```text
match/
├── stl-hackathon-2026-grid-starter/   # External read-only GRID data (NEVER committed)
└── cloud9-jetbrains/                  # This open-source MIT repository
    ├── etl/
    │   ├── grid_parser.py             # Streaming .jsonl.zst parser (! rollbacks, multi-session, telemetry role inference)
    │   └── analytics.py               # Empirical Bayes priors, synergy/counter lift, 12x12 early macro heat bins
    ├── scripts/
    │   ├── build_aggregates.py        # 16-core CLI (~28s for all 745 LoL series)
    │   └── verify_no_data_leak.py     # Git guardrail ensuring zero raw GRID data ever enters commits
    ├── tests/                         # pytest unit test suite (runs standalone without raw data)
    ├── web/                           # Static React 19 + TypeScript + Vite + Vitest War Room
    ├── .idea/runConfigurations/       # Ready-to-run PyCharm 2026.1.1 configurations
    ├── .junie/guidelines.md           # Junie / JetBrains Air engineering & data compliance rules
    └── AI_WORKFLOW_STORY.md           # Bonus category write-up
```

> **GRID Data License Compliance:** No `.zst`, `.jsonl`, `meta/*.csv`, or reconstructible database files are committed to this repository. `web/public/data/` contains strictly non-reconstructible aggregate statistics generated from the official hackathon dataset. Run `python scripts/verify_no_data_leak.py` before any commit.

---

## Quick Start

### 1. Run the War Room Web App (Instant — Uses Precomputed Aggregates)
- **GitHub Pages Auto-Deploy:** Pushing to `main` or `master` triggers [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml), which verifies zero GRID data leaks, runs `pytest` + `Vitest`, builds `web/dist`, and publishes the static site automatically. (In GitHub repo **Settings → Pages**, set **Source** to **GitHub Actions**.)
- **Run Locally:**
```bash
cd web
npm install
npm run dev
```
Open the local Vite URL (default `http://localhost:5173`).

### 2. Re-run the Full 745-Series GRID ETL Locally (Optional)
Clone the official hackathon starter dataset **next to** this repo (never inside it):
```bash
git clone --filter=blob:none --sparse https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../stl-hackathon-2026-grid-starter
cd ../stl-hackathon-2026-grid-starter && git sparse-checkout set lol meta
```
Then run from `cloud9-jetbrains/`:
```bash
pip install zstandard pytest
python scripts/build_aggregates.py --output web/public/data
```

### 3. Run All Automated Tests & Compliance Checks
```bash
python -m pytest -v
python scripts/verify_no_data_leak.py
cd web && npm test && npm run build
```

---

## Built With JetBrains
- **PyCharm 2026.1.1**: Multi-core Python 3.13 GRID streaming ETL, `.idea/runConfigurations/`, and `pytest` verification.
- **JetBrains Air & Junie**: Guided via `.junie/guidelines.md` and `AGENTS.md` to enforce GRID parsing invariants (`series-!started-game` rollbacks, multi-session resets, `valid:false` filtering) and zero-data-leak compliance. See [AI_WORKFLOW_STORY.md](AI_WORKFLOW_STORY.md).

## License
MIT License — see [LICENSE](LICENSE). Match telemetry aggregates derived during the hackathon from GRID official esports feeds. Not endorsed by Riot Games.
