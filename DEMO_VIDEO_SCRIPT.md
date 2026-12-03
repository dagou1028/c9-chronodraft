# C9 ChronoDraft — 3-Minute English YouTube Demo Script & Shot List

> **Target Runtime:** `2:50` (strictly under Devpost's `3:00` limit)  
> **Resolution:** `1440×900` or `1280×800` browser capture (`100%` zoom, crisp dark broadcast UI) + PyCharm 2026.1.1 screen segment  
> **Audio Tip:** Speak at ~145 WPM, calm broadcast-analyst cadence; keep background music subtle or muted.

---

## Shot-by-Shot Storyboard

### 0:00 – 0:28 | Hook & The Hard Fearless Problem (28s)
- **Visual:** Start on **C9 ChronoDraft** War Room (`http://localhost:5173/` or Live GitHub Pages URL) showing default preset `LCS 2026 Playoffs — Cloud9 Kia vs Team Liquid Alienware`. Slowly hover over the `G1–G5` Series Horizon ribbon.
- **On-Screen Callout:** `745 Pro Series · 1,697 Validated Games · Zero Spreadsheets`
- **Voiceover:**
  > "Hard Fearless Draft changed best-of-five League of Legends forever. Every game burns 10 champions permanently—so by Game 3, spreadsheets break and coaches draft blind into champion-pool cliffs.  
  > Meet **C9 ChronoDraft**: a deterministic Bo3 and Bo5 War Room built from **1,697 validated GRID pro games** across LCS, LCK, LEC, and LTA, tailored for **Cloud9 Kia's 2026 roster**."

---

### 0:28 – 1:05 | Sim G1–G2 Burn, Fearless Vault & Pool Cliff Alerts (37s)
- **Visual:**
  1. Click **`Sim G1–G2 Burn`** in the top command bar.
  2. Point cursor at the Series Horizon (`G1 BLUE W`, `G2 RED W`, `G3 LIVE`).
  3. Click **`Fearless Vault: 20 locked`** to reveal the 20 permanently burned champions, then close it.
  4. Switch Blue/Red matchup briefly (or stay on C9 vs TL / showcase a shallower pool like `Fuego` vs `Zeu5 Esports` or scroll down sidebars) to highlight **`WARNING (≤2)`** amber and **`CRITICAL (≤1)`** red Pool Cliff alerts.
- **Voiceover:**
  > "With one click on **Sim G1–G2 Burn**, we fast-forward to a live Game 3. Twenty comfort champions are now locked inside the **Fearless Vault**.  
  > Look at the left and right **Fearless Pool Cliff** monitors: instead of tracking raw global pick rates, ChronoDraft tracks *each individual pro player's* remaining comfort pool—flagging `WARNING` or `CRITICAL` cliffs the moment a team is one ban away from being pinched out of a role."

---

### 1:05 – 1:50 | 2-Ply Fearless Regret Engine & Stage Mode (45s)
- **Visual:**
  1. Switch back to `Cloud9 Kia vs Team Liquid Alienware`, click **`Sim G1–G2 Burn`**, and execute `BB1`–`RB1` using keyboard **`1`** or clicking top recommendation cards.
  2. Hover over card #1 (`score`, `EB WR`, `Pres`, `Pinch +`, `Regret -`, plain-English badges like `Denies Vulcan comfort` / `Fixes Frontline Gap`).
  3. Toggle **`30s Clock`** on briefly, then click **`Stage Mode`** ON so the entire 3-minute coach desk fits cleanly inside a single `1280×800` broadcast frame without scrollbars.
- **Voiceover:**
  > "Every ban and pick runs on our client-side **2-Ply Fearless Regret Engine** in under five milliseconds—no paid LLM calls required.  
  > We apply **Empirical Bayes shrinkage** so a random `1-0` pocket pick doesn't distort rankings, then combine player mastery, synergy, counter lift, **opponent pool pinch**, and **future-series flexibility regret**—penalizing picks that burn your own Game 4–5 depth too early.  
  > Walking onto stage for a 3-minute intermission? Toggle **Stage Mode**—the entire war room snaps into a zero-scroll coach desk with a live 30-second rehearsal clock."

---

### 1:50 – 2:25 | Draft → First-14m Macro Bridge & Coach Brief Export (35s)
- **Visual:**
  1. Toggle **Stage Mode** OFF (or stay in Stage Mode—both show the Bridge clearly; Standard Mode shows the full 4-KPI strip and dual Blue/Red 5-axis composition bars).
  2. Toggle **`Scout Team` / `Self Cloud9`** and **`Kills` / `Deaths`** on the **SVG Summoner's Rift Tactical Radar**.
  3. Click **`Copy Brief`** (show `"Copied!"`) and **`Export .md`** (show `.md` download) and briefly flash the generated Markdown brief.
- **Voiceover:**
  > "Draft doesn't end at lock-in. Our **Draft-to-First-14-Minute Macro Bridge** connects live team composition profiles directly to GRID early-game telemetry: 14-minute gold differential, First VoidGrub versus First Drake priority, and a pure-vector **12×12 Summoner's Rift Tactical Radar** mapping 0-to-10-minute kill and death zones.  
  > One click exports a ready-to-print **Markdown Coach Brief** for the players before loading screen."

---

### 2:25 – 2:50 | JetBrains PyCharm + Junie Workflow Story Easter Egg (25s)
- **Visual:** Cut to **PyCharm 2026.1.1** showing:
  - `.junie/guidelines.md` & `.idea/runConfigurations/`
  - Terminal/Run window with `Pytest ETL & Analytics Suite` (`5/5 passed` in `<0.1s`) + `Verify Zero GRID Data Leak` (`[PASS] ... Zero GRID data leaks`) + `28.0s` 16-core ETL summary.
  - End card with GitHub Repo URL + Live GitHub Pages Demo URL.
- **Voiceover:**
  > "Under the hood, we built C9 ChronoDraft using **PyCharm 2026.1.1**, **JetBrains Air**, and **Junie**. Encoding GRID's stream invariants—`!` rollbacks, multi-session resets, and telemetry role inference—into `.junie/guidelines.md` let us stream all 745 `.zst` pro series in **28 seconds**, lock every edge case in `pytest`, and enforce a strict zero-data-leak Git gate.  
  > Try the live interactive demo right in your browser—thanks for watching!"

---

## Pre-Recording Checklist
- [ ] Run `python scripts/verify_no_data_leak.py` -> `[PASS]`
- [ ] Run `python -m pytest -v` -> all green
- [ ] Run `cd web && npm test && npm run build` -> all green
- [ ] Capture the 3 PyCharm + Junie screenshots for [AI_WORKFLOW_STORY.md](AI_WORKFLOW_STORY.md) during the final segment!
