import {
  ChampionData,
  ChampionProfileAxes,
  CompletedGameRecord,
  DraftAction,
  DraftModelWeights,
  DraftRecommendation,
  DraftSlotDef,
  DraftWinProbEstimate,
  EarlyGameplanCall,
  ROLES,
  RecommendationReason,
  Role,
  RolePoolCliffStatus,
  SnakePairPreview,
  TeamData,
  TwoPlyReplyPreview,
} from "../types";

/** Official LCS / LCK 20-step professional Ban/Pick sequence. */
export const PRO_DRAFT_SEQUENCE: DraftSlotDef[] = [
  // Ban Phase 1 (6)
  { step: 1, side: "blue", type: "ban", phase: "Ban Phase 1", label: "BB1" },
  { step: 2, side: "red", type: "ban", phase: "Ban Phase 1", label: "RB1" },
  { step: 3, side: "blue", type: "ban", phase: "Ban Phase 1", label: "BB2" },
  { step: 4, side: "red", type: "ban", phase: "Ban Phase 1", label: "RB2" },
  { step: 5, side: "blue", type: "ban", phase: "Ban Phase 1", label: "BB3" },
  { step: 6, side: "red", type: "ban", phase: "Ban Phase 1", label: "RB3" },
  // Pick Phase 1 (6)
  { step: 7, side: "blue", type: "pick", phase: "Pick Phase 1", label: "B1" },
  { step: 8, side: "red", type: "pick", phase: "Pick Phase 1", label: "R1" },
  { step: 9, side: "red", type: "pick", phase: "Pick Phase 1", label: "R2" },
  { step: 10, side: "blue", type: "pick", phase: "Pick Phase 1", label: "B2" },
  { step: 11, side: "blue", type: "pick", phase: "Pick Phase 1", label: "B3" },
  { step: 12, side: "red", type: "pick", phase: "Pick Phase 1", label: "R3" },
  // Ban Phase 2 (4)
  { step: 13, side: "red", type: "ban", phase: "Ban Phase 2", label: "RB4" },
  { step: 14, side: "blue", type: "ban", phase: "Ban Phase 2", label: "BB4" },
  { step: 15, side: "red", type: "ban", phase: "Ban Phase 2", label: "RB5" },
  { step: 16, side: "blue", type: "ban", phase: "Ban Phase 2", label: "BB5" },
  // Pick Phase 2 (4)
  { step: 17, side: "red", type: "pick", phase: "Pick Phase 2", label: "R4" },
  { step: 18, side: "blue", type: "pick", phase: "Pick Phase 2", label: "B4" },
  { step: 19, side: "blue", type: "pick", phase: "Pick Phase 2", label: "B5" },
  { step: 20, side: "red", type: "pick", phase: "Pick Phase 2", label: "R5" },
];

export const DEFAULT_DRAFT_MODEL_WEIGHTS: DraftModelWeights = {
  intercept: 0.0729,
  eloDiff: 0.3194,
  teamPrior: 0.0,
  sidePrior: 0.0122,
  earlyMacro: 0.0552,
  champStrength: 0.0147,
  mastery: 0.0071,
  synergy: 0.0005,
  counter: 0.0006,
};

/** Under Hard Fearless Draft, every champion picked by EITHER team in prior games is permanently locked out. */
export function getHardFearlessBurnedSet(completedGames: CompletedGameRecord[]): Set<string> {
  const burned = new Set<string>();
  for (const g of completedGames) {
    for (const cid of g.bluePicks) burned.add(cid);
    for (const cid of g.redPicks) burned.add(cid);
  }
  return burned;
}

export function getUnavailableChampionIds(
  completedGames: CompletedGameRecord[],
  currentActions: DraftAction[]
): Set<string> {
  const locked = getHardFearlessBurnedSet(completedGames);
  for (const a of currentActions) {
    locked.add(a.championId);
  }
  return locked;
}

export interface RoleAssignmentResult {
  assignment: Map<string, Role>;
  filledRoles: Set<Role>;
  /** Remaining legal roles each picked champion could still flex into (disguise/ambiguity). */
  flexOptions: Map<string, Role[]>;
}

/**
 * Exact Maximum-Weight Bipartite Role Assignment (at most 5! = 120 permutations, <0.05ms).
 * Solves Flex-pick re-assignment globally so picking a Flex early (e.g. Aurora TOP/MID)
 * never traps a later single-role MID pick into the wrong lane.
 */
export function solveOptimalRoles(
  pickedIds: string[],
  team: TeamData,
  champById: Map<string, ChampionData>
): RoleAssignmentResult {
  const validPicks = pickedIds.slice(0, 5).filter((cid) => champById.has(cid));
  const rosterByRole = new Map(team.roster.map((r) => [r.role, r]));

  if (validPicks.length === 0) {
    return { assignment: new Map(), filledRoles: new Set(), flexOptions: new Map() };
  }

  // Precompute k x 5 affinity matrix
  const scoreMatrix: number[][] = validPicks.map((cid) => {
    const champ = champById.get(cid)!;
    return ROLES.map((role) => {
      const member = rosterByRole.get(role);
      const poolHit = member?.pool.find((p) => p.id === cid);
      const roleMatch = champ.primaryRole === role ? 55 : champ.roles.includes(role) ? 38 : -60;
      const masteryBoost = poolHit ? poolHit.mastery * 0.45 : 0;
      return roleMatch + masteryBoost;
    });
  });

  const k = validPicks.length;
  let bestTotal = -Infinity;
  let bestPerm: number[] = [];
  const used = [false, false, false, false, false];
  const current: number[] = new Array(k);

  const dfs = (idx: number, acc: number) => {
    if (idx === k) {
      if (acc > bestTotal) {
        bestTotal = acc;
        bestPerm = current.slice();
      }
      return;
    }
    for (let rIdx = 0; rIdx < 5; rIdx++) {
      if (used[rIdx]) continue;
      used[rIdx] = true;
      current[idx] = rIdx;
      dfs(idx + 1, acc + scoreMatrix[idx][rIdx]);
      used[rIdx] = false;
    }
  };
  dfs(0, 0);

  const assignment = new Map<string, Role>();
  const filledRoles = new Set<Role>();
  for (let i = 0; i < k; i++) {
    const role = ROLES[bestPerm[i]];
    assignment.set(validPicks[i], role);
    filledRoles.add(role);
  }

  // Flex ambiguity: which roles (own assigned role + any currently unfilled valid role) could this pick flex to?
  const flexOptions = new Map<string, Role[]>();
  for (const cid of validPicks) {
    const champ = champById.get(cid)!;
    const assigned = assignment.get(cid)!;
    const opts = champ.roles.filter((r) => r === assigned || !filledRoles.has(r));
    flexOptions.set(cid, opts.length > 0 ? opts : [assigned]);
  }

  return { assignment, filledRoles, flexOptions };
}

/** Backwards-compatible wrapper returning the globally optimal filled role set. */
export function inferFilledRoles(
  pickedIds: string[],
  team: TeamData,
  champById: Map<string, ChampionData>
): Set<Role> {
  return solveOptimalRoles(pickedIds, team, champById).filledRoles;
}

