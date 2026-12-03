"""Empirical Bayes Fearless Draft & Early-14m Macro aggregation engine.

Produces compact, legally compliant aggregate JSON structures (zero raw match logs
or reconstructible event dumps) suitable for client-side <10ms draft recommendations.
"""
from __future__ import annotations

import math
from collections import Counter, defaultdict
from typing import Any

from etl.grid_parser import HEAT_GRID_SIZE, ROLES, ParsedGame


def empirical_bayes_rate(wins: float, games: float, prior_mean: float = 0.5, prior_strength: float = 12.0) -> float:
    """Beta-Binomial shrinkage estimator preventing small-sample 1-0 (100%) distortion."""
    if games <= 0:
        return prior_mean
    return (wins + prior_strength * prior_mean) / (games + prior_strength)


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

        # Infer active 5-man roster from the team's most recent 2026 (or overall) games
        recent_games = tgames[-12:]
        role_player_recency: dict[str, Counter[str]] = defaultdict(Counter)
        for idx, g in enumerate(recent_games):
            w = 1.0 + idx * 0.35
            rmap = resolved_roles_by_game[g.game_id]
            for p in g.players:
                if p.team_id == tid:
                    role = rmap.get(p.player_id, p.inferred_role)
                    role_player_recency[role][p.player_id] += w

        active_roster: dict[str, str] = {}
        used_pids: set[str] = set()
        for role in ROLES:
            for pid, _ in role_player_recency[role].most_common():
                if pid not in used_pids:
                    active_roster[role] = pid
                    used_pids.add(pid)
                    break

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
    }

    return {
        "meta_summary": meta_summary,
        "champions": champions_list,
        "teams": teams_out,
        "series_presets": presets,
    }
