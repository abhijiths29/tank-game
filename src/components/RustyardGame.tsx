"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import GameLobby, {
  DEFAULT_WEAPONS,
  type LastBattleSummary,
  type TurretControlMode,
  type WeatherPreference,
} from "@/components/GameLobby";
import GarageScreen from "@/components/GarageScreen";
import LoadingScreen from "@/components/LoadingScreen";
import { mountGarageScene } from "@/game/garageScene";
import { mountHangarScene } from "@/game/hangarScene";
import { mountRustyardGame } from "@/game/rustyardEngine";
import { DEFAULT_HULL_ID, DEFAULT_WEAPON_INDEX, getHullById } from "@/game/tankCatalog";

type AppPhase = "lobby" | "garage" | "loading" | "playing";

interface HangarApi {
  setLoadout: (loadout: { hullId: string; hullColor: number; weaponIndex: number }) => void;
  resetView: () => void;
  destroy: () => void;
}

interface GarageApi {
  setLoadout: (loadout: { hullId: string; hullColor: number; weaponIndex: number }) => void;
  destroy: () => void;
}

interface EngineApi {
  destroy: () => void;
  toggleSound: () => void;
  setPaused: (paused: boolean) => void;
  applyLoadout: (loadout: { hullId?: string; hullColor?: number; weaponIndex?: number }) => void;
  setWeapon: (index: number) => void;
  setWeatherPreference: (mode: WeatherPreference) => void;
  setTurretControl: (mode: TurretControlMode) => void;
}

interface EngineState {
  playing: boolean;
  paused: boolean;
  muted: boolean;
  turretControl: TurretControlMode;
  weatherMode: string;
  weatherPref: WeatherPreference;
  weaponIndex: number;
}

const STORAGE_CALLSIGN = "rustyard.callsign";
const STORAGE_BEST_SCORE = "rustyard.bestScore";
const STORAGE_BEST_WAVE = "rustyard.bestWave";
const STORAGE_HULL_ID = "rustyard.hullId";
const STORAGE_WEAPON_INDEX = "rustyard.weaponIndex";
const GARAGE_COOLDOWN_MS = 3 * 60 * 1000;