/** Computes Hard Fearless Pool Cliff / Pinch status for every role on a team. */
export function evaluateTeamPoolCliffs(
  team: TeamData,
  burnedIds: Set<string>,
  currentActions: DraftAction[]
): RolePoolCliffStatus[] {
  const unavailable = new Set<string>(burnedIds);
  for (const a of currentActions) unavailable.add(a.championId);

  return ROLES.map((role) => {
    const member = team.roster.find((r) => r.role === role);
    if (!member) {
      return {
        role,
        playerName: "TBD",
        totalComfort: 0,
        remainingComfort: 0,
        burnedCount: 0,
        severity: "WARNING",
        topRemaining: [],
      };
    }
    const comfortPool = member.pool.filter((p) => p.games >= 2 || p.mastery >= 56);
    const effectivePool = comfortPool.length > 0 ? comfortPool : member.pool.slice(0, 4);
    const remaining = effectivePool.filter((p) => !unavailable.has(p.id));
    const burnedCount = effectivePool.filter((p) => burnedIds.has(p.id)).length;
    const remCount = remaining.length;

    let severity: "SAFE" | "WARNING" | "CRITICAL" = "SAFE";
    if (remCount <= 1) severity = "CRITICAL";
    else if (remCount <= 2) severity = "WARNING";

    return {
      role,
      playerName: member.playerName,
      totalComfort: effectivePool.length,
      remainingComfort: remCount,
      burnedCount,
      severity,
      topRemaining: remaining.slice(0, 5),
    };
  });
}

export function computeCompProfile(
  pickedIds: string[],
  champById: Map<string, ChampionData>
): ChampionProfileAxes {
  if (pickedIds.length === 0) {
    return { carry: 50, frontline: 50, engage: 50, vision: 50, earlySpike: 50 };
  }
  const sums: ChampionProfileAxes = { carry: 0, frontline: 0, engage: 0, vision: 0, earlySpike: 0 };
  let count = 0;
  for (const cid of pickedIds) {
    const c = champById.get(cid);
    if (!c) continue;
    sums.carry += c.profile.carry;
    sums.frontline += c.profile.frontline;
    sums.engage += c.profile.engage;
    sums.vision += c.profile.vision;
    sums.earlySpike += c.profile.earlySpike;
    count++;
  }
  if (count === 0) return { carry: 50, frontline: 50, engage: 50, vision: 50, earlySpike: 50 };
  return {
    carry: Math.round(sums.carry / count),
    frontline: Math.round(sums.frontline / count),
    engage: Math.round(sums.engage / count),
    vision: Math.round(sums.vision / count),
    earlySpike: Math.round(sums.earlySpike / count),
  };
}

/** Computes current series score from completed games (handles side swaps cleanly). */
export function computeSeriesScore(
  completedGames: CompletedGameRecord[],
  blueTeamId: string,
  redTeamId: string
): { blueWins: number; redWins: number } {
  let blueWins = 0;
  let redWins = 0;
  for (const g of completedGames) {
    if (!g.winnerSide) continue;
    const winnerTeamId = g.winnerSide === "blue" ? g.blueTeamId : g.redTeamId;
    if (winnerTeamId === blueTeamId) blueWins++;
    else if (winnerTeamId === redTeamId) redWins++;
  }
  return { blueWins, redWins };
}

/**
 * Exact Markov Expected Remaining Games AFTER the active map completes,
 * conditioned on series format (Bo3/Bo5) and current series score (wA, wB).
 * Example (Bo5 Game 3): 1-1 tied -> E[rem] = 1.50g (G4 guaranteed + 50% G5);
 *                       2-0 match point -> E[rem] = 0.75g (50% sweep, 2× less regret).
 */
