"use client";

import { useState } from "react";

export type WeatherPreference = "AUTO" | "SUNNY" | "RAIN" | "FOG" | "SNOW";
export type TurretControlMode = "keyboard" | "mouse";
export type LobbyTab = "deploy" | "loadout" | "controls" | "settings";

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
  selectedWeapon: number;
  onSelectWeapon: (index: number) => void;
  weatherPref: WeatherPreference;
  liveWeather: string;
  onSelectWeather: (mode: WeatherPreference) => void;
  turretControl: TurretControlMode;
  onSelectTurretControl: (mode: TurretControlMode) => void;
  muted: boolean;
  onToggleSound: () => void;
  onDeploy: () => void;
  onResetRecords: () => void;
  lastBattle: LastBattleSummary | null;
}

const DEFAULT_WEAPONS: WeaponSpec[] = [
  { index: 0, name: "Cannon", damage: 45, cool: 1, speed: 130, blast: 0, beam: false },
  { index: 1, name: "Machine gun", damage: 6, cool: 0.09, speed: 105, blast: 0, beam: false },
  { index: 2, name: "Missiles", damage: 35, cool: 1.15, speed: 92, blast: 6, beam: false },
  { index: 3, name: "Railgun", damage: 100, cool: 2, speed: 260, blast: 0, beam: true },
];

const WEAPON_META: Record<number, { glyph: string; role: string }> = {
  0: { glyph: "◎", role: "Balanced heavy shell with strong impact." },
  1: { glyph: "▤", role: "Rapid-fire suppression for close fights." },
  2: { glyph: "➤", role: "Explosive rockets with splash damage." },
  3: { glyph: "ϟ", role: "Instant high-damage energy beam." },
};

const WEATHER_OPTIONS: { id: WeatherPreference; label: string }[] = [
  { id: "AUTO", label: "AUTO" },
  { id: "SUNNY", label: "SUNNY" },
  { id: "RAIN", label: "RAIN" },
  { id: "FOG", label: "FOG" },
  { id: "SNOW", label: "SNOW" },
];

