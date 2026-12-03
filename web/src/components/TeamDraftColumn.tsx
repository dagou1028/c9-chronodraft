import React from "react";
import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  ChampionData,
  DraftAction,
  DraftSlotDef,
  RolePoolCliffStatus,
  Side,
  TeamData,
} from "../types";

interface TeamDraftColumnProps {
  side: Side;
  team: TeamData;
  allTeams: TeamData[];
  onSelectTeam: (teamId: string) => void;
  actions: DraftAction[];
  activeSlot: DraftSlotDef | null;
  champById: Map<string, ChampionData>;
  cliffs: RolePoolCliffStatus[];
  stageMode: boolean;
}

const BLUE_BAN_STEPS = [1, 3, 5, 14, 16];
const RED_BAN_STEPS = [2, 4, 6, 13, 15];
const BLUE_PICK_STEPS = [
  { step: 7, label: "B1" },
  { step: 10, label: "B2" },
  { step: 11, label: "B3" },
  { step: 18, label: "B4" },
  { step: 19, label: "B5" },
];
const RED_PICK_STEPS = [
  { step: 8, label: "R1" },
  { step: 9, label: "R2" },
  { step: 12, label: "R3" },
  { step: 17, label: "R4" },
  { step: 20, label: "R5" },
];

export const TeamDraftColumn: React.FC<TeamDraftColumnProps> = ({
  side,
  team,
  allTeams,
  onSelectTeam,
  actions,
  activeSlot,
  champById,
  cliffs,
  stageMode,
}) => {
  const actionByStep = new Map(actions.map((a) => [a.step, a]));
  const banSteps = side === "blue" ? BLUE_BAN_STEPS : RED_BAN_STEPS;
  const pickSteps = side === "blue" ? BLUE_PICK_STEPS : RED_PICK_STEPS;
  const isBlue = side === "blue";

  const criticalCount = cliffs.filter((c) => c.severity === "CRITICAL").length;
  const warningCount = cliffs.filter((c) => c.severity === "WARNING").length;

  return (
    <aside className="panel">
      <div className={`panel-header ${isBlue ? "blue-accent" : "red-accent"}`}>
        <h2 className="panel-title" style={{ color: isBlue ? "var(--c9-blue)" : "var(--red-side)" }}>
          {isBlue ? "BLUE SIDE" : "RED SIDE"}
        </h2>
        <span className="mono" style={{ fontSize: 11, color: "var(--ink-secondary)" }}>
          {isBlue ? `B-WR ${team.blueWinRate}%` : `R-WR ${team.redWinRate}%`}
        </span>
      </div>

      <div className="panel-body">
        <div className="team-selector-row">
          <select
            className="ctrl-select"
            style={{ width: "100%" }}
            value={team.id}
            aria-label={`${side} side team`}
            onChange={(e) => onSelectTeam(e.target.value)}
          >
            {allTeams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.region} · {t.games}g)
              </option>
            ))}
          </select>
          <div className="team-meta-row mono">
            <span>
              {team.wins}W-{team.games - team.wins}L ({team.winRate}%)
            </span>
            <span>14m GD: {team.earlyMacro.avgGoldDiff14m >= 0 ? "+" : ""}{team.earlyMacro.avgGoldDiff14m}g</span>
          </div>
        </div>

        {/* 5 Bans */}
        <div className="ban-strip" aria-label={`${side} bans`}>
          {banSteps.map((step, i) => {
            const act = actionByStep.get(step);
            const champ = act ? champById.get(act.championId) : null;
            const isActive = activeSlot?.step === step;
            return (
              <div
                key={step}
                className={`ban-slot ${champ ? "filled" : ""} ${isActive ? "active-slot" : ""}`}
                title={champ ? `Banned: ${champ.name}` : `Ban ${i + 1}`}
              >
                <span style={{ fontSize: 8.5, color: "var(--ink-muted)", lineHeight: 1 }}>{isBlue ? `BB${i + 1}` : `RB${i + 1}`}</span>
                <span className="ban-champ-name">
                  {champ ? champ.name : "—"}
                </span>
              </div>
            );
          })}
        </div>

        {/* 5 Picks */}
        <div className="pick-list" aria-label={`${side} picks`}>
          {pickSteps.map(({ step, label }) => {
            const act = actionByStep.get(step);
            const champ = act ? champById.get(act.championId) : null;
            const isActive = activeSlot?.step === step;
            return (
              <div
                key={step}
                className={`pick-slot ${champ ? (isBlue ? "filled-blue" : "filled-red") : ""} ${
                  isActive ? "active-slot" : ""
                }`}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <span className="slot-badge">{label}</span>
                  <div style={{ minWidth: 0 }}>
                    <div
                      className="display"
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        color: champ ? "var(--ink-primary)" : "var(--ink-muted)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {champ ? champ.name : isActive ? "SELECTING..." : "Open Slot"}
                    </div>
                    {champ && (
                      <div className="mono" style={{ fontSize: 10, color: "var(--ink-secondary)" }}>
                        {champ.roles.join("/")} · EB {champ.ebWinRate}%
                      </div>
                    )}
                  </div>
                </div>
                {champ && champ.flexScore >= 2 && (
                  <span className="cliff-badge WARNING" title="Multi-role flex champion">
                    FLEX
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Hard Fearless Pool Cliff Monitor */}
        <div className="cliff-section">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span className="display" style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-secondary)" }}>
              FEARLESS POOL CLIFF
            </span>
            <span className="mono" style={{ fontSize: 10.5, color: criticalCount > 0 ? "var(--red-side)" : warningCount > 0 ? "var(--amber-pinch)" : "var(--emerald-ok)" }}>
              {criticalCount > 0 ? `${criticalCount} CRIT` : warningCount > 0 ? `${warningCount} WARN` : "DEEP"}
            </span>
          </div>

          {cliffs.map((c) => {
            if (stageMode && c.severity === "SAFE") return null;
            return (
              <div key={c.role} className={`cliff-row ${c.severity}`}>
                <div className="cliff-top">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
                    {c.severity === "CRITICAL" ? (
                      <ShieldAlert size={12} color="#e8455a" />
                    ) : c.severity === "WARNING" ? (
                      <AlertTriangle size={12} color="#f5a623" />
                    ) : (
                      <ShieldCheck size={12} color="#22c55e" />
                    )}
                    <span className="mono" style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                      {c.role.slice(0, 3)}
                    </span>
                    <span>{c.playerName}</span>
                  </span>
                  <span className={`cliff-badge ${c.severity}`}>
                    {c.remainingComfort}/{c.totalComfort}
                  </span>
                </div>
                <div className="cliff-champs">
                  {c.topRemaining.length > 0
                    ? c.topRemaining.slice(0, 3).map((p) => `${p.name} (${p.games}g)`).join(" · ")
                    : "Comfort pool exhausted!"}
                </div>
              </div>
            );
          })}
          {stageMode && criticalCount === 0 && warningCount === 0 && (
            <div className="cliff-safe-note">
              All 5 roles have 3+ comfort picks available.
            </div>
          )}

          {stageMode && (
            <div className="stage-macro-footer mono">
              <div className="stage-macro-item">
                <span>1st Grub</span>
                <strong style={{ color: "var(--amber-pinch)" }}>{team.earlyMacro.firstVoidGrubPct}%</strong>
              </div>
              <div className="stage-macro-item">
                <span>1st Drake</span>
                <strong style={{ color: "var(--c9-blue)" }}>{team.earlyMacro.firstDrakePct}%</strong>
              </div>
              <div className="stage-macro-item">
                <span>1st Blood</span>
                <strong>{team.earlyMacro.firstBloodPct}%</strong>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
