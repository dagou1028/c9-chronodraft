"""Unit tests for GRID LoL streaming parser, Empirical Bayes analytics, and zero-data-leak gate."""
from __future__ import annotations

import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from etl.analytics import (
    _is_placeholder_player,
    _roc_auc,
    build_aggregate_bundle,
    calibrate_draft_win_model,
    empirical_bayes_rate,
)
from etl.grid_parser import coord_to_bin, infer_team_roles, parse_envelopes
from scripts.verify_no_data_leak import check_paths


def _make_player(pid: str, name: str, cid: str, cname: str, minions: int, neutrals: int, vis: float) -> dict:
    return {
        "id": pid,
        "name": name,
        "character": {"id": cid, "name": cname},
        "kills": 3,
        "deaths": 2,
        "killAssistsGiven": 5,
        "damageDealt": 150000,
        "damageTaken": 18000,
        "visionScore": vis,
        "forwardPercentage": 35.0,
        "unitKills": [
            {"unitName": "minion", "count": minions},
            {"unitName": "neutralMinion", "count": neutrals},
        ],
    }


def _make_full_game(game_id: str, seq_num: int, winner_side: str = "blue", finished: bool = True) -> dict:
    blue_players = [
        _make_player("p1", "Thanatos", "c_ksante", "K'Sante", 260, 2, 32.0),
        _make_player("p2", "Blaber", "c_wukong", "Wukong", 20, 230, 58.0),
        _make_player("p3", "Loki ", "c_syndra", "Syndra", 295, 1, 45.0),
        _make_player("p4", "Tactical", "c_lucian", "Lucian", 310, 4, 40.0),
        _make_player("p5", "Vulcan", "c_rakan", "Rakan", 28, 0, 128.0),
    ]
    red_players = [
        _make_player("p6", "Morgan", "c_rumble", "Rumble", 270, 3, 41.0),
        _make_player("p7", "Josedeodo", "c_vi", "Vi", 22, 225, 55.0),
        _make_player("p8", "Quid", "c_viktor", "Viktor", 300, 0, 42.0),
        _make_player("p9", "Yeon", "c_jhin", "Jhin", 280, 2, 31.0),
        _make_player("p10", "CoreJJ", "c_alistar", "Alistar", 31, 0, 134.0),
    ]
    return {
        "id": game_id,
        "sequenceNumber": seq_num,
        "finished": finished,
        "clock": {"currentSeconds": 1820},
        "titleVersion": {"name": "16.18"},
        "draftActions": [
            {"sequenceNumber": 1, "type": "ban", "drafter": {"id": "47351"}, "draftable": {"id": "c_azir", "name": "Azir"}},
            {"sequenceNumber": 2, "type": "ban", "drafter": {"id": "47363"}, "draftable": {"id": "c_ori", "name": "Orianna"}},
            {"sequenceNumber": 7, "type": "pick", "drafter": {"id": "47351"}, "draftable": {"id": "c_wukong", "name": "Wukong"}},
        ],
        "teams": [
            {
                "id": "47351",
                "name": "Cloud9 Kia",
                "side": "blue",
                "won": winner_side == "blue",
                "objectives": [
                    {"type": "slayVoidGrub", "completionCount": 3},
                    {"type": "destroyTurretPlateTop1", "completionCount": 4},
                ],
                "players": blue_players,
            },
            {
                "id": "47363",
                "name": "Team Liquid Alienware",
                "side": "red",
                "won": winner_side == "red",
                "objectives": [
                    {"type": "slayVoidGrub", "completionCount": 0},
                    {"type": "destroyTurretPlateBot1", "completionCount": 3},
                ],
                "players": red_players,
            },
        ],
    }


def test_role_inference_handles_arbitrary_slot_order() -> None:
    players = _make_full_game("g1", 1)["teams"][0]["players"]
    # Shuffle order intentionally (Support first, Top last)
    shuffled = [players[4], players[3], players[1], players[2], players[0]]
    early_pos = {
        "p1": [(1800.0, 12200.0)],  # TOP (y-x = +10400)
        "p2": [(6800.0, 8200.0)],   # JUNGLE
        "p3": [(7400.0, 7200.0)],   # MID (y-x = -200)
        "p4": [(12900.0, 2600.0)],  # BOT (y-x = -10300)
        "p5": [(13100.0, 2400.0)],  # SUPPORT
    }
    roles = infer_team_roles(shuffled, early_pos)
    assert roles == {
        "p1": "TOP",
        "p2": "JUNGLE",
        "p3": "MID",
        "p4": "BOT",
        "p5": "SUPPORT",
    }


