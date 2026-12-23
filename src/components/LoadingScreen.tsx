"use client";

interface LoadingScreenProps {
  progress: number;
  stage: string;
  detail: string;
  weaponName: string;
  weatherLabel: string;
  callsign: string;
}

const MILESTONES = [
  { label: "Mesh Buffers", threshold: 16 },
  { label: "Textures", threshold: 58 },
  { label: "Terrain & Shaders", threshold: 88 },
  { label: "Armored Units", threshold: 96 },
];

export default function LoadingScreen({
  progress,
  stage,
  detail,
  weaponName,
  weatherLabel,
  callsign,
}: LoadingScreenProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div className="loading-screen" role="status" aria-live="polite" aria-label="Loading battle">
      <div className="loading-backdrop-grid" aria-hidden="true" />

      <div className="loading-card">
        <div className="loading-emblem">
          <div className="loading-ring" />
          <div className="loading-ring-inner" />
          <span>RY</span>
        </div>

        <div className="loading-kicker">OPERATION DEPLOYMENT</div>
        <h2 className="loading-title">
          RUSTYARD <strong>TANKS</strong>
        </h2>

        <div className="loading-brief-chips">
          <span>
            <small>CMDR</small> {callsign || "PILOT-01"}
          </span>
          <span>
            <small>WEAPON</small> {weaponName.toUpperCase()}
          </span>
          <span>
            <small>WEATHER</small> {weatherLabel}
          </span>
        </div>

        <div className="loading-progress-head">
          <span className="loading-stage">{stage}</span>
          <strong className="loading-pct">{clamped}%</strong>
        </div>

        <div className="loading-bar-track">
          <div className="loading-bar-fill" style={{ width: `${clamped}%` }} />
        </div>

        <div className="loading-detail">{detail || "Preparing battlefield assets..."}</div>

        <div className="loading-milestones">
          {MILESTONES.map((m) => {
            const done = clamped >= m.threshold;
            return (
              <div key={m.label} className={`loading-milestone ${done ? "done" : ""}`}>
                <i />
                <span>{m.label}</span>
              </div>
            );
          })}
        </div>

        <p className="loading-tip">
          <strong>TIP:</strong> Click the minimap during battle to set a waypoint, or press{" "}
          <kbd>Q</kbd> / <kbd>1–4</kbd> to switch weapons on the fly.
        </p>
      </div>
    </div>
  );
}
