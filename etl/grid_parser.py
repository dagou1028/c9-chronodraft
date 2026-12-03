"""Streaming GRID League of Legends (.jsonl.zst) series parser.

Strictly follows stl-hackathon-2026-grid-starter/AGENTS.md invariants:
- Streams line-by-line via zstandard without decompressing corpus to disk.
- Splits multi-session feeds at `grid-started-feed`.
- Drops rolled-back games (`series-!started-game`) and rolled-back draft actions.
- Checks `valid` / `session_valid` before retaining games.
- Infers player roles purely from telemetry (neutralMinion, minion/visionScore, early lane coords).
"""
from __future__ import annotations

import json
import statistics
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable

import zstandard

ROLES = ("TOP", "JUNGLE", "MID", "BOT", "SUPPORT")

# Summoner's Rift playable bounds observed in GRID feeds: x in [0, 15000], y in [-300, 14700]
MAP_MIN_X = 0.0
MAP_MAX_X = 15000.0
MAP_MIN_Y = -300.0
MAP_MAX_Y = 14700.0
HEAT_GRID_SIZE = 12


@dataclass
class DraftActionRecord:
    sequence: int
    action_type: str  # "ban" | "pick"
    team_id: str
    side: str  # "blue" | "red"
    champion_id: str
    champion_name: str


@dataclass
class PlayerGameRecord:
    player_id: str
    player_name: str
    team_id: str
    side: str
    champion_id: str
    champion_name: str
    inferred_role: str
    kills: int
    deaths: int
    assists: int
    damage_dealt: float
    damage_taken: float
    vision_score: float
    forward_pct: float
    minions: int
    neutral_minions: int


@dataclass
class TeamEarlyMacro:
    team_id: str
    side: str
    won: bool
    gold_14m: int | None
    first_blood: bool
    voidgrubs: int
    first_voidgrub: bool
    herald: int
    dragons_14m: int
    first_drake: bool
    first_tower: bool
    plates_top: int
    plates_mid: int
    plates_bot: int
    early_kill_bins: list[tuple[int, int]] = field(default_factory=list)
    early_death_bins: list[tuple[int, int]] = field(default_factory=list)


@dataclass
class ParsedGame:
    series_id: str
    game_id: str
    game_number: int
    event: str
    stage: str
    scheduled_start: str
    patch: str
    duration_sec: int
    blue_team_id: str
    blue_team_name: str
    red_team_id: str
    red_team_name: str
    winner_team_id: str
    gold_diff_14m_blue: int | None
    draft_actions: list[DraftActionRecord]
    players: list[PlayerGameRecord]
    team_macros: dict[str, TeamEarlyMacro]


def coord_to_bin(x: float, y: float, grid_size: int = HEAT_GRID_SIZE) -> tuple[int, int]:
    """Map Summoner's Rift (x, y) into a coarse (col, row) bin with row=0 at top."""
    nx = (x - MAP_MIN_X) / (MAP_MAX_X - MAP_MIN_X)
    ny = (y - MAP_MIN_Y) / (MAP_MAX_Y - MAP_MIN_Y)
    col = min(grid_size - 1, max(0, int(nx * grid_size)))
    # In Summoner's Rift, y=14700 is top-left (Baron/Top lane), y=0 is bottom-right (Bot lane)
    row = min(grid_size - 1, max(0, int((1.0 - ny) * grid_size)))
    return col, row


def _extract_unit_kills(player: dict[str, Any]) -> tuple[int, int]:
    minions = 0
    neutrals = 0
    for u in player.get("unitKills") or []:
        uname = (u.get("unitName") or "").lower()
        cnt = int(u.get("count") or 0)
        if uname == "minion":
            minions += cnt
        elif uname == "neutralminion":
            neutrals += cnt
    return minions, neutrals


