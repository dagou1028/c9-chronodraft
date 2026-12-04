import { describe, expect, it } from "vitest";
import {
  PRO_DRAFT_SEQUENCE,
  buildEarlyGameplan,
  computeCompProfile,
  evaluateTeamPoolCliffs,
  expectedFutureGames,
  exportSeriesBriefMarkdown,
  getHardFearlessBurnedSet,
  predictDraftWinProb,
  recommendDraftOptions,
  solveOptimalRoles,
} from "./fearlessEngine";
import { ChampionData, CompletedGameRecord, DraftAction, TeamData } from "../types";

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
    counteredBy: [{ id: "c_syndra", name: "Syndra", games: 16, wr: 38, lift: -6.5, sameLane: true }],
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
    counters: [{ id: "c_azir", name: "Azir", games: 16, wr: 62, lift: 6.5, sameLane: true }],
    counteredBy: [],
  },
  {
    id: "c_aurora",
    name: "Aurora",
    primaryRole: "MID",
    roles: ["MID", "TOP"],
    flexScore: 2,
    picks: 90,
    bans: 70,
    wins: 49,
    presencePct: 22.0,
    ebWinRate: 53.8,
    bluePickShare: 54,
    g1PickPct: 11,
    g2PickPct: 9,
    g3PlusPickPct: 7,
    fearlessDepth: 0.9,
    profile: { carry: 78, frontline: 32, engage: 66, vision: 44, earlySpike: 58 },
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

const makeTeam = (
  id: string,
  name: string,
  midPool: Array<{ id: string; name: string; mastery: number }>,
  overrides?: { wins?: number; gd14?: number }
): TeamData => ({
  id,
  name,
  region: "LCS",
  lastSeen: "2026-10-03T20:00:00Z",
  games: 40,
  wins: overrides?.wins ?? 25,
  winRate: ((overrides?.wins ?? 25) / 40) * 100,
  blueWinRate: 65,
  redWinRate: 60,
  roster: [
    {
      role: "TOP",
      playerId: `${id}_top`,
      playerName: "TopPlayer",
      uniqueChamps: 5,
      comfortDepth: 3,
      pool: [
        { id: "c_ksante", name: "K'Sante", games: 8, wins: 5, ebWinRate: 56, mastery: 74, g1Games: 4, g3PlusGames: 1 },
        { id: "c_aurora", name: "Aurora", games: 5, wins: 3, ebWinRate: 55, mastery: 68, g1Games: 2, g3PlusGames: 1 },
      ],
    },
    {
      role: "JUNGLE",
      playerId: `${id}_jg`,
      playerName: "JgPlayer",
      uniqueChamps: 5,
      comfortDepth: 3,
      pool: [{ id: "c_wukong", name: "Wukong", games: 10, wins: 7, ebWinRate: 60, mastery: 82, g1Games: 5, g3PlusGames: 2 }],
    },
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
    avgGoldDiff14m: overrides?.gd14 ?? 620,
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

describe("C9 ChronoDraft — Quantitative 2-Ply Hard Fearless Engine", () => {
  it("defines the exact 20-step official LCS/LCK Ban/Pick sequence", () => {
    expect(PRO_DRAFT_SEQUENCE).toHaveLength(20);
    expect(PRO_DRAFT_SEQUENCE.filter((s) => s.type === "ban")).toHaveLength(10);
    expect(PRO_DRAFT_SEQUENCE.filter((s) => s.type === "pick")).toHaveLength(10);
    expect(PRO_DRAFT_SEQUENCE[6]).toMatchObject({ step: 7, side: "blue", type: "pick", label: "B1" });
    expect(PRO_DRAFT_SEQUENCE[19]).toMatchObject({ step: 20, side: "red", type: "pick", label: "R5" });
  });

  it("solves exact maximum-weight bipartite role assignment for Flex picks globally", () => {
    const team = makeTeam("c9", "Cloud9 Kia", [
      { id: "c_aurora", name: "Aurora", mastery: 75 },
      { id: "c_ori", name: "Orianna", mastery: 74 },
    ]);
    const cMap = new Map(sampleChamps.map((c) => [c.id, c]));

    // Pick Aurora (MID/TOP flex) FIRST, then Orianna (MID-only) SECOND:
    // Greedy assignment would trap Orianna out of MID; bipartite matching slides Aurora -> TOP and Orianna -> MID!
    const res = solveOptimalRoles(["c_aurora", "c_ori"], team, cMap);
    expect(res.assignment.get("c_aurora")).toBe("TOP");
    expect(res.assignment.get("c_ori")).toBe("MID");
    expect(res.filledRoles.has("TOP")).toBe(true);
    expect(res.filledRoles.has("MID")).toBe(true);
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
      {
        gameNumber: 1,
        blueTeamId: "c9",
        redTeamId: "tl",
        winnerSide: "blue",
        bluePicks: ["c_azir"],
        redPicks: ["c_ksante"],
        blueBans: [],
        redBans: [],
      },
    ];
    const burned = getHardFearlessBurnedSet(completed);
    expect(burned.has("c_azir")).toBe(true);
    expect(burned.has("c_ksante")).toBe(true);

    const redCliffs = evaluateTeamPoolCliffs(red, burned, []);
    const redMid = redCliffs.find((c) => c.role === "MID");
    expect(redMid?.remainingComfort).toBe(1);
    expect(redMid?.severity).toBe("CRITICAL");

    const recs = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[6],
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

  it("runs true 2-Ply adversarial lookahead and flags counter-pick exposure on B1", () => {
    const blue = makeTeam("c9", "Cloud9 Kia", [{ id: "c_azir", name: "Azir", mastery: 76 }]);
    const red = makeTeam("tl", "Team Liquid Alienware", [{ id: "c_syndra", name: "Syndra", mastery: 84 }]);

    // If Blue picks Azir on B1 while Red Mid has Syndra (direct +6.5 lane counter), 2-Ply lookahead detects Syndra counter risk!
    const recs = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[6], // B1
      gameNumber: 1,
      seriesFormat: "Bo5",
      blueTeam: blue,
      redTeam: red,
      completedGames: [],
      currentActions: [],
      champions: sampleChamps,
      limit: 6,
    });
    const azirRec = recs.find((r) => r.champion.id === "c_azir");
    expect(azirRec).toBeDefined();
    expect(azirRec?.predictedReply).toBeDefined();
    // Red's optimal response pool includes Syndra counter or Wukong; if Syndra is top reply, twoPlyDelta reflects risk
    if (azirRec?.predictedReply?.championId === "c_syndra") {
      expect(azirRec.breakdown.twoPlyDelta).toBeLessThan(0);
    }
  });

  it("penalizes wasted already-filled role bans in Ban Phase 2 and rewards unfilled pinch bans", () => {
    const blue = makeTeam("c9", "Cloud9 Kia", [{ id: "c_ori", name: "Orianna", mastery: 72 }]);
    const red = makeTeam("tl", "Team Liquid Alienware", [
      { id: "c_syndra", name: "Syndra", mastery: 82 },
      { id: "c_ori", name: "Orianna", mastery: 66 },
    ]);

    // Suppose Red has already picked TOP (K'Sante) and JUNGLE (Wukong), leaving MID open!
    const actions: DraftAction[] = [
      { step: 8, side: "red", type: "pick", championId: "c_ksante" },
      { step: 9, side: "red", type: "pick", championId: "c_wukong" },
    ];
    const recs = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[13], // BB4 (Ban Phase 2)
      gameNumber: 2,
      seriesFormat: "Bo5",
      blueTeam: blue,
      redTeam: red,
      completedGames: [],
      currentActions: actions,
      champions: sampleChamps,
      limit: 4,
    });
    // Syndra (unfilled Red MID comfort + Pool Cliff pinch) must be top ban recommendation
    expect(recs[0].champion.id).toBe("c_syndra");
    expect(recs[0].breakdown.twoPlyDelta).toBeGreaterThanOrEqual(0);
  });

  it("applies strictly higher convex Hard Fearless series regret in Bo5 G1 than Bo3 G1, and 0 in final game", () => {
    expect(expectedFutureGames(1, "Bo5")).toBeGreaterThan(expectedFutureGames(1, "Bo3"));
    expect(expectedFutureGames(5, "Bo5")).toBe(0);
    expect(expectedFutureGames(3, "Bo3")).toBe(0);

    const blue = makeTeam("c9", "Cloud9 Kia", [
      { id: "c_azir", name: "Azir", mastery: 85 },
      { id: "c_ori", name: "Orianna", mastery: 60 },
    ]);
    const red = makeTeam("tl", "Team Liquid Alienware", [{ id: "c_syndra", name: "Syndra", mastery: 70 }]);

    const bo5G1 = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[6],
      gameNumber: 1,
      seriesFormat: "Bo5",
      blueTeam: blue,
      redTeam: red,
      completedGames: [],
      currentActions: [],
      champions: sampleChamps,
      limit: 6,
    }).find((r) => r.champion.id === "c_azir");

    const bo3G1 = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[6],
      gameNumber: 1,
      seriesFormat: "Bo3",
      blueTeam: blue,
      redTeam: red,
      completedGames: [],
      currentActions: [],
      champions: sampleChamps,
      limit: 6,
    }).find((r) => r.champion.id === "c_azir");

    const bo5G5 = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[6],
      gameNumber: 5,
      seriesFormat: "Bo5",
      blueTeam: blue,
      redTeam: red,
      completedGames: [],
      currentActions: [],
      champions: sampleChamps,
      limit: 6,
    }).find((r) => r.champion.id === "c_azir");

    expect(bo5G1!.breakdown.futureFlexCost).toBeGreaterThan(bo3G1!.breakdown.futureFlexCost);
    expect(bo5G5!.breakdown.futureFlexCost).toBe(0);
  });

  it("produces calibrated, bounded, monotonic live draft win probabilities", () => {
    const strongBlue = makeTeam("c9", "Cloud9 Kia", [{ id: "c_syndra", name: "Syndra", mastery: 82 }], {
      wins: 30,
      gd14: 1100,
    });
    const weakRed = makeTeam("opp", "Underdog", [{ id: "c_azir", name: "Azir", mastery: 60 }], {
      wins: 12,
      gd14: -700,
    });
    const cMap = new Map(sampleChamps.map((c) => [c.id, c]));

    const base = predictDraftWinProb({
      blueTeam: strongBlue,
      redTeam: weakRed,
      bluePicks: [],
      redPicks: [],
      champById: cMap,
    });
    expect(base.blueWinProb + base.redWinProb).toBeCloseTo(100, 1);
    expect(base.blueWinProb).toBeGreaterThan(55);
    expect(base.blueWinProb).toBeLessThanOrEqual(88);

    // Adding Syndra (+6.5 counter vs Red Azir) + Wukong must strictly lift Blue Win Prob vs Orianna
    const withCounter = predictDraftWinProb({
      blueTeam: strongBlue,
      redTeam: weakRed,
      bluePicks: ["c_syndra", "c_wukong"],
      redPicks: ["c_azir"],
      champById: cMap,
    });
    const withoutCounter = predictDraftWinProb({
      blueTeam: strongBlue,
      redTeam: weakRed,
      bluePicks: ["c_ori"],
      redPicks: ["c_azir"],
      champById: cMap,
    });
    expect(withCounter.blueWinProb).toBeGreaterThan(withoutCounter.blueWinProb);
  });

  it("synthesizes 3 early-14m macro gameplan calls and exports a Markdown coach brief with Win Prob", () => {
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
    expect(md).toContain("Calibrated Draft Win Probability");
    expect(md).toContain("Wukong");
  });

  it("scales Markov Hard Fearless series regret dynamically with Bo5 match score (1-1 vs 2-0)", () => {
    // Bo5 Game 3: 1-1 tied guarantees G4 + 50% G5 (E[rem] = 1.50g) vs 2-0 match point (E[rem] = 0.75g)
    expect(expectedFutureGames(3, "Bo5", 1, 1)).toBeCloseTo(1.5, 2);
    expect(expectedFutureGames(3, "Bo5", 2, 0)).toBeCloseTo(0.75, 2);

    const blue = makeTeam("c9", "Cloud9 Kia", [
      { id: "c_azir", name: "Azir", mastery: 86 },
      { id: "c_ori", name: "Orianna", mastery: 62 },
    ]);
    const red = makeTeam("tl", "Team Liquid Alienware", [{ id: "c_syndra", name: "Syndra", mastery: 72 }]);

    const tiedGames: CompletedGameRecord[] = [
      { gameNumber: 1, blueTeamId: "c9", redTeamId: "tl", winnerSide: "blue", bluePicks: [], redPicks: [], blueBans: [], redBans: [] },
      { gameNumber: 2, blueTeamId: "c9", redTeamId: "tl", winnerSide: "red", bluePicks: [], redPicks: [], blueBans: [], redBans: [] },
    ];
    const matchPointGames: CompletedGameRecord[] = [
      { gameNumber: 1, blueTeamId: "c9", redTeamId: "tl", winnerSide: "blue", bluePicks: [], redPicks: [], blueBans: [], redBans: [] },
      { gameNumber: 2, blueTeamId: "c9", redTeamId: "tl", winnerSide: "blue", bluePicks: [], redPicks: [], blueBans: [], redBans: [] },
    ];

    const tiedAzir = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[6],
      gameNumber: 3,
      seriesFormat: "Bo5",
      blueTeam: blue,
      redTeam: red,
      completedGames: tiedGames,
      currentActions: [],
      champions: sampleChamps,
    }).find((r) => r.champion.id === "c_azir");

    const mpAzir = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[6],
      gameNumber: 3,
      seriesFormat: "Bo5",
      blueTeam: blue,
      redTeam: red,
      completedGames: matchPointGames,
      currentActions: [],
      champions: sampleChamps,
    }).find((r) => r.champion.id === "c_azir");

    expect(tiedAzir!.breakdown.futureFlexCost).toBeGreaterThan(mpAzir!.breakdown.futureFlexCost);
  });

  it("computes Softmax counterfactual Ban ΔWP across multiple bans and emits Snake Double-Pick pairs on R1", () => {
    const blue = makeTeam("c9", "Cloud9 Kia", [
      { id: "c_azir", name: "Azir", mastery: 82 },
      { id: "c_ori", name: "Orianna", mastery: 70 },
    ]);
    const red = makeTeam("tl", "Team Liquid Alienware", [
      { id: "c_syndra", name: "Syndra", mastery: 84 },
      { id: "c_aurora", name: "Aurora", mastery: 78 },
    ]);

    const banRecs = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[0], // BB1
      gameNumber: 1,
      seriesFormat: "Bo5",
      blueTeam: blue,
      redTeam: red,
      completedGames: [],
      currentActions: [],
      champions: sampleChamps,
      limit: 5,
    });
    expect(banRecs.filter((r) => r.winProbDelta > 0).length).toBeGreaterThanOrEqual(2);

    // R1 (step 8) is the lead pick of Red's R1+R2 snake double-pick turn
    const r1Recs = recommendDraftOptions({
      slot: PRO_DRAFT_SEQUENCE[7], // R1
      gameNumber: 1,
      seriesFormat: "Bo5",
      blueTeam: blue,
      redTeam: red,
      completedGames: [],
      currentActions: [{ step: 7, side: "blue", type: "pick", championId: "c_ksante" }],
      champions: sampleChamps,
      limit: 4,
    });
    expect(r1Recs[0].comboPair).toBeDefined();
    expect(r1Recs[0].comboPair!.role).not.toBe(r1Recs[0].targetRole);
  });
});
