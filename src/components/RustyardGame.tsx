"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import GameLobby, {
  type LastBattleSummary,
  type TurretControlMode,
  type WeaponSpec,
  type WeatherPreference,
} from "@/components/GameLobby";
import { mountRustyardGame } from "@/game/rustyardEngine";

interface EngineApi {
  startGame: (opts?: {
    weaponIndex?: number;
    turretControl?: TurretControlMode;
    weather?: WeatherPreference;
  }) => void;
  returnToLobby: () => void;
  setWeapon: (index: number) => void;
  setWeatherPreference: (mode: WeatherPreference) => void;
  setTurretControl: (mode: TurretControlMode) => void;
  toggleSound: () => void;
  getWeapons: () => WeaponSpec[];
  destroy: () => void;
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

export default function RustyardGame() {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<EngineApi | null>(null);
  const bestScoreRef = useRef(0);
  const bestWaveRef = useRef(0);

  const [callsign, setCallsign] = useState("PILOT-01");
  const [bestScore, setBestScore] = useState(0);
  const [bestWave, setBestWave] = useState(0);
  const [weapons, setWeapons] = useState<WeaponSpec[]>([]);
  const [lastBattle, setLastBattle] = useState<LastBattleSummary | null>(null);
  const [engineState, setEngineState] = useState<EngineState>({
    playing: false,
    paused: false,
    muted: false,
    turretControl: "keyboard",
    weatherMode: "SUNNY",
    weatherPref: "AUTO",
    weaponIndex: 0,
  });

  useEffect(() => {
    try {
      const savedName = window.localStorage.getItem(STORAGE_CALLSIGN);
      const savedScore = Number(window.localStorage.getItem(STORAGE_BEST_SCORE) || "0");
      const savedWave = Number(window.localStorage.getItem(STORAGE_BEST_WAVE) || "0");
      if (savedName) setCallsign(savedName);
      if (Number.isFinite(savedScore) && savedScore > 0) {
        bestScoreRef.current = savedScore;
        setBestScore(savedScore);
      }
      if (Number.isFinite(savedWave) && savedWave > 0) {
        bestWaveRef.current = savedWave;
        setBestWave(savedWave);
      }
    } catch {
      // Ignore storage access errors in restricted browsers.
    }
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    document.body.classList.add("in-lobby");

    const controller = new AbortController();
    let mountedApi: EngineApi | null = null;

    mountRustyardGame(host, controller.signal, {
      onStateChange: (next: EngineState) => {
        setEngineState(next);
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
      },
    })
      .then((api) => {
        if (!api) return;
        if (controller.signal.aborted) {
          api.destroy();
          return;
        }
        mountedApi = api as EngineApi;
        engineRef.current = mountedApi;
        setWeapons(mountedApi.getWeapons());
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          console.error("Failed to start Rustyard Tanks:", err);
        }
      });

    return () => {
      controller.abort();
      engineRef.current = null;
      mountedApi?.destroy();
    };
  }, []);

  const handleCallsignChange = useCallback((value: string) => {
    const cleaned = value.toUpperCase().replace(/[^A-Z0-9 _-]/g, "");
    setCallsign(cleaned);
    try {
      window.localStorage.setItem(STORAGE_CALLSIGN, cleaned);
    } catch {
      // ignore
    }
  }, []);

  const handleSelectWeapon = useCallback((index: number) => {
    setEngineState((prev) => ({ ...prev, weaponIndex: index }));
    engineRef.current?.setWeapon(index);
  }, []);

  const handleSelectWeather = useCallback((mode: WeatherPreference) => {
    setEngineState((prev) => ({
      ...prev,
      weatherPref: mode,
      weatherMode: mode === "AUTO" ? prev.weatherMode : mode,
    }));
    engineRef.current?.setWeatherPreference(mode);
  }, []);

  const handleSelectTurretControl = useCallback((mode: TurretControlMode) => {
    setEngineState((prev) => ({ ...prev, turretControl: mode }));
    engineRef.current?.setTurretControl(mode);
  }, []);

  const handleToggleSound = useCallback(() => {
    engineRef.current?.toggleSound();
  }, []);

  const handleDeploy = useCallback(() => {
    setLastBattle(null);
    engineRef.current?.startGame({
      weaponIndex: engineState.weaponIndex,
      turretControl: engineState.turretControl,
      weather: engineState.weatherPref,
    });
  }, [engineState.turretControl, engineState.weaponIndex, engineState.weatherPref]);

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

  return (
    <>
      <div
        ref={hostRef}
        id="gameCanvasHost"
        style={{ position: "fixed", inset: 0, zIndex: 0 }}
      />

      <div id="info" className="p" />
      <canvas id="map" width={260} height={260} title="Open tactical map" />

      <div id="navBar" aria-label="Game navigation">
        <div id="navBrand">
          <span className="navBrandMark">RY</span>
          <span className="navBrandText">
            FIELD<span> OPS</span>
          </span>
        </div>
        <div id="navTabs">
          <button id="openNavMap" className="navTab active" type="button">
            <span className="navTabIcon">⌖</span> MAP
          </button>
          <div className="navTab navCompassTab">
            <span className="navTabIcon">✥</span>
            <span id="cardinal">N</span> <strong id="heading">000°</strong>
          </div>
          <div className="navTab navRouteTab">
            <span className="navTabIcon">➤</span>
            <span id="navStatus">NO WAYPOINT</span>
          </div>
        </div>
        <button id="cancelNav" className="navStop" type="button">
          STOP
        </button>
      </div>

      <div id="mapPanel" hidden>
        <div id="mapCard">
          <div id="mapHead">
            <span>TACTICAL MAP / NAVIGATION</span>
            <button id="closeMap" type="button">
              ✕
            </button>
          </div>
          <canvas id="mapLarge" width={700} height={700} />
          <div id="mapHint">
            Click or tap the map to place a waypoint. Select NAVIGATE to drive
            toward it. Click again to move the pin.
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
      <div id="lives" aria-label="Player lives">
        <span className="life-icon">♥</span>
        <span className="life-icon">♥</span>
        <span className="life-icon">♥</span>
      </div>
      <div id="life" className="p">
        <i />
        <b />
      </div>
      <canvas id="full" width={600} height={600} hidden />
      <div id="wheel" hidden />

      <div id="flash" />

      {!engineState.playing && (
        <GameLobby
          callsign={callsign}
          onCallsignChange={handleCallsignChange}
          bestScore={bestScore}
          bestWave={bestWave}
          weapons={weapons}
          selectedWeapon={engineState.weaponIndex}
          onSelectWeapon={handleSelectWeapon}
          weatherPref={engineState.weatherPref}
          liveWeather={engineState.weatherMode}
          onSelectWeather={handleSelectWeather}
          turretControl={engineState.turretControl}
          onSelectTurretControl={handleSelectTurretControl}
          muted={engineState.muted}
          onToggleSound={handleToggleSound}
          onDeploy={handleDeploy}
          onResetRecords={handleResetRecords}
          lastBattle={lastBattle}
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