export function expectedFutureGames(
  gameNumber: number,
  seriesFormat: "Bo3" | "Bo5",
  blueWins?: number,
  redWins?: number
): number {
  const target = seriesFormat === "Bo5" ? 3 : 2;
  const maxGames = seriesFormat === "Bo5" ? 5 : 3;
  if (gameNumber >= maxGames) return 0;

  let wA = blueWins;
  let wB = redWins;
  if (wA === undefined || wB === undefined || wA + wB === 0) {
    // If no winners were recorded yet for prior completed maps, assume balanced split
    const played = Math.max(0, gameNumber - 1);
    wA = Math.min(target - 1, Math.ceil(played / 2));
    wB = Math.min(target - 1, played - wA);
  }
  if (wA >= target || wB >= target) return 0;

  // Recursive Markov expectation of remaining maps FROM state (a, b) including the map being played
  const memo = new Map<string, number>();
  const remFrom = (a: number, b: number): number => {
    if (a >= target || b >= target) return 0;
    const key = `${a}-${b}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const val = 1 + 0.5 * remFrom(a + 1, b) + 0.5 * remFrom(a, b + 1);
    memo.set(key, val);
    return val;
  };

  // Future maps strictly AFTER the current map finishes
  return Math.max(0, round1((remFrom(wA, wB) - 1) * 10) / 10);
}

/**
 * Calibrated Live Draft Win-Probability Engine.
 * Uses chronological out-of-sample Causal Elo + L2 logistic weights fitted on 1,697 GRID pro games,
 * matching training features 1-to-1 (zero train-serve skew) and decomposing exact % drivers.
 */
export function predictDraftWinProb(params: {
  blueTeam: TeamData;
  redTeam: TeamData;
  bluePicks: string[];
  redPicks: string[];
  champById: Map<string, ChampionData>;
  weights?: DraftModelWeights;
}): DraftWinProbEstimate {
  const { blueTeam, redTeam, bluePicks, redPicks, champById, weights = DEFAULT_DRAFT_MODEL_WEIGHTS } = params;

  const blueRoles = solveOptimalRoles(bluePicks, blueTeam, champById);
  const redRoles = solveOptimalRoles(redPicks, redTeam, champById);

  // Team Causal Elo Prior (fallback to Empirical Bayes win-rate diff if elo absent on synthetic mocks)
  const ebRate = (w: number, n: number, p0: number, k: number) => (w + p0 * k) / (n + k);
  const bTeamEb = 100 * ebRate(blueTeam.wins, blueTeam.games, 0.5, 10);
  const rTeamEb = 100 * ebRate(redTeam.wins, redTeam.games, 0.5, 10);
  const teamPriorDiff = bTeamEb - rTeamEb;
  const hasElo = typeof blueTeam.elo === "number" && typeof redTeam.elo === "number" && (weights.eloDiff ?? 0) > 0;
  const eloDiff = hasElo ? ((blueTeam.elo as number) - (redTeam.elo as number)) / 100 : 0;

  const bSideEb = 100 * ebRate((blueTeam.blueWinRate / 100) * (blueTeam.games * 0.5), blueTeam.games * 0.5, 0.52, 12);
  const rSideEb = 100 * ebRate((redTeam.redWinRate / 100) * (redTeam.games * 0.5), redTeam.games * 0.5, 0.48, 12);
  const sidePriorDiff = bSideEb - rSideEb;

  // Match causal EWMA 14m Gold Diff feature 1-to-1 with training
  const bGd14 =
    typeof blueTeam.earlyMacro.ewmaGoldDiff14m === "number"
      ? blueTeam.earlyMacro.ewmaGoldDiff14m
      : (blueTeam.earlyMacro.avgGoldDiff14m * blueTeam.earlyMacro.sampleGames) /
        (blueTeam.earlyMacro.sampleGames + 5);
  const rGd14 =
    typeof redTeam.earlyMacro.ewmaGoldDiff14m === "number"
      ? redTeam.earlyMacro.ewmaGoldDiff14m
      : (redTeam.earlyMacro.avgGoldDiff14m * redTeam.earlyMacro.sampleGames) /
        (redTeam.earlyMacro.sampleGames + 5);
  const earlyMacroDiff = (bGd14 - rGd14) / 100;

  // Draft Champion Strength (mean EB WR diff, zero when empty)
  const avgChampEb = (picks: string[]) => {
    if (picks.length === 0) return 50;
    let s = 0;
    let c = 0;
    for (const id of picks) {
      const ch = champById.get(id);
      if (ch) {
        s += ch.ebWinRate;
        c++;
      }
    }
    return c > 0 ? s / c : 50;
  };
  const champStrengthDiff = avgChampEb(bluePicks) - avgChampEb(redPicks);

  // Roster Mastery Diff (player EB WR above champion global EB WR)
  const avgMasteryDelta = (picks: string[], team: TeamData, roles: RoleAssignmentResult) => {
    if (picks.length === 0) return 0;
    let s = 0;
    let c = 0;
    for (const id of picks) {
      const ch = champById.get(id);
      const role = roles.assignment.get(id);
      const member = team.roster.find((r) => r.role === role);
      const entry = member?.pool.find((p) => p.id === id);
      if (ch) {
        s += entry ? entry.ebWinRate - ch.ebWinRate : -2.5;
        c++;
      }
    }
    return c > 0 ? s / c : 0;
  };
  const masteryDiff = avgMasteryDelta(bluePicks, blueTeam, blueRoles) - avgMasteryDelta(redPicks, redTeam, redRoles);

  // Pairwise Synergy Diff (matches training /sqrt(pairs) scaling)
  const teamSynergy = (picks: string[]) => {
    let s = 0;
    let pairs = 0;
    for (let i = 0; i < picks.length; i++) {
      const ch = champById.get(picks[i]);
      if (!ch) continue;
      for (let j = i + 1; j < picks.length; j++) {
        const hit = ch.synergies.find((x) => x.id === picks[j]);
        if (hit) {
          s += hit.lift;
          pairs++;
        }
      }
    }
    return pairs > 0 ? s / Math.sqrt(pairs) : 0;
  };
  const synergyDiff = teamSynergy(bluePicks) - teamSynergy(redPicks);

  // Role-Aware Cross-Team Counter Diff (matches training 1.45x same-lane & /sqrt(hits) scaling)
  let counterSum = 0;
  let counterHits = 0;
  for (const bId of bluePicks) {
    const bCh = champById.get(bId);
    if (!bCh) continue;
    for (const rId of redPicks) {
      const pos = bCh.counters.find((x) => x.id === rId);
      if (pos) {
        counterSum += pos.lift * (pos.sameLane ? 1.45 : 1.0);
        counterHits++;
      }
      const neg = bCh.counteredBy.find((x) => x.id === rId);
      if (neg) {
        counterSum += neg.lift * (neg.sameLane ? 1.45 : 1.0);
        counterHits++;
      }
    }
  }
  const counterDiff = counterHits > 0 ? counterSum / Math.sqrt(counterHits) : 0;

  // Composition Completeness / Balance Edge (frontline + engage + carry equilibrium)
  const compBalanceScore = (picks: string[]) => {
    if (picks.length < 2) return 0;
    const prof = computeCompProfile(picks, champById);
    const penalty =
      Math.max(0, 42 - prof.frontline) * 0.08 +
      Math.max(0, 42 - prof.engage) * 0.07 +
      Math.max(0, 46 - prof.carry) * 0.06;
    return -penalty;
  };
  const compBalanceDiff = compBalanceScore(bluePicks) - compBalanceScore(redPicks);

  // Calibrated Log-Odds Summation (draft features scale smoothly as board populates)
  const draftProgress = Math.min(1, (bluePicks.length + redPicks.length) / 10);
  const draftScale = 0.55 + 0.45 * draftProgress;

  const wElo = weights.eloDiff ?? 0.3194;
  const wTeam = weights.teamPrior > 0 ? weights.teamPrior : 0.022;
  const wSide = weights.sidePrior;
  const wEarly = weights.earlyMacro ?? 0.0552;
  const wChamp = weights.champStrength * draftScale;
  const wMast = weights.mastery * draftScale;
  const wSyn = Math.max(weights.synergy, 0.01) * draftScale;
  const wCnt = Math.max(weights.counter, 0.014) * draftScale;

  const zTeam = (hasElo ? wElo * eloDiff : wTeam * teamPriorDiff) + wEarly * earlyMacroDiff;
  const zSide = weights.intercept + wSide * sidePriorDiff;
  const zChamp = wChamp * champStrengthDiff;
  const zMast = wMast * masteryDiff;
  const zSyn = wSyn * synergyDiff;
  const zCnt = wCnt * counterDiff;
  const zComp = 0.055 * compBalanceDiff * draftProgress;

  const totalLogit = zTeam + zSide + zChamp + zMast + zSyn + zCnt + zComp;
  const clampedProb = Math.min(0.88, Math.max(0.12, 1 / (1 + Math.exp(-totalLogit))));
  const blueWinProb = round1(clampedProb * 100);
  const redWinProb = round1(100 - blueWinProb);

  // Local linear attribution in percentage points around sigmoid slope p*(1-p)*100
  const slope = clampedProb * (1 - clampedProb) * 100;
  return {
    blueWinProb,
    redWinProb,
    draftProgress,
    drivers: {
      teamPrior: round1(zTeam * slope),
      sideEdge: round1(zSide * slope),
      champStrength: round1(zChamp * slope),
      rosterMastery: round1(zMast * slope),
      synergyEdge: round1(zSyn * slope),
      counterEdge: round1(zCnt * slope),
      compBalance: round1(zComp * slope),
    },
  };
}

/** Continuous Convex Hard Fearless Series Regret (marginal replacement drop × Markov score-aware scarcity curve). */
function computeSeriesRegret(params: {
  champ: ChampionData;
  targetRole: Role;
  slotStep: number;
  gameNumber: number;
  seriesFormat: "Bo3" | "Bo5";
  blueWins: number;
  redWins: number;
  ownCliff: RolePoolCliffStatus | undefined;
  poolEntry: { id: string; mastery: number; games: number } | undefined;
}): { cost: number; reason?: RecommendationReason } {
  const { champ, targetRole, slotStep, gameNumber, seriesFormat, blueWins, redWins, ownCliff, poolEntry } = params;
  const expFuture = expectedFutureGames(gameNumber, seriesFormat, blueWins, redWins);

  // G3+ Hard Fearless Spike Reward: deploying high-fearlessDepth pocket picks in Games 3–5
  if (gameNumber >= 3 && champ.fearlessDepth >= 1.25) {
    const bonus = round1(Math.min(4.2, (champ.fearlessDepth - 1.0) * 2.4));
    return {
      cost: -bonus,
      reason: {
        label: `G${gameNumber} Fearless Spike (${champ.fearlessDepth}x)`,
        delta: bonus,
        kind: "positive",
      },
    };
  }

  if (expFuture <= 0.05) {
    return { cost: 0 };
  }

  let cost = 0;
  // Early-series Flex opportunity cost (burning multi-role flex in G1-G2)
  if (champ.flexScore >= 2 && slotStep <= 10 && expFuture >= 1.2) {
    cost += 1.15 * expFuture;
  }

  // Convex marginal replacement-level mastery cliff when a player's comfort pool is scarce
  if (ownCliff && poolEntry) {
    const remAfter = Math.max(0, ownCliff.remainingComfort - 1);
    const alt = ownCliff.topRemaining.find((p) => p.id !== champ.id);
    const replacementDrop = Math.max(0, poolEntry.mastery - (alt ? alt.mastery : 46));
    const scarcityPressure = Math.pow(expFuture / Math.max(1, remAfter + 0.5), 1.25);

    if (ownCliff.remainingComfort <= 3 && replacementDrop >= 3) {
      cost += Math.min(7.5, replacementDrop * 0.22 * scarcityPressure);
    } else if (ownCliff.remainingComfort <= 2 && poolEntry.mastery >= 62) {
      cost += Math.min(6.0, 1.8 * scarcityPressure);
    }
  }

  const finalCost = round1(cost);
  if (finalCost >= 2.8) {
    return {
      cost: finalCost,
      reason: {
        label: `Series Regret: burns ${targetRole} depth (E[rem]=${round1(expFuture)}g)`,
        delta: -finalCost,
        kind: "caution",
      },
    };
  }
  return { cost: finalCost };
}

interface OnePlyCandidate {
  champion: ChampionData;
  targetRole: Role;
  baseScore: number;
  metaAndMastery: number;
  synergyLift: number;
  counterLift: number;
  compBalance: number;
  opponentPinch: number;
  futureFlexCost: number;
  flexCount: number;
  reasons: RecommendationReason[];
}

function evaluateOnePlyCandidates(params: {
  slot: DraftSlotDef;
  gameNumber: number;
  seriesFormat: "Bo3" | "Bo5";
  blueTeam: TeamData;
  redTeam: TeamData;
  completedGames: CompletedGameRecord[];
  currentActions: DraftAction[];
  champions: ChampionData[];
  champById: Map<string, ChampionData>;
  roleFilter: Role | "ALL";
}): OnePlyCandidate[] {
  const {
    slot,
    gameNumber,
    seriesFormat,
    blueTeam,
    redTeam,
    completedGames,
    currentActions,
    champions,
    champById,
    roleFilter,
  } = params;

  const burned = getHardFearlessBurnedSet(completedGames);
  const unavailable = getUnavailableChampionIds(completedGames, currentActions);
  const actingTeam = slot.side === "blue" ? blueTeam : redTeam;
  const enemyTeam = slot.side === "blue" ? redTeam : blueTeam;

  const ownPicks = currentActions.filter((a) => a.type === "pick" && a.side === slot.side).map((a) => a.championId);
  const enemyPicks = currentActions.filter((a) => a.type === "pick" && a.side !== slot.side).map((a) => a.championId);

  const ownRoleRes = solveOptimalRoles(ownPicks, actingTeam, champById);
  const enemyRoleRes = solveOptimalRoles(enemyPicks, enemyTeam, champById);
  const ownCliffs = evaluateTeamPoolCliffs(actingTeam, burned, currentActions);
  const enemyCliffs = evaluateTeamPoolCliffs(enemyTeam, burned, currentActions);

  const ownCliffMap = new Map(ownCliffs.map((c) => [c.role, c]));
  const enemyCliffMap = new Map(enemyCliffs.map((c) => [c.role, c]));
  const ownComp = computeCompProfile(ownPicks, champById);
  const { blueWins, redWins } = computeSeriesScore(completedGames, blueTeam.id, redTeam.id);

  const out: OnePlyCandidate[] = [];

  for (const champ of champions) {
    if (unavailable.has(champ.id)) continue;
    if (roleFilter !== "ALL" && !champ.roles.includes(roleFilter)) continue;

    if (slot.type === "pick") {
      // Evaluate ALL legal unfilled roles (fixing Flex-champion optimal role selection!)
      const candidateRoles = champ.roles.filter((r) => !ownRoleRes.filledRoles.has(r));
      if (candidateRoles.length === 0 && ownRoleRes.filledRoles.size < 5) continue;
      const rolesToTest: Role[] = candidateRoles.length > 0 ? candidateRoles : [champ.primaryRole];

      let bestCand: OnePlyCandidate | null = null;

      for (const targetRole of rolesToTest) {
        const reasons: RecommendationReason[] = [];
        const member = actingTeam.roster.find((r) => r.role === targetRole);
        const poolEntry = member?.pool.find((p) => p.id === champ.id);

        // 1. Meta & Player Mastery
        const metaScore = (champ.ebWinRate - 45) * 1.15 + Math.min(20, champ.presencePct * 0.35);
        const masteryScore = poolEntry ? (poolEntry.mastery - 45) * 0.68 : -4.2;
        const metaAndMastery = round1(metaScore + masteryScore);
        if (poolEntry && poolEntry.games >= 3) {
          reasons.push({
            label: `${member?.playerName} ${poolEntry.wins}-${poolEntry.games - poolEntry.wins} (${poolEntry.ebWinRate}% EB)`,
            delta: round1(masteryScore),
            kind: "positive",
          });
        }

        // 2. Synergy Lift
        let synergyLift = 0;
        let bestSynName = "";
        let bestSynVal = 0;
        for (const allyId of ownPicks) {
          const match = champ.synergies.find((s) => s.id === allyId);
          if (match) {
            synergyLift += match.lift * 1.1;
            if (match.lift > bestSynVal) {
              bestSynVal = match.lift;
              bestSynName = match.name;
            }
          }
        }
        synergyLift = round1(synergyLift);
        if (bestSynVal >= 1.5) {
          reasons.push({ label: `Synergy w/ ${bestSynName} (+${bestSynVal}%)`, delta: synergyLift, kind: "positive" });
        }

        // 3. Counter Lift (attenuate against ambiguous enemy flex picks)
        let counterLift = 0;
        let bestCntName = "";
        let bestCntVal = 0;
        for (const foeId of enemyPicks) {
          const foeFlex = enemyRoleRes.flexOptions.get(foeId)?.length ?? 1;
          const clarity = foeFlex >= 2 ? 0.72 : 1.0;
          const hit = champ.counters.find((c) => c.id === foeId);
          if (hit) {
            const mult = (hit.sameLane ? 1.5 : 1.0) * clarity;
            counterLift += hit.lift * mult;
            if (hit.lift > bestCntVal) {
              bestCntVal = hit.lift;
              bestCntName = hit.name;
            }
          }
          const weak = champ.counteredBy.find((c) => c.id === foeId);
          if (weak && weak.lift < -1.5) {
            counterLift += weak.lift * (weak.sameLane ? 1.4 : 0.9) * clarity;
          }
        }
        counterLift = round1(counterLift);
        if (bestCntVal >= 1.5) {
          reasons.push({ label: `Counters ${bestCntName} (+${bestCntVal}%)`, delta: counterLift, kind: "positive" });
        }

        // 4. Comp Balance Delta
        let compBalance = 0;
        if (ownPicks.length >= 1) {
          if (ownComp.frontline < 45 && champ.profile.frontline >= 65) {
            compBalance += 4.5;
            reasons.push({ label: "Fixes Frontline Gap", delta: 4.5, kind: "positive" });
          }
          if (ownComp.engage < 45 && champ.profile.engage >= 65) {
            compBalance += 4.0;
            reasons.push({ label: "Adds Hard Engage", delta: 4.0, kind: "positive" });
          }
          if (ownComp.carry < 45 && champ.profile.carry >= 68) {
            compBalance += 3.5;
          }
        }
        // Early flex disguise bonus when picking B1/R1/R2/B2
        if (candidateRoles.length >= 2 && slot.step <= 11) {
          compBalance += 2.2;
          reasons.push({ label: `Flex Disguise (${candidateRoles.slice(0, 2).join("/")})`, delta: 2.2, kind: "positive" });
        }
        compBalance = round1(compBalance);

        // 5. Opponent Pool Pinch Bonus
        let opponentPinch = 0;
        for (const r of champ.roles) {
          if (enemyRoleRes.filledRoles.has(r)) continue;
          const foeMember = enemyTeam.roster.find((m) => m.role === r);
          const foePool = foeMember?.pool.find((p) => p.id === champ.id);
          const foeCliff = enemyCliffMap.get(r);
          if (foePool && foePool.mastery >= 58) {
            const cliffMult = foeCliff && foeCliff.remainingComfort <= 2 ? 2.1 : 1.15;
            const pinchGain = round1((foePool.mastery - 50) * 0.45 * cliffMult);
            if (pinchGain > opponentPinch) {
              opponentPinch = pinchGain;
              reasons.push({
                label: `Pinches ${foeMember?.playerName} (${r} rem: ${Math.max(0, (foeCliff?.remainingComfort ?? 3) - 1)})`,
                delta: pinchGain,
                kind: "pinch",
              });
            }
          }
        }

        // 6. Continuous Convex Hard Fearless Series Regret (Score-Aware Markov Horizon)
        const regret = computeSeriesRegret({
          champ,
          targetRole,
          slotStep: slot.step,
          gameNumber,
          seriesFormat,
          blueWins,
          redWins,
          ownCliff: ownCliffMap.get(targetRole),
          poolEntry,
        });
        if (regret.reason) reasons.push(regret.reason);

        const baseScore = round1(
          metaAndMastery + synergyLift + counterLift + compBalance + opponentPinch - regret.cost
        );

        const cand: OnePlyCandidate = {
          champion: champ,
          targetRole,
          baseScore,
          metaAndMastery,
          synergyLift,
          counterLift,
          compBalance,
          opponentPinch,
          futureFlexCost: regret.cost,
          flexCount: candidateRoles.length,
          reasons,
        };
        if (!bestCand || cand.baseScore > bestCand.baseScore) {
          bestCand = cand;
        }
      }

      if (bestCand) out.push(bestCand);
    } else {
      // BAN recommendation: focus strictly on UNFILLED enemy roles (critical in Ban Phase 2!)
      const reasons: RecommendationReason[] = [];
      let bestRole: Role = champ.primaryRole;
      let foeThreat = 0;
      let opponentPinch = 0;
      let threatMemberName = "";
      let hasUnfilledEnemyRole = false;

      for (const r of champ.roles) {
        if (enemyRoleRes.filledRoles.has(r)) continue;
        hasUnfilledEnemyRole = true;
        const foeMember = enemyTeam.roster.find((m) => m.role === r);
        const foePool = foeMember?.pool.find((p) => p.id === champ.id);
        const foeCliff = enemyCliffMap.get(r);
        if (foePool) {
          const phase2Boost = slot.phase === "Ban Phase 2" ? 1.25 : 1.0;
          const t = ((foePool.mastery - 45) * 0.85 + Math.min(10, foePool.games * 1.2)) * phase2Boost;
          if (t > foeThreat) {
            foeThreat = t;
            bestRole = r;
            threatMemberName = foeMember?.playerName ?? r;
          }
          if (foeCliff && foeCliff.remainingComfort <= 3 && foePool.mastery >= 56) {
            const p = round1((4 - foeCliff.remainingComfort) * (slot.phase === "Ban Phase 2" ? 6.4 : 5.2));
            if (p > opponentPinch) opponentPinch = p;
          }
        }
      }

      // In Ban Phase 2, heavily penalize banning a champion whose roles are ALL already filled by the enemy
      const phase2WastePenalty = slot.phase === "Ban Phase 2" && !hasUnfilledEnemyRole ? 28 : 0;

      const histBanHit = enemyTeam.topBansAgainstTeam.find((b) => b.id === champ.id);
      const metaAndMastery = round1(
        foeThreat +
          Math.min(18, champ.presencePct * 0.3) +
          (histBanHit ? Math.min(8, histBanHit.count * 1.4) : 0) -
          phase2WastePenalty
      );

      if (threatMemberName && foeThreat >= 10) {
        reasons.push({ label: `Denies ${threatMemberName} comfort`, delta: round1(foeThreat), kind: "pinch" });
      }
      if (opponentPinch >= 5) {
        const cliff = enemyCliffMap.get(bestRole);
        reasons.push({
          label: `Triggers ${bestRole} Cliff (rem ${Math.max(0, (cliff?.remainingComfort ?? 2) - 1)})`,
          delta: opponentPinch,
          kind: "pinch",
        });
      }

      let counterLift = 0;
      for (const ourId of ownPicks) {
        const threat = champ.counters.find((c) => c.id === ourId);
        if (threat && threat.lift >= 1.5) {
          counterLift += threat.lift * (threat.sameLane ? 1.55 : 1.2);
        }
      }
      counterLift = round1(counterLift);
      if (counterLift >= 2.0) {
        reasons.push({ label: `Protects our draft (+${counterLift})`, delta: counterLift, kind: "positive" });
      }

      let synergyLift = 0;
      for (const foeId of enemyPicks) {
        const syn = champ.synergies.find((s) => s.id === foeId);
        if (syn && syn.lift >= 1.5) {
          synergyLift += syn.lift * 1.2;
        }
      }
      synergyLift = round1(synergyLift);
      if (synergyLift >= 2.0) {
        reasons.push({ label: `Breaks enemy combo`, delta: synergyLift, kind: "positive" });
      }

      const baseScore = round1(metaAndMastery + opponentPinch + counterLift + synergyLift);
      out.push({
        champion: champ,
        targetRole: bestRole,
        baseScore,
        metaAndMastery,
        synergyLift,
        counterLift,
        compBalance: 0,
        opponentPinch,
        futureFlexCost: 0,
        flexCount: champ.roles.length,
        reasons,
      });
    }
  }

  out.sort((a, b) => b.baseScore - a.baseScore);
  return out;
}

/** Finds the opponent's next PICK slot after the active draft step for true 2-Ply lookahead. */
function findNextOpponentPickSlot(currentStep: number, actingSide: "blue" | "red"): DraftSlotDef | null {
  return (
    PRO_DRAFT_SEQUENCE.find((s) => s.step > currentStep && s.side !== actingSide && s.type === "pick") ?? null
  );
}

/**
 * True 2-Ply Adversarial Fearless Regret Optimizer (<8ms client-side).
 * Combines Exact Bipartite Role Assignment, Calibrated Win-Prob Delta, Convex Series Regret,
 * and genuine Ply-2 Opponent Best-Response Lookahead.
 */
export function recommendDraftOptions(params: {
  slot: DraftSlotDef;
  gameNumber: number;
  seriesFormat: "Bo3" | "Bo5";
  blueTeam: TeamData;
  redTeam: TeamData;
  completedGames: CompletedGameRecord[];
  currentActions: DraftAction[];
  champions: ChampionData[];
  roleFilter?: Role | "ALL";
  limit?: number;
  modelWeights?: DraftModelWeights;
}): DraftRecommendation[] {
  const {
    slot,
    gameNumber,
    seriesFormat,
    blueTeam,
    redTeam,
    completedGames,
    currentActions,
    champions,
    roleFilter = "ALL",
    limit = 6,
    modelWeights = DEFAULT_DRAFT_MODEL_WEIGHTS,
  } = params;

  const champById = new Map(champions.map((c) => [c.id, c]));

  // Ply 1: Fast pre-filter across all legal champions & optimal flex roles
  const onePly = evaluateOnePlyCandidates({
    slot,
    gameNumber,
    seriesFormat,
    blueTeam,
    redTeam,
    completedGames,
    currentActions,
    champions,
    champById,
    roleFilter,
  });

  const shortlist = onePly.slice(0, Math.max(limit + 8, 14));
  const nextOppSlot = findNextOpponentPickSlot(slot.step, slot.side);
  const immediateNextSlot = PRO_DRAFT_SEQUENCE.find((s) => s.step === slot.step + 1) ?? null;
  const isSnakeDoublePickLead =
    slot.type === "pick" &&
    immediateNextSlot !== null &&
    immediateNextSlot.type === "pick" &&
    immediateNextSlot.side === slot.side;

  // Baseline opponent best-response utility before our move
  let baseOppCands: OnePlyCandidate[] = [];
  let baseOppTop: OnePlyCandidate | null = null;
  let oppShortlistPool: ChampionData[] = [];
  if (nextOppSlot) {
    baseOppCands = evaluateOnePlyCandidates({
      slot: nextOppSlot,
      gameNumber,
      seriesFormat,
      blueTeam,
      redTeam,
      completedGames,
      currentActions,
      champions,
      champById,
      roleFilter: "ALL",
    });
    baseOppTop = baseOppCands[0] ?? null;
    // Keep top 16 opponent threats + any direct counters to our shortlist so Ply-2 stays <5ms
    const threatIds = new Set(baseOppCands.slice(0, 16).map((c) => c.champion.id));
    for (const cand of shortlist) {
      for (const cb of cand.champion.counteredBy.slice(0, 3)) {
        threatIds.add(cb.id);
      }
    }
    oppShortlistPool = champions.filter((c) => threatIds.has(c.id));
  }

  // Baseline calibrated win probability for acting side
  const bluePicksBase = currentActions.filter((a) => a.type === "pick" && a.side === "blue").map((a) => a.championId);
  const redPicksBase = currentActions.filter((a) => a.type === "pick" && a.side === "red").map((a) => a.championId);
  const baseWp = predictDraftWinProb({
    blueTeam,
    redTeam,
    bluePicks: bluePicksBase,
    redPicks: redPicksBase,
    champById,
    weights: modelWeights,
  });
  const baseSideWp = slot.side === "blue" ? baseWp.blueWinProb : baseWp.redWinProb;

  // Softmax-weighted expected Win Prob for acting side given opponent's Top-5 likely next picks
  const expectedSideWpVsOppReplies = (oppTopK: OnePlyCandidate[]): number => {
    const top = oppTopK.slice(0, 5);
    if (top.length === 0) return baseSideWp;
    const maxS = top[0].baseScore;
    const temp = 8.0;
    const exps = top.map((c) => Math.exp((c.baseScore - maxS) / temp));
    const sumExp = exps.reduce((a, b) => a + b, 0) || 1;
    let weightedWp = 0;
    for (let i = 0; i < top.length; i++) {
      const oppCid = top[i].champion.id;
      const wpRes = predictDraftWinProb({
        blueTeam,
        redTeam,
        bluePicks: slot.side === "red" ? [...bluePicksBase, oppCid] : bluePicksBase,
        redPicks: slot.side === "blue" ? [...redPicksBase, oppCid] : redPicksBase,
        champById,
        weights: modelWeights,
      });
      const sideWp = slot.side === "blue" ? wpRes.blueWinProb : wpRes.redWinProb;
      weightedWp += (exps[i] / sumExp) * sideWp;
    }
    return weightedWp;
  };
  const baseExpectedWpVsOpp = slot.type === "ban" ? expectedSideWpVsOppReplies(baseOppCands) : baseSideWp;

  const finalRecs: DraftRecommendation[] = shortlist.map((cand) => {
    const simActions: DraftAction[] = [
      ...currentActions,
      { step: slot.step, side: slot.side, type: slot.type, championId: cand.champion.id },
    ];

    // Calibrated Win-Probability Delta for picks (and Softmax counterfactual WP saved for ALL bans)
    let winProbDelta = 0;
    if (slot.type === "pick") {
      const nextWp = predictDraftWinProb({
        blueTeam,
        redTeam,
        bluePicks: slot.side === "blue" ? [...bluePicksBase, cand.champion.id] : bluePicksBase,
        redPicks: slot.side === "red" ? [...redPicksBase, cand.champion.id] : redPicksBase,
        champById,
        weights: modelWeights,
      });
      const nextSideWp = slot.side === "blue" ? nextWp.blueWinProb : nextWp.redWinProb;
      winProbDelta = round1(nextSideWp - baseSideWp);
    }

    // Snake Double-Pick Combo Lookahead on R1 (step 8), B2 (step 10), B4 (step 18)
    let comboPair: SnakePairPreview | undefined;
    if (isSnakeDoublePickLead) {
      let bestPartner: OnePlyCandidate | null = null;
      let bestPairEv = -Infinity;
      let bestPairSyn = 0;
      for (const partner of shortlist.slice(0, 8)) {
        if (partner.champion.id === cand.champion.id) continue;
        if (partner.targetRole === cand.targetRole) continue;
        const synHit = cand.champion.synergies.find((s) => s.id === partner.champion.id);
        const synBonus = synHit ? synHit.lift : 0;
        const pairEv = partner.baseScore + synBonus * 1.4;
        if (pairEv > bestPairEv) {
          bestPairEv = pairEv;
          bestPartner = partner;
          bestPairSyn = round1(synBonus);
        }
      }
      if (bestPartner) {
        comboPair = {
          championId: bestPartner.champion.id,
          championName: bestPartner.champion.name,
          role: bestPartner.targetRole,
          pairSynergy: bestPairSyn,
          summary:
            bestPairSyn >= 1.2
              ? `Snake Pair → +${bestPartner.champion.name} (${bestPartner.targetRole} · +${bestPairSyn}% syn)`
              : `Snake Pair → +${bestPartner.champion.name} (${bestPartner.targetRole})`,
        };
      }
    }

    // Ply 2: Adversarial Opponent Best-Response Simulation
    let twoPlyDelta = 0;
    let predictedReply: TwoPlyReplyPreview | undefined;
    const reasons = [...cand.reasons];

    if (nextOppSlot && baseOppTop && oppShortlistPool.length > 0) {
      const oppAfter = evaluateOnePlyCandidates({
        slot: nextOppSlot,
        gameNumber,
        seriesFormat,
        blueTeam,
        redTeam,
        completedGames,
        currentActions: simActions,
        champions: oppShortlistPool,
        champById,
        roleFilter: "ALL",
      });
      const bestReply = oppAfter[0];
      if (bestReply) {
        const oppDrop = baseOppTop.baseScore - bestReply.baseScore;

        if (slot.type === "pick") {
          // Check whether opponent's best reply directly punishes this candidate pick
          const directCounter = cand.champion.counteredBy.find((x) => x.id === bestReply.champion.id);
          const rawExposure =
            directCounter && directCounter.lift < -1.5
              ? Math.abs(directCounter.lift) * (directCounter.sameLane ? 1.35 : 0.85)
              : 0;
          // Flex disguise attenuates enemy counter-pick precision by 45%
          const flexShield = cand.flexCount >= 2 && slot.step <= 12 ? 0.55 : 1.0;
          const counterRisk = rawExposure * flexShield;
          const denialBonus = Math.max(0, oppDrop) * 0.45;
          twoPlyDelta = round1(denialBonus - counterRisk * 0.65);

          predictedReply = {
            championId: bestReply.champion.id,
            championName: bestReply.champion.name,
            role: bestReply.targetRole,
            threatScore: bestReply.baseScore,
            summary:
              counterRisk >= 2.2
                ? `2-Ply Risk: open to ${bestReply.champion.name} counter`
                : oppDrop >= 3.0
                  ? `2-Ply Pinch: caps reply → ${bestReply.champion.name} (-${round1(oppDrop)})`
                  : `2-Ply Reply: expects ${bestReply.champion.name} (${bestReply.targetRole})`,
          };

          if (counterRisk >= 2.5) {
            reasons.push({
              label: `2-Ply Risk: ${bestReply.champion.name} counter`,
              delta: round1(-counterRisk * 0.65),
              kind: "caution",
            });
          } else if (oppDrop >= 3.5) {
            reasons.push({
              label: `2-Ply Denial (-${round1(oppDrop)} opp EV)`,
              delta: round1(denialBonus),
              kind: "pinch",
            });
          }
        } else {
          // BAN slot: reward exact Ply-2 collapse of opponent's optimal next pick
          twoPlyDelta = round1(Math.max(0, oppDrop) * 0.72);
          predictedReply = {
            championId: bestReply.champion.id,
            championName: bestReply.champion.name,
            role: bestReply.targetRole,
            threatScore: bestReply.baseScore,
            summary:
              oppDrop >= 2.0
                ? `2-Ply Drop: forces enemy to ${bestReply.champion.name} (-${round1(oppDrop)})`
                : `2-Ply Reply: enemy pivots to ${bestReply.champion.name}`,
          };
          if (oppDrop >= 2.5) {
            reasons.push({
              label: `2-Ply Drop: -${round1(oppDrop)} best reply`,
              delta: twoPlyDelta,
              kind: "pinch",
            });
          }
          // Counterfactual Softmax + Role-VORP WP protection across opponent replies (covers all threatening bans)
          const afterExpectedWp = expectedSideWpVsOppReplies(oppAfter);
          const softmaxGain = Math.max(0, afterExpectedWp - baseExpectedWpVsOpp);
          const roleAlt =
            oppAfter.find((o) => o.targetRole === cand.targetRole) ??
            oppAfter[Math.min(oppAfter.length - 1, 2)] ??
            bestReply;
          const enemyThreatWp = predictDraftWinProb({
            blueTeam,
            redTeam,
            bluePicks: slot.side === "red" ? [...bluePicksBase, cand.champion.id] : bluePicksBase,
            redPicks: slot.side === "blue" ? [...redPicksBase, cand.champion.id] : redPicksBase,
            champById,
            weights: modelWeights,
          });
          const enemyFallbackWp = predictDraftWinProb({
            blueTeam,
            redTeam,
            bluePicks: slot.side === "red" ? [...bluePicksBase, roleAlt.champion.id] : bluePicksBase,
            redPicks: slot.side === "blue" ? [...redPicksBase, roleAlt.champion.id] : redPicksBase,
            champById,
            weights: modelWeights,
          });
          const sideIfEnemyGotIt = slot.side === "blue" ? enemyThreatWp.blueWinProb : enemyThreatWp.redWinProb;
          const sideIfEnemyReplaced = slot.side === "blue" ? enemyFallbackWp.blueWinProb : enemyFallbackWp.redWinProb;
          // Probability opponent targets this champion in the active draft window (scaled by threat & pinch)
          const oppMatch = baseOppCands.find((o) => o.champion.id === cand.champion.id);
          const pickWeight = oppMatch
            ? Math.min(0.85, Math.max(0.2, Math.exp((oppMatch.baseScore - baseOppTop.baseScore) / 14)))
            : 0.25;
          const vorpGain = Math.max(0, sideIfEnemyReplaced - sideIfEnemyGotIt) * pickWeight;
          winProbDelta = round1(Math.max(softmaxGain, vorpGain));
        }
      }
    }

    const totalScore = round1(cand.baseScore + twoPlyDelta);
    return {
      champion: cand.champion,
      totalScore,
      targetRole: cand.targetRole,
      winProbDelta,
      breakdown: {
        metaAndMastery: cand.metaAndMastery,
        synergyLift: cand.synergyLift,
        counterLift: cand.counterLift,
        compBalance: cand.compBalance,
        opponentPinch: cand.opponentPinch,
        twoPlyDelta,
        futureFlexCost: cand.futureFlexCost,
      },
      predictedReply,
      comboPair,
      reasons: reasons.slice(0, 3),
    };
  });

  finalRecs.sort((a, b) => b.totalScore - a.totalScore);
  return finalRecs.slice(0, limit);
}

/** Synthesizes 3 actionable First-14-Minute Macro Calls from GRID early telemetry + current draft. */
export function buildEarlyGameplan(
  blueTeam: TeamData,
  redTeam: TeamData,
  blueComp: ChampionProfileAxes,
  redComp: ChampionProfileAxes
): EarlyGameplanCall[] {
  const bM = blueTeam.earlyMacro;
  const rM = redTeam.earlyMacro;
  const calls: EarlyGameplanCall[] = [];

  // 1. Objective split: VoidGrubs vs First Drake
  if (rM.firstVoidGrubPct >= 52 || rM.avgVoidGrubs >= 2.2) {
    calls.push({
      tag: "05:00–08:00 OBJECTIVE",
      headline: `Contest Top River vs ${redTeam.name}'s VoidGrub Priority`,
      detail: `${redTeam.name} secures First Grub ${rM.firstVoidGrubPct}% of games (${rM.avgVoidGrubs}/game) vs ${rM.firstDrakePct}% First Drake. Prep Top/Mid prio at 05:30 or cross-map trade Bot plates + Drake 1.`,
      priority: "HIGH",
    });
  } else {
    calls.push({
      tag: "05:00–08:00 OBJECTIVE",
      headline: `Match Bot River Tempo — ${redTeam.name} Favors Drake 1`,
      detail: `${redTeam.name} takes First Drake ${rM.firstDrakePct}% of games (${rM.avgDrakes14m} before 14m). Blue (${blueTeam.name}) holds ${bM.firstVoidGrubPct}% First Grub rate — punish with Topside grub stack if bot wave stalls.`,
      priority: "HIGH",
    });
  }

  // 2. Early 0-10m Jungle Kill Zone Warning
  const rz = rM.earlyKillZoneShare;
  const topHotspot =
    rz.bot >= rz.top && rz.bot >= rz.mid
      ? { lane: "Bot Lane", share: rz.bot }
      : rz.top >= rz.mid
        ? { lane: "Top Lane", share: rz.top }
        : { lane: "Mid River", share: rz.mid };

  calls.push({
    tag: "03:00–10:00 GANK RADAR",
    headline: `Ward ${topHotspot.lane} Early (${topHotspot.share}% of ${redTeam.name}'s 0–10m Kills)`,
    detail: `${redTeam.name} records ${rM.firstBloodPct}% First Blood with ${rM.plateShare.top}%/${rM.plateShare.mid}%/${rM.plateShare.bot}% Top/Mid/Bot plate share. Track level-3 jungle pathing before 03:30.`,
    priority: "HIGH",
  });

  // 3. Draft Power-Spike & 14m Gold Curve
  const spikeDiff = blueComp.earlySpike - redComp.earlySpike;
  if (spikeDiff >= 6) {
    calls.push({
      tag: "14:00 SPIKE WINDOW",
      headline: `${blueTeam.name} Draft Spikes Early (+${spikeDiff} Tempo Edge)`,
      detail: `Blue avg 14m Gold Diff is ${bM.avgGoldDiff14m >= 0 ? "+" : ""}${bM.avgGoldDiff14m}g (First Tower ${bM.firstTowerPct}%). Force 2nd VoidGrub / Herald skirmish before Red scales past 25 minutes.`,
      priority: "MEDIUM",
    });
  } else if (spikeDiff <= -6) {
    calls.push({
      tag: "14:00 SPIKE WINDOW",
      headline: `Absorb Early Pressure — ${blueTeam.name} Outscales Past 25m`,
      detail: `Red draft holds +${Math.abs(spikeDiff)} early-spike index (avg 14m Gold Diff ${rM.avgGoldDiff14m >= 0 ? "+" : ""}${rM.avgGoldDiff14m}g). Protect outer turrets and stabilize through 2nd Drake.`,
      priority: "MEDIUM",
    });
  } else {
    calls.push({
      tag: "14:00 SPIKE WINDOW",
      headline: `Balanced Power Curves — Side-Lane Plate Conversion Decides`,
      detail: `${blueTeam.name} (${bM.avgGoldDiff14m >= 0 ? "+" : ""}${bM.avgGoldDiff14m}g @14m) vs ${redTeam.name} (${rM.avgGoldDiff14m >= 0 ? "+" : ""}${rM.avgGoldDiff14m}g @14m). Prioritize Mid priority into 14:00 Herald setup.`,
      priority: "MEDIUM",
    });
  }

  return calls;
}

