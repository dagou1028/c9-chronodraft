export type Role = "TOP" | "JUNGLE" | "MID" | "BOT" | "SUPPORT";
export type Side = "blue" | "red";
export type DraftActionType = "ban" | "pick";

export const ROLES: Role[] = ["TOP", "JUNGLE", "MID", "BOT", "SUPPORT"];

export interface DraftModelWeights {
  intercept: number;
  eloDiff?: number;
  teamPrior: number;
  sidePrior: number;
  earlyMacro?: number;
  champStrength: number;
  mastery: number;
  synergy: number;
  counter: number;
}

export interface DraftAblationStage {
  stage: string;
  accuracyPct: number;
  auc: number;
  brier: number;
}

export interface ProAlignmentSummary {
  evaluatedPicks: number;
  metaTop5RecallPct: number;
  engineTop5RecallPct: number;
  metaTop10RecallPct: number;
  engineTop10RecallPct: number;
  metaMrr: number;
  engineMrr: number;
  g3PlusPicks: number;
  g3PlusMetaTop5Pct: number;
  g3PlusEngineTop5Pct: number;
}

export interface DraftModelSummary {
  method: string;
  trainGames: number;
  holdoutGames: number;
  holdoutAccuracyPct: number;
  holdoutAuc: number;
  holdoutBrier: number;
  baselineBrier: number;
  holdoutEce?: number;
  weights: DraftModelWeights;
  ablation?: DraftAblationStage[];
  proAlignment?: ProAlignmentSummary;
}

export interface MetaSummary {
  project: string;
  dataSource: string;
  validSeriesCount: number;
  validGamesCount: number;
  teamsCount: number;
  championsCount: number;
  heatGridSize: number;
  regions: Record<string, number>;
  topPatches: string[];
  fearlessGamesBySlot: { g1: number; g2: number; g3Plus: number };
  cloud9TeamId: string | null;
  draftModel?: DraftModelSummary;
}

export interface ChampionPairStat {
  id: string;
  name: string;
  games: number;
  wr: number;
  lift: number;
  sameLane?: boolean;
}

export interface ChampionProfileAxes {
  carry: number;
  frontline: number;
  engage: number;
  vision: number;
  earlySpike: number;
}

export interface ChampionData {
  id: string;
  name: string;
  primaryRole: Role;
  roles: Role[];
  flexScore: number;
  picks: number;
  bans: number;
  wins: number;
  presencePct: number;
  ebWinRate: number;
  bluePickShare: number;
  g1PickPct: number;
  g2PickPct: number;
  g3PlusPickPct: number;
  fearlessDepth: number;
  profile: ChampionProfileAxes;
  synergies: ChampionPairStat[];
  counters: ChampionPairStat[];
  counteredBy: ChampionPairStat[];
}

export interface PlayerPoolEntry {
  id: string;
  name: string;
  games: number;
  wins: number;
  ebWinRate: number;
  mastery: number;
  g1Games: number;
  g3PlusGames: number;
}

export interface RosterMember {
  role: Role;
  playerId: string;
  playerName: string;
  uniqueChamps: number;
  comfortDepth: number;
  pool: PlayerPoolEntry[];
}

export interface NamedCount {
  id: string;
  name: string;
  count: number;
}

export type HeatBin = [number, number, number]; // [col, row, count]

export interface EarlyMacroProfile {
  sampleGames: number;
  avgGoldDiff14m: number;
  ewmaGoldDiff14m?: number;
  firstBloodPct: number;
  avgVoidGrubs: number;
  firstVoidGrubPct: number;
  avgHerald: number;
  avgDrakes14m: number;
  firstDrakePct: number;
  firstTowerPct: number;
  plateShare: { top: number; mid: number; bot: number };
  earlyKillZoneShare: { top: number; mid: number; bot: number };
  killHeatmap: HeatBin[];
  deathHeatmap: HeatBin[];
}

export interface TeamData {
  id: string;
  name: string;
  region: string;
  lastSeen: string;
  games: number;
  wins: number;
  winRate: number;
  elo?: number;
  blueWinRate: number;
  redWinRate: number;
  roster: RosterMember[];
  topBansByTeam: NamedCount[];
  topBansAgainstTeam: NamedCount[];
  topBlueFirstPicks: NamedCount[];
  earlyMacro: EarlyMacroProfile;
}

export interface SeriesPreset {
  id: string;
  title: string;
  blueTeamId: string;
  redTeamId: string;
  format: "Bo3" | "Bo5";
  coachNote: string;
}

export interface DraftSlotDef {
  step: number; // 1..20
  side: Side;
  type: DraftActionType;
  phase: "Ban Phase 1" | "Pick Phase 1" | "Ban Phase 2" | "Pick Phase 2";
  label: string;
}

export interface DraftAction {
  step: number;
  side: Side;
  type: DraftActionType;
  championId: string;
}

export interface CompletedGameRecord {
  gameNumber: number;
  blueTeamId: string;
  redTeamId: string;
  winnerSide: Side | null;
  bluePicks: string[];
  redPicks: string[];
  blueBans: string[];
  redBans: string[];
}

export interface RolePoolCliffStatus {
  role: Role;
  playerName: string;
  totalComfort: number;
  remainingComfort: number;
  burnedCount: number;
  severity: "SAFE" | "WARNING" | "CRITICAL";
  topRemaining: PlayerPoolEntry[];
}

export interface RecommendationReason {
  label: string;
  delta: number;
  kind: "positive" | "pinch" | "caution";
}

export interface DraftWinProbEstimate {
  blueWinProb: number; // 0..100
  redWinProb: number;  // 0..100
  draftProgress: number; // 0..1 (picks locked / 10)
  drivers: {
    teamPrior: number;     // percentage-point swing for Blue
    sideEdge: number;
    champStrength: number;
    rosterMastery: number;
    synergyEdge: number;
    counterEdge: number;
    compBalance: number;
  };
}

export interface TwoPlyReplyPreview {
  championId: string;
  championName: string;
  role: Role;
  threatScore: number;
  summary: string;
}

export interface SnakePairPreview {
  championId: string;
  championName: string;
  role: Role;
  pairSynergy: number;
  summary: string;
}

export interface DraftRecommendation {
  champion: ChampionData;
  totalScore: number;
  targetRole: Role;
  winProbDelta: number; // percentage-point gain for acting team
  breakdown: {
    metaAndMastery: number;
    synergyLift: number;
    counterLift: number;
    compBalance: number;
    opponentPinch: number;
    twoPlyDelta: number;
    futureFlexCost: number;
  };
  predictedReply?: TwoPlyReplyPreview;
  comboPair?: SnakePairPreview;
  reasons: RecommendationReason[];
}

export interface EarlyGameplanCall {
  tag: string;
  headline: string;
  detail: string;
  priority: "HIGH" | "MEDIUM";
}
