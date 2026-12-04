import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Flame,
  Lock,
  RotateCcw,
  Sparkles,
  Undo2,
  Zap,
} from "lucide-react";
import {
  ChampionData,
  CompletedGameRecord,
  DraftAction,
  MetaSummary,
  ROLES,
  Role,
  SeriesPreset,
  Side,
  TeamData,
} from "./types";
import {
  PRO_DRAFT_SEQUENCE,
  buildEarlyGameplan,
  computeCompProfile,
  computeSeriesScore,
  evaluateTeamPoolCliffs,
  expectedFutureGames,
  exportSeriesBriefMarkdown,
  getHardFearlessBurnedSet,
  getUnavailableChampionIds,
  predictDraftWinProb,
  recommendDraftOptions,
} from "./engine/fearlessEngine";
import { TeamDraftColumn } from "./components/TeamDraftColumn";
import { RiftRadarSvg } from "./components/RiftRadarSvg";

export const App: React.FC = () => {
  const [meta, setMeta] = useState<MetaSummary | null>(null);
  const [champions, setChampions] = useState<ChampionData[]>([]);
  const [teams, setTeams] = useState<TeamData[]>([]);
  const [presets, setPresets] = useState<SeriesPreset[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [blueTeamId, setBlueTeamId] = useState<string>("");
  const [redTeamId, setRedTeamId] = useState<string>("");
  const [seriesFormat, setSeriesFormat] = useState<"Bo3" | "Bo5">("Bo5");
  const [completedGames, setCompletedGames] = useState<CompletedGameRecord[]>([]);
  const [currentActions, setCurrentActions] = useState<DraftAction[]>([]);

  // Coach UX states
  const [stageMode, setStageMode] = useState<boolean>(false);
  const [roleFilter, setRoleFilter] = useState<Role | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [radarTeamSide, setRadarTeamSide] = useState<Side>("red");
  const [radarMode, setRadarMode] = useState<"kills" | "deaths">("kills");
  const [showVault, setShowVault] = useState<boolean>(false);
  const [timerEnabled, setTimerEnabled] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(30);
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);
  const [inspectedChampId, setInspectedChampId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("./data/meta_summary.json").then((r) => r.json()),
      fetch("./data/champions.json").then((r) => r.json()),
      fetch("./data/teams.json").then((r) => r.json()),
      fetch("./data/series_presets.json").then((r) => r.json()),
    ])
      .then(([m, c, t, p]: [MetaSummary, ChampionData[], TeamData[], SeriesPreset[]]) => {
        setMeta(m);
        setChampions(c);
        setTeams(t);
        setPresets(p);
        if (p.length > 0) {
          setBlueTeamId(p[0].blueTeamId);
          setRedTeamId(p[0].redTeamId);
          setSeriesFormat(p[0].format);
        } else if (t.length >= 2) {
          setBlueTeamId(t[0].id);
          setRedTeamId(t[1].id);
        }
      })
      .catch((err) => setLoadError(String(err)));
  }, []);

  const champById = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const blueTeam = teamById.get(blueTeamId) ?? teams[0];
  const redTeam = teamById.get(redTeamId) ?? teams[1] ?? teams[0];

  const gameNumber = completedGames.length + 1;
  const maxGames = seriesFormat === "Bo5" ? 5 : 3;
  const activeSlot =
    currentActions.length < PRO_DRAFT_SEQUENCE.length
      ? PRO_DRAFT_SEQUENCE[currentActions.length]
      : null;

  const burnedIds = useMemo(() => getHardFearlessBurnedSet(completedGames), [completedGames]);
  const unavailableIds = useMemo(
    () => getUnavailableChampionIds(completedGames, currentActions),
    [completedGames, currentActions]
  );

  // Optional 30s stage shot-clock rehearsal
  useEffect(() => {
    if (!timerEnabled || !activeSlot) return;
    const handle = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(handle);
  }, [timerEnabled, activeSlot]);

  const handleSelectChampion = (championId: string) => {
    if (!activeSlot || unavailableIds.has(championId)) return;
    setCurrentActions((prev) => [
      ...prev,
      {
        step: activeSlot.step,
        side: activeSlot.side,
        type: activeSlot.type,
        championId,
      },
    ]);
    setSecondsLeft(30);
    setSearchQuery("");
  };

  const handleUndo = () => {
    setCurrentActions((prev) => prev.slice(0, -1));
    setSecondsLeft(30);
  };

  // Keyboard shortcuts: Ctrl+Z undo, 1-6 quick-pick top recommendation
  const recommendations = useMemo(() => {
    if (!activeSlot || !blueTeam || !redTeam || champions.length === 0) return [];
    return recommendDraftOptions({
      slot: activeSlot,
      gameNumber,
      seriesFormat,
      blueTeam,
      redTeam,
      completedGames,
      currentActions,
      champions,
      roleFilter,
      limit: stageMode ? 4 : 6,
      modelWeights: meta?.draftModel?.weights,
    });
  }, [activeSlot, gameNumber, seriesFormat, blueTeam, redTeam, completedGames, currentActions, champions, roleFilter, stageMode, meta]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "SELECT") {
        return;
      }
      const num = Number(e.key);
      if (num >= 1 && num <= 6 && recommendations[num - 1]) {
        e.preventDefault();
        handleSelectChampion(recommendations[num - 1].champion.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [recommendations, activeSlot, unavailableIds]);

  const blueCliffs = useMemo(
    () => (blueTeam ? evaluateTeamPoolCliffs(blueTeam, burnedIds, currentActions) : []),
    [blueTeam, burnedIds, currentActions]
  );
  const redCliffs = useMemo(
    () => (redTeam ? evaluateTeamPoolCliffs(redTeam, burnedIds, currentActions) : []),
    [redTeam, burnedIds, currentActions]
  );

  const bluePicks = useMemo(
    () => currentActions.filter((a) => a.side === "blue" && a.type === "pick").map((a) => a.championId),
    [currentActions]
  );
  const redPicks = useMemo(
    () => currentActions.filter((a) => a.side === "red" && a.type === "pick").map((a) => a.championId),
    [currentActions]
  );

  const blueComp = useMemo(() => computeCompProfile(bluePicks, champById), [bluePicks, champById]);
  const redComp = useMemo(() => computeCompProfile(redPicks, champById), [redPicks, champById]);

  const winProb = useMemo(() => {
    if (!blueTeam || !redTeam) return null;
    return predictDraftWinProb({
      blueTeam,
      redTeam,
      bluePicks,
      redPicks,
      champById,
      weights: meta?.draftModel?.weights,
    });
  }, [blueTeam, redTeam, bluePicks, redPicks, champById, meta]);

  const earlyCalls = useMemo(() => {
    if (!blueTeam || !redTeam) return [];
    return buildEarlyGameplan(blueTeam, redTeam, blueComp, redComp);
  }, [blueTeam, redTeam, blueComp, redComp]);

  const filteredChampions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return champions.filter((c) => {
      if (roleFilter !== "ALL" && !c.roles.includes(roleFilter)) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [champions, roleFilter, searchQuery]);

  const handleCommitGame = (winnerSide: Side) => {
    if (!blueTeam || !redTeam || gameNumber > maxGames) return;
    const record: CompletedGameRecord = {
      gameNumber,
      blueTeamId: blueTeam.id,
      redTeamId: redTeam.id,
      winnerSide,
      bluePicks: currentActions.filter((a) => a.side === "blue" && a.type === "pick").map((a) => a.championId),
      redPicks: currentActions.filter((a) => a.side === "red" && a.type === "pick").map((a) => a.championId),
      blueBans: currentActions.filter((a) => a.side === "blue" && a.type === "ban").map((a) => a.championId),
      redBans: currentActions.filter((a) => a.side === "red" && a.type === "ban").map((a) => a.championId),
    };
    setCompletedGames((prev) => [...prev, record]);
    setCurrentActions([]);
    setSecondsLeft(30);
  };

  /** 1-click judge demo: simulates Games 1 & 2 using each roster's top comfort picks so Game 3 Pool Cliffs trigger live. */
  const handleSimulateDeepSeries = () => {
    if (!blueTeam || !redTeam) return;
    const used = new Set<string>();
    const pickTopForTeam = (team: TeamData): string[] => {
      const picks: string[] = [];
      for (const role of ROLES) {
        const member = team.roster.find((r) => r.role === role);
        const candidate = member?.pool.find((p) => !used.has(p.id));
        if (candidate) {
          used.add(candidate.id);
          picks.push(candidate.id);
        }
      }
      return picks;
    };

    const g1Blue = pickTopForTeam(blueTeam);
    const g1Red = pickTopForTeam(redTeam);
    const g2Blue = pickTopForTeam(blueTeam);
    const g2Red = pickTopForTeam(redTeam);

    setSeriesFormat("Bo5");
    setCompletedGames([
      {
        gameNumber: 1,
        blueTeamId: blueTeam.id,
        redTeamId: redTeam.id,
        winnerSide: "blue",
        bluePicks: g1Blue,
        redPicks: g1Red,
        blueBans: [],
        redBans: [],
      },
      {
        gameNumber: 2,
        blueTeamId: blueTeam.id,
        redTeamId: redTeam.id,
        winnerSide: "red",
        bluePicks: g2Blue,
        redPicks: g2Red,
        blueBans: [],
        redBans: [],
      },
    ]);
    setCurrentActions([]);
    setSecondsLeft(30);
  };

  const handleLoadPreset = (presetId: string) => {
    const p = presets.find((x) => x.id === presetId);
    if (!p) return;
    setBlueTeamId(p.blueTeamId);
    setRedTeamId(p.redTeamId);
    setSeriesFormat(p.format);
    setCompletedGames([]);
    setCurrentActions([]);
    setSecondsLeft(30);
  };

  const handleSwapSides = () => {
    setBlueTeamId(redTeamId);
    setRedTeamId(blueTeamId);
    setCurrentActions([]);
  };

  const handleExportBrief = (download: boolean) => {
    if (!blueTeam || !redTeam) return;
    const md = exportSeriesBriefMarkdown({
      blueTeam,
      redTeam,
      seriesFormat,
      gameNumber,
      completedGames,
      currentActions,
      champions,
      modelWeights: meta?.draftModel?.weights,
    });
    if (download) {
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chronodraft-${blueTeam.name.toLowerCase().replace(/\s+/g, "-")}-g${gameNumber}.md`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      navigator.clipboard?.writeText(md);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 1800);
    }
  };

  if (loadError) {
    return (
      <div style={{ padding: 32, color: "var(--red-side)" }}>
        <h2>Failed to load aggregate GRID data</h2>
        <p className="mono">{loadError}</p>
        <p>Run <code>python scripts/build_aggregates.py --output web/public/data</code> first.</p>
      </div>
    );
  }

  if (!meta || !blueTeam || !redTeam) {
    return (
      <div style={{ padding: 32, color: "var(--ink-secondary)" }} className="mono">
        Initializing C9 ChronoDraft telemetry engine...
      </div>
    );
  }

  const radarTeam = radarTeamSide === "red" ? redTeam : blueTeam;
  const seriesScore = computeSeriesScore(completedGames, blueTeam.id, redTeam.id);
  const expRemGames = expectedFutureGames(gameNumber, seriesFormat, seriesScore.blueWins, seriesScore.redWins);

  const handleToggleCompletedWinner = (gNum: number) => {
    setCompletedGames((prev) =>
      prev.map((g) => (g.gameNumber === gNum ? { ...g, winnerSide: g.winnerSide === "blue" ? "red" : "blue" } : g))
    );
  };

  return (
    <div className={`app-shell ${stageMode ? "stage-mode-shell" : ""}`}>
      {/* Top Broadcast Command Bar */}
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-mark">C9</div>
          <div>
            <h1 className="brand-title">
              CHRONODRAFT
              <span className="cliff-badge SAFE" style={{ fontSize: 10 }}>
                HARD FEARLESS
              </span>
            </h1>
            <div className="brand-sub">
              {meta.validGamesCount.toLocaleString()} Pro Games · {meta.teamsCount} Teams · GRID 2025–2026 Aggregated
            </div>
          </div>
        </div>

        <div className="toolbar-controls">
          <select
            className="ctrl-select"
            aria-label="Series preset matchup"
            value={`${blueTeam.id}-vs-${redTeam.id}`}
            onChange={(e) => handleLoadPreset(e.target.value)}
          >
            <option value="">Custom Matchup...</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>

          <button
            className="ctrl-btn"
            onClick={() => setSeriesFormat((f) => (f === "Bo5" ? "Bo3" : "Bo5"))}
            title="Toggle Bo3 / Bo5 series horizon"
          >
            {seriesFormat}
          </button>

          <button className="ctrl-btn" onClick={handleSwapSides} title="Swap Blue and Red sides">
            <ArrowLeftRight size={13} /> Swap
          </button>

          <button
            className="ctrl-btn active"
            onClick={handleSimulateDeepSeries}
            title="Simulate G1 & G2 comfort picks to demo Game 3 Fearless Pool Cliffs"
          >
            <Flame size={13} /> Sim G1–G2 Burn
          </button>

          <button
            className={`ctrl-btn ${stageMode ? "stage-active" : ""}`}
            onClick={() => setStageMode((s) => !s)}
            title="Switch between Full Pre-Match Prep and 3-Minute Stage Intermission Mode"
          >
            <Zap size={13} /> {stageMode ? "Stage Mode ON" : "Stage Mode"}
          </button>

          <button className="ctrl-btn" onClick={() => handleExportBrief(false)} title="Copy Markdown Coach Brief">
            <Copy size={13} /> {copiedNotice ? "Copied!" : "Copy Brief"}
          </button>

          <button className="ctrl-btn primary" onClick={() => handleExportBrief(true)} title="Download Coach Prep Brief">
            <Download size={13} /> Export .md
          </button>
        </div>
      </header>

      {/* Signature Series Horizon & Hard Fearless Vault Ribbon */}
      <section className="horizon-ribbon" aria-label="Series horizon and Fearless Vault">
        <div className="series-games">
          {Array.from({ length: maxGames }).map((_, idx) => {
            const gNum = idx + 1;
            const done = completedGames.find((g) => g.gameNumber === gNum);
            const isCurr = gNum === gameNumber;
            const cls = done
              ? done.winnerSide === "blue"
                ? "done-blue"
                : "done-red"
              : isCurr
                ? "current"
                : "";
            return (
              <div
                key={gNum}
                className={`game-pill ${cls}`}
                style={done ? { cursor: "pointer" } : undefined}
                title={done ? "Click to toggle game winner & update Markov Bo5 regret horizon" : undefined}
                onClick={done ? () => handleToggleCompletedWinner(gNum) : undefined}
              >
                <span>G{gNum}</span>
                {done ? (
                  <span className="mono" style={{ fontSize: 10 }}>
                    {done.winnerSide === "blue" ? "BLUE W" : "RED W"} ({done.bluePicks.length + done.redPicks.length} burned)
                  </span>
                ) : isCurr ? (
                  <span className="mono" style={{ fontSize: 10, color: "var(--c9-blue)" }}>
                    LIVE · {currentActions.length}/20
                  </span>
                ) : (
                  <span className="mono" style={{ fontSize: 10 }}>
                    UPCOMING
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            className="mono"
            style={{ fontSize: 11, color: "var(--ink-secondary)", padding: "3px 8px", border: "1px solid var(--border-subtle)", borderRadius: 6 }}
            title="Markov Score-Aware Expected Remaining Games after this map completes"
          >
            Score{" "}
            <strong style={{ color: "var(--c9-blue)" }}>{seriesScore.blueWins}</strong>–
            <strong style={{ color: "var(--red-side)" }}>{seriesScore.redWins}</strong> · E[rem]=
            <strong>{expRemGames.toFixed(2)}g</strong>
          </span>
          <button className="vault-chip" onClick={() => setShowVault((v) => !v)}>
            <Lock size={13} color="#f5a623" />
            <span className="mono">
              Fearless Vault: <strong style={{ color: "var(--amber-pinch)" }}>{burnedIds.size}</strong> locked
            </span>
          </button>

          {completedGames.length > 0 && (
            <button
              className="ctrl-btn"
              onClick={() => {
                setCompletedGames([]);
                setCurrentActions([]);
              }}
            >
              <RotateCcw size={12} /> Reset Series
            </button>
          )}
        </div>
      </section>

      {showVault && burnedIds.size > 0 && (
        <div
          style={{
            padding: "8px 18px",
            background: "#121a27",
            borderBottom: "1px solid var(--border-subtle)",
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
            alignItems: "center",
          }}
        >
          <span className="mono" style={{ fontSize: 11, color: "var(--amber-pinch)", marginRight: 6 }}>
            PERMANENTLY LOCKED (G1–G{completedGames.length}):
          </span>
          {Array.from(burnedIds).map((cid) => (
            <span key={cid} className="cliff-badge WARNING">
              {champById.get(cid)?.name ?? cid}
            </span>
          ))}
        </div>
      )}

      {/* Main 3-Column War-Room Workspace */}
      <main className={`war-room-grid ${stageMode ? "stage-mode" : ""}`}>
        {/* Blue Team Column */}
        <TeamDraftColumn
          side="blue"
          team={blueTeam}
          allTeams={teams}
          onSelectTeam={(id) => {
            setBlueTeamId(id);
            setCompletedGames([]);
            setCurrentActions([]);
          }}
          actions={currentActions}
          activeSlot={activeSlot}
          champById={champById}
          cliffs={blueCliffs}
          stageMode={stageMode}
        />

        {/* Center Command Deck */}
        <section className="center-stack">
          {/* Active Turn / Rehearsal Clock Banner */}
          <div
            className={`turn-banner ${
              activeSlot ? (activeSlot.side === "blue" ? "blue-turn" : "red-turn") : "complete"
            }`}
          >
            <div>
              <div className="mono" style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
                GAME {gameNumber} OF {maxGames} · {activeSlot ? activeSlot.phase.toUpperCase() : "DRAFT LOCKED"}
              </div>
              <div className="display" style={{ fontSize: 18, fontWeight: 700 }}>
                {activeSlot ? (
                  <>
                    <span style={{ color: activeSlot.side === "blue" ? "var(--c9-blue)" : "var(--red-side)" }}>
                      {activeSlot.label}
                    </span>{" "}
                    — {activeSlot.side === "blue" ? blueTeam.name : redTeam.name}{" "}
                    {activeSlot.type === "ban" ? "BAN" : "PICK"}
                  </>
                ) : (
                  <span style={{ color: "var(--emerald-ok)" }}>
                    Game {gameNumber} Draft Complete — Commit to Burn 10 Champions
                  </span>
                )}
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {activeSlot ? (
                <>
                  <button
                    className={`ctrl-btn ${timerEnabled ? "active" : ""}`}
                    onClick={() => {
                      setTimerEnabled((t) => !t);
                      setSecondsLeft(30);
                    }}
                    title="Toggle 30s stage shot-clock rehearsal"
                  >
                    <Clock size={13} /> {timerEnabled ? "Clock ON" : "30s Clock"}
                  </button>
                  {timerEnabled && (
                    <div className={`timer-box ${secondsLeft <= 8 ? "urgent" : ""}`}>
                      00:{String(secondsLeft).padStart(2, "0")}
                    </div>
                  )}
                  <button
                    className="ctrl-btn"
                    onClick={handleUndo}
                    disabled={currentActions.length === 0}
                    title="Undo last action (Ctrl+Z)"
                  >
                    <Undo2 size={13} /> Undo
                  </button>
                </>
              ) : (
                <>
                  {gameNumber < maxGames && (
                    <>
                      <button className="ctrl-btn primary" onClick={() => handleCommitGame("blue")}>
                        <CheckCircle2 size={13} /> Blue Won → G{gameNumber + 1}
                      </button>
                      <button
                        className="ctrl-btn"
                        style={{ borderColor: "var(--red-side)", color: "var(--red-side)" }}
                        onClick={() => handleCommitGame("red")}
                      >
                        <CheckCircle2 size={13} /> Red Won → G{gameNumber + 1}
                      </button>
                    </>
                  )}
                  <button className="ctrl-btn" onClick={handleUndo}>
                    <Undo2 size={13} /> Edit Last
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Calibrated Live Draft Win Probability Meter */}
          {winProb && (
            <div className="winprob-strip" aria-label="Calibrated live draft win probability">
              <div className="winprob-top mono">
                <span style={{ color: "var(--c9-blue)", fontWeight: 700 }}>
                  {blueTeam.name} {winProb.blueWinProb.toFixed(1)}%
                  {!stageMode && blueTeam.elo ? (
                    <span style={{ fontWeight: 400, opacity: 0.72, marginLeft: 5, fontSize: 10 }}>
                      (Elo {Math.round(blueTeam.elo)})
                    </span>
                  ) : null}
                </span>
                <span
                  className="winprob-meta"
                  title={
                    meta.draftModel
                      ? `${meta.draftModel.method} | Brier ${meta.draftModel.holdoutBrier} vs ${meta.draftModel.baselineBrier} baseline | ECE ${meta.draftModel.holdoutEce ?? 0}` +
                        (meta.draftModel.proAlignment
                          ? ` | Pro Pick Top-5 Recall: ${meta.draftModel.proAlignment.engineTop5RecallPct}% vs ${meta.draftModel.proAlignment.metaTop5RecallPct}% Meta (${meta.draftModel.proAlignment.g3PlusEngineTop5Pct}% in G3+)`
                          : "")
                      : undefined
                  }
                >
                  {meta.draftModel
                    ? stageMode
                      ? `ELO + L2 · OOS AUC ${meta.draftModel.holdoutAuc.toFixed(3)} · ${meta.draftModel.holdoutAccuracyPct}% ACC`
                      : `ELO + L2 · ${meta.draftModel.holdoutGames}g OOS AUC ${meta.draftModel.holdoutAuc.toFixed(3)} · ${meta.draftModel.holdoutAccuracyPct}% ACC${
                          meta.draftModel.proAlignment ? ` · ${meta.draftModel.proAlignment.g3PlusEngineTop5Pct}% G3+ TOP-5` : ""
                        }`
                    : "CALIBRATED DRAFT WIN PROB"}
                </span>
                <span style={{ color: "var(--red-side)", fontWeight: 700 }}>
                  {!stageMode && redTeam.elo ? (
                    <span style={{ fontWeight: 400, opacity: 0.72, marginRight: 5, fontSize: 10 }}>
                      (Elo {Math.round(redTeam.elo)})
                    </span>
                  ) : null}
                  {winProb.redWinProb.toFixed(1)}% {redTeam.name}
                </span>
              </div>
              <div className="winprob-bar">
                <div className="winprob-fill-blue" style={{ width: `${winProb.blueWinProb}%` }} />
                <div className="winprob-midline" />
              </div>
              {!stageMode && (
                <div className="winprob-drivers mono">
                  <span>
                    Elo/Macro:{" "}
                    <strong style={{ color: winProb.drivers.teamPrior >= 0 ? "var(--c9-blue)" : "var(--red-side)" }}>
                      {winProb.drivers.teamPrior >= 0 ? "+" : ""}
                      {winProb.drivers.teamPrior}%
                    </strong>
                  </span>
                  <span>
                    Side:{" "}
                    <strong style={{ color: winProb.drivers.sideEdge >= 0 ? "var(--c9-blue)" : "var(--red-side)" }}>
                      {winProb.drivers.sideEdge >= 0 ? "+" : ""}
                      {winProb.drivers.sideEdge}%
                    </strong>
                  </span>
                  <span>
                    Draft EB:{" "}
                    <strong style={{ color: winProb.drivers.champStrength >= 0 ? "var(--c9-blue)" : "var(--red-side)" }}>
                      {winProb.drivers.champStrength >= 0 ? "+" : ""}
                      {winProb.drivers.champStrength}%
                    </strong>
                  </span>
                  <span>
                    Mastery:{" "}
                    <strong style={{ color: winProb.drivers.rosterMastery >= 0 ? "var(--c9-blue)" : "var(--red-side)" }}>
                      {winProb.drivers.rosterMastery >= 0 ? "+" : ""}
                      {winProb.drivers.rosterMastery}%
                    </strong>
                  </span>
                  <span>
                    Synergy:{" "}
                    <strong style={{ color: winProb.drivers.synergyEdge >= 0 ? "var(--c9-blue)" : "var(--red-side)" }}>
                      {winProb.drivers.synergyEdge >= 0 ? "+" : ""}
                      {winProb.drivers.synergyEdge}%
                    </strong>
                  </span>
                  <span>
                    Counter:{" "}
                    <strong style={{ color: winProb.drivers.counterEdge >= 0 ? "var(--c9-blue)" : "var(--red-side)" }}>
                      {winProb.drivers.counterEdge >= 0 ? "+" : ""}
                      {winProb.drivers.counterEdge}%
                    </strong>
                  </span>
                </div>
              )}
            </div>
          )}

          {/* 2-Ply Fearless Regret Recommendations */}
          {activeSlot && (
            <div className="panel">
              <div className="panel-header">
                <h2 className="panel-title">
                  <Sparkles size={14} color="#00aeef" />
                  2-PLY FEARLESS REGRET ENGINE ({activeSlot.type.toUpperCase()})
                </h2>
                <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-secondary)" }}>
                  Press 1–{recommendations.length} to lock · Exact Bipartite Flex + Minimax Ply-2
                </span>
              </div>
              <div className="panel-body">
                <div className="rec-grid">
                  {recommendations.map((rec, idx) => {
                    const isExpanded = inspectedChampId === rec.champion.id;
                    return (
                      <div
                        key={rec.champion.id}
                        role="button"
                        tabIndex={0}
                        className={`rec-card ${idx === 0 ? "top-pick" : ""}`}
                        onClick={() => handleSelectChampion(rec.champion.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleSelectChampion(rec.champion.id);
                          }
                        }}
                      >
                        <div className="rec-head">
                          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                            <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>
                              #{idx + 1}
                            </span>
                            <span className="rec-name">{rec.champion.name}</span>
                            <span className="mono" style={{ fontSize: 10, color: "var(--ink-secondary)" }}>
                              {rec.targetRole}
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                            {rec.winProbDelta !== 0 && (
                              <span
                                className={`wp-delta-pill mono ${rec.winProbDelta > 0 ? "pos" : "neg"}`}
                                title="Calibrated Win Probability shift for acting side"
                              >
                                {rec.winProbDelta > 0 ? "+" : ""}
                                {rec.winProbDelta.toFixed(1)}% WP
                              </span>
                            )}
                            <span className="rec-score">{rec.totalScore.toFixed(1)}</span>
                            {!stageMode && (
                              <button
                                type="button"
                                className={`inspect-btn mono ${isExpanded ? "active" : ""}`}
                                title="Inspect 7-factor math breakdown"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setInspectedChampId((cur) => (cur === rec.champion.id ? null : rec.champion.id));
                                }}
                              >
                                {isExpanded ? "×" : "i"}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mono rec-metrics-line">
                          <span>EB {rec.champion.ebWinRate}%</span>
                          <span>Pres {rec.champion.presencePct}%</span>
                          {rec.breakdown.opponentPinch > 0 && (
                            <span style={{ color: "var(--amber-pinch)" }}>Pinch +{rec.breakdown.opponentPinch}</span>
                          )}
                          {rec.breakdown.twoPlyDelta !== 0 && (
                            <span style={{ color: rec.breakdown.twoPlyDelta > 0 ? "var(--emerald-ok)" : "var(--red-side)" }}>
                              2-Ply {rec.breakdown.twoPlyDelta > 0 ? "+" : ""}
                              {rec.breakdown.twoPlyDelta}
                            </span>
                          )}
                          {rec.breakdown.futureFlexCost > 0 && (
                            <span style={{ color: "var(--red-side)" }}>Regret -{rec.breakdown.futureFlexCost}</span>
                          )}
                        </div>

                        {rec.predictedReply && !stageMode && (
                          <div className="two-ply-line mono">
                            ↳ {rec.predictedReply.summary}
                            {rec.comboPair ? (
                              <span style={{ color: "var(--emerald-ok)", marginLeft: 8 }}>
                                · {rec.comboPair.summary}
                              </span>
                            ) : null}
                          </div>
                        )}

                        <div className="reason-row">
                          {rec.reasons.length > 0 ? (
                            rec.reasons.map((r, rIdx) => (
                              <span key={rIdx} className={`reason-tag ${r.kind}`}>
                                {r.label}
                              </span>
                            ))
                          ) : (
                            <span className="reason-tag positive">
                              High pro presence ({rec.champion.picks}P / {rec.champion.bans}B)
                            </span>
                          )}
                        </div>

                        {isExpanded && !stageMode && (
                          <div className="factor-drawer mono" onClick={(e) => e.stopPropagation()}>
                            <span>Meta/Mast: {rec.breakdown.metaAndMastery}</span>
                            <span>Syn: {rec.breakdown.synergyLift}</span>
                            <span>Cnt: {rec.breakdown.counterLift}</span>
                            <span>Comp: {rec.breakdown.compBalance}</span>
                            <span>Pinch: +{rec.breakdown.opponentPinch}</span>
                            <span>2-Ply: {rec.breakdown.twoPlyDelta >= 0 ? "+" : ""}{rec.breakdown.twoPlyDelta}</span>
                            <span>Regret: -{rec.breakdown.futureFlexCost}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Champion Selector Matrix (Hidden in Stage Mode once draft complete) */}
          {activeSlot && !stageMode && (
            <div className="panel">
              <div className="panel-header">
                <h2 className="panel-title">CHAMPION POOL MATRIX ({filteredChampions.length})</h2>
                <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-secondary)" }}>
                  {burnedIds.size} Fearless burned · {currentActions.length} used in G{gameNumber}
                </span>
              </div>
              <div className="panel-body">
                <div className="filter-bar">
                  <input
                    className="search-input"
                    type="text"
                    placeholder="Filter champion name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <button
                    className={`role-chip ${roleFilter === "ALL" ? "active" : ""}`}
                    onClick={() => setRoleFilter("ALL")}
                  >
                    ALL
                  </button>
                  {ROLES.map((r) => (
                    <button
                      key={r}
                      className={`role-chip ${roleFilter === r ? "active" : ""}`}
                      onClick={() => setRoleFilter(r)}
                    >
                      {r.slice(0, 3)}
                    </button>
                  ))}
                </div>

                <div className="champ-grid">
                  {filteredChampions.map((c) => {
                    const isBurned = burnedIds.has(c.id);
                    const isLocked = unavailableIds.has(c.id);
                    return (
                      <button
                        key={c.id}
                        className={`champ-tile ${isBurned ? "burned" : ""}`}
                        disabled={isLocked}
                        onClick={() => handleSelectChampion(c.id)}
                        title={
                          isBurned
                            ? `${c.name} is permanently burned in Fearless Vault`
                            : `${c.name} — ${c.roles.join("/")} | EB WR ${c.ebWinRate}% | G3+ Index ${c.fearlessDepth}x`
                        }
                      >
                        <div className="champ-tile-name">
                          {isBurned ? "🔒 " : ""}
                          {c.name}
                        </div>
                        <div className="champ-tile-meta">
                          <span>{c.primaryRole.slice(0, 3)}</span>
                          <span>{c.ebWinRate}%</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Draft-to-Early-14m Macro Bridge */}
          <div className="panel">
            <div className="panel-header">
              <h2 className="panel-title">DRAFT → FIRST 14 MIN MACRO BRIDGE</h2>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  className={`role-chip ${radarTeamSide === "red" ? "active" : ""}`}
                  onClick={() => setRadarTeamSide("red")}
                >
                  Scout {redTeam.name.split(" ")[0]}
                </button>
                <button
                  className={`role-chip ${radarTeamSide === "blue" ? "active" : ""}`}
                  onClick={() => setRadarTeamSide("blue")}
                >
                  Self {blueTeam.name.split(" ")[0]}
                </button>
                <button
                  className="role-chip"
                  onClick={() => setRadarMode((m) => (m === "kills" ? "deaths" : "kills"))}
                >
                  {radarMode === "kills" ? "Kills" : "Deaths"}
                </button>
              </div>
            </div>

            <div className="panel-body">
              <div className="macro-grid">
                <RiftRadarSvg
                  bins={radarMode === "kills" ? radarTeam.earlyMacro.killHeatmap : radarTeam.earlyMacro.deathHeatmap}
                  mode={radarMode}
                  teamName={radarTeam.name}
                  gridSize={meta.heatGridSize}
                />

                <div>
                  {!stageMode && (
                    <div className="macro-kpi-strip">
                      <div className="kpi-cell">
                        <div className="kpi-label">14m Gold Diff</div>
                        <div
                          className="kpi-val"
                          style={{ color: radarTeam.earlyMacro.avgGoldDiff14m >= 0 ? "var(--emerald-ok)" : "var(--red-side)" }}
                        >
                          {radarTeam.earlyMacro.avgGoldDiff14m >= 0 ? "+" : ""}
                          {radarTeam.earlyMacro.avgGoldDiff14m}g
                        </div>
                      </div>
                      <div className="kpi-cell">
                        <div className="kpi-label">1st Grub %</div>
                        <div className="kpi-val" style={{ color: "var(--amber-pinch)" }}>
                          {radarTeam.earlyMacro.firstVoidGrubPct}%
                        </div>
                      </div>
                      <div className="kpi-cell">
                        <div className="kpi-label">1st Drake %</div>
                        <div className="kpi-val" style={{ color: "var(--c9-blue)" }}>
                          {radarTeam.earlyMacro.firstDrakePct}%
                        </div>
                      </div>
                      <div className="kpi-cell">
                        <div className="kpi-label">1st Blood %</div>
                        <div className="kpi-val">{radarTeam.earlyMacro.firstBloodPct}%</div>
                      </div>
                    </div>
                  )}

                  {earlyCalls.map((call, idx) => (
                    <div key={idx} className={`call-card ${call.priority}`}>
                      <div className="call-tag">{call.tag}</div>
                      <div className="call-headline">{call.headline}</div>
                      <div className="call-detail">{call.detail}</div>
                    </div>
                  ))}

                  {!stageMode && (
                    <div className="comp-axes" aria-label="Blue vs Red composition profile">
                      {(
                        [
                          ["Carry", "carry"],
                          ["Frontline", "frontline"],
                          ["Engage", "engage"],
                          ["Vision", "vision"],
                          ["Early", "earlySpike"],
                        ] as const
                      ).map(([label, key]) => (
                        <div key={key} className="axis-col">
                          <div className="kpi-label">{label}</div>
                          <div className="mono" style={{ fontSize: 10.5, marginTop: 2 }}>
                            <span style={{ color: "var(--c9-blue)" }}>{blueComp[key]}</span> /{" "}
                            <span style={{ color: "var(--red-side)" }}>{redComp[key]}</span>
                          </div>
                          <div className="axis-bar-track" title={`Blue ${blueComp[key]}`}>
                            <div
                              className="axis-bar-fill"
                              style={{ width: `${blueComp[key]}%`, background: "var(--c9-blue)" }}
                            />
                          </div>
                          <div className="axis-bar-track red-track" title={`Red ${redComp[key]}`}>
                            <div
                              className="axis-bar-fill"
                              style={{ width: `${redComp[key]}%`, background: "var(--red-side)" }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Red Team Column */}
        <TeamDraftColumn
          side="red"
          team={redTeam}
          allTeams={teams}
          onSelectTeam={(id) => {
            setRedTeamId(id);
            setCompletedGames([]);
            setCurrentActions([]);
          }}
          actions={currentActions}
          activeSlot={activeSlot}
          champById={champById}
          cliffs={redCliffs}
          stageMode={stageMode}
        />
      </main>

      <footer className="app-footer mono">
        <span>C9 ChronoDraft · Built with PyCharm 2026.1.1, JetBrains Air &amp; Junie · MIT License</span>
        <span>Zero Raw GRID Files Bundled · Aggregate Telemetry Only · Not Endorsed by Riot Games</span>
      </footer>
    </div>
  );
};
