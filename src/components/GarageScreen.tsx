"use client";

import { DEFAULT_WEAPONS, type WeaponSpec } from "@/components/GameLobby";
import { TANK_HULLS, TURRET_DESIGNS } from "@/game/tankCatalog";

interface GarageScreenProps {
  weapons: WeaponSpec[];
  selectedHullId: string;
  onSelectHull: (hullId: string) => void;
  selectedWeapon: number;
  onSelectWeapon: (index: number) => void;
  onBackToLobby: () => void;
  onStartBattle: () => void;
  inMatch?: boolean;
  cooldownSecs?: number;
}

function TankLogo({ fill, trim, isTruck }: { fill: string; trim: string; isTruck?: boolean }) {
  if (isTruck) {
    return (
      <svg viewBox="0 0 64 36" width="54" height="30" className="grg-svg" aria-hidden="true">
        <rect x="8" y="16" width="46" height="9" rx="2" fill={fill} stroke="#14110f" strokeWidth="2.1" />
        <polygon points="30,16 34,8 46,8 50,16" fill={fill} stroke="#14110f" strokeWidth="2.1" strokeLinejoin="round" />
        <rect x="17" y="9" width="6" height="7" rx="1" fill={trim} stroke="#14110f" strokeWidth="1.6" />
        <rect x="12" y="5" width="16" height="5" rx="2" fill="#2d312c" stroke="#14110f" strokeWidth="1.6" />
        <rect x="26" y="6" width="14" height="2.6" rx="1" fill="#8b8f82" stroke="#14110f" strokeWidth="1" />
        {[18, 45].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy="26" r="6.2" fill="#26282a" stroke="#14110f" strokeWidth="2" />
            <circle cx={cx} cy="26" r="2.6" fill="#9ea399" stroke="#14110f" strokeWidth="1.2" />
          </g>
        ))}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 36" width="54" height="30" className="grg-svg" aria-hidden="true">
      <rect x="34" y="9" width="24" height="4" rx="1.5" fill={trim} stroke="#14110f" strokeWidth="2" />
      <rect x="19" y="6" width="22" height="9" rx="3" fill={fill} stroke="#14110f" strokeWidth="2.2" />
      <polygon
        points="6,21 13,14 48,14 57,21 53,24 9,24"
        fill={fill}
        stroke="#14110f"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <rect x="7" y="21" width="48" height="10" rx="5" fill="#2d312c" stroke="#14110f" strokeWidth="2.2" />
      {[15, 23, 31, 39, 47].map((cx) => (
        <circle key={cx} cx={cx} cy="26" r="2.7" fill="#9ea399" stroke="#14110f" strokeWidth="1.2" />
      ))}
    </svg>
  );
}