def test_parse_envelopes_handles_rollback_multisession_and_invalid() -> None:
    g_abandoned = _make_full_game("g-abandoned", 1)
    g_real = _make_full_game("g-real-1", 1)
    envelopes = [
        # Session 1: valid, contains an abandoned game that gets rolled back + real game
        {"events": [{"type": "grid-started-feed"}]},
        {
            "events": [
                {
                    "type": "series-started-game",
                    "includesFullState": True,
                    "seriesState": {"valid": True, "games": [g_abandoned]},
                }
            ]
        },
        {"events": [{"type": "series-!started-game", "target": {"id": "g-abandoned"}}]},
        {
            "events": [
                {
                    "type": "player-completed-increaseLevel",
                    "actor": {"id": "p1", "state": {"game": {"position": {"x": 1800.0, "y": 12200.0}}}},
                    "seriesState": {"games": [{"id": "g-real-1", "clock": {"currentSeconds": 240}}]},
                },
                {
                    "type": "player-completed-increaseLevel",
                    "actor": {"id": "p3", "state": {"game": {"position": {"x": 7400.0, "y": 7300.0}}}},
                    "seriesState": {"games": [{"id": "g-real-1", "clock": {"currentSeconds": 240}}]},
                },
                {
                    "type": "player-completed-increaseLevel",
                    "actor": {"id": "p4", "state": {"game": {"position": {"x": 12800.0, "y": 2400.0}}}},
                    "seriesState": {"games": [{"id": "g-real-1", "clock": {"currentSeconds": 240}}]},
                },
            ]
        },
        {
            "events": [
                {
                    "type": "game-state-tick",
                    "includesFullState": True,
                    "seriesState": {"valid": True, "games": [g_real]},
                },
                {
                    "type": "player-killed-player",
                    "actor": {"id": "p2", "state": {"game": {"position": {"x": 11000.0, "y": 4000.0}}}},
                    "target": {"id": "p9", "state": {"game": {"position": {"x": 11200.0, "y": 3900.0}}}},
                    "seriesState": {"games": [{"id": "g-real-1", "clock": {"currentSeconds": 340}}]},
                },
                {
                    "type": "player-completed-slayVoidGrub",
                    "actor": {"id": "p2"},
                    "seriesState": {"games": [{"id": "g-real-1", "clock": {"currentSeconds": 420}}]},
                },
                {
                    "type": "tick-14m",
                    "seriesState": {
                        "games": [
                            {
                                "id": "g-real-1",
                                "clock": {"currentSeconds": 840},
                                "teams": [
                                    {"id": "47351", "totalMoneyEarned": 26100},
                                    {"id": "47363", "totalMoneyEarned": 24800},
                                ],
                            }
                        ]
                    },
                },
            ]
        },
        # Session 2: invalid fragment (like series 2885343) — must be ignored
        {"events": [{"type": "grid-started-feed"}]},
        {
            "events": [
                {
                    "type": "series-ended-game",
                    "includesFullState": True,
                    "seriesState": {"valid": False, "games": [_make_full_game("g-invalid", 2)]},
                }
            ]
        },
    ]

    parsed = parse_envelopes(envelopes, series_id="999999", event_name="LCS - Split 3 2026", scheduled_start="2026-09-27T20:00:00Z")
    assert len(parsed) == 1
    g = parsed[0]
    assert g.game_id == "g-real-1"
    assert g.gold_diff_14m_blue == 1300
    assert g.team_macros["47351"].first_blood is True
    assert g.team_macros["47351"].first_voidgrub is True
    assert len(g.team_macros["47351"].early_kill_bins) == 1
    # Verify trailing space trimmed on Loki
    loki = next(p for p in g.players if p.player_id == "p3")
    assert loki.player_name == "Loki"
    assert loki.inferred_role == "MID"