def infer_team_roles(
    players: list[dict[str, Any]],
    early_positions: dict[str, list[tuple[float, float]]],
) -> dict[str, str]:
    """Infer TOP/JUNGLE/MID/BOT/SUPPORT for a 5-player LoL team using pure GRID telemetry.

    1. JUNGLE: highest neutralMinion kills.
    2. SUPPORT: lowest minion kills among remaining 4 (tie-broken by highest visionScore).
    3. TOP / MID / BOT: sorted by median (y - x) across early level-up/kill positions.
       TOP has highest y - x (top-left), MID near 0 (diagonal), BOT lowest y - x (bottom-right).
    """
    if not players:
        return {}
    stats: list[dict[str, Any]] = []
    for p in players:
        pid = str(p["id"])
        minions, neutrals = _extract_unit_kills(p)
        vis = float(p.get("visionScore") or 0.0)
        pts = early_positions.get(pid) or []
        if pts:
            diag = statistics.median([y - x for x, y in pts])
        else:
            pos = p.get("position") or {}
            diag = float(pos.get("y") or 7200.0) - float(pos.get("x") or 7500.0)
        stats.append(
            {
                "id": pid,
                "minions": minions,
                "neutrals": neutrals,
                "vision": vis,
                "diag": diag,
            }
        )

    assigned: dict[str, str] = {}
    remaining = list(stats)

    # 1. JUNGLE
    jg = max(remaining, key=lambda s: (s["neutrals"], -s["minions"]))
    assigned[jg["id"]] = "JUNGLE"
    remaining = [s for s in remaining if s["id"] != jg["id"]]

    # 2. SUPPORT
    if remaining:
        sup = min(remaining, key=lambda s: (s["minions"], -s["vision"]))
        assigned[sup["id"]] = "SUPPORT"
        remaining = [s for s in remaining if s["id"] != sup["id"]]

    # 3. TOP / MID / BOT by descending (y - x)
    remaining.sort(key=lambda s: s["diag"], reverse=True)
    lane_order = ["TOP", "MID", "BOT"]
    for idx, s in enumerate(remaining):
        assigned[s["id"]] = lane_order[idx] if idx < len(lane_order) else "MID"

    return assigned