function TurretLogo({ index }: { index: number }) {
  if (index === 1) {
    return (
      <svg viewBox="0 0 64 36" width="60" height="34" className="grg-svg" aria-hidden="true">
        <rect x="31" y="11" width="27" height="4" rx="1.5" fill="#8b8f82" stroke="#14110f" strokeWidth="1.8" />
        <rect x="31" y="19" width="27" height="4" rx="1.5" fill="#8b8f82" stroke="#14110f" strokeWidth="1.8" />
        <rect x="44" y="10" width="4" height="14" rx="1" fill="#3a3f37" stroke="#14110f" strokeWidth="1.5" />
        <rect x="10" y="9" width="24" height="16" rx="4" fill="#59683a" stroke="#14110f" strokeWidth="2.2" />
        <circle cx="18" cy="17" r="4.5" fill="#9b7a2c" stroke="#14110f" strokeWidth="1.8" />
      </svg>
    );
  }
  if (index === 2) {
    return (
      <svg viewBox="0 0 64 36" width="60" height="34" className="grg-svg" aria-hidden="true">
        <rect x="12" y="7" width="32" height="20" rx="3" fill="#454c38" stroke="#14110f" strokeWidth="2.2" />
        <rect x="20" y="3" width="16" height="5" rx="1" fill="#6d705f" stroke="#14110f" strokeWidth="1.8" />
        {[12, 21].map((y) => (
          <g key={y}>
            <rect x="40" y={y} width="10" height="5" rx="1" fill="#252822" stroke="#14110f" strokeWidth="1.4" />
            <polygon points={`50,${y} 57,${y + 2.5} 50,${y + 5}`} fill="#d94432" stroke="#14110f" strokeWidth="1.2" />
          </g>
        ))}
        <line x1="16" y1="13" x2="36" y2="13" stroke="#252822" strokeWidth="2" />
        <line x1="16" y1="21" x2="36" y2="21" stroke="#252822" strokeWidth="2" />
      </svg>
    );
  }
  if (index === 3) {
    return (
      <svg viewBox="0 0 64 36" width="60" height="34" className="grg-svg" aria-hidden="true">
        <polygon points="8,11 29,11 33,17 29,23 8,23" fill="#454c38" stroke="#14110f" strokeWidth="2.2" strokeLinejoin="round" />
        <rect x="28" y="10" width="31" height="4.5" rx="1" fill="#252822" stroke="#14110f" strokeWidth="1.6" />
        <rect x="28" y="19.5" width="31" height="4.5" rx="1" fill="#252822" stroke="#14110f" strokeWidth="1.6" />
        <rect x="28" y="14.8" width="29" height="4.4" fill="#5ae0ff" />
        {[35, 43, 51].map((x) => (
          <rect key={x} x={x} y="9" width="3" height="16" rx="1" fill="#38d6ff" stroke="#14110f" strokeWidth="1.2" />
        ))}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 36" width="60" height="34" className="grg-svg" aria-hidden="true">
      <rect x="28" y="14" width="26" height="6" rx="1.5" fill="#454c38" stroke="#14110f" strokeWidth="2" />
      <rect x="51" y="11.5" width="7" height="11" rx="1.5" fill="#252822" stroke="#14110f" strokeWidth="2" />
      <polygon points="8,12 28,9 34,17 28,25 8,22" fill="#59683a" stroke="#14110f" strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx="19" cy="17" r="3" fill="#252822" />
    </svg>
  );
}

export default function GarageScreen({
  weapons,
  selectedHullId,
  onSelectHull,
  selectedWeapon,
  onSelectWeapon,
  onBackToLobby,
  onStartBattle,
  inMatch = false,
  cooldownSecs = 0,
}: GarageScreenProps) {
  const list = weapons.length > 0 ? weapons : DEFAULT_WEAPONS;
  const activeHull = TANK_HULLS.find((h) => h.id === selectedHullId) ?? TANK_HULLS[0];
  const activeTurret = TURRET_DESIGNS.find((t) => t.index === selectedWeapon) ?? TURRET_DESIGNS[0];
  const activeWeapon = list.find((w) => w.index === selectedWeapon) ?? list[0];
  const locked = inMatch && cooldownSecs > 0;
  const turretBuiltIn = !!activeHull.builtInTurret;
  const mm = String(Math.floor(cooldownSecs / 60)).padStart(2, "0");
  const ss = String(cooldownSecs % 60).padStart(2, "0");

  return (
    <div className="grg-overlay" role="dialog" aria-label="Military Camp Garage">
      {/* Top Bar */}
      <header className="grg-topbar">
        <button type="button" className="grg-back-btn" onClick={onBackToLobby}>
          {inMatch ? "← BACK TO MATCH" : "← LOBBY"}
        </button>

        <div className="grg-title-badge">
          <span className="grg-kicker">{inMatch ? "MID-MATCH BAY · PAUSED" : "BASE BAY 04"}</span>
          <strong>MILITARY GARAGE</strong>
        </div>

        <div className="grg-top-right">
          <div className="grg-loadout-pill">
            <span>{activeHull.name.toUpperCase()}</span>
            <b>·</b>
            <strong>{turretBuiltIn ? "VIPER MG" : activeTurret.name.toUpperCase()}</strong>
            <small>HP {activeHull.stats.maxHp} · DMG {activeWeapon.damage}</small>
          </div>
          {inMatch ? (
            <div className={`grg-cooldown-pill ${locked ? "locked" : "ready"}`}>
              {locked ? `WAIT ${mm}:${ss}` : "CHANGE READY"}
            </div>
          ) : (
            <button type="button" className="grg-play-btn" onClick={onStartBattle}>
              PLAY
            </button>
          )}
        </div>
      </header>

      <div className="grg-hint">
        {locked
          ? `Tank & turret locked for ${mm}:${ss} · You can still inspect your tank or return to the match`
          : inMatch
            ? "Pick a new tank or turret — changing triggers a 3:00 cooldown"
            : "⇄ Drag tank to inspect · Scroll to zoom · Equipped turret enters match"}
      </div>

      {/* Bottom Visual Selector Dock — Tanks & Turrets side by side */}
      <footer className="grg-dock">
        <section className="grg-group">
          <div className="grg-group-label">VEHICLES</div>
          <div className="grg-strip">
            {TANK_HULLS.map((hull) => {
              const active = hull.id === selectedHullId;
              const trimHex = `#${hull.trim.toString(16).padStart(6, "0")}`;
              const disabled = locked && !active;
              return (
                <button
                  key={hull.id}
                  type="button"
                  disabled={disabled}
                  className={`grg-card ${active ? "active" : ""} ${disabled ? "locked" : ""}`}
                  onClick={() => onSelectHull(hull.id)}
                >
                  <TankLogo fill={hull.swatch} trim={trimHex} isTruck={!!hull.isTruck} />
                  <strong>{hull.name}</strong>
                  <small>
                    {hull.stats.weightTons}t · {Math.round(hull.stats.speedMult * 100)}% SPD
                  </small>
                </button>
              );
            })}
          </div>
        </section>

        <div className="grg-divider" aria-hidden="true" />

        <section className="grg-group">
          <div className="grg-group-label">
            {turretBuiltIn ? "TURRET (BUILT-IN · LOCKED)" : "TURRETS (1 PER MATCH)"}
          </div>
          <div className="grg-strip">
            {list.map((weapon) => {
              const design = TURRET_DESIGNS.find((d) => d.index === weapon.index);
              const active = weapon.index === selectedWeapon;
              const disabled = (locked || turretBuiltIn) && !active;
              return (
                <button
                  key={weapon.index}
                  type="button"
                  disabled={disabled}
                  className={`grg-card ${active ? "active" : ""} ${disabled ? "locked" : ""}`}
                  onClick={() => onSelectWeapon(weapon.index)}
                >
                  <TurretLogo index={weapon.index} />
                  <strong>{turretBuiltIn && active ? "Viper MG" : weapon.name}</strong>
                  <small>
                    {turretBuiltIn && active
                      ? "Built-in"
                      : design
                        ? design.designName
                        : `DMG ${weapon.damage}`}
                  </small>
                </button>
              );
            })}
          </div>
        </section>
      </footer>
    </div>
  );
}
