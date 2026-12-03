import { describe, expect, it } from "vitest";
import {
  PRO_DRAFT_SEQUENCE,
  buildEarlyGameplan,
  computeCompProfile,
  evaluateTeamPoolCliffs,
  exportSeriesBriefMarkdown,
  getHardFearlessBurnedSet,
  recommendDraftOptions,
} from "./fearlessEngine";
import { ChampionData, CompletedGameRecord, TeamData } from "../types";

const sampleChamps: ChampionData[] = [
  {
    id: "c_azir",
    name: "Azir",
    primaryRole: "MID",
    roles: ["MID"],
    flexScore: 1,
    picks: 120,
    bans: 140,
    wins: 66,
    presencePct: 28.0,
    ebWinRate: 54.2,
    bluePickShare: 58,
    g1PickPct: 14,
    g2PickPct: 8,
    g3PlusPickPct: 3,
    fearlessDepth: 0.25,
    profile: { carry: 85, frontline: 25, engage: 70, vision: 45, earlySpike: 42 },
    synergies: [{ id: "c_wukong", name: "Wukong", games: 18, wr: 62, lift: 5.2 }],
    counters: [{ id: "c_ori", name: "Orianna", games: 22, wr: 58, lift: 4.1, sameLane: true }],
    counteredBy: [],
  },
  {
    id: "c_syndra",
    name: "Syndra",
    primaryRole: "MID",
    roles: ["MID"],
    flexScore: 1,
    picks: 60,
    bans: 30,
    wins: 33,
    presencePct: 12.0,
    ebWinRate: 53.0,
    bluePickShare: 48,
    g1PickPct: 3,
    g2PickPct: 5,
    g3PlusPickPct: 9,
    fearlessDepth: 2.8,
    profile: { carry: 82, frontline: 20, engage: 48, vision: 40, earlySpike: 60 },
    synergies: [],
    counters: [],
    counteredBy: [],
  },
  {
    id: "c_wukong",
    name: "Wukong",
    primaryRole: "JUNGLE",
    roles: ["JUNGLE", "TOP"],
    flexScore: 2,
    picks: 140,
    bans: 90,
    wins: 78,
    presencePct: 25.0,
    ebWinRate: 55.1,
    bluePickShare: 52,
    g1PickPct: 12,
    g2PickPct: 9,
    g3PlusPickPct: 5,
    fearlessDepth: 0.45,
    profile: { carry: 55, frontline: 78, engage: 86, vision: 55, earlySpike: 64 },
    synergies: [{ id: "c_azir", name: "Azir", games: 18, wr: 62, lift: 5.2 }],
    counters: [],
    counteredBy: [],
  },
  {
    id: "c_ksante",
    name: "K'Sante",
    primaryRole: "TOP",
    roles: ["TOP"],
    flexScore: 1,
    picks: 180,
    bans: 80,
    wins: 92,
    presencePct: 26.0,
    ebWinRate: 51.0,
    bluePickShare: 50,
    g1PickPct: 15,
    g2PickPct: 10,
    g3PlusPickPct: 6,
    fearlessDepth: 0.42,
    profile: { carry: 45, frontline: 94, engage: 72, vision: 35, earlySpike: 46 },
    synergies: [],
    counters: [],
    counteredBy: [],
  },
  {
    id: "c_ori",
    name: "Orianna",
    primaryRole: "MID",
    roles: ["MID"],
    flexScore: 1,
    picks: 95,
    bans: 50,
    wins: 48,
    presencePct: 16.0,
    ebWinRate: 50.4,
    bluePickShare: 51,
    g1PickPct: 8,
    g2PickPct: 7,
    g3PlusPickPct: 7,
    fearlessDepth: 0.88,
    profile: { carry: 76, frontline: 28, engage: 62, vision: 50, earlySpike: 50 },
    synergies: [],
    counters: [],
    counteredBy: [],
  },
];

