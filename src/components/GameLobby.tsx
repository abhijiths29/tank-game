"use client";

import { useEffect, useState } from "react";
import { TANK_HULLS, TURRET_DESIGNS } from "@/game/tankCatalog";

export type WeatherPreference = "AUTO" | "SUNRISE" | "SUNNY" | "RAIN" | "FOG" | "SNOW" | "SUNSET" | "NIGHT";
export type TurretControlMode = "keyboard" | "mouse";
export type LobbyDrawer = "none" | "tanks" | "settings" | "controls";

export interface WeaponSpec {
  index: number;
  name: string;
  damage: number;
  cool: number;
  speed: number;
  blast: number;
  beam: boolean;
}

export interface LastBattleSummary {
  wave: number;
  score: number;
  isNewBest: boolean;
}

interface GameLobbyProps {
  callsign: string;
  onCallsignChange: (name: string) => void;
  bestScore: number;
  bestWave: number;
  weapons: WeaponSpec[];
  selectedHullId: string;
  onSelectHull: (hullId: string) => void;
  selectedWeapon: number;
  onSelectWeapon: (index: number) => void;
  weatherPref: WeatherPreference;
  onSelectWeather: (mode: WeatherPreference) => void;
  turretControl: TurretControlMode;
  onSelectTurretControl: (mode: TurretControlMode) => void;
  muted: boolean;
  onToggleSound: () => void;
  onResetCamera: () => void;
  onOpenGarage: () => void;
  onStartBattle: () => void;
  onResetRecords: () => void;
  lastBattle: LastBattleSummary | null;
}

export const DEFAULT_WEAPONS: WeaponSpec[] = [
  { index: 0, name: "Cannon", damage: 45, cool: 1, speed: 130, blast: 0, beam: false },
  { index: 1, name: "Machine gun", damage: 10, cool: 0.09, speed: 105, blast: 0, beam: false },
  { index: 2, name: "Missiles", damage: 35, cool: 1.15, speed: 92, blast: 6, beam: false },
  { index: 3, name: "Railgun", damage: 100, cool: 2, speed: 260, blast: 0, beam: true },
];

const WEAPON_META: Record<number, { role: string }> = {
  0: { role: "Balanced heavy shell" },
  1: { role: "Twin rapid-fire barrels" },
  2: { role: "Twin 4-tube rocket pods" },
  3: { role: "Dual-rail energy lance" },
};

function TankLogo({ fill, trim }: { fill: string; trim: string }) {
  return (
    <svg viewBox="0 0 64 36" width="52" height="29" className="arc-unit-logo" aria-hidden="true">
      {/* Barrel & turret silhouette */}
      <rect x="34" y="9" width="24" height="4" rx="1.5" fill={trim} stroke="#14110f" strokeWidth="2" />
      <rect x="19" y="6" width="22" height="9" rx="3" fill={fill} stroke="#14110f" strokeWidth="2.2" />
      {/* Hull body */}
      <polygon
        points="6,21 13,14 48,14 57,21 53,24 9,24"
        fill={fill}
        stroke="#14110f"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Treads */}
      <rect x="7" y="21" width="48" height="10" rx="5" fill="#2d312c" stroke="#14110f" strokeWidth="2.2" />
      {[15, 23, 31, 39, 47].map((cx) => (
        <circle key={cx} cx={cx} cy="26" r="2.7" fill="#9ea399" stroke="#14110f" strokeWidth="1.2" />
      ))}
    </svg>
  );
}

