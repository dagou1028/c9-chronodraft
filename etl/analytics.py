"""Empirical Bayes Fearless Draft & Early-14m Macro aggregation engine.

Produces compact, legally compliant aggregate JSON structures (zero raw match logs
or reconstructible event dumps) suitable for client-side <10ms draft recommendations.
"""
from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from datetime import datetime
from typing import Any

from etl.grid_parser import HEAT_GRID_SIZE, ROLES, ParsedGame

_PLACEHOLDER_PLAYER_RE = re.compile(r"(?:^|\b)(?:lec|lcs|lck|lta|riot)?test\d*$|^(?:sub|player)\d+$", re.IGNORECASE)


def _is_placeholder_player(player_name: str) -> bool:
    """Detect Riot tournament-realm placeholder accounts (e.g. G2's 'LECTest1') so they never evict starters."""
    cleaned = (player_name or "").strip()
    if not cleaned:
        return True
    return bool(_PLACEHOLDER_PLAYER_RE.search(cleaned))


def _parse_iso_day(ts: str) -> float:
    """Convert ISO timestamp prefix into monotonic day count for causal off-season Elo decay."""
    if not ts or len(ts) < 10:
        return 0.0
    try:
        dt = datetime.strptime(ts[:10], "%Y-%m-%d")
        return dt.toordinal()
    except ValueError:
        return 0.0


def empirical_bayes_rate(wins: float, games: float, prior_mean: float = 0.5, prior_strength: float = 12.0) -> float:
    """Beta-Binomial shrinkage estimator preventing small-sample 1-0 (100%) distortion."""
    if games <= 0:
        return prior_mean
    return (wins + prior_strength * prior_mean) / (games + prior_strength)


def _sigmoid(z: float) -> float:
    if z >= 35.0:
        return 1.0
    if z <= -35.0:
        return 0.0
    return 1.0 / (1.0 + math.exp(-z))


def _roc_auc(y_true: list[float], y_score: list[float]) -> float:
    """Exact rank-based ROC-AUC in pure Python stdlib (handles ties)."""
    paired = sorted(zip(y_score, y_true), key=lambda x: x[0])
    n_pos = sum(1 for _, y in paired if y >= 0.5)
    n_neg = len(paired) - n_pos
    if n_pos == 0 or n_neg == 0:
        return 0.5
    rank_sum = 0.0
    i = 0
    n = len(paired)
    while i < n:
        j = i + 1
        while j < n and abs(paired[j][0] - paired[i][0]) < 1e-12:
            j += 1
        avg_rank = 0.5 * (i + 1 + j)
        for k in range(i, j):
            if paired[k][1] >= 0.5:
                rank_sum += avg_rank
        i = j
    return (rank_sum - n_pos * (n_pos + 1) / 2.0) / (n_pos * n_neg)


def _ece(y_true: list[float], y_score: list[float], n_bins: int = 5) -> float:
    """5-bin Expected Calibration Error (ECE) in pure Python stdlib."""
    if not y_true:
        return 0.0
    n = len(y_true)
    ece = 0.0
    for b in range(n_bins):
        lo = b / n_bins
        hi = (b + 1) / n_bins
        idx = [i for i, p in enumerate(y_score) if (lo <= p < hi) or (b == n_bins - 1 and p == hi)]
        if not idx:
            continue
        avg_p = sum(y_score[i] for i in idx) / len(idx)
        avg_y = sum(y_true[i] for i in idx) / len(idx)
        ece += (len(idx) / n) * abs(avg_p - avg_y)
    return ece


def _fit_l2_logistic(
    x_tr: list[list[float]],
    y_tr: list[float],
    col_indices: list[int],
    l2: float = 0.12,
    steps: int = 450,
    lr: float = 0.08,
) -> tuple[float, list[float]]:
    """Fit L2-regularized monotonic logistic regression on selected feature columns."""
    n_tr = len(x_tr)
    k = len(col_indices)
    means = [sum(r[c] for r in x_tr) / n_tr for c in col_indices]
    stds = [
        max(1e-6, math.sqrt(sum((r[c] - means[j]) ** 2 for r in x_tr) / n_tr))
        for j, c in enumerate(col_indices)
    ]
    z_tr = [[(r[c] - means[j]) / stds[j] for j, c in enumerate(col_indices)] for r in x_tr]

    b0 = 0.0
    w = [0.08] * k
    for _ in range(steps):
        gb = 0.0
        gw = [0.0] * k
        for z, y in zip(z_tr, y_tr):
            pred = _sigmoid(b0 + sum(w[j] * z[j] for j in range(k)))
            err = pred - y
            gb += err
            for j in range(k):
                gw[j] += err * z[j]
        b0 -= lr * (gb / n_tr)
        for j in range(k):
            w[j] = max(0.005, w[j] - lr * (gw[j] / n_tr + l2 * w[j]))

    raw_w = [w[j] / stds[j] for j in range(k)]
    raw_b0 = b0 - sum(raw_w[j] * means[j] for j in range(k))
    return raw_b0, raw_w


def _eval_logistic(
    x_te: list[list[float]],
    y_te: list[float],
    col_indices: list[int],
    raw_b0: float,
    raw_w: list[float],
) -> tuple[float, float, float, float]:
    """Return (accuracy, auc, brier, ece) on holdout split."""
    preds = [
        _sigmoid(raw_b0 + sum(raw_w[j] * r[c] for j, c in enumerate(col_indices)))
        for r in x_te
    ]
    acc = sum(1 for p, y in zip(preds, y_te) if (p >= 0.5) == (y >= 0.5)) / len(y_te)
    brier = sum((p - y) ** 2 for p, y in zip(preds, y_te)) / len(y_te)
    auc = _roc_auc(y_te, preds)
    ece = _ece(y_te, preds)
    return acc, auc, brier, ece