export default function RustyardGame() {
  const hostRef = useRef<HTMLDivElement>(null);
  const inMatchGarageHostRef = useRef<HTMLDivElement>(null);
  const hangarRef = useRef<HangarApi | null>(null);
  const garageRef = useRef<GarageApi | null>(null);
  const engineRef = useRef<EngineApi | null>(null);
  const bestScoreRef = useRef(0);
  const bestWaveRef = useRef(0);

  const [phase, setPhase] = useState<AppPhase>("lobby");
  const [inMatchGarage, setInMatchGarage] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownSecs, setCooldownSecs] = useState(0);
  const [callsign, setCallsign] = useState("PILOT-01");
  const [bestScore, setBestScore] = useState(0);
  const [bestWave, setBestWave] = useState(0);
  const [selectedHullId, setSelectedHullId] = useState(DEFAULT_HULL_ID);
  const [selectedWeapon, setSelectedWeapon] = useState(DEFAULT_WEAPON_INDEX);
  const [weatherPref, setWeatherPref] = useState<WeatherPreference>("AUTO");
  const [turretControl, setTurretControl] = useState<TurretControlMode>("keyboard");
  const [muted, setMuted] = useState(false);
  const [lastBattle, setLastBattle] = useState<LastBattleSummary | null>(null);
  const [loadState, setLoadState] = useState({
    progress: 0,
    stage: "Preparing deployment...",
    detail: "",
  });

  // Load saved records, callsign & garage loadout
  useEffect(() => {
    try {
      const savedName = window.localStorage.getItem(STORAGE_CALLSIGN);
      const savedScore = Number(window.localStorage.getItem(STORAGE_BEST_SCORE) || "0");
      const savedWave = Number(window.localStorage.getItem(STORAGE_BEST_WAVE) || "0");
      const savedHull = window.localStorage.getItem(STORAGE_HULL_ID);
      const savedWeapon = window.localStorage.getItem(STORAGE_WEAPON_INDEX);
      if (savedName) setCallsign(savedName);
      if (savedHull) setSelectedHullId(savedHull);
      if (savedWeapon !== null) {
        const idx = Number(savedWeapon);
        if (Number.isInteger(idx) && idx >= 0 && idx <= 3) setSelectedWeapon(idx);
      }
      if (Number.isFinite(savedScore) && savedScore > 0) {
        bestScoreRef.current = savedScore;
        setBestScore(savedScore);
      }
      if (Number.isFinite(savedWave) && savedWave > 0) {
        bestWaveRef.current = savedWave;
        setBestWave(savedWave);
      }
    } catch {
      // ignore storage restrictions
    }
  }, []);

  // Keep body.in-lobby synced so legacy HUD stays cleanly hidden outside active battle
  useEffect(() => {
    if (phase === "playing") {
      document.body.classList.remove("in-lobby");
    } else {
      document.body.classList.add("in-lobby");
    }
  }, [phase]);

  // Tick 3-minute in-match garage cooldown timer cleanly every second
  useEffect(() => {
    const tick = () => {
      const remain = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSecs(remain);
    };
    tick();
    if (cooldownUntil <= Date.now()) return;
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  // Mount the lightweight interactive 3D hangar turntable while in the lobby
  useEffect(() => {
    if (phase !== "lobby") return;
    const host = hostRef.current;
    if (!host) return;

    const api = mountHangarScene(host, {
      hullId: selectedHullId,
      hullColor: getHullById(selectedHullId).color,
      weaponIndex: selectedWeapon,
    });
    hangarRef.current = api;

    return () => {
      hangarRef.current = null;
      api.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Live-update the lobby 3D tank & turret when the player changes garage loadout
  useEffect(() => {
    if (phase !== "lobby" || !hangarRef.current) return;
    hangarRef.current.setLoadout({
      hullId: selectedHullId,
      hullColor: getHullById(selectedHullId).color,
      weaponIndex: selectedWeapon,
    });
  }, [phase, selectedHullId, selectedWeapon]);

  // Mount the dedicated full-screen 3D Military Camp Garage scene while in "garage" phase or in-match garage
  useEffect(() => {
    const active = phase === "garage" || (phase === "playing" && inMatchGarage);
    if (!active) return;
    const host = phase === "garage" ? hostRef.current : inMatchGarageHostRef.current;
    if (!host) return;

    const api = mountGarageScene(host, {
      hullId: selectedHullId,
      hullColor: getHullById(selectedHullId).color,
      weaponIndex: selectedWeapon,
    });
    garageRef.current = api;

    return () => {
      garageRef.current = null;
      api.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, inMatchGarage]);

  // Live-update the military garage tank & turret when selecting hulls or turrets
  useEffect(() => {
    if ((phase !== "garage" && !inMatchGarage) || !garageRef.current) return;
    garageRef.current.setLoadout({
      hullId: selectedHullId,
      hullColor: getHullById(selectedHullId).color,
      weaponIndex: selectedWeapon,
    });
  }, [phase, inMatchGarage, selectedHullId, selectedWeapon]);

  // Mount the battle engine when leaving the lobby ("loading" -> "playing") and keep it alive
  // until the player returns to "lobby" (or unmounts).
  const battleActive = phase === "loading" || phase === "playing";
  useEffect(() => {
    if (!battleActive) return;
    const host = hostRef.current;
    if (!host) return;

    const controller = new AbortController();
    let mountedEngine: EngineApi | null = null;
    let launchTimer: number | null = null;

    setLoadState({
      progress: 4,
      stage: "Initializing battlefield engine...",
      detail: "Starting asset pipeline",
    });

    mountRustyardGame(host, controller.signal, {
      initialOptions: {
        hullId: selectedHullId,
        hullColor: getHullById(selectedHullId).color,
        weaponIndex: selectedWeapon,
        turretControl,
        weather: weatherPref,
        muted,
      },
      onProgress: (info: { progress: number; stage: string; detail?: string }) => {
        if (controller.signal.aborted) return;
        setLoadState({
          progress: info.progress,
          stage: info.stage,
          detail: info.detail || "",
        });
      },
      onStateChange: (next: EngineState) => {
        setMuted(next.muted);
        setSelectedWeapon(next.weaponIndex);
        setTurretControl(next.turretControl);
        setWeatherPref(next.weatherPref);
      },
      onReturnToLobby: () => {
        setPhase("lobby");
      },
      onGameOver: ({ wave, score }: { wave: number; score: number }) => {
        const isNewBest = score > bestScoreRef.current;
        if (isNewBest) {
          bestScoreRef.current = score;
          setBestScore(score);
          try {
            window.localStorage.setItem(STORAGE_BEST_SCORE, String(score));
          } catch {
            // ignore
          }
        }
        if (wave > bestWaveRef.current) {
          bestWaveRef.current = wave;
          setBestWave(wave);
          try {
            window.localStorage.setItem(STORAGE_BEST_WAVE, String(wave));
          } catch {
            // ignore
          }
        }
        setLastBattle({ wave, score, isNewBest });
        setPhase("lobby");
      },
    })
      .then((api) => {
        if (!api || controller.signal.aborted) {
          api?.destroy();
          return;
        }
        mountedEngine = api as EngineApi;
        engineRef.current = mountedEngine;
        // Brief pause at 100% so the completed loading bar feels crisp and intentional
        launchTimer = window.setTimeout(() => {
          if (!controller.signal.aborted) setPhase("playing");
        }, 280);
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          console.error("Failed to load Rustyard Tanks:", err);
          setPhase("lobby");
        }
      });

    return () => {
      if (launchTimer !== null) window.clearTimeout(launchTimer);
      controller.abort();
      if (engineRef.current === mountedEngine) engineRef.current = null;
      mountedEngine?.destroy();
    };
    // Intentionally keyed on battleActive so transitioning "loading" -> "playing" keeps the engine mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battleActive]);

  const handleCallsignChange = useCallback((value: string) => {
    const cleaned = value.toUpperCase().replace(/[^A-Z0-9 _-]/g, "");
    setCallsign(cleaned);
    try {
      window.localStorage.setItem(STORAGE_CALLSIGN, cleaned);
    } catch {
      // ignore
    }
  }, []);

  const handleSelectHull = useCallback(
    (hullId: string) => {
      if (hullId === selectedHullId) return;
      if (phase === "playing" && inMatchGarage && cooldownUntil > Date.now()) return;
      setSelectedHullId(hullId);
      try {
        window.localStorage.setItem(STORAGE_HULL_ID, hullId);
      } catch {
        // ignore
      }
      if (phase === "playing" && engineRef.current) {
        engineRef.current.applyLoadout({
          hullId,
          hullColor: getHullById(hullId).color,
          weaponIndex: selectedWeapon,
        });
        setCooldownUntil(Date.now() + GARAGE_COOLDOWN_MS);
      }
    },
    [phase, inMatchGarage, cooldownUntil, selectedHullId, selectedWeapon]
  );

  const handleSelectWeapon = useCallback(
    (index: number) => {
      if (index === selectedWeapon) return;
      if (phase === "playing" && inMatchGarage && cooldownUntil > Date.now()) return;
      setSelectedWeapon(index);
      try {
        window.localStorage.setItem(STORAGE_WEAPON_INDEX, String(index));
      } catch {
        // ignore
      }
      if (phase === "playing" && engineRef.current) {
        engineRef.current.applyLoadout({
          hullId: selectedHullId,
          hullColor: getHullById(selectedHullId).color,
          weaponIndex: index,
        });
        setCooldownUntil(Date.now() + GARAGE_COOLDOWN_MS);
      }
    },
    [phase, inMatchGarage, cooldownUntil, selectedHullId, selectedWeapon]
  );

  const handleOpenInMatchGarage = useCallback(() => {
    engineRef.current?.setPaused(true);
    setInMatchGarage(true);
  }, []);

  const handleCloseInMatchGarage = useCallback(() => {
    setInMatchGarage(false);
    engineRef.current?.setPaused(false);
  }, []);

  const handleToggleSound = useCallback(() => {
    if (engineRef.current) {
      engineRef.current.toggleSound();
    } else {
      setMuted((prev) => !prev);
    }
  }, []);

  const handleResetCamera = useCallback(() => {
    hangarRef.current?.resetView();
  }, []);

  const handleStartBattle = useCallback(() => {
    setLastBattle(null);
    setPhase("loading");
  }, []);

  const handleResetRecords = useCallback(() => {
    bestScoreRef.current = 0;
    bestWaveRef.current = 0;
    setBestScore(0);
    setBestWave(0);
    setLastBattle(null);
    try {
      window.localStorage.removeItem(STORAGE_BEST_SCORE);
      window.localStorage.removeItem(STORAGE_BEST_WAVE);
    } catch {
      // ignore
    }
  }, []);

  const activeWeapon =
    DEFAULT_WEAPONS.find((w) => w.index === selectedWeapon) ?? DEFAULT_WEAPONS[0];

  return (
    <>
      <div
        ref={hostRef}
        id="gameCanvasHost"
        style={{ position: "fixed", inset: 0, zIndex: 0 }}
      />

      {/* Active gameplay HUD (hidden cleanly outside phase === "playing" via body.in-lobby) */}
      <div id="info" className="scoreBadge" aria-label="Score">
        <span className="scoreLabel">SCORE</span>
        <strong id="scoreNum">0</strong>
      </div>
      <canvas id="map" width={260} height={260} title="Open tactical map" />

      <div id="navBar" aria-label="Compass and match timer">
        <canvas id="compassTape" width={460} height={40} />
        <div id="matchTimer" aria-label="Time remaining">10:00</div>
      </div>

      <div id="mapPanel" hidden>
        <div id="mapCard">
          <div id="mapHead">
            <span>RUSTYARD RELIEF MAP</span>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span id="mapCoords" style={{ fontSize: "0.7rem", color: "#e8d8a8", marginRight: 6 }}>
                OPEN FIELD · 0m away
              </span>
              <button id="mapZoomOut" type="button" title="Zoom out" style={{ padding: "4px 10px" }}>
                −
              </button>
              <span id="mapZoomLabel" style={{ fontSize: "0.72rem", minWidth: 34, textAlign: "center", color: "#f6ecd2" }}>
                1.0×
              </span>
              <button id="mapZoomIn" type="button" title="Zoom in" style={{ padding: "4px 10px" }}>
                +
              </button>
              <button id="mapZoomReset" type="button" title="Reset view" style={{ padding: "4px 10px" }}>
                1:1
              </button>
              <button id="closeMap" type="button">
                ✕
              </button>
            </div>
          </div>
          <canvas id="mapLarge" width={700} height={700} />
          <div id="mapHint">
            Click to drop a waypoint pin · Scroll to zoom · Drag when zoomed to pan · Press NAVIGATE to autopilot.
          </div>
          <div id="mapActions">
            <button id="navigate" type="button">
              NAVIGATE TO PIN
            </button>
            <button id="clearPin" type="button">
              CLEAR PIN
            </button>
            <button id="closeMap2" type="button">
              CLOSE MAP
            </button>
          </div>
        </div>
      </div>

      <button id="wb" type="button">
        Cannon
      </button>
      <div id="dmg" />
      <div id="tankArcs" aria-hidden="true">
        <svg viewBox="0 0 360 280" width="360" height="280">
          <g id="arcHealthGroup" />
          <g id="arcGaugeGroup" />
        </svg>
        <span id="arcHpText">100</span>
        <span id="arcGaugeText">READY</span>
      </div>
      <div id="gb" className="p">
        <i />
        <b />
      </div>

      <button
        id="pb"
        type="button"
        aria-label="Pause game"
        title="Pause"
        style={{
          position: "fixed",
          right: "calc(14px + 154px + 10px)",
          top: "calc(14px + 43px + env(safe-area-inset-top, 0px))",
          width: 42,
          height: 42,
          padding: 0,
          display: "grid",
          placeItems: "center",
          zIndex: 10,
        }}
      >
        <svg
          viewBox="0 0 24 24"
          width="23"
          height="23"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        >
          <rect x="5" y="4" width="5" height="16" rx="1" />
          <rect x="14" y="4" width="5" height="16" rx="1" />
        </svg>
      </button>

      <div id="pause" className="p" hidden>
        Game paused
        <button id="resume" type="button">
          Resume
        </button>
        <button id="openSettings" type="button">
          Settings
        </button>
        <div id="settingsPanel" hidden>
          <b>Settings</b>
          <button id="openControls" type="button">
            Controls
          </button>
          <button id="sndSetting" type="button">
            Sound: On
          </button>
          <button
            id="openGarageFromSettings"
            type="button"
            onClick={handleOpenInMatchGarage}
          >
            Garage (3m CD)
          </button>
          <button id="closeSettings" type="button">
            Back
          </button>
        </div>
        <div id="controlPanel" hidden>
          <b>Turret Controls</b>
          <button id="mouseMode" type="button">
            Mouse control: OFF
          </button>
          <button id="keyboardMode" className="active" type="button">
            Keyboard control: ON
          </button>
          <div className="smallhint">
            Keyboard mode (default): hold , to rotate left and . to rotate
            right. Space to shoot. Mouse mode: aim with the mouse and click to
            fire.
          </div>
          <button id="backControls" type="button">
            Back to Settings
          </button>
        </div>
        <button id="restart" type="button">
          Restart
        </button>
        <button id="backToLobby" type="button">
          Return to Lobby
        </button>
      </div>

      <button
        id="snd"
        type="button"
        aria-label="Mute sound"
        title="Mute sound"
        style={{
          position: "fixed",
          right: "calc(14px + 154px + 10px)",
          top: "calc(14px + 91px + env(safe-area-inset-top, 0px))",
          width: 42,
          height: 42,
          padding: 0,
          display: "grid",
          placeItems: "center",
          zIndex: 10,
        }}
      >
        <svg
          viewBox="0 0 24 24"
          width="24"
          height="24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 10v4h4l5 4V6l-5 4H4z" />
          <path d="M17 9a5 5 0 0 1 0 6" />
          <path d="M19.5 6.5a9 9 0 0 1 0 11" />
        </svg>
      </button>

      <div id="sl" className="stick" aria-label="Drive control">
        <i />
      </div>
      <button id="fire" type="button" aria-label="Fire weapon">
        FIRE
      </button>

      <div id="weaponBar" aria-label="Weapon selection">
        <button type="button" data-weapon="0" aria-label="Cannon" title="Cannon">
          <span className="weaponGlyph">◎</span>
          <small>CANNON</small>
        </button>
        <button
          type="button"
          data-weapon="1"
          aria-label="Machine gun"
          title="Machine gun"
        >
          <span className="weaponGlyph">▤</span>
          <small>M.GUN</small>
        </button>
        <button
          type="button"
          data-weapon="3"
          aria-label="Railgun"
          title="Railgun"
        >
          <span className="weaponGlyph">ϟ</span>
          <small>RAIL</small>
        </button>
        <button
          type="button"
          data-weapon="2"
          aria-label="Missile"
          title="Missile"
        >
          <span className="weaponGlyph">➤</span>
          <small>MISSILE</small>
        </button>
      </div>

      <div id="spawnShield" hidden>
        GHOST SHIELD · 2.0s
      </div>
      <canvas id="full" width={600} height={600} hidden />
      <div id="wheel" hidden />

      <div id="flash" />

      {phase === "lobby" && (
        <GameLobby
          callsign={callsign}
          onCallsignChange={handleCallsignChange}
          bestScore={bestScore}
          bestWave={bestWave}
          weapons={DEFAULT_WEAPONS}
          selectedHullId={selectedHullId}
          onSelectHull={handleSelectHull}
          selectedWeapon={selectedWeapon}
          onSelectWeapon={handleSelectWeapon}
          weatherPref={weatherPref}
          onSelectWeather={setWeatherPref}
          turretControl={turretControl}
          onSelectTurretControl={setTurretControl}
          muted={muted}
          onToggleSound={handleToggleSound}
          onResetCamera={handleResetCamera}
          onOpenGarage={() => setPhase("garage")}
          onStartBattle={handleStartBattle}
          onResetRecords={handleResetRecords}
          lastBattle={lastBattle}
        />
      )}

      {phase === "playing" && !inMatchGarage && (
        <button
          type="button"
          id="inGameSettingsBtn"
          onClick={() => {
            const p = document.getElementById("pause");
            const sp = document.getElementById("settingsPanel");
            const cp = document.getElementById("controlPanel");
            engineRef.current?.setPaused(true);
            if (p) p.hidden = false;
            if (sp) sp.hidden = false;
            if (cp) cp.hidden = true;
          }}
          aria-label="Settings"
          title="Settings"
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      )}

      {phase === "playing" && inMatchGarage && (
        <>
          <div
            ref={inMatchGarageHostRef}
            style={{ position: "fixed", inset: 0, zIndex: 24, background: "#091f42" }}
          />
          <GarageScreen
            weapons={DEFAULT_WEAPONS}
            selectedHullId={selectedHullId}
            onSelectHull={handleSelectHull}
            selectedWeapon={selectedWeapon}
            onSelectWeapon={handleSelectWeapon}
            onBackToLobby={handleCloseInMatchGarage}
            onStartBattle={handleCloseInMatchGarage}
            inMatch
            cooldownSecs={cooldownSecs}
          />
        </>
      )}

      {phase === "garage" && (
        <GarageScreen
          weapons={DEFAULT_WEAPONS}
          selectedHullId={selectedHullId}
          onSelectHull={handleSelectHull}
          selectedWeapon={selectedWeapon}
          onSelectWeapon={handleSelectWeapon}
          onBackToLobby={() => setPhase("lobby")}
          onStartBattle={handleStartBattle}
        />
      )}

      {phase === "loading" && (
        <LoadingScreen
          progress={loadState.progress}
          stage={loadState.stage}
          detail={loadState.detail}
          weaponName={activeWeapon.name}
          weatherLabel={weatherPref}
          callsign={callsign}
        />
      )}

      <div id="sbar" hidden>
        <span id="sstat" />
        <button id="topen" type="button">
          Stats (Tab)
        </button>
      </div>
      <div id="tmenu" hidden>
        <div id="tcard">
          <button data-t="tank" type="button" className="on">
            Tank
          </button>{" "}
          <button data-t="guns" type="button">
            Weapons
          </button>{" "}
          <button data-t="keys" type="button">
            Controls
          </button>{" "}
          <button id="tclose" type="button">
            Close
          </button>
          <div id="tbody" />
        </div>
      </div>
    </>
  );
}
