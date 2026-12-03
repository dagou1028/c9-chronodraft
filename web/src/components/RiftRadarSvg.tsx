import React from "react";
import { HeatBin } from "../types";

interface RiftRadarSvgProps {
  bins: HeatBin[];
  mode: "kills" | "deaths";
  teamName: string;
  gridSize?: number;
}

/**
 * Pure geometric vector SVG tactical radar of Summoner's Rift (zero copyrighted Riot art).
 * Maps GRID 12x12 binned 0-10m coordinates onto top/mid/bot lanes, river, Baron/Grub pit, and Drake pit.
 */
export const RiftRadarSvg: React.FC<RiftRadarSvgProps> = ({
  bins,
  mode,
  teamName,
  gridSize = 12,
}) => {
  const maxVal = bins.reduce((m, b) => Math.max(m, b[2]), 1);
  const cell = 240 / gridSize;
  const accent = mode === "kills" ? "#e8455a" : "#00aeef";

  return (
    <div className="rift-wrap">
      <svg
        viewBox="0 0 240 240"
        className="rift-svg"
        role="img"
        aria-label={`${teamName} 0 to 10 minute ${mode} tactical radar`}
      >
        {/* Background tactical grid */}
        <rect x="0" y="0" width="240" height="240" fill="#09101a" />
        {Array.from({ length: gridSize - 1 }).map((_, idx) => {
          const pos = (idx + 1) * cell;
          return (
            <g key={idx} opacity="0.22">
              <line x1={pos} y1="0" x2={pos} y2="240" stroke="#24354f" strokeWidth="0.7" />
              <line x1="0" y1={pos} x2="240" y2={pos} stroke="#24354f" strokeWidth="0.7" />
            </g>
          );
        })}

        {/* Minimalist Summoner's Rift Geometry: Outer Lanes + Mid + River */}
        <path
          d="M 24 216 L 24 26 L 214 26"
          fill="none"
          stroke="#2c3e5a"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M 24 216 L 214 216 L 214 26"
          fill="none"
          stroke="#2c3e5a"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line x1="26" y1="214" x2="214" y2="26" stroke="#2c3e5a" strokeWidth="7" strokeLinecap="round" />

        {/* River diagonal */}
        <line
          x1="34"
          y1="34"
          x2="206"
          y2="206"
          stroke="#13314a"
          strokeWidth="14"
          strokeLinecap="round"
          opacity="0.75"
        />

        {/* Blue & Red Base Anchors */}
        <circle cx="24" cy="216" r="6.5" fill="#00aeef" opacity="0.9" />
        <circle cx="216" cy="24" r="6.5" fill="#e8455a" opacity="0.9" />

        {/* Real GRID 0-10m Binned Heat Cells (rendered beneath objective labels for legibility) */}
        {bins.map(([col, row, count]) => {
          const intensity = Math.min(1, count / maxVal);
          const radius = cell * (0.34 + 0.52 * intensity);
          const cx = col * cell + cell / 2;
          const cy = row * cell + cell / 2;
          return (
            <g key={`${col}-${row}`}>
              <circle cx={cx} cy={cy} r={radius * 1.4} fill={accent} opacity={0.12 + intensity * 0.18} />
              <circle cx={cx} cy={cy} r={radius * 0.72} fill={accent} opacity={0.3 + intensity * 0.48} />
              {count >= Math.max(2, Math.ceil(maxVal * 0.65)) && (
                <text
                  x={cx}
                  y={cy + 2.5}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="7"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, ui-monospace, monospace"
                  paintOrder="stroke"
                  stroke="#09101a"
                  strokeWidth="2"
                >
                  {count}
                </text>
              )}
            </g>
          );
        })}

        {/* Objective Pits & Labels (top layer with dark halo so heat cells never obscure them) */}
        <circle cx="76" cy="76" r="10.5" fill="rgba(9, 16, 26, 0.84)" stroke="#f5a623" strokeWidth="1.25" />
        <text
          x="76"
          y="78.5"
          textAnchor="middle"
          fill="#f5a623"
          fontSize="6.4"
          fontWeight="700"
          fontFamily="JetBrains Mono, ui-monospace, monospace"
          paintOrder="stroke"
          stroke="#09101a"
          strokeWidth="2.2"
        >
          GRUB
        </text>
        <circle cx="164" cy="164" r="10.5" fill="rgba(9, 16, 26, 0.84)" stroke="#00aeef" strokeWidth="1.25" />
        <text
          x="164"
          y="166.5"
          textAnchor="middle"
          fill="#00aeef"
          fontSize="6.4"
          fontWeight="700"
          fontFamily="JetBrains Mono, ui-monospace, monospace"
          paintOrder="stroke"
          stroke="#09101a"
          strokeWidth="2.2"
        >
          DRK
        </text>

        {/* Corner Labels */}
        <text
          x="12"
          y="15"
          fill="#9cb0cc"
          fontSize="7.5"
          fontWeight="600"
          fontFamily="JetBrains Mono, ui-monospace, monospace"
          paintOrder="stroke"
          stroke="#09101a"
          strokeWidth="2.5"
        >
          TOP
        </text>
        <text
          x="208"
          y="233"
          fill="#9cb0cc"
          fontSize="7.5"
          fontWeight="600"
          fontFamily="JetBrains Mono, ui-monospace, monospace"
          paintOrder="stroke"
          stroke="#09101a"
          strokeWidth="2.5"
        >
          BOT
        </text>
      </svg>
      <div className="rift-caption mono">
        <div className="rift-caption-title">
          {mode === "kills" ? "0–10m Kill Zones (Threat)" : "0–10m Death Zones (Target)"}
        </div>
        <div className="rift-legend">
          <span className="legend-dot blue" /> Blue Base
          <span className="legend-dot red" /> Red Base
          <span>· 12×12 (# = events)</span>
        </div>
      </div>
    </div>
  );
};