function TurretLogo({ index }: { index: number }) {
  if (index === 1) {
    // Machine Gun — Twin Autocannon
    return (
      <svg viewBox="0 0 64 36" width="52" height="29" className="arc-unit-logo" aria-hidden="true">
        <rect x="31" y="11" width="27" height="4" rx="1.5" fill="#8b8f82" stroke="#14110f" strokeWidth="1.8" />
        <rect x="31" y="19" width="27" height="4" rx="1.5" fill="#8b8f82" stroke="#14110f" strokeWidth="1.8" />
        <rect x="44" y="10" width="4" height="14" rx="1" fill="#3a3f37" stroke="#14110f" strokeWidth="1.5" />
        <rect x="10" y="9" width="24" height="16" rx="4" fill="#59683a" stroke="#14110f" strokeWidth="2.2" />
        <circle cx="18" cy="17" r="4.5" fill="#9b7a2c" stroke="#14110f" strokeWidth="1.8" />
      </svg>
    );
  }
  if (index === 2) {
    // Missiles — MLRS Rocket Pod
    return (
      <svg viewBox="0 0 64 36" width="52" height="29" className="arc-unit-logo" aria-hidden="true">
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
    // Railgun — EM Gauss Lance
    return (
      <svg viewBox="0 0 64 36" width="52" height="29" className="arc-unit-logo" aria-hidden="true">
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
  // 0: Cannon — Original MK-IV Heavy
  return (
    <svg viewBox="0 0 64 36" width="52" height="29" className="arc-unit-logo" aria-hidden="true">
      <rect x="28" y="14" width="26" height="6" rx="1.5" fill="#454c38" stroke="#14110f" strokeWidth="2" />
      <rect x="51" y="11.5" width="7" height="11" rx="1.5" fill="#252822" stroke="#14110f" strokeWidth="2" />
      <polygon points="8,12 28,9 34,17 28,25 8,22" fill="#59683a" stroke="#14110f" strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx="19" cy="17" r="3" fill="#252822" />
    </svg>
  );
}

const WEATHER_OPTIONS: { id: WeatherPreference; label: string }[] = [
  { id: "AUTO", label: "AUTO" },
  { id: "SUNRISE", label: "SUNRISE" },
  { id: "SUNNY", label: "SUNNY" },
  { id: "RAIN", label: "RAIN" },
  { id: "FOG", label: "FOG" },
  { id: "SNOW", label: "SNOW" },
  { id: "SUNSET", label: "SUNSET" },
  { id: "NIGHT", label: "NIGHT" },
];

export default function GameLobby({
  callsign,
  onCallsignChange,
  bestScore,
  bestWave,
  weapons,
  selectedHullId,
  onSelectHull,
  selectedWeapon,
  onSelectWeapon,
  weatherPref,
  onSelectWeather,
  turretControl,
  onSelectTurretControl,
  muted,
  onToggleSound,
  onResetCamera,
  onOpenGarage,
  onStartBattle,
  onResetRecords,
  lastBattle,
}: GameLobbyProps) {
  const [drawer, setDrawer] = useState<LobbyDrawer>("none");
  const [toast, setToast] = useState<string | null>(null);
  const [eventSecs, setEventSecs] = useState(9 * 3600 + 16);

  const list = weapons.length > 0 ? weapons : DEFAULT_WEAPONS;
  const activeWeapon = list.find((item) => item.index === selectedWeapon) ?? list[0];

  // Derived rank & progress from real player best score / wave
  const rank = Math.max(1, bestWave || 1);
  const rankProgress = Math.min(100, ((bestScore % 500) / 500) * 100);

  // Ticking countdown badge for the Events banner
  useEffect(() => {
    const id = window.setInterval(() => {
      setEventSecs((s) => (s > 0 ? s - 1 : 9 * 3600));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2200);
  };

  const formatTimer = (total: number) => {
    const h = String(Math.floor(total / 3600)).padStart(2, "0");
    const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
    const s = String(total % 60).padStart(2, "0");
    return `${h}:${m}:${s}`;
  };

  const cycleWeather = () => {
    const ids = WEATHER_OPTIONS.map((w) => w.id);
    const next = ids[(ids.indexOf(weatherPref) + 1) % ids.length];
    onSelectWeather(next);
  };

  return (
    <div className="arc-lobby" role="dialog" aria-label="Rustyard Tanks Lobby">
      {/* Subtle targeting corner brackets framing the live 3D rotatable tank */}
      <div className="arc-frame-brackets" aria-hidden="true">
        <i className="tl" />
        <i className="tr" />
        <i className="bl" />
        <i className="br" />
      </div>

      {/* TOP BAR */}
      <header className="arc-topbar">
        {/* Top-left profile ribbon with avatar + editable callsign */}
        <div className="arc-profile">
          <div className="arc-avatar" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="100%" height="100%">
              <rect width="64" height="64" fill="#3a2518" />
              <circle cx="32" cy="24" r="13" fill="#f0b688" stroke="#14110f" strokeWidth="3" />
              <path d="M16 17c4-8 28-8 32 0l-2 5H18z" fill="#4f5e36" stroke="#14110f" strokeWidth="3" />
              <path d="M22 27h20v4c0 5-4 8-10 8s-10-3-10-8z" fill="#7c4724" stroke="#14110f" strokeWidth="2.5" />
              <rect x="25" y="21" width="5" height="3.5" rx="1" fill="#14110f" />
              <rect x="34" y="21" width="5" height="3.5" rx="1" fill="#14110f" />
              <path d="M14 58c2-12 10-18 18-18s16 6 18 18z" fill="#59683a" stroke="#14110f" strokeWidth="3" />
            </svg>
          </div>
          <label className="arc-name-ribbon" title="Click to edit your callsign">
            <input
              type="text"
              className="arc-name-input"
              maxLength={12}
              value={callsign}
              onChange={(e) => onCallsignChange(e.target.value)}
              aria-label="Commander callsign"
              placeholder="PILOT-01"
            />
          </label>
        </div>

        {/* Top-center currency bar (placeholder values ready for economy hookup) */}
        <div className="arc-currencies">
          <button type="button" className="arc-curr" onClick={() => showToast("Gold shop coming soon!")}>
            <span className="arc-curr-icon gold-bar" aria-hidden="true">
              <svg viewBox="0 0 28 24" width="24" height="20">
                <polygon points="6,4 22,4 26,18 2,18" fill="#f5c946" stroke="#14110f" strokeWidth="2.5" strokeLinejoin="round" />
                <polygon points="8,7 20,7 22,12 6,12" fill="#ffe999" />
              </svg>
            </span>
            <b>0</b>
          </button>

          <button type="button" className="arc-curr" onClick={() => showToast("Medals coming soon!")}>
            <span className="arc-curr-icon" aria-hidden="true">
              <svg viewBox="0 0 26 26" width="22" height="22">
                <polygon points="13,2 23,7 21,21 13,24 5,21 3,7" fill="#e6452e" stroke="#14110f" strokeWidth="2.5" />
                <polygon points="13,6 15,11 20,11 16,14 17.5,19 13,16 8.5,19 10,14 6,11 11,11" fill="#ffd447" />
              </svg>
            </span>
            <b>0</b>
          </button>

          <button type="button" className="arc-curr" onClick={() => showToast("Scrap upgrades coming soon!")}>
            <span className="arc-curr-icon" aria-hidden="true">
              <svg viewBox="0 0 26 26" width="22" height="22">
                <polygon points="5,6 18,4 22,18 9,22" fill="#63db44" stroke="#14110f" strokeWidth="2.5" strokeLinejoin="round" />
                <polygon points="8,9 16,7 18,14 10,16" fill="#baf79e" />
              </svg>
            </span>
            <b>0</b>
          </button>

          <button type="button" className="arc-curr" onClick={() => showToast("Gems store coming soon!")}>
            <span className="arc-curr-icon" aria-hidden="true">
              <svg viewBox="0 0 26 26" width="22" height="22">
                <polygon points="13,2 23,10 18,23 8,23 3,10" fill="#c768f2" stroke="#14110f" strokeWidth="2.5" strokeLinejoin="round" />
                <polygon points="13,4 19,10 13,13 7,10" fill="#ebb8ff" />
              </svg>
            </span>
            <b>0</b>
          </button>
        </div>

        {/* Top-right utility buttons (CHAT + SETTINGS) */}
        <div className="arc-utils">
          <button
            type="button"
            className="arc-util-btn"
            onClick={() => showToast("Squad chat coming soon!")}
            aria-label="Chat"
          >
            <span className="arc-badge-alert" aria-hidden="true">!</span>
            <svg viewBox="0 0 28 28" width="28" height="28" fill="#fff" stroke="#14110f" strokeWidth="2.4" strokeLinejoin="round">
              <path d="M4 5h20v14H12l-6 5v-5H4z" />
            </svg>
            <small>CHAT</small>
          </button>

          <button
            type="button"
            className={`arc-util-btn ${drawer === "settings" ? "active" : ""}`}
            onClick={() => setDrawer((d) => (d === "settings" ? "none" : "settings"))}
            aria-label="Settings"
          >
            <svg viewBox="0 0 28 28" width="28" height="28" fill="#fff" stroke="#14110f" strokeWidth="2.2" strokeLinejoin="round">
              <circle cx="14" cy="14" r="4.5" />
              <path d="M14 2l2.2 3.2 3.8-.8.8 3.8 3.2 2.2-1.8 3.5 1.8 3.5-3.2 2.2-.8 3.8-3.8-.8L14 26l-2.2-3.2-3.8.8-.8-3.8-3.2-2.2 1.8-3.5-1.8-3.5 3.2-2.2.8-3.8 3.8.8z" fill="none" stroke="#14110f" strokeWidth="5.2" />
              <path d="M14 2l2.2 3.2 3.8-.8.8 3.8 3.2 2.2-1.8 3.5 1.8 3.5-3.2 2.2-.8 3.8-3.8-.8L14 26l-2.2-3.2-3.8.8-.8-3.8-3.2-2.2 1.8-3.5-1.8-3.5 3.2-2.2.8-3.8 3.8.8z" fill="#fff" stroke="none" />
              <circle cx="14" cy="14" r="4.6" fill="#2b302b" stroke="#14110f" strokeWidth="2" />
            </svg>
            <small>SETTINGS</small>
          </button>
        </div>
      </header>

      {/* Rank progress strip floating above the tank */}
      <div className="arc-rank-bar">
        <div className="arc-rank-num">
          <strong>{rank}</strong>
          <span>RANK</span>
        </div>
        <div className="arc-rank-track-wrap">
          <div className="arc-rank-track">
            <div className="arc-rank-fill" style={{ width: `${Math.max(12, rankProgress)}%` }} />
            <b className="arc-rank-score">{bestScore}</b>
          </div>
          <svg className="arc-trophy" viewBox="0 0 28 28" width="28" height="28">
            <path d="M7 5h14v7a7 7 0 0 1-14 0V5z" fill="#f7c83c" stroke="#14110f" strokeWidth="2.4" />
            <path d="M7 7H3v3a4 4 0 0 0 4 4M21 7h4v3a4 4 0 0 1-4 4" fill="none" stroke="#f7c83c" strokeWidth="2.6" />
            <rect x="11" y="19" width="6" height="4" fill="#f7c83c" stroke="#14110f" strokeWidth="2" />
            <rect x="8" y="23" width="12" height="3" fill="#d99d1c" stroke="#14110f" strokeWidth="2" />
          </svg>
        </div>
      </div>

      {/* Left vertical arcade icon rail */}
      <nav className="arc-left-rail" aria-label="Lobby menu">
        <button type="button" className="arc-rail-btn" onClick={() => showToast("Store coming soon!")}>
          <span className="arc-badge-alert" aria-hidden="true">!</span>
          <div className="arc-rail-card">
            <svg viewBox="0 0 36 32" width="34" height="30" fill="none" stroke="#14110f" strokeWidth="2.8" strokeLinejoin="round">
              <path d="M3 5h5l3 14h17l4-10H10" fill="#dbe3a0" />
              <polygon points="15,9 21,9 24,16 12,16" fill="#f5c946" />
              <circle cx="14" cy="25" r="3" fill="#14110f" />
              <circle cx="25" cy="25" r="3" fill="#14110f" />
            </svg>
          </div>
          <small>STORE</small>
        </button>

        <button
          type="button"
          className="arc-rail-btn"
          onClick={onOpenGarage}
        >
          <span className="arc-badge-count" aria-hidden="true">1</span>
              <div className="arc-rail-card">
            <svg viewBox="0 0 38 30" width="34" height="28" fill="#5b634b" stroke="#14110f" strokeWidth="2.5" strokeLinejoin="round">
              <rect x="5" y="16" width="28" height="9" rx="4.5" fill="#4b5244" />
              <path d="M10 16l3-6h12l3 6z" fill="#8b9670" />
              <line x1="21" y1="11" x2="34" y2="5" stroke="#14110f" strokeWidth="4" strokeLinecap="round" />
              <circle cx="11" cy="20.5" r="1.8" fill="#d9e0b8" stroke="none" />
              <circle cx="19" cy="20.5" r="1.8" fill="#d9e0b8" stroke="none" />
              <circle cx="27" cy="20.5" r="1.8" fill="#d9e0b8" stroke="none" />
            </svg>
          </div>
          <small>GARAGE</small>
        </button>

        <button type="button" className="arc-rail-btn" onClick={() => showToast("Friends & squads coming soon!")}>
          <div className="arc-rail-card">
            <svg viewBox="0 0 36 32" width="34" height="30" stroke="#14110f" strokeWidth="2.2" strokeLinejoin="round">
              <circle cx="10" cy="11" r="4" fill="#d5a679" />
              <circle cx="26" cy="11" r="4" fill="#d5a679" />
              <circle cx="18" cy="10" r="5" fill="#e8ba8a" />
              <path d="M4 26c0-6 3-9 6-9s6 3 6 9z" fill="#6f7a4b" />
              <path d="M20 26c0-6 3-9 6-9s6 3 6 9z" fill="#6f7a4b" />
              <path d="M11 27c0-7 3-11 7-11s7 4 7 11z" fill="#8c9659" />
            </svg>
          </div>
          <small>SOCIALS</small>
        </button>

        <button
          type="button"
          className={`arc-rail-btn ${drawer === "controls" ? "active" : ""}`}
          onClick={() => setDrawer((d) => (d === "controls" ? "none" : "controls"))}
        >
          <div className="arc-rail-card">
            <svg viewBox="0 0 34 32" width="32" height="30" stroke="#14110f" strokeWidth="2.4" strokeLinejoin="round">
              <polygon points="5,6 27,4 29,26 7,28" fill="#f7f4e4" />
              <line x1="10" y1="11" x2="23" y2="10" stroke="#14110f" strokeWidth="2.5" />
              <line x1="10.5" y1="16" x2="23.5" y2="15" stroke="#14110f" strokeWidth="2" />
              <line x1="11" y1="21" x2="20" y2="20" stroke="#14110f" strokeWidth="2" />
            </svg>
          </div>
          <small>NEWS</small>
        </button>
      </nav>

      {/* Empty squad invite slots flanking the tank */}
      <button
        type="button"
        className="arc-squad-tag left"
        onClick={() => showToast("Squad invites coming soon!")}
      >
        <span className="arc-online-pill">SQUAD</span>
        <span className="arc-squad-name">
          <b>INVITE</b>
          <i>+</i>
        </span>
      </button>

      <button
        type="button"
        className="arc-squad-tag right"
        onClick={() => showToast("Squad invites coming soon!")}
      >
        <span className="arc-online-pill">SQUAD</span>
        <span className="arc-squad-name">
          <i>+</i>
          <b>INVITE</b>
        </span>
      </button>

      {/* Last battle defeat badge (if returning from a run) */}
      {lastBattle && (
        <div className="arc-last-battle">
          <strong>
            {lastBattle.wave > 1 ? `DEFEATED · WAVE ${lastBattle.wave}` : "TANK DESTROYED"}
          </strong>
          <span>
            Score {lastBattle.score} · Best {bestScore}
            {lastBattle.isNewBest ? " (NEW BEST!)" : ""}
          </span>
        </div>
      )}

      {/* Optional compact floating drawer for TANKS (Loadout), SETTINGS, or NEWS (Controls) */}
      {drawer !== "none" && (
        <section className="arc-drawer">
          <div className="arc-drawer-head">
            <h2>
              {drawer === "tanks"
                ? "GARAGE"
                : drawer === "settings"
                  ? "SETTINGS"
                  : "FIELD INTEL & CONTROLS"}
            </h2>
            <button type="button" className="arc-drawer-close" onClick={() => setDrawer("none")}>
              ✕
            </button>
          </div>

          {drawer === "tanks" && (
            <div className="arc-garage">
              <div className="arc-garage-note">
                Pick both your tank hull &amp; turret before PLAY. Only your equipped turret enters the match.
              </div>

              <div className="arc-garage-section-title">TANK HULL ({TANK_HULLS.length})</div>
              <div className="arc-logo-grid">
                {TANK_HULLS.map((hull) => {
                  const active = hull.id === selectedHullId;
                  const trimHex = `#${hull.trim.toString(16).padStart(6, "0")}`;
                  return (
                    <button
                      key={hull.id}
                      type="button"
                      className={`arc-logo-card ${active ? "active" : ""}`}
                      onClick={() => onSelectHull(hull.id)}
                    >
                      <TankLogo fill={hull.swatch} trim={trimHex} />
                      <strong>{hull.name}</strong>
                      <small>{hull.tag}</small>
                    </button>
                  );
                })}
              </div>

              <div className="arc-garage-section-title">TURRET / WEAPON (4)</div>
              <div className="arc-logo-grid">
                {list.map((weapon) => {
                  const meta = WEAPON_META[weapon.index] ?? { role: "" };
                  const design = TURRET_DESIGNS.find((d) => d.index === weapon.index);
                  const active = weapon.index === selectedWeapon;
                  return (
                    <button
                      key={weapon.index}
                      type="button"
                      className={`arc-logo-card ${active ? "active" : ""}`}
                      onClick={() => onSelectWeapon(weapon.index)}
                    >
                      <TurretLogo index={weapon.index} />
                      <strong>{weapon.name}</strong>
                      <small>
                        {design ? design.designName : meta.role} · DMG {weapon.damage}
                      </small>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {drawer === "settings" && (
            <div className="arc-settings-list">
              <div className="arc-setting-row">
                <span>Turret Aim</span>
                <div className="arc-btn-group">
                  <button
                    type="button"
                    className={turretControl === "keyboard" ? "on" : ""}
                    onClick={() => onSelectTurretControl("keyboard")}
                  >
                    KEYS
                  </button>
                  <button
                    type="button"
                    className={turretControl === "mouse" ? "on" : ""}
                    onClick={() => onSelectTurretControl("mouse")}
                  >
                    MOUSE
                  </button>
                </div>
              </div>

              <div className="arc-setting-row">
                <span>Sound FX</span>
                <button type="button" className={!muted ? "on" : ""} onClick={onToggleSound}>
                  {muted ? "MUTED" : "ON"}
                </button>
              </div>

              <div className="arc-setting-row">
                <span>Weather</span>
                <div className="arc-btn-group">
                  {WEATHER_OPTIONS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      className={weatherPref === w.id ? "on" : ""}
                      onClick={() => onSelectWeather(w.id)}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="arc-setting-row">
                <span>Camera</span>
                <button type="button" onClick={onResetCamera}>
                  RESET TANK VIEW
                </button>
              </div>

              <div className="arc-setting-row">
                <span>Records (W{bestWave} / {bestScore})</span>
                <button type="button" onClick={onResetRecords}>
                  RESET
                </button>
              </div>
            </div>
          )}

          {drawer === "controls" && (
            <div className="arc-intel-grid">
              <div><span>Drive</span><kbd>W A S D</kbd></div>
              <div><span>Aim turret</span><kbd>, / . or Mouse</kbd></div>
              <div><span>Fire</span><kbd>Space / Click</kbd></div>
              <div><span>Weapons</span><kbd>1 – 4 / Q</kbd></div>
              <div><span>Stats menu</span><kbd>Tab</kbd></div>
              <div><span>Pause</span><kbd>P / Esc</kbd></div>
              <div><span>Waypoint</span><kbd>Click Map</kbd></div>
              <div><span>Rotate Lobby</span><kbd>Drag Tank</kbd></div>
            </div>
          )}
        </section>
      )}

      {/* Subtle rotate hint just above bottom bar */}
      <div className="arc-rotate-hint">⇄ Drag tank to rotate · Scroll to zoom</div>

      {/* BOTTOM BAR: Crates left, Event/Mode banner center, HUGE PLAY button right */}
      <footer className="arc-bottom">
        {/* Supply crates */}
        <div className="arc-crates">
          <button
            type="button"
            className="arc-crate-slot"
            onClick={() => showToast("Supply crates coming soon!")}
          >
            <svg viewBox="0 0 68 58" width="66" height="56">
              <polygon points="8,20 34,8 60,18 60,44 34,54 8,42" fill="#8ad128" stroke="#14110f" strokeWidth="3.5" strokeLinejoin="round" />
              <polygon points="8,20 34,30 60,18 34,8" fill="#bcf24c" stroke="#14110f" strokeWidth="3" strokeLinejoin="round" />
              <polygon points="34,30 60,18 60,44 34,54" fill="#6aa81e" stroke="#14110f" strokeWidth="3" strokeLinejoin="round" />
              <rect x="20" y="19" width="7" height="10" rx="1.5" fill="#d9e890" stroke="#14110f" strokeWidth="2.5" transform="skewY(18)" />
              <rect x="42" y="29" width="8" height="11" rx="1.5" fill="#e6f59f" stroke="#14110f" strokeWidth="2.5" transform="skewY(-20)" />
            </svg>
            <div className="arc-crate-bar">
              <i style={{ width: "20%" }} />
              <b>2/10</b>
            </div>
          </button>

          <button
            type="button"
            className="arc-crate-slot ready"
            onClick={() => showToast("Tactical crates coming soon!")}
          >
            <svg viewBox="0 0 68 58" width="66" height="56">
              <polygon points="8,20 34,8 60,18 60,44 34,54 8,42" fill="#3b9be0" stroke="#14110f" strokeWidth="3.5" strokeLinejoin="round" />
              <polygon points="8,20 34,30 60,18 34,8" fill="#77c7ff" stroke="#14110f" strokeWidth="3" strokeLinejoin="round" />
              <polygon points="34,30 60,18 60,44 34,54" fill="#2876b5" stroke="#14110f" strokeWidth="3" strokeLinejoin="round" />
              <rect x="41" y="29" width="8" height="10" rx="1.5" fill="#f7c83c" stroke="#14110f" strokeWidth="2.4" transform="skewY(-20)" />
            </svg>
            <div className="arc-crate-bar ready">
              <i style={{ width: "100%" }} />
              <b>10/10</b>
            </div>
          </button>
        </div>

        {/* Center Event / Mode ribbon */}
        <div className="arc-event-wrap">
          <div className="arc-event-badge">
            <span className="arc-badge-alert" aria-hidden="true">!</span>
            <strong>NEW EVENTS!</strong>
            <small>{formatTimer(eventSecs)}</small>
          </div>
          <button
            type="button"
            className="arc-event-banner"
            onClick={cycleWeather}
            title="Click to cycle battlefield weather"
          >
            <div className="arc-event-top">
              <strong>WAVE BATTLE</strong>
            </div>
            <div className="arc-event-sub">
              <span className="arc-event-gem" aria-hidden="true">
                <svg viewBox="0 0 26 26" width="22" height="22">
                  <polygon points="13,2 23,10 18,23 8,23 3,10" fill="#c768f2" stroke="#14110f" strokeWidth="2.4" />
                  <polygon points="13,4 19,10 13,13 7,10" fill="#ebb8ff" />
                </svg>
              </span>
              <span>
                {weatherPref === "AUTO" ? "AUTO WEATHER" : weatherPref} · {activeWeapon.name.toUpperCase()}
              </span>
            </div>
          </button>
        </div>

        {/* Huge bold skewed PLAY button */}
        <button type="button" className="arc-play-btn" onClick={onStartBattle}>
          <span>PLAY</span>
        </button>
      </footer>

      {/* Toast message for future/coming-soon buttons */}
      {toast && <div className="arc-toast">{toast}</div>}
    </div>
  );
}