export default function GameLobby({
  callsign,
  onCallsignChange,
  bestScore,
  bestWave,
  weapons,
  selectedWeapon,
  onSelectWeapon,
  weatherPref,
  liveWeather,
  onSelectWeather,
  turretControl,
  onSelectTurretControl,
  muted,
  onToggleSound,
  onDeploy,
  onResetRecords,
  lastBattle,
}: GameLobbyProps) {
  const [tab, setTab] = useState<LobbyTab>("deploy");
  const list = weapons.length > 0 ? weapons : DEFAULT_WEAPONS;
  const activeWeapon = list.find((item) => item.index === selectedWeapon) ?? list[0];

  return (
    <div className="lobby-shell" role="dialog" aria-label="Rustyard Tanks Lobby">
      {/* Top navigation bar */}
      <header className="lobby-topbar">
        <div className="lobby-brand">
          <div className="lobby-brand-mark">RY</div>
          <div className="lobby-brand-text">
            <strong>RUSTYARD TANKS</strong>
            <span>FIELD OPERATIONS</span>
          </div>
        </div>

        <nav className="lobby-nav" aria-label="Lobby sections">
          {(
            [
              ["deploy", "DEPLOY"],
              ["loadout", "LOADOUT"],
              ["controls", "CONTROLS"],
              ["settings", "SETTINGS"],
            ] as [LobbyTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`lobby-tab ${tab === id ? "active" : ""}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="lobby-topbar-right">
          <label className="lobby-callsign-box" title="Commander Callsign">
            <span className="lobby-status-dot" aria-hidden="true" />
            <input
              type="text"
              className="lobby-callsign-input"
              maxLength={14}
              value={callsign}
              onChange={(e) => onCallsignChange(e.target.value)}
              aria-label="Commander callsign"
              placeholder="CALLSIGN"
            />
          </label>

          <button
            type="button"
            className="lobby-icon-btn"
            onClick={onToggleSound}
            aria-label={muted ? "Unmute sound" : "Mute sound"}
            title={muted ? "Unmute sound" : "Mute sound"}
          >
            {muted ? (
              <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 10v4h4l5 4V6l-5 4H4z" />
                <path d="m17 9 5 6m0-6-5 6" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 10v4h4l5 4V6l-5 4H4z" />
                <path d="M17 9a5 5 0 0 1 0 6" />
                <path d="M19.5 6.5a9 9 0 0 1 0 11" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* Main dynamic area (right side kept open for the live 3D tank preview) */}
      <main className="lobby-main">
        {tab === "deploy" && (
          <section className="lobby-hero">
            <div className="lobby-kicker">
              <span className="lobby-status-dot" />
              LIVE SECTOR · {liveWeather}
            </div>

            <h1 className="lobby-title">
              <span>RUSTYARD</span>
              <strong>TANKS</strong>
            </h1>

            <p className="lobby-subtitle">
              Armored wave combat across hilly woodland terrain, mudflats, and river crossings. Pick your starting weapon, dial in weather, and deploy.
            </p>

            {lastBattle && (
              <div className="lobby-last-battle">
                <div>
                  <strong>
                    {lastBattle.wave > 1 ? `DEFEATED ON WAVE ${lastBattle.wave}` : "TANK DESTROYED"}
                  </strong>
                  <span>
                    Final score: {lastBattle.score} · Best: {bestScore}
                  </span>
                </div>
                {lastBattle.isNewBest && (
                  <span className="lobby-record-badge">NEW BEST</span>
                )}
              </div>
            )}

            <div className="lobby-quick-row lobby-interactive">
              <span className="lobby-quick-label">Battlefield Weather</span>
              <div className="lobby-pill-group">
                {WEATHER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`lobby-pill ${weatherPref === opt.id ? "active" : ""}`}
                    onClick={() => onSelectWeather(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lobby-summary-grid">
              <button
                type="button"
                className="lobby-summary-card"
                onClick={() => setTab("loadout")}
              >
                <small>Starting Weapon</small>
                <strong>
                  {WEAPON_META[activeWeapon.index]?.glyph ?? "◎"} {activeWeapon.name.toUpperCase()}
                </strong>
              </button>

              <button
                type="button"
                className="lobby-summary-card"
                onClick={() => setTab("settings")}
              >
                <small>Turret Aiming</small>
                <strong>{turretControl === "mouse" ? "MOUSE AIM" : "KEYBOARD (, / .)"}</strong>
              </button>
            </div>

            <div className="lobby-cta-row">
              <button
                type="button"
                className="lobby-deploy-btn"
                onClick={onDeploy}
              >
                <span>{lastBattle ? "REDEPLOY" : "DEPLOY"}</span>
                <span aria-hidden="true">→</span>
              </button>
              <button
                type="button"
                className="lobby-secondary-btn"
                onClick={() => setTab("loadout")}
              >
                LOADOUT
              </button>
            </div>
          </section>
        )}

        {tab === "loadout" && (
          <section className="lobby-panel lobby-interactive">
            <div className="lobby-panel-head">
              <h2>ARMORY LOADOUT</h2>
              <span>SELECT STARTING WEAPON</span>
            </div>

            <div className="lobby-weapon-grid">
              {list.map((weapon) => {
                const meta = WEAPON_META[weapon.index] ?? { glyph: "◎", role: "" };
                const selected = weapon.index === selectedWeapon;
                const dmgPct = Math.min(100, Math.round((weapon.damage / 100) * 100));
                const ratePct = Math.min(100, Math.round((1 / Math.max(0.09, weapon.cool)) * 9));
                const velPct = Math.min(100, Math.round((weapon.speed / 260) * 100));

                return (
                  <button
                    key={weapon.index}
                    type="button"
                    className={`lobby-weapon-card ${selected ? "selected" : ""}`}
                    onClick={() => onSelectWeapon(weapon.index)}
                  >
                    <div className="lobby-weapon-top">
                      <div className="lobby-weapon-title">
                        <span className="lobby-weapon-glyph">{meta.glyph}</span>
                        <strong>{weapon.name.toUpperCase()}</strong>
                      </div>
                      {selected && <span className="lobby-equipped-tag">READY</span>}
                    </div>

                    <div className="lobby-stat-list">
                      <div className="lobby-stat-row">
                        <span>DMG</span>
                        <div className="lobby-stat-bar">
                          <i style={{ width: `${dmgPct}%` }} />
                        </div>
                        <span>{weapon.damage}</span>
                      </div>
                      <div className="lobby-stat-row">
                        <span>RELOAD</span>
                        <div className="lobby-stat-bar">
                          <i style={{ width: `${ratePct}%` }} />
                        </div>
                        <span>{weapon.cool}s</span>
                      </div>
                      <div className="lobby-stat-row">
                        <span>SPEED</span>
                        <div className="lobby-stat-bar">
                          <i style={{ width: `${velPct}%` }} />
                        </div>
                        <span>{weapon.speed}</span>
                      </div>
                    </div>

                    <span className="lobby-weapon-role">{meta.role}</span>
                  </button>
                );
              })}
            </div>

            <div className="lobby-cta-row">
              <button type="button" className="lobby-deploy-btn" onClick={onDeploy}>
                <span>DEPLOY WITH {activeWeapon.name.toUpperCase()}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </section>
        )}

        {tab === "controls" && (
          <section className="lobby-panel lobby-interactive">
            <div className="lobby-panel-head">
              <h2>FIELD CONTROLS</h2>
              <span>KEYBOARD &amp; MOUSE</span>
            </div>

            <div className="lobby-controls-grid">
              <div className="lobby-key-card">
                <span>Drive &amp; steer</span>
                <kbd>W A S D</kbd>
              </div>
              <div className="lobby-key-card">
                <span>Rotate turret</span>
                <kbd>, / . or Mouse</kbd>
              </div>
              <div className="lobby-key-card">
                <span>Fire weapon</span>
                <kbd>Space / Click</kbd>
              </div>
              <div className="lobby-key-card">
                <span>Switch weapon</span>
                <kbd>1 – 4 / Q</kbd>
              </div>
              <div className="lobby-key-card">
                <span>Stats &amp; loadout info</span>
                <kbd>Tab</kbd>
              </div>
              <div className="lobby-key-card">
                <span>Pause menu</span>
                <kbd>P / Esc</kbd>
              </div>
              <div className="lobby-key-card">
                <span>Tactical waypoint</span>
                <kbd>Click Map</kbd>
              </div>
              <div className="lobby-key-card">
                <span>Zoom camera</span>
                <kbd>Scroll Wheel</kbd>
              </div>
            </div>

            <div className="lobby-cta-row">
              <button type="button" className="lobby-deploy-btn" onClick={onDeploy}>
                <span>DEPLOY NOW</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </section>
        )}

        {tab === "settings" && (
          <section className="lobby-panel lobby-interactive">
            <div className="lobby-panel-head">
              <h2>SETTINGS</h2>
              <span>PREFERENCES</span>
            </div>

            <div className="lobby-settings-list">
              <div className="lobby-setting-row">
                <div>
                  <strong>Turret Control</strong>
                  <small>Choose keyboard rotation or mouse aiming.</small>
                </div>
                <div className="lobby-pill-group">
                  <button
                    type="button"
                    className={`lobby-pill ${turretControl === "keyboard" ? "active" : ""}`}
                    onClick={() => onSelectTurretControl("keyboard")}
                  >
                    KEYBOARD
                  </button>
                  <button
                    type="button"
                    className={`lobby-pill ${turretControl === "mouse" ? "active" : ""}`}
                    onClick={() => onSelectTurretControl("mouse")}
                  >
                    MOUSE
                  </button>
                </div>
              </div>

              <div className="lobby-setting-row">
                <div>
                  <strong>Sound Effects</strong>
                  <small>Engine rumble, cannons, missiles, and weather audio.</small>
                </div>
                <button
                  type="button"
                  className={`lobby-pill ${!muted ? "active" : ""}`}
                  onClick={onToggleSound}
                >
                  {muted ? "MUTED" : "SOUND ON"}
                </button>
              </div>

              <div className="lobby-setting-row">
                <div>
                  <strong>Weather</strong>
                  <small>Lock a condition or let the battlefield cycle automatically.</small>
                </div>
                <div className="lobby-pill-group">
                  {WEATHER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`lobby-pill ${weatherPref === opt.id ? "active" : ""}`}
                      onClick={() => onSelectWeather(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="lobby-setting-row">
                <div>
                  <strong>Saved Records</strong>
                  <small>Best wave {bestWave} · Best score {bestScore} (stored locally).</small>
                </div>
                <button
                  type="button"
                  className="lobby-pill"
                  onClick={onResetRecords}
                >
                  RESET
                </button>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Subtle showcase label on right side over the live 3D tank */}
      <div className="lobby-showcase-chip">
        <small>UNIT PREVIEW</small>
        <strong>MK-IV FIELD TANK</strong>
      </div>

      {/* Bottom status bar */}
      <footer className="lobby-bottombar">
        <div className="lobby-bottom-group">
          <span>
            CMDR <b>{callsign || "PILOT-01"}</b>
          </span>
          <span>
            WEAPON <b className="gold">{activeWeapon.name.toUpperCase()}</b>
          </span>
          <span>
            WEATHER <b>{weatherPref === "AUTO" ? `AUTO (${liveWeather})` : weatherPref}</b>
          </span>
        </div>
        <div className="lobby-bottom-group">
          <span>
            BEST WAVE <b className="gold">{bestWave}</b>
          </span>
          <span>
            BEST SCORE <b className="gold">{bestScore}</b>
          </span>
        </div>
      </footer>
    </div>
  );
}