def calibrate_draft_win_model(
    games: list[ParsedGame],
    resolved_roles_by_game: dict[str, dict[str, str]] | None = None,
) -> tuple[dict[str, Any], dict[str, float], dict[str, float]]:
    """Chronological, strictly causal Elo + L2 Logistic Regression & Pro-Pick Alignment backtest.

    Computes ALL features strictly BEFORE observing each match (zero future leakage),
    tunes L2 penalty via an internal chronological split of the training set only,
    evaluates out-of-sample on the final 20% future games, and also evaluates
    causal Pro Coach Pick Alignment (Top-5 / Top-10 Recall & MRR) on the same holdout.
    Returns (draft_model_summary, final_team_elo_map, final_team_ewma_gd14_map).
    """
    default_weights = {
        "intercept": 0.04,
        "eloDiff": 0.35,
        "teamPrior": 0.015,
        "sidePrior": 0.010,
        "earlyMacro": 0.040,
        "champStrength": 0.012,
        "mastery": 0.012,
        "synergy": 0.005,
        "counter": 0.008,
    }
    if len(games) < 40:
        fallback = {
            "method": "Chronological Causal Elo + L2 Logistic Calibration (Prior Fallback)",
            "trainGames": 0,
            "holdoutGames": 0,
            "holdoutAccuracyPct": 50.0,
            "holdoutAuc": 0.5,
            "holdoutBrier": 0.25,
            "baselineBrier": 0.25,
            "holdoutEce": 0.0,
            "weights": default_weights,
            "ablation": [],
            "proAlignment": {
                "evaluatedPicks": 0,
                "metaTop5RecallPct": 0.0,
                "engineTop5RecallPct": 0.0,
                "metaTop10RecallPct": 0.0,
                "engineTop10RecallPct": 0.0,
                "metaMrr": 0.0,
                "engineMrr": 0.0,
                "g3PlusPicks": 0,
                "g3PlusMetaTop5Pct": 0.0,
                "g3PlusEngineTop5Pct": 0.0,
            },
        }
        return fallback, {}, {}

    ordered = sorted(games, key=lambda g: (g.scheduled_start, g.series_id, g.game_number))

    # Causal online state (updated strictly AFTER extracting features & evaluating each game)
    team_elo: defaultdict[str, float] = defaultdict(lambda: 1500.0)
    team_last_day: dict[str, float] = {}
    t_games: Counter[str] = Counter()
    t_wins: Counter[str] = Counter()
    t_blue_g: Counter[str] = Counter()
    t_blue_w: Counter[str] = Counter()
    t_red_g: Counter[str] = Counter()
    t_red_w: Counter[str] = Counter()
    t_gd14_ewma_num: defaultdict[str, float] = defaultdict(float)
    t_gd14_ewma_den: defaultdict[str, float] = defaultdict(float)
    c_games: Counter[str] = Counter()
    c_wins: Counter[str] = Counter()
    c_bans: Counter[str] = Counter()
    c_role_games: dict[str, Counter[str]] = defaultdict(Counter)
    pc_games: Counter[tuple[str, str]] = Counter()
    pc_wins: Counter[tuple[str, str]] = Counter()
    syn_g: Counter[tuple[str, str]] = Counter()
    syn_w: Counter[tuple[str, str]] = Counter()
    cnt_g: Counter[tuple[str, str]] = Counter()
    cnt_w: Counter[tuple[str, str]] = Counter()
    lane_cnt_g: Counter[tuple[str, str]] = Counter()
    lane_cnt_w: Counter[tuple[str, str]] = Counter()
    series_burned: dict[str, set[str]] = defaultdict(set)

    # Pre-determine exact holdout start index (matching the 80/20 split after burn-in)
    valid_game_indices = [
        idx for idx, g in enumerate(ordered)
        if sum(1 for p in g.players if p.side == "blue") == 5
        and sum(1 for p in g.players if p.side == "red") == 5
    ]
    n_valid = len(valid_game_indices)
    burn_in = min(160, n_valid // 5)
    holdout_valid_start = burn_in + int((n_valid - burn_in) * 0.8)
    holdout_start_order_idx = valid_game_indices[holdout_valid_start] if holdout_valid_start < n_valid else len(ordered)

    # Feature columns: [0:eloDiff, 1:teamPrior, 2:sidePrior, 3:earlyMacro, 4:champStrength, 5:mastery, 6:synergy, 7:counter]
    rows_x: list[list[float]] = []
    rows_y: list[float] = []

    # Pro Coach Alignment accumulators on strictly future holdout games
    align_total = 0
    align_meta_top5 = 0
    align_eng_top5 = 0
    align_meta_top10 = 0
    align_eng_top10 = 0
    align_meta_rr = 0.0
    align_eng_rr = 0.0
    g3p_total = 0
    g3p_meta_top5 = 0
    g3p_eng_top5 = 0
    total_causal_games = 0

    for order_idx, g in enumerate(ordered):
        g_day = _parse_iso_day(g.scheduled_start)
        # Apply causal off-season mean reversion to Elo if >45 days between matches
        for tid in (g.blue_team_id, g.red_team_id):
            prev_day = team_last_day.get(tid)
            if prev_day is not None and g_day - prev_day > 45.0:
                team_elo[tid] = 1500.0 + 0.78 * (team_elo[tid] - 1500.0)

        rmap = resolved_roles_by_game.get(g.game_id, {}) if resolved_roles_by_game else {}
        blue_players = [p for p in g.players if p.side == "blue"]
        red_players = [p for p in g.players if p.side == "red"]

        if len(blue_players) == 5 and len(red_players) == 5:
            b_tid, r_tid = g.blue_team_id, g.red_team_id
            elo_diff = (team_elo[b_tid] - team_elo[r_tid]) / 100.0

            b_team_eb = empirical_bayes_rate(t_wins[b_tid], t_games[b_tid], 0.5, 10.0)
            r_team_eb = empirical_bayes_rate(t_wins[r_tid], t_games[r_tid], 0.5, 10.0)
            team_prior_diff = 100.0 * (b_team_eb - r_team_eb)

            b_side_eb = empirical_bayes_rate(t_blue_w[b_tid], t_blue_g[b_tid], 0.52, 12.0)
            r_side_eb = empirical_bayes_rate(t_red_w[r_tid], t_red_g[r_tid], 0.48, 12.0)
            side_prior_diff = 100.0 * (b_side_eb - r_side_eb)

            # Causal exponentially-decayed 14m Gold Diff (in units of 100g, shrunk toward 0)
            b_gd14 = t_gd14_ewma_num[b_tid] / (t_gd14_ewma_den[b_tid] + 5.0)
            r_gd14 = t_gd14_ewma_num[r_tid] / (t_gd14_ewma_den[r_tid] + 5.0)
            early_macro_diff = (b_gd14 - r_gd14) / 100.0

            b_champ_ebs = [empirical_bayes_rate(c_wins[p.champion_id], c_games[p.champion_id], 0.5, 16.0) for p in blue_players]
            r_champ_ebs = [empirical_bayes_rate(c_wins[p.champion_id], c_games[p.champion_id], 0.5, 16.0) for p in red_players]
            champ_diff = 100.0 * (sum(b_champ_ebs) / 5.0 - sum(r_champ_ebs) / 5.0)

            b_mast = [
                empirical_bayes_rate(pc_wins[(p.player_id, p.champion_id)], pc_games[(p.player_id, p.champion_id)], ceb, 8.0) - ceb
                for p, ceb in zip(blue_players, b_champ_ebs)
            ]
            r_mast = [
                empirical_bayes_rate(pc_wins[(p.player_id, p.champion_id)], pc_games[(p.player_id, p.champion_id)], ceb, 8.0) - ceb
                for p, ceb in zip(red_players, r_champ_ebs)
            ]
            mastery_diff = 100.0 * (sum(b_mast) / 5.0 - sum(r_mast) / 5.0)

            def _syn_score(pls: list[Any], cebs: list[float]) -> float:
                total = 0.0
                pairs = 0
                for i in range(len(pls)):
                    for j in range(i + 1, len(pls)):
                        c1, c2 = pls[i].champion_id, pls[j].champion_id
                        pair = (c1, c2) if c1 < c2 else (c2, c1)
                        gn = syn_g[pair]
                        if gn >= 4:
                            exp_wr = min(0.75, max(0.25, 0.5 + (cebs[i] - 0.5) + (cebs[j] - 0.5)))
                            obs = empirical_bayes_rate(syn_w[pair], gn, exp_wr, 8.0)
                            total += 100.0 * (obs - exp_wr)
                            pairs += 1
                return total / math.sqrt(pairs) if pairs > 0 else 0.0

            synergy_diff = _syn_score(blue_players, b_champ_ebs) - _syn_score(red_players, r_champ_ebs)

            # Role-aware cross-team counter lift (matches frontend 1.45x same-lane & /sqrt(hits) scaling)
            cnt_sum = 0.0
            cnt_hits = 0
            for bp, b_eb in zip(blue_players, b_champ_ebs):
                b_role = rmap.get(bp.player_id, bp.inferred_role)
                for rp, r_eb in zip(red_players, r_champ_ebs):
                    r_role = rmap.get(rp.player_id, rp.inferred_role)
                    pair = (bp.champion_id, rp.champion_id)
                    same_lane = b_role == r_role
                    ln = lane_cnt_g[pair]
                    gn = cnt_g[pair]
                    if same_lane and ln >= 3:
                        exp_wr = min(0.75, max(0.25, 0.5 + (b_eb - r_eb)))
                        obs = empirical_bayes_rate(lane_cnt_w[pair], ln, exp_wr, 8.0)
                        cnt_sum += 100.0 * (obs - exp_wr) * 1.45
                        cnt_hits += 1
                    elif gn >= 5:
                        exp_wr = min(0.75, max(0.25, 0.5 + (b_eb - r_eb)))
                        obs = empirical_bayes_rate(cnt_w[pair], gn, exp_wr, 8.0)
                        cnt_sum += 100.0 * (obs - exp_wr)
                        cnt_hits += 1
            counter_diff = cnt_sum / math.sqrt(cnt_hits) if cnt_hits > 0 else 0.0

            rows_x.append([
                elo_diff,
                team_prior_diff,
                side_prior_diff,
                early_macro_diff,
                champ_diff,
                mastery_diff,
                synergy_diff,
                counter_diff,
            ])
            rows_y.append(1.0 if g.winner_team_id == g.blue_team_id else 0.0)

            # Strictly Causal Pro Coach Pick Alignment Backtest on the holdout window
            if order_idx >= holdout_start_order_idx and total_causal_games >= 100:
                prior_burned = series_burned[g.series_id]
                banned_in_game = {da.champion_id for da in g.draft_actions if da.action_type == "ban"}
                player_by_champ = {p.champion_id: p for p in g.players}
                pick_actions = [da for da in sorted(g.draft_actions, key=lambda x: x.sequence) if da.action_type == "pick"]
                already_picked_blue: list[str] = []
                already_picked_red: list[str] = []

                for da in pick_actions:
                    actual_cid = da.champion_id
                    actual_player = player_by_champ.get(actual_cid)
                    if actual_player is None:
                        continue
                    role = rmap.get(actual_player.player_id, actual_player.inferred_role)
                    unavailable = prior_burned | banned_in_game | set(already_picked_blue) | set(already_picked_red)

                    # Candidate pool: champions historically played in this role (plus actual pick if novel)
                    role_cands = [
                        cid for cid, rc in c_role_games.items()
                        if cid not in unavailable and rc[role] >= 2
                    ]
                    if actual_cid not in role_cands:
                        role_cands.append(actual_cid)

                    if len(role_cands) >= 6:
                        own_so_far = already_picked_blue if actual_player.side == "blue" else already_picked_red
                        foe_so_far = already_picked_red if actual_player.side == "blue" else already_picked_blue

                        meta_scores: list[tuple[float, str]] = []
                        eng_scores: list[tuple[float, str]] = []

                        for cid in role_cands:
                            ceb = empirical_bayes_rate(c_wins[cid], c_games[cid], 0.5, 12.0)
                            pres_pct = 100.0 * (c_games[cid] + c_bans[cid]) / max(1, total_causal_games)
                            role_share = c_role_games[cid][role] / max(1, c_games[cid])
                            # Baseline A: Pure global meta strength + presence in role
                            m_score = (ceb * 100.0 - 45.0) * 1.15 + min(20.0, pres_pct * 0.35) + role_share * 4.0
                            meta_scores.append((m_score, cid))

                            # Engine Causal Score: Meta + Player Mastery + Live Draft Synergy + Counter
                            pg = pc_games[(actual_player.player_id, cid)]
                            pw = pc_wins[(actual_player.player_id, cid)]
                            if pg > 0:
                                peb = empirical_bayes_rate(pw, pg, ceb, 6.0)
                                vol = min(1.0, math.log1p(pg) / math.log1p(14.0))
                                mastery = (0.55 * vol + 0.45 * peb) * 100.0
                                mastery_score = (mastery - 45.0) * 0.68
                            else:
                                mastery_score = -4.2

                            syn_lift = 0.0
                            for ally_id in own_so_far:
                                pair = (cid, ally_id) if cid < ally_id else (ally_id, cid)
                                if syn_g[pair] >= 4:
                                    aeb = empirical_bayes_rate(c_wins[ally_id], c_games[ally_id], 0.5, 12.0)
                                    ewr = min(0.75, max(0.25, 0.5 + (ceb - 0.5) + (aeb - 0.5)))
                                    syn_lift += (empirical_bayes_rate(syn_w[pair], syn_g[pair], ewr, 8.0) - ewr) * 110.0

                            cnt_lift = 0.0
                            for foe_id in foe_so_far:
                                pair = (cid, foe_id)
                                if lane_cnt_g[pair] >= 3:
                                    feb = empirical_bayes_rate(c_wins[foe_id], c_games[foe_id], 0.5, 12.0)
                                    ewr = min(0.75, max(0.25, 0.5 + (ceb - feb)))
                                    cnt_lift += (empirical_bayes_rate(lane_cnt_w[pair], lane_cnt_g[pair], ewr, 8.0) - ewr) * 145.0
                                elif cnt_g[pair] >= 5:
                                    feb = empirical_bayes_rate(c_wins[foe_id], c_games[foe_id], 0.5, 12.0)
                                    ewr = min(0.75, max(0.25, 0.5 + (ceb - feb)))
                                    cnt_lift += (empirical_bayes_rate(cnt_w[pair], cnt_g[pair], ewr, 8.0) - ewr) * 100.0

                            e_score = m_score + mastery_score + syn_lift + cnt_lift
                            eng_scores.append((e_score, cid))

                        meta_scores.sort(key=lambda x: -x[0])
                        eng_scores.sort(key=lambda x: -x[0])
                        meta_rank = next(i + 1 for i, (_, cid) in enumerate(meta_scores) if cid == actual_cid)
                        eng_rank = next(i + 1 for i, (_, cid) in enumerate(eng_scores) if cid == actual_cid)

                        align_total += 1
                        align_meta_rr += 1.0 / meta_rank
                        align_eng_rr += 1.0 / eng_rank
                        if meta_rank <= 5:
                            align_meta_top5 += 1
                        if eng_rank <= 5:
                            align_eng_top5 += 1
                        if meta_rank <= 10:
                            align_meta_top10 += 1
                        if eng_rank <= 10:
                            align_eng_top10 += 1
                        if g.game_number >= 3:
                            g3p_total += 1
                            if meta_rank <= 5:
                                g3p_meta_top5 += 1
                            if eng_rank <= 5:
                                g3p_eng_top5 += 1

                    if actual_player.side == "blue":
                        already_picked_blue.append(actual_cid)
                    else:
                        already_picked_red.append(actual_cid)

        # Update causal counts & Elo strictly AFTER feature extraction and holdout scoring
        b_won = 1 if g.winner_team_id == g.blue_team_id else 0
        r_won = 1 - b_won
        total_causal_games += 1

        # Online Elo update with +25 Elo Blue-side expected advantage
        exp_b = 1.0 / (1.0 + 10.0 ** ((team_elo[g.red_team_id] - (team_elo[g.blue_team_id] + 25.0)) / 400.0))
        k_factor = 26.0
        delta_elo = k_factor * (float(b_won) - exp_b)
        team_elo[g.blue_team_id] += delta_elo
        team_elo[g.red_team_id] -= delta_elo
        if g_day > 0:
            team_last_day[g.blue_team_id] = g_day
            team_last_day[g.red_team_id] = g_day

        t_games[g.blue_team_id] += 1
        t_wins[g.blue_team_id] += b_won
        t_blue_g[g.blue_team_id] += 1
        t_blue_w[g.blue_team_id] += b_won
        t_games[g.red_team_id] += 1
        t_wins[g.red_team_id] += r_won
        t_red_g[g.red_team_id] += 1
        t_red_w[g.red_team_id] += r_won

        if g.gold_diff_14m_blue is not None:
            decay = 0.90
            t_gd14_ewma_num[g.blue_team_id] = t_gd14_ewma_num[g.blue_team_id] * decay + float(g.gold_diff_14m_blue)
            t_gd14_ewma_den[g.blue_team_id] = t_gd14_ewma_den[g.blue_team_id] * decay + 1.0
            t_gd14_ewma_num[g.red_team_id] = t_gd14_ewma_num[g.red_team_id] * decay - float(g.gold_diff_14m_blue)
            t_gd14_ewma_den[g.red_team_id] = t_gd14_ewma_den[g.red_team_id] * decay + 1.0

        for da in g.draft_actions:
            if da.action_type == "ban":
                c_bans[da.champion_id] += 1

        for p in g.players:
            pw = 1 if p.team_id == g.winner_team_id else 0
            p_role = rmap.get(p.player_id, p.inferred_role)
            c_games[p.champion_id] += 1
            c_wins[p.champion_id] += pw
            c_role_games[p.champion_id][p_role] += 1
            pc_games[(p.player_id, p.champion_id)] += 1
            pc_wins[(p.player_id, p.champion_id)] += pw
            series_burned[g.series_id].add(p.champion_id)

        for pls, won_flag in ((blue_players, b_won), (red_players, r_won)):
            for i in range(len(pls)):
                for j in range(i + 1, len(pls)):
                    c1, c2 = pls[i].champion_id, pls[j].champion_id
                    pair = (c1, c2) if c1 < c2 else (c2, c1)
                    syn_g[pair] += 1
                    syn_w[pair] += won_flag
        for bp in blue_players:
            b_role = rmap.get(bp.player_id, bp.inferred_role)
            for rp in red_players:
                r_role = rmap.get(rp.player_id, rp.inferred_role)
                cnt_g[(bp.champion_id, rp.champion_id)] += 1
                cnt_w[(bp.champion_id, rp.champion_id)] += b_won
                cnt_g[(rp.champion_id, bp.champion_id)] += 1
                cnt_w[(rp.champion_id, bp.champion_id)] += r_won
                if b_role == r_role:
                    lane_cnt_g[(bp.champion_id, rp.champion_id)] += 1
                    lane_cnt_w[(bp.champion_id, rp.champion_id)] += b_won
                    lane_cnt_g[(rp.champion_id, bp.champion_id)] += 1
                    lane_cnt_w[(rp.champion_id, bp.champion_id)] += r_won

    final_elo_map = {tid: round(val, 1) for tid, val in team_elo.items()}
    final_ewma_gd14 = {
        tid: round(t_gd14_ewma_num[tid] / (t_gd14_ewma_den[tid] + 5.0), 1)
        for tid in t_games
    }

    xs = rows_x[burn_in:]
    ys = rows_y[burn_in:]
    split = int(len(xs) * 0.8)
    x_tr, y_tr = xs[:split], ys[:split]
    x_te, y_te = xs[split:], ys[split:]

    if len(x_tr) < 20 or len(x_te) < 10:
        fallback = {
            "method": "Chronological Causal Elo + L2 Logistic Calibration (Prior Fallback)",
            "trainGames": len(x_tr),
            "holdoutGames": len(x_te),
            "holdoutAccuracyPct": 50.0,
            "holdoutAuc": 0.5,
            "holdoutBrier": 0.25,
            "baselineBrier": 0.25,
            "holdoutEce": 0.0,
            "weights": default_weights,
            "ablation": [],
            "proAlignment": {
                "evaluatedPicks": 0,
                "metaTop5RecallPct": 0.0,
                "engineTop5RecallPct": 0.0,
                "metaTop10RecallPct": 0.0,
                "engineTop10RecallPct": 0.0,
                "metaMrr": 0.0,
                "engineMrr": 0.0,
                "g3PlusPicks": 0,
                "g3PlusMetaTop5Pct": 0.0,
                "g3PlusEngineTop5Pct": 0.0,
            },
        }
        return fallback, final_elo_map, final_ewma_gd14

    # Feature columns used in production model (zero train-serve skew):
    # [0:eloDiff, 2:sidePrior, 3:earlyMacro, 4:champStrength, 5:mastery, 6:synergy, 7:counter]
    prod_cols = [0, 2, 3, 4, 5, 6, 7]

    # Honest internal chronological validation split on training data ONLY to select L2 penalty
    val_split = int(len(x_tr) * 0.8)
    best_l2 = 0.12
    best_val_brier = 999.0
    for cand_l2 in (0.04, 0.10, 0.20, 0.35, 0.60):
        vb0, vw = _fit_l2_logistic(x_tr[:val_split], y_tr[:val_split], prod_cols, l2=cand_l2)
        _, _, vbrier, _ = _eval_logistic(x_tr[val_split:], y_tr[val_split:], prod_cols, vb0, vw)
        if vbrier < best_val_brier:
            best_val_brier = vbrier
            best_l2 = cand_l2

    raw_b0, raw_w = _fit_l2_logistic(x_tr, y_tr, prod_cols, l2=best_l2)
    acc, auc, brier, ece = _eval_logistic(x_te, y_te, prod_cols, raw_b0, raw_w)

    base_rate = sum(y_tr) / len(y_tr)
    base_acc = sum(1 for y in y_te if (base_rate >= 0.5) == (y >= 0.5)) / len(y_te)
    base_brier = sum((base_rate - y) ** 2 for y in y_te) / len(y_te)

    # 4-Stage Strictly Causal Ablation Study on identical 308-game future holdout
    ablation_specs = [
        ("Team WR + Side (v1 Prior)", [1, 2]),
        ("+ Causal Elo & Decayed 14m Macro", [0, 2, 3]),
        ("+ Full Draft (EB + Mastery + Syn + Lane Counter)", prod_cols),
    ]
    ablation = [
        {
            "stage": "Blue-Side Base Rate",
            "accuracyPct": round(100.0 * base_acc, 1),
            "auc": 0.500,
            "brier": round(base_brier, 4),
        }
    ]
    for label, cols in ablation_specs:
        ab0, aw = _fit_l2_logistic(x_tr, y_tr, cols, l2=best_l2)
        a_acc, a_auc, a_brier, _ = _eval_logistic(x_te, y_te, cols, ab0, aw)
        ablation.append(
            {
                "stage": label,
                "accuracyPct": round(100.0 * a_acc, 1),
                "auc": round(a_auc, 3),
                "brier": round(a_brier, 4),
            }
        )

    pro_alignment = {
        "evaluatedPicks": align_total,
        "metaTop5RecallPct": round(100.0 * align_meta_top5 / max(1, align_total), 1),
        "engineTop5RecallPct": round(100.0 * align_eng_top5 / max(1, align_total), 1),
        "metaTop10RecallPct": round(100.0 * align_meta_top10 / max(1, align_total), 1),
        "engineTop10RecallPct": round(100.0 * align_eng_top10 / max(1, align_total), 1),
        "metaMrr": round(align_meta_rr / max(1, align_total), 3),
        "engineMrr": round(align_eng_rr / max(1, align_total), 3),
        "g3PlusPicks": g3p_total,
        "g3PlusMetaTop5Pct": round(100.0 * g3p_meta_top5 / max(1, g3p_total), 1),
        "g3PlusEngineTop5Pct": round(100.0 * g3p_eng_top5 / max(1, g3p_total), 1),
    }

    summary = {
        "method": f"Chronological Causal Elo + L2 Logistic Regression (L2={best_l2})",
        "trainGames": len(x_tr),
        "holdoutGames": len(x_te),
        "holdoutAccuracyPct": round(100.0 * acc, 1),
        "holdoutAuc": round(auc, 3),
        "holdoutBrier": round(brier, 4),
        "baselineBrier": round(base_brier, 4),
        "holdoutEce": round(ece, 4),
        "weights": {
            "intercept": round(raw_b0, 4),
            "eloDiff": round(raw_w[0], 4),
            "teamPrior": 0.0,
            "sidePrior": round(raw_w[1], 4),
            "earlyMacro": round(raw_w[2], 4),
            "champStrength": round(raw_w[3], 4),
            "mastery": round(raw_w[4], 4),
            "synergy": round(raw_w[5], 4),
            "counter": round(raw_w[6], 4),
        },
        "ablation": ablation,
        "proAlignment": pro_alignment,
    }
    return summary, final_elo_map, final_ewma_gd14


def recency_weight(scheduled_start: str) -> float:
    """Upweight 2026 season matches over 2025 matches for roster & meta relevance."""
    if scheduled_start.startswith("2026-07") or scheduled_start.startswith("2026-08") or scheduled_start.startswith("2026-09") or scheduled_start.startswith("2026-10"):
        return 1.8
    if scheduled_start.startswith("2026-"):
        return 1.4
    return 1.0


def _infer_region(event_name: str) -> str:
    ev = event_name.upper()
    if "LCK" in ev:
        return "LCK"
    if "LEC" in ev:
        return "LEC"
    if "LCS" in ev:
        return "LCS"
    if "LTA NORTH" in ev:
        return "LCS / LTA-N"
    if "LTA SOUTH" in ev:
        return "LTA-S"
    if "LTA" in ev:
        return "LTA"
    return "PRO"


def build_aggregate_bundle(games: list[ParsedGame]) -> dict[str, Any]:
    """Aggregate all validated ParsedGame records into compliant JSON artifacts."""
    total_games = len(games)
    if total_games == 0:
        raise ValueError("No valid games provided to build_aggregate_bundle.")

    # 1. Stabilize each player's canonical role via majority vote across all games
    player_role_votes: dict[str, Counter[str]] = defaultdict(Counter)
    player_latest_name: dict[str, tuple[str, str]] = {}
    for g in games:
        for p in g.players:
            player_role_votes[p.player_id][p.inferred_role] += 1
            prev = player_latest_name.get(p.player_id)
            if prev is None or g.scheduled_start >= prev[0]:
                player_latest_name[p.player_id] = (g.scheduled_start, p.player_name)

    canonical_player_role: dict[str, str] = {
        pid: votes.most_common(1)[0][0] for pid, votes in player_role_votes.items()
    }

    # Resolve role for each player-game using canonical role unless duplicated on team
    resolved_roles_by_game: dict[str, dict[str, str]] = {}
    for g in games:
        rmap: dict[str, str] = {}
        for side in ("blue", "red"):
            side_players = [p for p in g.players if p.side == side]
            canon_counts = Counter(canonical_player_role.get(p.player_id, p.inferred_role) for p in side_players)
            if len(side_players) == 5 and all(c == 1 for c in canon_counts.values()):
                for p in side_players:
                    rmap[p.player_id] = canonical_player_role[p.player_id]
            else:
                for p in side_players:
                    rmap[p.player_id] = p.inferred_role
        resolved_roles_by_game[g.game_id] = rmap

    # 2. Champion statistics, Fearless G1/G2/G3+ curve, tactical axes, and synergy/counter pairs
    champ_names: dict[str, str] = {}
    champ_picks = Counter()
    champ_wins = Counter()
    champ_bans = Counter()
    champ_blue_picks = Counter()
    champ_red_picks = Counter()
    champ_role_counts: dict[str, Counter[str]] = defaultdict(Counter)
    champ_game_num_picks: dict[str, Counter[int]] = defaultdict(Counter)
    champ_early_wins = Counter()
    champ_early_games = Counter()
    champ_late_wins = Counter()
    champ_late_games = Counter()

    # Raw telemetry sums for tactical profile vector
    champ_sums: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))

    # Pairwise synergy (same team) and counter (opposing teams, especially same role)
    synergy_games: Counter[tuple[str, str]] = Counter()
    synergy_wins: Counter[tuple[str, str]] = Counter()
    counter_games: Counter[tuple[str, str]] = Counter()  # (champA, champB) A vs B
    counter_wins: Counter[tuple[str, str]] = Counter()
    lane_counter_games: Counter[tuple[str, str]] = Counter()
    lane_counter_wins: Counter[tuple[str, str]] = Counter()

    # Series-level Fearless tracking
    series_ids: set[str] = set()
    game_num_totals = Counter()
    patches = Counter()
    regions = Counter()

    for g in games:
        series_ids.add(g.series_id)
        gn_bucket = min(3, max(1, g.game_number))
        game_num_totals[gn_bucket] += 1
        if g.patch:
            patches[g.patch] += 1
        regions[_infer_region(g.event)] += 1

        rmap = resolved_roles_by_game[g.game_id]

        # Draft bans
        for da in g.draft_actions:
            champ_names[da.champion_id] = da.champion_name
            if da.action_type == "ban":
                champ_bans[da.champion_id] += 1

        # Players / picks
        blue_picks: list[tuple[str, str]] = []  # (cid, role)
        red_picks: list[tuple[str, str]] = []
        blue_won = g.winner_team_id == g.blue_team_id
        is_early_game = 0 < g.duration_sec <= 1740  # <= 29 min
        is_late_game = g.duration_sec >= 2040  # >= 34 min

        for p in g.players:
            cid = p.champion_id
            role = rmap.get(p.player_id, p.inferred_role)
            champ_names[cid] = p.champion_name
            champ_picks[cid] += 1
            champ_role_counts[cid][role] += 1
            champ_game_num_picks[cid][gn_bucket] += 1

            won = p.team_id == g.winner_team_id
            if won:
                champ_wins[cid] += 1
            if p.side == "blue":
                champ_blue_picks[cid] += 1
                blue_picks.append((cid, role))
            else:
                champ_red_picks[cid] += 1
                red_picks.append((cid, role))

            if is_early_game:
                champ_early_games[cid] += 1
                if won:
                    champ_early_wins[cid] += 1
            if is_late_game:
                champ_late_games[cid] += 1
                if won:
                    champ_late_wins[cid] += 1

            dur_min = max(10.0, g.duration_sec / 60.0) if g.duration_sec else 30.0
            s = champ_sums[cid]
            s["n"] += 1.0
            s["dpm"] += p.damage_dealt / dur_min
            s["dtpm"] += p.damage_taken / dur_min
            s["vpm"] += p.vision_score / dur_min
            s["fwd"] += p.forward_pct
            s["kda"] += (p.kills + p.assists) / max(1.0, float(p.deaths))

        # Synergy pairs (unordered)
        for team_picks, team_won in ((blue_picks, blue_won), (red_picks, not blue_won)):
            cids = [c for c, _ in team_picks]
            for i in range(len(cids)):
                for j in range(i + 1, len(cids)):
                    a, b = sorted((cids[i], cids[j]))
                    synergy_games[(a, b)] += 1
                    if team_won:
                        synergy_wins[(a, b)] += 1

        # Counter pairs (ordered: A vs B)
        for a, ra in blue_picks:
            for b, rb in red_picks:
                counter_games[(a, b)] += 1
                counter_games[(b, a)] += 1
                if blue_won:
                    counter_wins[(a, b)] += 1
                else:
                    counter_wins[(b, a)] += 1
                if ra == rb:
                    lane_counter_games[(a, b)] += 1
                    lane_counter_games[(b, a)] += 1
                    if blue_won:
                        lane_counter_wins[(a, b)] += 1
                    else:
                        lane_counter_wins[(b, a)] += 1

    # Normalize champion tactical profile axes (0..100 percentiles across picked champions)
    picked_cids = [cid for cid, n in champ_picks.items() if n >= 3]

    def _percentile_map(metric_fn) -> dict[str, int]:
        vals = sorted((metric_fn(cid), cid) for cid in picked_cids)
        if not vals:
            return {}
        n_v = len(vals)
        out: dict[str, int] = {}
        for idx, (_, cid) in enumerate(vals):
            out[cid] = int(round(100.0 * idx / max(1, n_v - 1)))
        return out

    axis_carry = _percentile_map(lambda c: champ_sums[c]["dpm"] / max(1.0, champ_sums[c]["n"]))
    axis_tank = _percentile_map(lambda c: champ_sums[c]["dtpm"] / max(1.0, champ_sums[c]["n"]))
    axis_engage = _percentile_map(lambda c: champ_sums[c]["fwd"] / max(1.0, champ_sums[c]["n"]))
    axis_vision = _percentile_map(lambda c: champ_sums[c]["vpm"] / max(1.0, champ_sums[c]["n"]))
    axis_early = _percentile_map(
        lambda c: empirical_bayes_rate(champ_early_wins[c], champ_early_games[c], 0.5, 8.0)
        - empirical_bayes_rate(champ_late_wins[c], champ_late_games[c], 0.5, 8.0)
    )

    champ_eb_wr = {
        cid: empirical_bayes_rate(champ_wins[cid], champ_picks[cid], 0.5, 12.0)
        for cid in champ_names
    }

    # Build top synergies & counters per champion (EB lift over independent expectation)
    top_synergies: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for (a, b), n in synergy_games.items():
        if n < 5:
            continue
        exp_wr = 0.5 + (champ_eb_wr[a] - 0.5) + (champ_eb_wr[b] - 0.5)
        exp_wr = min(0.75, max(0.25, exp_wr))
        obs_eb = empirical_bayes_rate(synergy_wins[(a, b)], n, exp_wr, 8.0)
        lift = round((obs_eb - exp_wr) * 100.0, 2)
        if abs(lift) >= 0.8:
            top_synergies[a].append({"id": b, "name": champ_names[b], "games": n, "wr": round(obs_eb * 100, 1), "lift": lift})
            top_synergies[b].append({"id": a, "name": champ_names[a], "games": n, "wr": round(obs_eb * 100, 1), "lift": lift})

    top_counters: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for (a, b), n in counter_games.items():
        lane_n = lane_counter_games[(a, b)]
        use_lane = lane_n >= 4
        eff_n = lane_n if use_lane else n
        eff_w = lane_counter_wins[(a, b)] if use_lane else counter_wins[(a, b)]
        if eff_n < (4 if use_lane else 6):
            continue
        exp_wr = 0.5 + (champ_eb_wr[a] - champ_eb_wr[b])
        exp_wr = min(0.75, max(0.25, exp_wr))
        obs_eb = empirical_bayes_rate(eff_w, eff_n, exp_wr, 8.0)
        lift = round((obs_eb - exp_wr) * 100.0, 2)
        if abs(lift) >= 0.8:
            top_counters[a].append(
                {
                    "id": b,
                    "name": champ_names[b],
                    "games": eff_n,
                    "wr": round(obs_eb * 100, 1),
                    "lift": lift,
                    "sameLane": use_lane,
                }
            )

    champions_list: list[dict[str, Any]] = []
    for cid, cname in sorted(champ_names.items(), key=lambda x: -(champ_picks[x[0]] + champ_bans[x[0]])):
        picks = champ_picks[cid]
        bans = champ_bans[cid]
        if picks + bans == 0:
            continue
        rc = champ_role_counts[cid]
        total_role_picks = sum(rc.values()) or 1
        roles_sorted = [
            r for r, cnt in rc.most_common() if cnt / total_role_picks >= 0.14 or cnt >= 5
        ]
        if not roles_sorted:
            roles_sorted = [rc.most_common(1)[0][0]] if rc else ["MID"]
        primary_role = roles_sorted[0]

        g1_rate = champ_game_num_picks[cid][1] / max(1, game_num_totals[1])
        g2_rate = champ_game_num_picks[cid][2] / max(1, game_num_totals[2])
        g3_rate = champ_game_num_picks[cid][3] / max(1, game_num_totals[3])
        # Fearless depth ratio > 1.0 means champion rises in Game 3+ when meta pool depletes
        fearless_depth = round((g3_rate + 0.002) / (g1_rate + 0.002), 2)

        syns = sorted(top_synergies[cid], key=lambda x: -x["lift"])[:10]
        cnts = sorted(top_counters[cid], key=lambda x: -x["lift"])[:10]
        weak_vs = sorted(top_counters[cid], key=lambda x: x["lift"])[:8]

        champions_list.append(
            {
                "id": cid,
                "name": cname,
                "primaryRole": primary_role,
                "roles": roles_sorted,
                "flexScore": len(roles_sorted),
                "picks": picks,
                "bans": bans,
                "wins": champ_wins[cid],
                "presencePct": round(100.0 * (picks + bans) / total_games, 1),
                "ebWinRate": round(champ_eb_wr[cid] * 100.0, 1),
                "bluePickShare": round(100.0 * champ_blue_picks[cid] / max(1, picks), 1),
                "g1PickPct": round(g1_rate * 100.0, 1),
                "g2PickPct": round(g2_rate * 100.0, 1),
                "g3PlusPickPct": round(g3_rate * 100.0, 1),
                "fearlessDepth": fearless_depth,
                "profile": {
                    "carry": axis_carry.get(cid, 50),
                    "frontline": axis_tank.get(cid, 50),
                    "engage": axis_engage.get(cid, 50),
                    "vision": axis_vision.get(cid, 50),
                    "earlySpike": axis_early.get(cid, 50),
                },
                "synergies": syns,
                "counters": cnts,
                "counteredBy": weak_vs,
            }
        )

    # Run strictly causal Elo + L2 logistic calibration & Pro-Pick Alignment backtest
    draft_model, team_elo_map, team_ewma_gd14 = calibrate_draft_win_model(games, resolved_roles_by_game)

    # 3. Team & Player Fearless Pools + Early-14m Macro Profiles
    team_meta: dict[str, dict[str, Any]] = {}
    team_games_list: dict[str, list[ParsedGame]] = defaultdict(list)

    for g in sorted(games, key=lambda x: (x.scheduled_start, x.series_id, x.game_number)):
        for tid, tname in ((g.blue_team_id, g.blue_team_name), (g.red_team_id, g.red_team_name)):
            team_games_list[tid].append(g)
            info = team_meta.setdefault(
                tid,
                {
                    "id": tid,
                    "name": tname,
                    "regions": Counter(),
                    "lastSeen": g.scheduled_start,
                },
            )
            info["name"] = tname  # latest broadcast name
            info["lastSeen"] = max(info["lastSeen"], g.scheduled_start)
            info["regions"][_infer_region(g.event)] += 1

    teams_out: list[dict[str, Any]] = []
    for tid, tgames in team_games_list.items():
        if len(tgames) < 4:
            continue
        tinfo = team_meta[tid]
        n_g = len(tgames)
        wins = sum(1 for g in tgames if g.winner_team_id == tid)
        blue_g = [g for g in tgames if g.blue_team_id == tid]
        red_g = [g for g in tgames if g.red_team_id == tid]
        blue_w = sum(1 for g in blue_g if g.winner_team_id == tid)
        red_w = sum(1 for g in red_g if g.winner_team_id == tid)

        # Infer active 5-man roster from the team's most recent games, skipping Riot stage test accounts (e.g. 'LECTest1')
        recent_games = tgames[-16:]
        role_player_recency: dict[str, Counter[str]] = defaultdict(Counter)
        for idx, g in enumerate(recent_games):
            w = 1.0 + idx * 0.30
            rmap = resolved_roles_by_game[g.game_id]
            for p in g.players:
                if p.team_id == tid:
                    role = rmap.get(p.player_id, p.inferred_role)
                    role_player_recency[role][p.player_id] += w

        active_roster: dict[str, str] = {}
        used_pids: set[str] = set()
        for role in ROLES:
            candidates = [pid for pid, _ in role_player_recency[role].most_common() if pid not in used_pids]
            real_candidates = [
                pid for pid in candidates
                if not _is_placeholder_player(player_latest_name.get(pid, ("", pid))[1])
            ]
            chosen = real_candidates[0] if real_candidates else (candidates[0] if candidates else None)
            if chosen:
                active_roster[role] = chosen
                used_pids.add(chosen)

        # Build player champion pools across ALL games that player played (even on prior splits)
        player_champ_stats: dict[str, dict[str, dict[str, float]]] = defaultdict(
            lambda: defaultdict(lambda: {"games": 0.0, "wins": 0.0, "w_games": 0.0, "w_wins": 0.0, "g1": 0.0, "g3p": 0.0})
        )
        for g in games:
            rw = recency_weight(g.scheduled_start)
            for p in g.players:
                if p.player_id in used_pids:
                    st = player_champ_stats[p.player_id][p.champion_id]
                    st["games"] += 1.0
                    st["w_games"] += rw
                    if p.team_id == g.winner_team_id:
                        st["wins"] += 1.0
                        st["w_wins"] += rw
                    if g.game_number == 1:
                        st["g1"] += 1.0
                    elif g.game_number >= 3:
                        st["g3p"] += 1.0

        roster_list: list[dict[str, Any]] = []
        for role in ROLES:
            pid = active_roster.get(role)
            if not pid:
                continue
            pname = player_latest_name.get(pid, ("", pid))[1]
            pool_entries: list[dict[str, Any]] = []
            for cid, st in player_champ_stats[pid].items():
                eb_wr = empirical_bayes_rate(st["w_wins"], st["w_games"], champ_eb_wr.get(cid, 0.5), 6.0)
                # Mastery combines recency-weighted volume + EB win rate
                volume_score = min(1.0, math.log1p(st["w_games"]) / math.log1p(14.0))
                mastery = round((0.55 * volume_score + 0.45 * eb_wr) * 100.0, 1)
                pool_entries.append(
                    {
                        "id": cid,
                        "name": champ_names.get(cid, cid),
                        "games": int(st["games"]),
                        "wins": int(st["wins"]),
                        "ebWinRate": round(eb_wr * 100.0, 1),
                        "mastery": mastery,
                        "g1Games": int(st["g1"]),
                        "g3PlusGames": int(st["g3p"]),
                    }
                )
            pool_entries.sort(key=lambda x: (-x["mastery"], -x["games"]))
            # Comfort pool count: champs with >= 2 games or mastery >= 56
            comfort_depth = sum(1 for c in pool_entries if c["games"] >= 2 or c["mastery"] >= 58.0)
            roster_list.append(
                {
                    "role": role,
                    "playerId": pid,
                    "playerName": pname,
                    "uniqueChamps": len(pool_entries),
                    "comfortDepth": comfort_depth,
                    "pool": pool_entries[:18],
                }
            )

        # Team bans given & bans received (first-phase bans sequence 1-6)
        bans_by_team = Counter()
        bans_against_team = Counter()
        first_picks_blue = Counter()
        for g in tgames:
            for da in g.draft_actions:
                if da.action_type == "ban" and da.sequence <= 6:
                    if da.team_id == tid:
                        bans_by_team[da.champion_id] += 1
                    else:
                        bans_against_team[da.champion_id] += 1
                elif da.action_type == "pick" and da.sequence == 7 and da.team_id == tid:
                    first_picks_blue[da.champion_id] += 1

        # Early-14m Macro aggregation
        gd14_vals: list[int] = []
        fb_cnt = 0
        grubs_sum = 0
        first_grub_cnt = 0
        herald_sum = 0
        drake14_sum = 0
        first_drake_cnt = 0
        first_tower_cnt = 0
        plates_top_sum = 0
        plates_mid_sum = 0
        plates_bot_sum = 0
        kill_grid = [[0 for _ in range(HEAT_GRID_SIZE)] for _ in range(HEAT_GRID_SIZE)]
        death_grid = [[0 for _ in range(HEAT_GRID_SIZE)] for _ in range(HEAT_GRID_SIZE)]

        # Aggregate macro over recent up to 35 games for sharp meta relevance
        macro_games = tgames[-35:]
        m_n = len(macro_games)
        for g in macro_games:
            tm = g.team_macros.get(tid)
            if not tm:
                continue
            if g.gold_diff_14m_blue is not None:
                gd14_vals.append(g.gold_diff_14m_blue if tm.side == "blue" else -g.gold_diff_14m_blue)
            if tm.first_blood:
                fb_cnt += 1
            grubs_sum += tm.voidgrubs
            if tm.first_voidgrub:
                first_grub_cnt += 1
            herald_sum += tm.herald
            drake14_sum += tm.dragons_14m
            if tm.first_drake:
                first_drake_cnt += 1
            if tm.first_tower:
                first_tower_cnt += 1
            plates_top_sum += tm.plates_top
            plates_mid_sum += tm.plates_mid
            plates_bot_sum += tm.plates_bot
            for col, row in tm.early_kill_bins:
                kill_grid[row][col] += 1
            for col, row in tm.early_death_bins:
                death_grid[row][col] += 1

        total_plates = max(1, plates_top_sum + plates_mid_sum + plates_bot_sum)
        # Convert non-zero heat bins into compact sparse list [col, row, count]
        kill_bins_sparse = [
            [c, r, kill_grid[r][c]]
            for r in range(HEAT_GRID_SIZE)
            for c in range(HEAT_GRID_SIZE)
            if kill_grid[r][c] > 0
        ]
        death_bins_sparse = [
            [c, r, death_grid[r][c]]
            for r in range(HEAT_GRID_SIZE)
            for c in range(HEAT_GRID_SIZE)
            if death_grid[r][c] > 0
        ]

        # Summarize dominant early gank lane from kill bins
        top_zone_k = sum(v for c, r, v in kill_bins_sparse if c <= 5 and r <= 5)
        mid_zone_k = sum(v for c, r, v in kill_bins_sparse if 4 <= c <= 7 and 4 <= r <= 7)
        bot_zone_k = sum(v for c, r, v in kill_bins_sparse if c >= 6 and r >= 6)
        zone_total = max(1, top_zone_k + mid_zone_k + bot_zone_k)

        teams_out.append(
            {
                "id": tid,
                "name": tinfo["name"],
                "region": tinfo["regions"].most_common(1)[0][0],
                "lastSeen": tinfo["lastSeen"],
                "games": n_g,
                "wins": wins,
                "winRate": round(100.0 * wins / n_g, 1),
                "elo": team_elo_map.get(tid, 1500.0),
                "blueWinRate": round(100.0 * blue_w / max(1, len(blue_g)), 1),
                "redWinRate": round(100.0 * red_w / max(1, len(red_g)), 1),
                "roster": roster_list,
                "topBansByTeam": [
                    {"id": cid, "name": champ_names[cid], "count": cnt}
                    for cid, cnt in bans_by_team.most_common(8)
                ],
                "topBansAgainstTeam": [
                    {"id": cid, "name": champ_names[cid], "count": cnt}
                    for cid, cnt in bans_against_team.most_common(8)
                ],
                "topBlueFirstPicks": [
                    {"id": cid, "name": champ_names[cid], "count": cnt}
                    for cid, cnt in first_picks_blue.most_common(6)
                ],
                "earlyMacro": {
                    "sampleGames": m_n,
                    "avgGoldDiff14m": int(round(sum(gd14_vals) / len(gd14_vals))) if gd14_vals else 0,
                    "ewmaGoldDiff14m": int(round(team_ewma_gd14.get(tid, 0.0))),
                    "firstBloodPct": round(100.0 * fb_cnt / max(1, m_n), 1),
                    "avgVoidGrubs": round(grubs_sum / max(1, m_n), 2),
                    "firstVoidGrubPct": round(100.0 * first_grub_cnt / max(1, m_n), 1),
                    "avgHerald": round(herald_sum / max(1, m_n), 2),
                    "avgDrakes14m": round(drake14_sum / max(1, m_n), 2),
                    "firstDrakePct": round(100.0 * first_drake_cnt / max(1, m_n), 1),
                    "firstTowerPct": round(100.0 * first_tower_cnt / max(1, m_n), 1),
                    "plateShare": {
                        "top": round(100.0 * plates_top_sum / total_plates, 1),
                        "mid": round(100.0 * plates_mid_sum / total_plates, 1),
                        "bot": round(100.0 * plates_bot_sum / total_plates, 1),
                    },
                    "earlyKillZoneShare": {
                        "top": round(100.0 * top_zone_k / zone_total, 1),
                        "mid": round(100.0 * mid_zone_k / zone_total, 1),
                        "bot": round(100.0 * bot_zone_k / zone_total, 1),
                    },
                    "killHeatmap": kill_bins_sparse,
                    "deathHeatmap": death_bins_sparse,
                },
            }
        )

    # Sort Cloud9 Kia first, then 2026 LCS/LCK/LEC teams by game count
    teams_out.sort(
        key=lambda t: (
            0 if "cloud9" in t["name"].lower() else 1,
            0 if t["lastSeen"].startswith("2026-") else 1,
            -t["games"],
        )
    )

    # Build curated coach presets (only referencing team IDs + aggregate scouting notes)
    team_by_name_lower = {t["name"].lower(): t for t in teams_out}

    def _find_team(*needles: str) -> dict[str, Any] | None:
        for needle in needles:
            for lname, t in team_by_name_lower.items():
                if needle.lower() in lname:
                    return t
        return None

    c9 = _find_team("cloud9 kia", "cloud9")
    presets: list[dict[str, Any]] = []
    candidate_matchups = [
        ("LCS 2026 Playoffs — Cloud9 Kia vs Team Liquid Alienware", c9, _find_team("team liquid"), "Bo5", "High-stakes Hard Fearless series. Watch mid/jungle comfort pinches after Game 2 and TL's early bot/drake priority."),
        ("LCS 2026 Playoffs — Cloud9 Kia vs LYON", c9, _find_team("lyon"), "Bo5", "Aggressive early skirmish matchup. Compare Blaber's VoidGrub tempo against LYON's 0-10m kill hotspots."),
        ("LCS 2026 — Cloud9 Kia vs FlyQuest", c9, _find_team("flyquest"), "Bo5", "Macro-heavy series where Games 3-5 flex picks and support engage pools decide side selection."),
        ("LCK Reference — Gen.G vs T1", _find_team("gen.g"), _find_team("t1"), "Bo5", "Benchmark LCK Hard Fearless meta blueprint with deep multi-role flex pools."),
        ("LEC Reference — G2 Esports vs Fnatic", _find_team("g2 esports"), _find_team("fnatic"), "Bo5", "High-tempo European draft benchmark highlighting early herald/plate snowballs."),
    ]
    for title, blue_t, red_t, fmt, note in candidate_matchups:
        if blue_t and red_t and blue_t["id"] != red_t["id"]:
            presets.append(
                {
                    "id": f"{blue_t['id']}-vs-{red_t['id']}",
                    "title": title,
                    "blueTeamId": blue_t["id"],
                    "redTeamId": red_t["id"],
                    "format": fmt,
                    "coachNote": note,
                }
            )

    meta_summary = {
        "project": "C9 ChronoDraft",
        "dataSource": "GRID Official Pro LoL Event Feeds (2025-2026 Seasons, Aggregated)",
        "validSeriesCount": len(series_ids),
        "validGamesCount": total_games,
        "teamsCount": len(teams_out),
        "championsCount": len(champions_list),
        "heatGridSize": HEAT_GRID_SIZE,
        "regions": dict(regions.most_common()),
        "topPatches": [p for p, _ in patches.most_common(8)],
        "fearlessGamesBySlot": {
            "g1": game_num_totals[1],
            "g2": game_num_totals[2],
            "g3Plus": game_num_totals[3],
        },
        "cloud9TeamId": c9["id"] if c9 else None,
        "draftModel": draft_model,
    }

    return {
        "meta_summary": meta_summary,
        "champions": champions_list,
        "teams": teams_out,
        "series_presets": presets,
    }