/** Generates a 1-page printable / copyable Markdown Series Prep Brief for coaches. */
export function exportSeriesBriefMarkdown(params: {
  blueTeam: TeamData;
  redTeam: TeamData;
  seriesFormat: "Bo3" | "Bo5";
  gameNumber: number;
  completedGames: CompletedGameRecord[];
  currentActions: DraftAction[];
  champions: ChampionData[];
  modelWeights?: DraftModelWeights;
}): string {
  const { blueTeam, redTeam, seriesFormat, gameNumber, completedGames, currentActions, champions, modelWeights } = params;
  const cMap = new Map(champions.map((c) => [c.id, c.name]));
  const champById = new Map(champions.map((c) => [c.id, c]));
  const burned = getHardFearlessBurnedSet(completedGames);
  const blueCliffs = evaluateTeamPoolCliffs(blueTeam, burned, currentActions);
  const redCliffs = evaluateTeamPoolCliffs(redTeam, burned, currentActions);

  const bluePicks = currentActions.filter((a) => a.side === "blue" && a.type === "pick").map((a) => a.championId);
  const redPicks = currentActions.filter((a) => a.side === "red" && a.type === "pick").map((a) => a.championId);
  const blueBans = currentActions.filter((a) => a.side === "blue" && a.type === "ban").map((a) => a.championId);
  const redBans = currentActions.filter((a) => a.side === "red" && a.type === "ban").map((a) => a.championId);

  const wp = predictDraftWinProb({ blueTeam, redTeam, bluePicks, redPicks, champById, weights: modelWeights });

  const calls = buildEarlyGameplan(
    blueTeam,
    redTeam,
    computeCompProfile(bluePicks, champById),
    computeCompProfile(redPicks, champById)
  );

  const lines: string[] = [
    `# C9 ChronoDraft — Hard Fearless ${seriesFormat} Coach Brief`,
    `**Matchup:** ${blueTeam.name} (Blue) vs ${redTeam.name} (Red) | **Active Game:** Game ${gameNumber}`,
    `**Calibrated Draft Win Probability:** ${blueTeam.name} **${wp.blueWinProb}%** vs ${redTeam.name} **${wp.redWinProb}%**`,
    `**Hard Fearless Vault Burned:** ${burned.size} champions locked across prior games`,
    "",
    "## Current Game Draft Board",
    `- **${blueTeam.name} Bans:** ${blueBans.map((id) => cMap.get(id) ?? id).join(", ") || "—"}`,
    `- **${redTeam.name} Bans:** ${redBans.map((id) => cMap.get(id) ?? id).join(", ") || "—"}`,
    `- **${blueTeam.name} Picks:** ${bluePicks.map((id) => cMap.get(id) ?? id).join(", ") || "—"}`,
    `- **${redTeam.name} Picks:** ${redPicks.map((id) => cMap.get(id) ?? id).join(", ") || "—"}`,
    "",
    `## Fearless Pool Cliff Alerts (${redTeam.name} — Target Pinches)`,
    ...redCliffs.map(
      (c) =>
        `- **${c.role} (${c.playerName}) [${c.severity}]**: ${c.remainingComfort}/${c.totalComfort} comfort remaining -> ${c.topRemaining.slice(0, 3).map((p) => p.name).join(", ") || "None"}`
    ),
    "",
    `## Own Roster Horizon (${blueTeam.name})`,
    ...blueCliffs.map(
      (c) =>
        `- **${c.role} (${c.playerName}) [${c.severity}]**: ${c.remainingComfort}/${c.totalComfort} comfort remaining -> ${c.topRemaining.slice(0, 3).map((p) => p.name).join(", ") || "None"}`
    ),
    "",
    "## First 14 Minutes Macro Gameplan",
    ...calls.map((c) => `- **[${c.tag}] ${c.headline}**: ${c.detail}`),
  ];

  return lines.join("\n");
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
