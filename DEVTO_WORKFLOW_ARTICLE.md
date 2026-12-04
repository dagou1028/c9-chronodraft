---
title: "How Contract-First AI Guardrails in PyCharm & Junie Turned 745 Messy GRID Esports Feeds into a 0.666-AUC Hard Fearless Draft Engine"
published: false
description: "A deep technical case study on pairing PyCharm 2026.1.1, JetBrains Air, and Junie with .junie/guidelines.md, Empirical Bayes shrinkage, 5! bipartite matching, and zero-leak Git gates for Cloud9 x JetBrains Hackathon 2026."
tags: jetbrains, pycharm, ai, machinelearning
---

# How Contract-First AI Guardrails in PyCharm & Junie Turned 745 Messy GRID Esports Feeds into a 0.666-AUC Hard Fearless Draft Engine

> **Project:** [C9 ChronoDraft](https://github.com/dagou1028/c9-chronodraft) · **Live Demo:** [dagou1028.github.io/c9-chronodraft](https://dagou1028.github.io/c9-chronodraft/)  
> **Event:** Cloud9 × JetBrains: Sky's The Limit Hackathon 2026 (Category 2 + *Best AI-Powered Workflow Story*)

When League of Legends adopted **Hard Fearless Draft** in Best-of-3 and Best-of-5 series, every champion played in Game 1 through Game 4 became permanently locked out for *both* teams for the rest of the series. By Game 3, coach spreadsheets collapse—not because coaches lack tier lists, but because tracking **individual player comfort-pool exhaustion**, **Flex-pick ambiguity**, and **first-14-minute macro trade-offs** across 20+ burned champions exceeds what manual tables can compute inside a 30-second draft clock.

To build **C9 ChronoDraft**, I had to process **745 compressed GRID `.jsonl.zst` esports series** across LCS, LCK, LEC, and LTA (`2025–2026`), train a calibrated win-probability model with zero future leakage, and ship a `<8ms` client-side 2-Ply Minimax War Room on GitHub Pages—all while obeying a strict license redline forbidding raw GRID files from ever entering Git.

Treating an AI coding assistant as a blind autocomplete box on raw esports telemetry fails fast. Here is the exact **contract-first PyCharm 2026.1.1 + JetBrains Air + Junie workflow**—and the **Before vs. After** quantitative evidence—that prevented silent data corruption at every layer.

---

## 1. Contract-First Guardrails: Why `.junie/guidelines.md` Came Before Code

Before writing a single line of ETL or React UI, I codified the non-negotiable data and domain invariants inside [`.junie/guidelines.md`](.junie/guidelines.md) and wired three one-click Run Configurations under `.idea/runConfigurations/`:

- `Build_LoL_Aggregates.xml` — 16-core streaming `.jsonl.zst` ETL + causal L2 model calibration
- `Pytest_Suite.xml` — synthetic GRID edge-case & compliance unit tests (`tests/test_etl_and_compliance.py`)
- `Verify_No_Data_Leak.xml` — pre-commit Git guardrail scanning tracked, staged, *and* untracked files (`scripts/verify_no_data_leak.py`)

By giving **Junie** and **JetBrains Air** explicit invariants up front—instead of asking for generic "parse JSON esports files"—every generated function respected GRID's stream semantics from the first draft:

```markdown
# Excerpt from .junie/guidelines.md
- Stream .zst files line-by-line via zstandard.open(..., "rt", encoding="utf-8"). Never decompress to disk.
- Check session_valid / final seriesState.valid before including match results (18 LoL series are marked invalid).
- Handle multi-session files (e.g., series 2885343) where sequenceNumber resets at grid-started-feed.
- Honor !-prefixed rollback events (e.g., series-!started-game, team-!picked-character).
- NEVER commit stl-hackathon-2026-grid-starter/, *.zst, *.jsonl, meta/*.csv, or *.duckdb.
```

> **[INSERT PYCHARM SCREENSHOT 1: PyCharm 2026.1.1 showing `.idea/runConfigurations/` executing `Pytest_Suite` (6/6 passed) alongside `Verify_No_Data_Leak` (`[PASS] Checked 37 candidate/tracked files. Zero GRID data leaks.`)]**

---

## 2. Four Real GRID Data Traps (Before vs. After)

### Trap 1: Unordered `team.players` Arrays & Trailing Whitespace
**Before (Naive Prototype):**  
Assuming `game.teams[0].players[0..4]` maps to `[TOP, JUNGLE, MID, BOT, SUPPORT]`. In real GRID feeds—such as LCS 2026 Playoffs series `3000374`—the Support player sits at index `0` and Top sits at index `3`, while player names occasionally contain trailing whitespace (e.g., `"Loki "`). Indexing by array position silently misassigns entire champion pools and corrupts lane matchup tables.

**After (3-Stage Telemetry Classifier in `etl/grid_parser.py`):**  
Working with Junie against inspected Cloud9 Kia feeds, `infer_team_roles()` classifies every player strictly from in-game telemetry (`neutralMinion` kills, `minion` kills, `visionScore`, and `0–9m` map coordinates from `player-completed-increaseLevel`), stabilized by cross-game player majority vote:

1. **Jungle**: Highest `neutralMinion` kills (`230+` vs `0–5` for laners).
2. **Support**: Lowest `minion` kills among the remaining four players, tie-broken by highest `visionScore`.
3. **Top / Mid / Bot**: Sorted by descending median `(y - x)` on Summoner's Rift (`TOP` in the upper-left corner has the largest `y - x`, `MID` clusters near the diagonal `0`, `BOT` sits at the lowest `y - x`).

Every edge case—including a shuffled `[SUPPORT, BOT, JUNGLE, MID, TOP]` array and `"Loki "` whitespace trimming—is locked down in `test_role_inference_handles_arbitrary_slot_order()`.

---

### Trap 2: Abandoned Game Rollbacks, Multi-Session Resets & Invalid Tails
**Before (Naive Prototype):**  
Reading every `series-ended-game` or `game-state-tick` blindly without session boundary tracking. Across the 745 LoL `.jsonl.zst` files, remakes emit `series-!started-game`, multi-session series (like `2885343`) reset `sequenceNumber` on a second `grid-started-feed`, and 18 series end with `valid: false`. Naive aggregation yields inflated or phantom match counts instead of the true corpus count.

**After (`parse_envelopes()` in `etl/grid_parser.py`):**  
`parse_envelopes()` splits every file into explicit `grid-started-feed` sessions, merges partial `seriesState` snapshots only against the latest `includesFullState: true` frame, discards rolled-back `!` targets, and enforces `session_valid`. Across all **745 `.jsonl.zst` series** streamed in parallel across 16 CPU cores (`~22–28s`, `0` errors), the parser converges to the exact **728 valid series / 1,697 validated games / 44 teams / 156 champions** verified in `meta_summary.json`—and `test_parse_envelopes_handles_rollback_multisession_and_invalid()` reproduces the rollback + invalid-tail pattern in `0.01s` without needing the 1.4 GB raw dataset on CI.

---

### Trap 3: Small-Sample `1-0` Win-Rate Illusions & Non-Causal Leakage
**Before (Naive Prototype):**  
Ranking picks by raw player win rate (`1-0 = 100% WR`) and fitting draft weights on full-dataset averages (which leaks future tournament outcomes into earlier games).

**After (Empirical Bayes Shrinkage + Chronological Out-of-Sample L2 Logistic Regression in `etl/analytics.py`):**  
First, `empirical_bayes_rate(wins, games, prior_mean, prior_strength)` shrinks small-sample champion and player records toward the Beta-Binomial prior (`k = 12.0` global, `k = 8.0` player comfort). Second, `calibrate_draft_win_model()` sorts all games chronologically by `(scheduled_start, series_id, game_number)`, accumulates team, side, 14-minute gold differential, champion EB, player mastery, synergy, and counter statistics **strictly before** extracting each game's feature vector, skips a 160-game burn-in window, trains an L2-regularized logistic regression in pure Python stdlib on the earliest **1,229 games**, and evaluates strictly out-of-sample on the final **308 future pro games**:

| Evaluation Metric | Naive Coin-Flip / Base-Rate Prior | Chronological OOS L2 Logistic Model (`308` Future Pro Games) | Delta |
| --- | --- | --- | --- |
| **Classification Accuracy** | ~52.0% (Blue-side prior) | **63.0%** | **+11.0 pp** |
| **ROC-AUC (Rank Discrimination)** | 0.500 | **0.666** | **+0.166** |
| **Brier Score (Calibration Error)** | 0.2485 | **0.2262** | **-9.0% error** |

The fitted weights (`earlyMacro: 0.0449`, `teamPrior: 0.0213`, `champStrength: 0.0116`, `mastery: 0.0111`, `sidePrior: 0.0098`, `counter: 0.0057`, `synergy: 0.0023`) ship inside `web/public/data/meta_summary.json` (~1 KB) and power the live War Room's **Calibrated Win Probability Meter** and per-card `+X.X% WP` shift pills.

> **[INSERT PYCHARM SCREENSHOT 2: Junie / JetBrains Air session in PyCharm reading `.junie/guidelines.md` while verifying `calibrate_draft_win_model` and `fearlessEngine.ts` unit tests]**

---

### Trap 4: Greedy Flex-Pick Trapping & 1-Ply Myopia
**Before (v1 Greedy Heuristic):**  
Assigning roles greedily in pick order. If Blue drafts `Aurora` (`MID/TOP` flex) on B1 and `Orianna` (`MID`-only) on B2, a greedy slot matcher locks `Aurora` into `MID` first and traps `Orianna` out of her only lane—while a 1-ply scorer fails to anticipate how Red's immediate counter-reply punishes an unshielded `Azir` blind pick.

**After (`solveOptimalRoles` + `recommendDraftOptions` in `web/src/engine/fearlessEngine.ts`):**  
- **Exact Maximum-Weight Bipartite Role Assignment (`solveOptimalRoles`):** Exhaustively evaluates up to `5! = 120` role permutations in `<0.05ms`, sliding `Aurora` cleanly to `TOP` when `Orianna` locks `MID`, while tracking `flexOptions` (lane disguise) across open roles.
- **True 2-Ply Adversarial Minimax Lookahead (`recommendDraftOptions`):** Simulates the opponent's optimal counter-reply `b*` across the top 14 candidates in `<8ms` client-side—attenuating counter-exposure by `45%` (`flexShield = 0.55`) when a pick remains multi-role disguised before step 12, applying a `28`-point penalty in Ban Phase 2 against banning roles the enemy has already filled, and pairing with **Continuous Convex Hard Fearless Series Regret** (`expectedFutureGames` × replacement mastery drop, decaying to `0` in deciding Map 3 / Map 5).
- **8/8 `Vitest` Proofs (`web/src/engine/fearlessEngine.test.ts`):** Every invariant—from `Aurora + Orianna` bipartite reassignment to Ban Phase 2 wasted-ban penalties and `Bo5 G1 > Bo3 G1 > Bo5 G5 = 0` series regret—runs in **17–19ms**.

---

## 3. Zero-Data-Leak CI Pipeline: Structural Trust

Instead of relying on manual pre-push discipline, **PyCharm Run Configurations** and **GitHub Actions** (`.github/workflows/deploy-pages.yml`) share the exact same enforcement chain:

```bash
python scripts/verify_no_data_leak.py   # [PASS] Checked 37 candidate/tracked files. Zero GRID data leaks.
python -m pytest -v                    # 6 passed in 0.12s
cd web && npm test && npm run build    # 8 passed in 17ms · vite build -> GitHub Pages
```

Even if a developer accidentally drops a `.zst`, `.jsonl`, `meta/*.csv`, `.sqlite`, `.parquet`, or `.duckdb` file into the working tree without staging it, `verify_no_data_leak.py` inspects `git ls-files`, `git diff --cached`, and `git ls-files --others --exclude-standard` and aborts the build before any commit or Pages deployment can succeed.

> **[INSERT PYCHARM SCREENSHOT 3: Side-by-side view of PyCharm terminal showing `verify_no_data_leak.py` + `pytest` + `Vitest` all green next to the live `C9 ChronoDraft` War Room in Stage Mode]**

---

## Try It Live

- **Interactive War Room (Zero Installs, Zero API Keys):** [https://dagou1028.github.io/c9-chronodraft/](https://dagou1028.github.io/c9-chronodraft/)
- **MIT Open-Source Repository:** [https://github.com/dagou1028/c9-chronodraft](https://github.com/dagou1028/c9-chronodraft)

*Built with PyCharm 2026.1.1, JetBrains Air, Junie, Python 3.13, React 19, TypeScript, Vite, pytest, and Vitest for the Cloud9 × JetBrains: Sky's The Limit Hackathon 2026.*
