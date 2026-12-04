# HANDOFF — C9 ChronoDraft (Algorithm v3 Complete · Ready for Final Submission)

> **Updated:** 2026-12-04 (Latest verified commit on `main`: `0d98671` pushed to `https://github.com/dagou1028/c9-chronodraft`)

---

## 1. Key Paths & Links (Zero Ambiguity)
- **Public GitHub Repo:** `https://github.com/dagou1028/c9-chronodraft` (Branch: `main`, MIT License)
- **GitHub Pages Live Demo URL:** `https://dagou1028.github.io/c9-chronodraft/` *(verified at `1440×900` & `1280×800` with zero JS errors and zero-scroll `Stage Mode`)*
- **Local Project Repo:** `C:\Users\Lenovo\Desktop\match\cloud9-jetbrains\`
- **External GRID Starter Data (READ-ONLY, NEVER COMMIT/MOVE INTO REPO):** `C:\Users\Lenovo\Desktop\match\stl-hackathon-2026-grid-starter\` (`lol/` + `meta/` sparse checkout)
- **v3 Final Demo Video (Ready for YouTube `Public` Upload):** `C:\Users\Lenovo\Desktop\match\c9-chronodraft-demo.mp4` (`1440×900`, `30fps`, `2:31` / `151.87s`, `15.62 MB` — showcases Causal Elo + L2 OOS `66.2% ACC / 0.688 AUC / 50.1% G3+ Pro Top-5`, Softmax Ban `ΔWP`, `Snake Pair`, `i` 7-factor inspector, `Stage Mode`, and `17/17` CI outro; 6 QA frames verified)
- **16:9 Devpost Cover Banner (`1600×900`):** `C:\Users\Lenovo\Desktop\match\c9-chronodraft-devpost-banner.png`
- **Codex Desktop Handoff Pack:** `C:\Users\Lenovo\Desktop\jet brain\`
- **Publish-Ready Bonus Article (Dev.to / LinkedIn / X):** `C:\Users\Lenovo\Desktop\match\cloud9-jetbrains\DEVTO_WORKFLOW_ARTICLE.md` (with 3 `[INSERT PYCHARM SCREENSHOT]` markers)
- **Installed Local PyCharm:** `C:\Program Files\JetBrains\PyCharm 2026.1.1\bin\pycharm64.exe`

---

## 2. Official Hackathon Rules, Deadline & Prize Structure
- **Event:** Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 (Devpost)
- **Official Submission Deadline:** **January 12, 2027, 11:00 AM PST** (**January 13, 2027, 03:00 AM Beijing Time**) — ~39 days remaining.
- **Judging Period:** Jan 27 – Feb 3, 2027 · Winners Announced ~Feb 8, 2027.
- **Prize Pool ($25,000 Cash + GDC Trips):**
  - Category 2 (LoL Macro Scouting & Draft) Winner: **$6,000 + all-expenses-paid GDC trip** (Runner-Up: **$2,000**)
  - Bonus (*Best AI-Powered Workflow Story*): **$1,000 single winner** (solo entrant keeps all $1,000; official bonus accepts Dev.to / Medium / LinkedIn / X article + `AI_SHOWCASE.md` / `AI_WORKFLOW_STORY.md` + optional 60–90s workflow video demo showing PyCharm / JetBrains Air / Junie interaction & code review).

---

## 3. Everything Completed & Verified So Far
1. **16-Core GRID Streaming ETL & Zero-Data-Leak Gate:**
   - Streams all `745` LoL `.jsonl.zst` series in `29.5s` (`0` errors) → exact `728` valid series, `1,697` valid games (matching `meta/games.csv`: `1,741` LoL rows = `1,697` `session_valid=True` + `44` `session_valid=False` across `18` invalid-session series, with `1` multi-session overlap), `44` teams, `156` champions (`etl/grid_parser.py`, `etl/analytics.py`, `scripts/build_aggregates.py`).
   - Placeholder stage-account filter (`_is_placeholder_player`) prevents Riot tournament-realm test accounts (`LECTest1`) from evicting starters (`BrokenBlade` restored on G2 Esports).
   - `scripts/verify_no_data_leak.py` checks tracked, staged, AND untracked non-ignored files (`[PASS]`, zero GRID data leaks).
   - `python -m pytest -v`: **7/7 passed in 0.32s**.
2. **Algorithm v3 (Pushed in `0d98671`):**
   - **Chronological Causal Elo + L2 Logistic Win-Probability Model** (`1,229` train → `308` strictly future holdout games, zero train–serve skew):
     - **Accuracy `66.2%`** (vs `55.8%` Blue-side base rate), **ROC-AUC `0.688`**, **Brier `0.2198`** vs `0.2485` baseline (**`-11.5%`** error), **5-bin ECE `0.0335`**.
     - Monotonic 4-stage causal ablation: `55.8% → 62.0% → 64.6% → 66.2%` ACC.
   - **Strictly Causal Pro Coach Pick Alignment Backtest (`3,080` Future Pro Picks):**
     - **Top-5 Recall `46.8%`** vs `35.0%` Meta-Only baseline (`+11.8 pp` / `+33.7%` rel), **Top-10 `65.8%`**, **MRR `0.294`** (`+40.0%` rel), and **`50.1%` Top-5 Recall on Game 3+ Deep Hard Fearless picks** (`900` picks).
   - **Exact `5!` Bipartite Role Matching, True 2-Ply Minimax, Softmax + Role-VORP Ban `ΔWP`, Snake Double-Pick (`R1`/`B2`/`B4`) & Score-Aware Markov Bo5 Regret** (`1-1` `1.50g` vs `2-0` `0.75g`).
   - `cd web && npm test`: **10/10 Vitest tests passing in 23ms** (**`17/17`** total automated tests).
3. **War Room UI/UX & Submission Artifacts:**
   - Live **Calibrated Win Probability Meter** (`ELO + L2 · 308g OOS AUC 0.688 · 66.2% ACC · 50.1% G3+ TOP-5` + Causal Elo ratings + 6 drivers), clickable completed-game winner pills (`Score 1–1 · E[rem]=1.50g`), `+X.X% WP`, `↳ 2-Ply Reply`, `Snake Pair`, and clickable `i` 7-factor inspector.
   - Zero-scroll `Stage Mode` verified live at `1440×900` and `1280×800`, 16:9 Devpost cover banner (`1600×900`), and `2:31` v3 demo video.

---

## 4. Remaining Final Submission Actions (Being Executed via Desktop `jet brain` Pack)
1. Capture remaining PyCharm + Junie / live War Room screenshots, embed into `DEVTO_WORKFLOW_ARTICLE.md` & `AI_WORKFLOW_STORY.md`, verify `verify_no_data_leak.py` + `17/17` tests, and push to `origin/main`.
2. Publish `DEVTO_WORKFLOW_ARTICLE.md` on Dev.to and upload `c9-chronodraft-demo.mp4` to YouTube (`Public`).
3. Fill Devpost submission (Category 2 + Bonus) using `DEVPOST_SUBMISSION.md` & `c9-chronodraft-devpost-banner.png`, pause before final Submit for user sign-off, and verify all public links in an incognito window.
