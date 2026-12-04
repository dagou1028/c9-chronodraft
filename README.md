# C9 ChronoDraft — Hard Fearless Draft & Early-14m Macro War Room

> **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026** — Category 2 (League of Legends: Macro Scouting & Draft Management System) + Bonus: Best AI-Powered Workflow Story.

**C9 ChronoDraft** replaces coach spreadsheets with a deterministic, explainable **Bo3/Bo5 Hard Fearless Series War Room** built directly from **1,697 validated professional League of Legends games (745 GRID series across LCS, LCK, LEC, LTA 2025–2026)**, featuring **Cloud9 Kia's 2026 LCS Split 1–3 rosters**.

---

## Core Capabilities

1. **Hard Fearless Series Horizon & Pool Cliff Alerts (G1 → G5)**
   - Tracks the official 20-step LCS/LCK Ban/Pick order and permanently burns all 10 played champions after each game.
   - Computes real-time **Pool Cliff Alerts** (`SAFE` / `WARNING ≤2` / `CRITICAL ≤1`) per role across both rosters so coaches spot champion-pool depletion before Game 3–5 arrives.
   - Includes a 1-click **Sim G1–G2 Burn** button for instant deep-series evaluation.

2. **True 2-Ply Adversarial Fearless Regret Engine + Calibrated Causal Elo Win Probability (<8ms Client-Side, Zero Paid APIs)**
   - **Exact Maximum-Weight Bipartite Role Assignment (`5! = 120` permutations, `<0.05ms`)** solves multi-role Flex picks globally so early flexes (`Aurora TOP/MID`, `Wukong JUNGLE/TOP`) retain lane disguise and never trap later single-role picks.
   - **Chronological Out-of-Sample Causal Elo + L2 Logistic Win-Probability Model** (trained strictly causally on 1,229 earlier GRID games with internal chronological L2 tuning and evaluated on **308 strictly future holdout pro games**, zero train–serve skew): **`66.2%` Accuracy** (vs `55.8%` Blue-side base rate, `+10.4 pp`), **`0.688` ROC-AUC**, **Brier Score `0.2198`** vs `0.2485` baseline (**`-11.5%`** Brier error reduction), and **5-bin ECE `0.0335`**.
   - **Strictly Causal Pro Coach Pick Alignment Backtest (`3,080` Future Pro Picks across the 308 Holdout Games)**: **`46.8%` Top-5 Recall** vs `35.0%` Meta-Only baseline (**`+11.8 pp` / `+33.7%` relative**), **`65.8%` Top-10 Recall**, **MRR `0.294`** (`+40.0%` vs `0.210`), and **`50.1%` Top-5 Recall on Game 3+ Deep Hard Fearless picks** (`900` picks, vs `36.9%` Meta baseline).
   - **True Ply-2 Minimax Lookahead + Snake Double-Pick & Score-Aware Markov Regret**: Simulates opponent optimal replies (`<8ms`), computes **Softmax + Role-VORP counterfactual `+X.X% WP`** across all threatening Ban cards, previews **Snake Double-Pick pairs (`R1+R2`, `B2+B3`, `B4+B5`)**, and scales Hard Fearless Series Regret dynamically with exact Bo5 match score (`1-1` `E[rem]=1.50g` vs `2-0` match point `0.75g`).
   - Every recommendation card shows `+X.X% WP` shift, `↳ 2-Ply Reply` (and `Snake Pair`), plain-English tactical badges, and an interactive `i` 7-factor numerical inspector.

| Strictly Causal OOS Ablation (`308` Future Pro Games) | Accuracy | ROC-AUC | Brier Score |
| --- | :---: | :---: | :---: |
| Blue-Side Base Rate | 55.8% | 0.500 | 0.2485 |
| Team WR + Side (v1 Prior) | 62.0% | 0.651 | 0.2308 |
| + Causal Elo & Decayed 14m Macro | 64.6% | 0.686 | 0.2203 |
| **+ Full Draft (EB + Mastery + Syn + Lane Counter)** | **66.2%** | **0.688** | **0.2198** |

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
    ├── .junie/guidelines.md           # Junie engineering & GRID data compliance rules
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
- **Junie Guidelines & Agent Contracts**: Guided via `.junie/guidelines.md` and `AGENTS.md` to enforce GRID parsing invariants (`series-!started-game` rollbacks, multi-session resets, `valid:false` filtering) and zero-data-leak compliance. See [AI_WORKFLOW_STORY.md](AI_WORKFLOW_STORY.md).

## License
MIT License — see [LICENSE](LICENSE). Match telemetry aggregates derived during the hackathon from GRID official esports feeds. Not endorsed by Riot Games.