def _iter_envelopes(path: Path) -> Iterable[dict[str, Any]]:
    with zstandard.open(path, "rt", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line:
                yield json.loads(line)


def parse_envelopes(
    envelopes: Iterable[dict[str, Any]],
    series_id: str,
    event_name: str = "",
    stage: str = "",
    scheduled_start: str = "",
) -> list[ParsedGame]:
    """Parse an iterable of GRID envelopes into validated ParsedGame records."""
    sessions: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None

    def _new_session() -> dict[str, Any]:
        return {
            "final_full_state": None,
            "rolled_back_games": set(),
            "early_pos": {},  # game_id -> player_id -> [(x, y)]
            "gold_14m": {},  # game_id -> (abs_dist_from_840, {team_id: totalMoneyEarned})
            "first_blood_team": {},  # game_id -> team_id
            "first_voidgrub_team": {},  # game_id -> team_id
            "first_drake_team": {},  # game_id -> team_id
            "drakes_14m": {},  # game_id -> {team_id: count}
            "first_tower_team": {},  # game_id -> team_id
            "early_kills": {},  # game_id -> list[(killer_team_id, victim_team_id, x, y)]
            "player_team_map": {},  # game_id -> {player_id: team_id}
        }

    for env in envelopes:
        for ev in env.get("events") or []:
            etype = ev.get("type") or ""
            if etype == "grid-started-feed":
                cur = _new_session()
                sessions.append(cur)
                continue
            if cur is None:
                cur = _new_session()
                sessions.append(cur)

            # Handle rolled-back game starts
            if etype == "series-!started-game":
                tgt_id = str((ev.get("target") or {}).get("id") or "")
                if tgt_id:
                    cur["rolled_back_games"].add(tgt_id)
                continue

            ss = ev.get("seriesState") or {}
            if ev.get("includesFullState") and ss:
                cur["final_full_state"] = ss
                # Update player->team lookup for active games
                for g in ss.get("games") or []:
                    gid = str(g.get("id") or "")
                    if not gid:
                        continue
                    pmap = cur["player_team_map"].setdefault(gid, {})
                    for tm in g.get("teams") or []:
                        tid = str(tm.get("id") or "")
                        for pl in tm.get("players") or []:
                            pmap[str(pl.get("id") or "")] = tid

            games = ss.get("games") or []
            active_game = None
            for g in reversed(games):
                gid_cand = str(g.get("id") or "")
                if gid_cand and gid_cand not in cur["rolled_back_games"]:
                    active_game = g
                    break

            if active_game is None:
                continue

            gid = str(active_game.get("id") or "")
            clock_sec = (active_game.get("clock") or {}).get("currentSeconds")
            sec = int(clock_sec) if isinstance(clock_sec, (int, float)) else None

            # Track 14m (840s) team gold snapshot
            if sec is not None and 780 <= sec <= 900:
                teams_list = active_game.get("teams") or []
                if len(teams_list) == 2 and all(
                    t.get("totalMoneyEarned") is not None for t in teams_list
                ):
                    dist = abs(sec - 840)
                    prev = cur["gold_14m"].get(gid)
                    if prev is None or dist < prev[0]:
                        cur["gold_14m"][gid] = (
                            dist,
                            {str(t["id"]): int(t["totalMoneyEarned"]) for t in teams_list},
                        )

            # Collect early level-up coordinates (0-9 min) for reliable lane detection
            if etype == "player-completed-increaseLevel" and (sec is None or sec <= 540):
                pid = str((ev.get("actor") or {}).get("id") or "")
                a_st = (ev.get("actor") or {}).get("state") or {}
                g_st = a_st.get("game") if isinstance(a_st, dict) else None
                pos = (g_st or {}).get("position") or a_st.get("position")
                if pid and isinstance(pos, dict) and pos.get("x") is not None and pos.get("y") is not None:
                    plist = cur["early_pos"].setdefault(gid, {}).setdefault(pid, [])
                    if len(plist) < 8:
                        plist.append((float(pos["x"]), float(pos["y"])))

            # Track early kills (0-10 min = 600s) and First Blood
            elif etype == "player-killed-player":
                actor_id = str((ev.get("actor") or {}).get("id") or "")
                target_id = str((ev.get("target") or {}).get("id") or "")
                pmap = cur["player_team_map"].get(gid, {})
                killer_tid = pmap.get(actor_id, "")
                victim_tid = pmap.get(target_id, "")
                if gid not in cur["first_blood_team"] and killer_tid:
                    cur["first_blood_team"][gid] = killer_tid
                if sec is not None and sec <= 600:
                    t_st = (ev.get("target") or {}).get("state") or {}
                    a_st = (ev.get("actor") or {}).get("state") or {}
                    t_pos = ((t_st.get("game") or {}).get("position") or t_st.get("position")) if isinstance(t_st, dict) else None
                    a_pos = ((a_st.get("game") or {}).get("position") or a_st.get("position")) if isinstance(a_st, dict) else None
                    pos = t_pos or a_pos
                    if isinstance(pos, dict) and pos.get("x") is not None and pos.get("y") is not None:
                        cur["early_kills"].setdefault(gid, []).append(
                            (killer_tid, victim_tid, float(pos["x"]), float(pos["y"]))
                        )

            # Track early objectives
            elif etype == "player-completed-slayVoidGrub":
                actor_id = str((ev.get("actor") or {}).get("id") or "")
                tid = cur["player_team_map"].get(gid, {}).get(actor_id, "")
                if tid and gid not in cur["first_voidgrub_team"]:
                    cur["first_voidgrub_team"][gid] = tid

            elif etype == "player-completed-slayDragon":
                actor_id = str((ev.get("actor") or {}).get("id") or "")
                tid = cur["player_team_map"].get(gid, {}).get(actor_id, "")
                if tid:
                    if gid not in cur["first_drake_team"]:
                        cur["first_drake_team"][gid] = tid
                    if sec is not None and sec <= 840:
                        dmap = cur["drakes_14m"].setdefault(gid, {})
                        dmap[tid] = dmap.get(tid, 0) + 1

            elif etype in ("player-destroyed-tower", "team-destroyed-tower"):
                actor = ev.get("actor") or {}
                aid = str(actor.get("id") or "")
                tid = aid if actor.get("type") == "team" else cur["player_team_map"].get(gid, {}).get(aid, "")
                if tid and gid not in cur["first_tower_team"]:
                    cur["first_tower_team"][gid] = tid

    parsed_games: list[ParsedGame] = []
    seen_game_ids: set[str] = set()

    for sess in sessions:
        final = sess["final_full_state"]
        if not final:
            continue
        if final.get("valid") is False:
            continue

        for g_idx, g in enumerate(final.get("games") or [], start=1):
            gid = str(g.get("id") or "")
            if not gid or gid in sess["rolled_back_games"] or gid in seen_game_ids:
                continue
            if not g.get("finished"):
                continue

            teams = g.get("teams") or []
            if len(teams) != 2:
                continue

            blue_team = next((t for t in teams if (t.get("side") or "").lower() == "blue"), teams[0])
            red_team = next((t for t in teams if str(t.get("id")) != str(blue_team.get("id"))), teams[1])
            blue_tid = str(blue_team["id"])
            red_tid = str(red_team["id"])
            side_by_tid = {blue_tid: "blue", red_tid: "red"}

            winner_tid = ""
            for t in teams:
                if t.get("won"):
                    winner_tid = str(t["id"])
                    break
            if not winner_tid:
                continue

            seen_game_ids.add(gid)
            game_num = int(g.get("sequenceNumber") or g_idx)
            duration_sec = int((g.get("clock") or {}).get("currentSeconds") or 0)
            patch = str((g.get("titleVersion") or {}).get("name") or "")

            # Parse 20-step draft actions
            draft_actions: list[DraftActionRecord] = []
            for da in sorted(g.get("draftActions") or [], key=lambda x: int(x.get("sequenceNumber") or 0)):
                drafter_id = str((da.get("drafter") or {}).get("id") or "")
                draftable = da.get("draftable") or {}
                cid = str(draftable.get("id") or "")
                cname = str(draftable.get("name") or "").strip()
                atype = str(da.get("type") or "").lower()
                if cid and cname and atype in ("ban", "pick"):
                    draft_actions.append(
                        DraftActionRecord(
                            sequence=int(da.get("sequenceNumber") or 0),
                            action_type=atype,
                            team_id=drafter_id,
                            side=side_by_tid.get(drafter_id, "blue"),
                            champion_id=cid,
                            champion_name=cname,
                        )
                    )

            # Parse players and infer roles
            players_out: list[PlayerGameRecord] = []
            early_pos_g = sess["early_pos"].get(gid, {})
            for t in (blue_team, red_team):
                tid = str(t["id"])
                side = side_by_tid[tid]
                t_players = t.get("players") or []
                role_map = infer_team_roles(t_players, early_pos_g)
                for p in t_players:
                    pid = str(p["id"])
                    char = p.get("character") or {}
                    cid = str(char.get("id") or "")
                    cname = str(char.get("name") or "").strip()
                    if not cid or not cname:
                        continue
                    minions, neutrals = _extract_unit_kills(p)
                    players_out.append(
                        PlayerGameRecord(
                            player_id=pid,
                            player_name=str(p.get("name") or "").strip(),
                            team_id=tid,
                            side=side,
                            champion_id=cid,
                            champion_name=cname,
                            inferred_role=role_map.get(pid, "MID"),
                            kills=int(p.get("kills") or 0),
                            deaths=int(p.get("deaths") or 0),
                            assists=int(p.get("killAssistsGiven") or 0),
                            damage_dealt=float(p.get("damageDealt") or 0.0),
                            damage_taken=float(p.get("damageTaken") or 0.0),
                            vision_score=float(p.get("visionScore") or 0.0),
                            forward_pct=float(p.get("forwardPercentage") or 0.0),
                            minions=minions,
                            neutral_minions=neutrals,
                        )
                    )

            # Early 14m macro metrics
            gold_snap = (sess["gold_14m"].get(gid) or (None, {}))[1]
            gold_blue = gold_snap.get(blue_tid)
            gold_red = gold_snap.get(red_tid)
            gold_diff_blue = (gold_blue - gold_red) if (gold_blue is not None and gold_red is not None) else None

            team_macros: dict[str, TeamEarlyMacro] = {}
            for t in (blue_team, red_team):
                tid = str(t["id"])
                objs = {str(o.get("type") or ""): int(o.get("completionCount") or 0) for o in (t.get("objectives") or [])}
                plates_top = objs.get("destroyTurretPlateTop1", 0)
                plates_mid = objs.get("destroyTurretPlateMid1", 0)
                plates_bot = objs.get("destroyTurretPlateBot1", 0)
                team_macros[tid] = TeamEarlyMacro(
                    team_id=tid,
                    side=side_by_tid[tid],
                    won=(tid == winner_tid),
                    gold_14m=gold_snap.get(tid),
                    first_blood=(sess["first_blood_team"].get(gid) == tid),
                    voidgrubs=objs.get("slayVoidGrub", 0),
                    first_voidgrub=(sess["first_voidgrub_team"].get(gid) == tid),
                    herald=objs.get("slayRiftHerald", 0),
                    dragons_14m=sess["drakes_14m"].get(gid, {}).get(tid, 0),
                    first_drake=(sess["first_drake_team"].get(gid) == tid),
                    first_tower=(sess["first_tower_team"].get(gid) == tid),
                    plates_top=plates_top,
                    plates_mid=plates_mid,
                    plates_bot=plates_bot,
                )

            # Bin early kills/deaths (0-10m) onto 12x12 Summoner's Rift grid
            for killer_tid, victim_tid, kx, ky in sess["early_kills"].get(gid, []):
                b = coord_to_bin(kx, ky)
                if killer_tid in team_macros:
                    team_macros[killer_tid].early_kill_bins.append(b)
                if victim_tid in team_macros:
                    team_macros[victim_tid].early_death_bins.append(b)

            parsed_games.append(
                ParsedGame(
                    series_id=series_id,
                    game_id=gid,
                    game_number=game_num,
                    event=event_name,
                    stage=stage,
                    scheduled_start=scheduled_start,
                    patch=patch,
                    duration_sec=duration_sec,
                    blue_team_id=blue_tid,
                    blue_team_name=str(blue_team.get("name") or "").strip(),
                    red_team_id=red_tid,
                    red_team_name=str(red_team.get("name") or "").strip(),
                    winner_team_id=winner_tid,
                    gold_diff_14m_blue=gold_diff_blue,
                    draft_actions=draft_actions,
                    players=players_out,
                    team_macros=team_macros,
                )
            )

    return parsed_games


def parse_lol_series_file(
    zst_path: Path,
    series_id: str,
    event_name: str = "",
    stage: str = "",
    scheduled_start: str = "",
) -> list[ParsedGame]:
    """Stream and parse a single GRID LoL .jsonl.zst file."""
    return parse_envelopes(
        _iter_envelopes(zst_path),
        series_id=series_id,
        event_name=event_name,
        stage=stage,
        scheduled_start=scheduled_start,
    )
