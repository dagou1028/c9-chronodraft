import {
  ChampionData,
  ChampionProfileAxes,
  CompletedGameRecord,
  DraftAction,
  DraftRecommendation,
  DraftSlotDef,
  EarlyGameplanCall,
  ROLES,
  RecommendationReason,
  Role,
  RolePoolCliffStatus,
  TeamData,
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

/** Assigns picked champions on one side to distinct roles greedily by player pool & champion primary role. */
export function inferFilledRoles(
  pickedIds: string[],
  team: TeamData,
  champById: Map<string, ChampionData>
): Set<Role> {
  const filled = new Set<Role>();
  const rosterByRole = new Map(team.roster.map((r) => [r.role, r]));

  for (const cid of pickedIds) {
    const champ = champById.get(cid);
    if (!champ) continue;
    let bestRole: Role | null = null;
    let bestScore = -1;
    for (const role of ROLES) {
      if (filled.has(role)) continue;
      const member = rosterByRole.get(role);
      const poolHit = member?.pool.find((p) => p.id === cid);
      const roleMatch = champ.primaryRole === role ? 40 : champ.roles.includes(role) ? 24 : 0;
      const masteryBoost = poolHit ? poolHit.mastery * 0.6 : 0;
      const score = roleMatch + masteryBoost;
      if (score > bestScore) {
        bestScore = score;
        bestRole = role;
      }
    }
    if (bestRole) filled.add(bestRole);
  }
  return filled;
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

/**
 * 2-Ply Fearless Regret Optimizer (<5ms client-side).
 * Scores every available champion for the active ban/pick slot with fully explainable factor attribution.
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
  } = params;

  const champById = new Map(champions.map((c) => [c.id, c]));
  const burned = getHardFearlessBurnedSet(completedGames);
  const unavailable = getUnavailableChampionIds(completedGames, currentActions);

  const actingTeam = slot.side === "blue" ? blueTeam : redTeam;
  const enemyTeam = slot.side === "blue" ? redTeam : blueTeam;

  const ownPicks = currentActions
    .filter((a) => a.type === "pick" && a.side === slot.side)
    .map((a) => a.championId);
  const enemyPicks = currentActions
    .filter((a) => a.type === "pick" && a.side !== slot.side)
    .map((a) => a.championId);

  const ownFilledRoles = inferFilledRoles(ownPicks, actingTeam, champById);
  const enemyFilledRoles = inferFilledRoles(enemyPicks, enemyTeam, champById);
  const ownCliffs = evaluateTeamPoolCliffs(actingTeam, burned, currentActions);
  const enemyCliffs = evaluateTeamPoolCliffs(enemyTeam, burned, currentActions);

  const ownCliffMap = new Map(ownCliffs.map((c) => [c.role, c]));
  const enemyCliffMap = new Map(enemyCliffs.map((c) => [c.role, c]));
  const ownComp = computeCompProfile(ownPicks, champById);

  const maxGames = seriesFormat === "Bo5" ? 5 : 3;
  const remainingFutureGames = Math.max(0, maxGames - gameNumber);

  const results: DraftRecommendation[] = [];

  for (const champ of champions) {
    if (unavailable.has(champ.id)) continue;
    if (roleFilter !== "ALL" && !champ.roles.includes(roleFilter)) continue;

    const reasons: RecommendationReason[] = [];

    if (slot.type === "pick") {
      // Find best unfilled role on acting team
      const candidateRoles = champ.roles.filter((r) => !ownFilledRoles.has(r));
      if (candidateRoles.length === 0 && ownFilledRoles.size < 5) continue;
      const targetRole: Role = candidateRoles[0] ?? champ.primaryRole;

      const member = actingTeam.roster.find((r) => r.role === targetRole);
      const poolEntry = member?.pool.find((p) => p.id === champ.id);

      // 1. Meta & Player Mastery
      const metaScore = (champ.ebWinRate - 45) * 1.15 + Math.min(20, champ.presencePct * 0.35);
      const masteryScore = poolEntry ? (poolEntry.mastery - 45) * 0.65 : -4;
      const metaAndMastery = round1(metaScore + masteryScore);
      if (poolEntry && poolEntry.games >= 3) {
        reasons.push({
          label: `${member?.playerName} ${poolEntry.wins}-${poolEntry.games - poolEntry.wins} (${poolEntry.ebWinRate}% EB)`,
          delta: round1(masteryScore),
          kind: "positive",
        });
      }

      // 2. Synergy Lift with existing teammates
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

      // 3. Counter Lift against enemy picks
      let counterLift = 0;
      let bestCntName = "";
      let bestCntVal = 0;
      for (const foeId of enemyPicks) {
        const hit = champ.counters.find((c) => c.id === foeId);
        if (hit) {
          const mult = hit.sameLane ? 1.5 : 1.0;
          counterLift += hit.lift * mult;
          if (hit.lift > bestCntVal) {
            bestCntVal = hit.lift;
            bestCntName = hit.name;
          }
        }
        const weak = champ.counteredBy.find((c) => c.id === foeId);
        if (weak && weak.lift < -1.5) {
          counterLift += weak.lift * (weak.sameLane ? 1.4 : 0.9);
        }
      }
      counterLift = round1(counterLift);
      if (bestCntVal >= 1.5) {
        reasons.push({ label: `Counters ${bestCntName} (+${bestCntVal}%)`, delta: counterLift, kind: "positive" });
      }

      // 4. Comp Balance Delta (fill frontline / engage / carry deficits)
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
      compBalance = round1(compBalance);

      // 5. Opponent Pool Pinch Bonus (stealing a high-mastery champ from an unfilled enemy role)
      let opponentPinch = 0;
      for (const r of champ.roles) {
        if (enemyFilledRoles.has(r)) continue;
        const foeMember = enemyTeam.roster.find((m) => m.role === r);
        const foePool = foeMember?.pool.find((p) => p.id === champ.id);
        const foeCliff = enemyCliffMap.get(r);
        if (foePool && foePool.mastery >= 58) {
          const cliffMult = foeCliff && foeCliff.remainingComfort <= 2 ? 2.0 : 1.15;
          const pinchGain = round1(((foePool.mastery - 50) * 0.45) * cliffMult);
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

      // 6. Future Series Flexibility Cost (Hard Fearless 2-Ply Regret)
      let futureFlexCost = 0;
      const ownCliff = ownCliffMap.get(targetRole);
      if (remainingFutureGames >= 2) {
        // Burning a multi-role flex or a player's scarce pool early carries opportunity cost
        if (champ.flexScore >= 2 && slot.step <= 10) {
          futureFlexCost += 2.2;
        }
        if (ownCliff && ownCliff.remainingComfort <= 2 && poolEntry && poolEntry.mastery >= 65) {
          futureFlexCost += 3.8;
          reasons.push({
            label: `Regret: burns ${targetRole} depth before G${gameNumber + 1}`,
            delta: -3.8,
            kind: "caution",
          });
        }
        // Reward saving deep-series Fearless pocket picks for G3+
        if (gameNumber >= 3 && champ.fearlessDepth >= 1.25) {
          futureFlexCost -= 3.5;
          reasons.push({
            label: `G3+ Fearless Spike (${champ.fearlessDepth}x)`,
            delta: 3.5,
            kind: "positive",
          });
        }
      }
      futureFlexCost = round1(futureFlexCost);

      const totalScore = round1(
        metaAndMastery + synergyLift + counterLift + compBalance + opponentPinch - futureFlexCost
      );

      results.push({
        champion: champ,
        totalScore,
        targetRole,
        breakdown: {
          metaAndMastery,
          synergyLift,
          counterLift,
          compBalance,
          opponentPinch,
          futureFlexCost,
        },
        reasons: reasons.slice(0, 3),
      });
    } else {
      // BAN recommendation: deny opponent mastery + maximize Pool Cliff pinch + protect our picks
      let bestRole: Role = champ.primaryRole;
      let foeThreat = 0;
      let opponentPinch = 0;
      let threatMemberName = "";

      for (const r of champ.roles) {
        if (enemyFilledRoles.has(r)) continue;
        const foeMember = enemyTeam.roster.find((m) => m.role === r);
        const foePool = foeMember?.pool.find((p) => p.id === champ.id);
        const foeCliff = enemyCliffMap.get(r);
        if (foePool) {
          const t = (foePool.mastery - 45) * 0.85 + Math.min(10, foePool.games * 1.2);
          if (t > foeThreat) {
            foeThreat = t;
            bestRole = r;
            threatMemberName = foeMember?.playerName ?? r;
          }
          if (foeCliff && foeCliff.remainingComfort <= 3 && foePool.mastery >= 56) {
            const p = round1((4 - foeCliff.remainingComfort) * 5.2);
            if (p > opponentPinch) opponentPinch = p;
          }
        }
      }

      // Historical target ban signal against opponent
      const histBanHit = enemyTeam.topBansAgainstTeam.find((b) => b.id === champ.id);
      const metaAndMastery = round1(
        foeThreat + Math.min(18, champ.presencePct * 0.3) + (histBanHit ? Math.min(8, histBanHit.count * 1.4) : 0)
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

      // Check if enemy already picked synergy partners or if this champ counters our existing picks
      let counterLift = 0;
      for (const ourId of ownPicks) {
        const threat = champ.counters.find((c) => c.id === ourId);
        if (threat && threat.lift >= 1.5) {
          counterLift += threat.lift * 1.3;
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

      const totalScore = round1(metaAndMastery + opponentPinch + counterLift + synergyLift);
      results.push({
        champion: champ,
        totalScore,
        targetRole: bestRole,
        breakdown: {
          metaAndMastery,
          synergyLift,
          counterLift,
          compBalance: 0,
          opponentPinch,
          futureFlexCost: 0,
        },
        reasons: reasons.slice(0, 3),
      });
    }
  }

  results.sort((a, b) => b.totalScore - a.totalScore);
  return results.slice(0, limit);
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
}): string {
  const { blueTeam, redTeam, seriesFormat, gameNumber, completedGames, currentActions, champions } = params;
  const cMap = new Map(champions.map((c) => [c.id, c.name]));
  const champById = new Map(champions.map((c) => [c.id, c]));
  const burned = getHardFearlessBurnedSet(completedGames);
  const blueCliffs = evaluateTeamPoolCliffs(blueTeam, burned, currentActions);
  const redCliffs = evaluateTeamPoolCliffs(redTeam, burned, currentActions);

  const bluePicks = currentActions.filter((a) => a.side === "blue" && a.type === "pick").map((a) => a.championId);
  const redPicks = currentActions.filter((a) => a.side === "red" && a.type === "pick").map((a) => a.championId);
  const blueBans = currentActions.filter((a) => a.side === "blue" && a.type === "ban").map((a) => a.championId);
  const redBans = currentActions.filter((a) => a.side === "red" && a.type === "ban").map((a) => a.championId);

  const calls = buildEarlyGameplan(
    blueTeam,
    redTeam,
    computeCompProfile(bluePicks, champById),
    computeCompProfile(redPicks, champById)
  );

  const lines: string[] = [
    `# C9 ChronoDraft — Hard Fearless ${seriesFormat} Coach Brief`,
    `**Matchup:** ${blueTeam.name} (Blue) vs ${redTeam.name} (Red) | **Active Game:** Game ${gameNumber}`,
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
