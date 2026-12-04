# HANDOFF — C9 ChronoDraft (Phase A Complete · Ready for Final 15-Min User Submission)

> **Updated:** 2026-12-04 (Latest UI/CI commit on `main`: `e3d31c5` + docs/article update pushed to `https://github.com/dagou1028/c9-chronodraft`)

---

## 1. Key Paths & Links (Zero Ambiguity)
- **Public GitHub Repo:** `https://github.com/dagou1028/c9-chronodraft` (Branch: `main`, MIT License)
- **GitHub Pages Live Demo URL:** `https://dagou1028.github.io/c9-chronodraft/` *(verified at `1440×900` & `1280×800` with zero JS errors and zero-scroll `Stage Mode`)*
- **Local Project Repo:** `C:\Users\Lenovo\Desktop\match\cloud9-jetbrains\`
- **External GRID Starter Data (READ-ONLY, NEVER COMMIT/MOVE INTO REPO):** `C:\Users\Lenovo\Desktop\match\stl-hackathon-2026-grid-starter\` (`lol/` + `meta/` sparse checkout)
- **v2 Demo Video (Ready for YouTube Upload):** `C:\Users\Lenovo\Desktop\match\c9-chronodraft-demo.mp4` (`1440×900`, `30fps`, `2:22` / `142.80s`, `14.38 MB` — showcases OOS `AUC 0.666` Win Prob Bar, `+WP`, `2-Ply Reply`, `i` 7-factor inspector, `Stage Mode`, and `14/14` CI outro; 6 QA frames verified)
- **Publish-Ready Bonus Article (Dev.to / LinkedIn / X):** `C:\Users\Lenovo\Desktop\match\cloud9-jetbrains\DEVTO_WORKFLOW_ARTICLE.md` (with 3 `[INSERT PYCHARM SCREENSHOT]` markers)
- **Installed Local PyCharm:** `C:\Program Files\JetBrains\PyCharm 2026.1.1`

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
   - Streams all `745` LoL `.jsonl.zst` series in `~21–28s` (`0` errors) → exact `1,697` valid games, `44` teams, `156` champions (`etl/grid_parser.py`, `etl/analytics.py`, `scripts/build_aggregates.py`).
   - `scripts/verify_no_data_leak.py` checks tracked, staged, AND untracked non-ignored files (`[PASS] Checked 37 candidate/tracked files. Zero GRID data leaks.`).
   - `python -m pytest -v`: **6/6 passed in 0.35s** (synthetic GRID rollback, multi-session, role inference, EB shrinkage, zero-leak guardrail, ROC-AUC & causal calibration).
2. **Algorithm v2 (Pushed in `eaa79db`):**
   - **Chronological Out-of-Sample L2 Logistic Win-Probability Model** (`calibrate_draft_win_model` in `etl/analytics.py` -> `meta_summary.json`):
     - Strict causal split (`1,229` train games → **`308` strictly future holdout games**, zero leakage), 7 features (`teamPrior`, `sidePrior`, `earlyMacro` 14m GD, `champStrength`, `mastery`, `synergy`, `counter`).
     - Verified Holdout Metrics: **Accuracy `63.0%`**, **ROC-AUC `0.666`**, **Brier Score `0.2262`** vs baseline `0.2485` (**`-9.0%`** error reduction).
   - **Exact Maximum-Weight Bipartite Role Assignment (`solveOptimalRoles`, `5! = 120` perms, `<0.05ms`):** Fixes greedy Flex-pick trapping & computes live Flex Disguise ambiguity.
   - **True 2-Ply Adversarial Minimax Lookahead (`recommendDraftOptions`, `<8ms` client-side):** Simulates opponent's optimal counter-reply `b*` for top 14 candidates; penalizes unshielded counter-pick exposure (45% attenuation for disguised Flex picks), rewards Phase 2 bans collapsing enemy best-response EV, penalizes wasted already-filled enemy role bans in Ban Phase 2.
   - **Continuous Convex Hard Fearless Series Regret (`computeSeriesRegret`):** Smooth `expectedFutureGames(gameNumber, Bo3/Bo5)` × marginal replacement mastery drop × convex scarcity curve (`0` regret in deciding game G5/G3).
   - `cd web && npm test`: **8/8 Vitest tests passing in 19ms** (`web/src/engine/fearlessEngine.test.ts`).
3. **War Room UI/UX & Submission Artifacts:**
   - Live **Calibrated Win Probability Meter** (Blue vs Red bar + 6 decomposed `%` drivers + OOS `AUC 0.666 · 63.0% ACC` badge).
   - Recommendation cards show **`+X.X% WP`**, **`↳ 2-Ply Reply` preview**, tactical badges, and clickable **`i` 7-factor math inspector**.
   - Single-row `1280px` / `1440px` header, custom SVG `<select>` chevrons, sticky desktop sidebars, zero-scroll `Stage Mode` (`Stage Macro Footer`), layered `12×12` SVG Summoner's Rift Tactical Radar, dual Blue/Red 5-axis comp bars, `@media print` Coach Brief.
   - Ready-to-paste Devpost copy written in `DEVPOST_SUBMISSION.md`; workflow story updated in `AI_WORKFLOW_STORY.md`; demo storyboard in `DEMO_VIDEO_SCRIPT.md`.

---

## 4. Exact Next Tasks (Carry Out Without Blocking User First!)
### Phase A — Automated Tasks (Completed & Verified 2026-12-04)
1. **Live GitHub Pages Verified & Stage Mode `1280×800` Fixed (`e3d31c5`):** Inspected `https://dagou1028.github.io/c9-chronodraft/` at `1440×900` and `1280×800`, eliminated missing-favicon 404 (`console_errors: []`, `page_errors: []`), and tightened `.stage-mode-shell` spacing so even Pick Phase with 2–3 tactical tags fits `1280×800` with `scrollHeight === 800` (zero scrollbars).
2. **v2 Demo Video Recorded & QA-Verified (`C:\Users\Lenovo\Desktop\match\c9-chronodraft-demo.mp4`):** `2:22` (`142.80s`), `14.38 MB`, `1440×900 @ 30fps`, covering Calibrated Win Prob (`AUC 0.666`), `+X.X% WP`, `↳ 2-Ply Reply`, clicking `i` 7-factor inspector, `Stage Mode`, `12×12` Macro Radar, and `14/14` test suite outro.
3. **Dev.to / LinkedIn Technical Article Written (`DEVTO_WORKFLOW_ARTICLE.md`):** Real Before/After GRID data traps, `308`-game causal OOS backtest metrics, `5!` bipartite matching, and 3 `[INSERT PYCHARM SCREENSHOT]` markers, verified clean by `verify_no_data_leak.py`.

### Phase B — User's Final 15-Minute Checklist (When User Is Free, Anytime Before Jan 13, 2027)
1. Open `C:\Users\Lenovo\Desktop\match\cloud9-jetbrains\` in **PyCharm 2026.1.1** (+ optional **JetBrains Air**), run `Pytest_Suite` + `Verify_No_Data_Leak`, run 1 real **Junie** task reading `.junie/guidelines.md`, capture 3 real screenshots + a 60–90s workflow screen recording, paste into `AI_WORKFLOW_STORY.md` (and `AI_SHOWCASE.md`) + publish `DEVTO_WORKFLOW_ARTICLE.md` to Dev.to / LinkedIn.
2. Upload `C:\Users\Lenovo\Desktop\match\c9-chronodraft-demo.mp4` to YouTube (`Public` or `Unlisted`).
3. Submit on Devpost using `DEVPOST_SUBMISSION.md`.