const makeTeam = (id: string, name: string, midPool: Array<{ id: string; name: string; mastery: number }>): TeamData => ({
  id,
  name,
  region: "LCS",
  lastSeen: "2026-10-03T20:00:00Z",
  games: 40,
  wins: 25,
  winRate: 62.5,
  blueWinRate: 65,
  redWinRate: 60,
  roster: [
    { role: "TOP", playerId: `${id}_top`, playerName: "TopPlayer", uniqueChamps: 5, comfortDepth: 3, pool: [{ id: "c_ksante", name: "K'Sante", games: 8, wins: 5, ebWinRate: 56, mastery: 74, g1Games: 4, g3PlusGames: 1 }] },
    { role: "JUNGLE", playerId: `${id}_jg`, playerName: "JgPlayer", uniqueChamps: 5, comfortDepth: 3, pool: [{ id: "c_wukong", name: "Wukong", games: 10, wins: 7, ebWinRate: 60, mastery: 82, g1Games: 5, g3PlusGames: 2 }] },
    {
      role: "MID",
      playerId: `${id}_mid`,
      playerName: "MidPlayer",
      uniqueChamps: midPool.length,
      comfortDepth: midPool.length,
      pool: midPool.map((p) => ({ ...p, games: 6, wins: 4, ebWinRate: 58, g1Games: 3, g3PlusGames: 2 })),
    },
    { role: "BOT", playerId: `${id}_bot`, playerName: "BotPlayer", uniqueChamps: 4, comfortDepth: 3, pool: [] },
    { role: "SUPPORT", playerId: `${id}_sup`, playerName: "SupPlayer", uniqueChamps: 4, comfortDepth: 3, pool: [] },
  ],
  topBansByTeam: [],
  topBansAgainstTeam: [{ id: "c_azir", name: "Azir", count: 9 }],
  topBlueFirstPicks: [],
  earlyMacro: {
    sampleGames: 20,
    avgGoldDiff14m: 620,
    firstBloodPct: 55,
    avgVoidGrubs: 2.8,
    firstVoidGrubPct: 60,
    avgHerald: 0.65,
    avgDrakes14m: 0.7,
    firstDrakePct: 45,
    firstTowerPct: 60,
    plateShare: { top: 38, mid: 27, bot: 35 },
    earlyKillZoneShare: { top: 42, mid: 26, bot: 32 },
    killHeatmap: [[3, 2, 5]],
    deathHeatmap: [[8, 9, 4]],
  },
});

describe("PRO_DRAFT_SEQUENCE & Hard Fearless Engine", () => {
  it("defines the exact 20-step official LCS/LCK Ban/Pick sequence", () => {
    expect(PRO_DRAFT_SEQUENCE).toHaveLength(20);
    expect(PRO_DRAFT_SEQUENCE.filter((s) => s.type === "ban")).toHaveLength(10);
    expect(PRO_DRAFT_SEQUENCE.filter((s) => s.type === "pick")).toHaveLength(10);
    expect(PRO_DRAFT_SEQUENCE[6]).toMatchObject({ step: 7, side: "blue", type: "pick", label: "B1" });
    expect(PRO_DRAFT_SEQUENCE[19]).toMatchObject({ step: 20, side: "red", type: "pick", label: "R5" });
  });

  it("burns champions picked by BOTH teams across Games 1-5 and triggers Pool Cliff alerts", () => {
    const blue = makeTeam("c9", "Cloud9 Kia", [
      { id: "c_azir", name: "Azir", mastery: 78 },
      { id: "c_syndra", name: "Syndra", mastery: 72 },
      { id: "c_ori", name: "Orianna", mastery: 68 },
    ]);
    const red = makeTeam("tl", "Team Liquid Alienware", [
      { id: "c_azir", name: "Azir", mastery: 80 },
      { id: "c_ori", name: "Orianna", mastery: 70 },
    ]);

    const completed: CompletedGameRecord[] = [
      { gameNumber: 1, blueTeamId: "c9", redTeamId: "tl", winnerSide: "blue", bluePicks: ["c_azir"], redPicks: ["c_ksante"], blueBans: [], redBans: [] },
    ];
    const burned = getHardFearlessBurnedSet(completed);
    expect(burned.has("c_azir")).toBe(true);
    expect(burned.has("c_ksante")).toBe(true);

    // Red MID had 2 comfort picks (Azir, Orianna); with Azir burned, only 1 remains -> CRITICAL
    const redCliffs = evaluateTeamPoolCliffs(red, burned, []);
    const redMid = redCliffs.find((c) => c.role === "MID");
    expect(redMid?.remainingComfort).toBe(1);
    expect(redMid?.severity).toBe("CRITICAL");

    // Recommendations must never suggest burned champions
    const recs = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[6], // B1 pick
      gameNumber: 2,
      seriesFormat: "Bo5",
      blueTeam: blue,
      redTeam: red,
      completedGames: completed,
      currentActions: [],
      champions: sampleChamps,
    });
    expect(recs.some((r) => r.champion.id === "c_azir")).toBe(false);
    expect(recs.length).toBeGreaterThan(0);
  });

  it("synthesizes 3 early-14m macro gameplan calls and exports a Markdown coach brief", () => {
    const blue = makeTeam("c9", "Cloud9 Kia", [{ id: "c_syndra", name: "Syndra", mastery: 75 }]);
    const red = makeTeam("tl", "Team Liquid Alienware", [{ id: "c_ori", name: "Orianna", mastery: 70 }]);
    const cMap = new Map(sampleChamps.map((c) => [c.id, c]));
    const calls = buildEarlyGameplan(
      blue,
      red,
      computeCompProfile(["c_wukong", "c_syndra"], cMap),
      computeCompProfile(["c_ksante", "c_ori"], cMap)
    );
    expect(calls).toHaveLength(3);

    const md = exportSeriesBriefMarkdown({
      blueTeam: blue,
      redTeam: red,
      seriesFormat: "Bo5",
      gameNumber: 2,
      completedGames: [],
      currentActions: [{ step: 7, side: "blue", type: "pick", championId: "c_wukong" }],
      champions: sampleChamps,
    });
    expect(md).toContain("Cloud9 Kia (Blue) vs Team Liquid Alienware (Red)");
    expect(md).toContain("Wukong");
  });
});