def test_empirical_bayes_shrinkage_and_aggregation() -> None:
    # 1-0 record should shrink strongly toward 0.50, not sit at 100%
    small = empirical_bayes_rate(1, 1, prior_mean=0.5, prior_strength=12.0)
    large = empirical_bayes_rate(20, 25, prior_mean=0.5, prior_strength=12.0)
    assert 0.50 < small < 0.56
    assert large > small

    # Build 4 synthetic games to trigger team inclusion
    parsed = []
    for idx in range(1, 5):
        envelopes = [
            {
                "events": [
                    {
                        "type": "series-ended-game",
                        "includesFullState": True,
                        "seriesState": {"valid": True, "games": [_make_full_game(f"g-{idx}", idx, winner_side="blue" if idx % 2 else "red")]},
                    }
                ]
            }
        ]
        parsed.extend(parse_envelopes(envelopes, series_id=f"s-{idx}", event_name="LCS - Split 3 2026", scheduled_start="2026-09-27T20:00:00Z"))

    bundle = build_aggregate_bundle(parsed)
    assert bundle["meta_summary"]["validGamesCount"] == 4
    assert bundle["meta_summary"]["cloud9TeamId"] == "47351"
    assert len(bundle["teams"]) == 2
    assert bundle["teams"][0]["name"] == "Cloud9 Kia"


def test_coord_to_bin_bounds() -> None:
    assert coord_to_bin(0.0, 14700.0) == (0, 0)      # Top-left corner
    assert coord_to_bin(15000.0, -300.0) == (11, 11) # Bottom-right corner


def test_zero_data_leak_guardrail() -> None:
    safe_paths = ["etl/grid_parser.py", "web/public/data/teams.json", "README.md"]
    assert check_paths(safe_paths) == []

    bad_paths = [
        "stl-hackathon-2026-grid-starter/lol/series.csv",
        "data/events_3000374_grid.jsonl.zst",
        "meta/games.csv",
        "cache/lol.duckdb",
        "extracts/games.parquet",
    ]
    assert len(check_paths(bad_paths)) == len(bad_paths)


def test_roc_auc_and_causal_draft_calibration() -> None:
    assert _roc_auc([0.0, 0.0, 1.0, 1.0], [0.1, 0.2, 0.8, 0.9]) == 1.0
    assert _roc_auc([0.0, 1.0, 0.0, 1.0], [0.5, 0.5, 0.5, 0.5]) == 0.5

    # Build 60 synthetic chronological games where Blue wins consistently when ahead in 14m gold
    parsed = []
    for idx in range(1, 61):
        blue_wins = (idx % 3) != 0
        game = _make_full_game(f"cal-{idx}", idx, winner_side="blue" if blue_wins else "red")
        envelopes = [
            {
                "events": [
                    {
                        "type": "tick-14m",
                        "seriesState": {
                            "games": [
                                {
                                    "id": f"cal-{idx}",
                                    "clock": {"currentSeconds": 840},
                                    "teams": [
                                        {"id": "47351", "totalMoneyEarned": 26500 if blue_wins else 23500},
                                        {"id": "47363", "totalMoneyEarned": 24000 if blue_wins else 26000},
                                    ],
                                }
                            ]
                        },
                    },
                    {
                        "type": "series-ended-game",
                        "includesFullState": True,
                        "seriesState": {"valid": True, "games": [game]},
                    },
                ]
            }
        ]
        parsed.extend(
            parse_envelopes(
                envelopes,
                series_id=f"cal-s-{idx}",
                event_name="LCS - Split 3 2026",
                scheduled_start=f"2026-08-{(idx % 28) + 1:02d}T20:00:00Z",
            )
        )

    model, elo_map, ewma_gd14 = calibrate_draft_win_model(parsed)
    assert model["trainGames"] > 0
    assert model["holdoutGames"] > 0
    assert 0.0 <= model["holdoutAuc"] <= 1.0
    assert "eloDiff" in model["weights"]
    assert "earlyMacro" in model["weights"]
    assert len(model["ablation"]) == 4
    assert "47351" in elo_map and "47363" in elo_map
    assert "47351" in ewma_gd14


def test_placeholder_stage_account_filter() -> None:
    assert _is_placeholder_player("LECTest1") is True
    assert _is_placeholder_player("LCSTest2") is True
    assert _is_placeholder_player("BrokenBlade") is False
    assert _is_placeholder_player("Blaber") is False
