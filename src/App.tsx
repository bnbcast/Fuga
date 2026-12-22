/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArenaEngine } from './game/ArenaEngine';
import { DOMAIN_DURATION, PLAYER_MAX_ENERGY, PLAYER_MAX_HP, loadBestScore } from './game/rules';
import type { GameMode, HudSnapshot, RunSummary, SorcererClass, SpellId } from './game/types';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { GameOverModal, PauseModal } from './components/StatusModal';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'arena',
  sorcererClass: 'pyro',
  cinemaMode: 'steady',
  graphicsMode: 'fast',
  hp: PLAYER_MAX_HP,
  maxHp: PLAYER_MAX_HP,
  energy: 60,
  maxEnergy: PLAYER_MAX_ENERGY,
  score: 0,
  bestScore: loadBestScore(),
  wave: 1,
  kills: 0,
  combo: 0,
  blackFlashStreak: 0,
  zoneRemaining: 0,
  cataclysmLevel: 0,
  cataclysmStage: 0,
  destroyedProps: 0,
  totalProps: 14,
  domainActive: false,
  domainType: 'pyro',
  domainRemaining: 0,
  domainDuration: DOMAIN_DURATION,
  ultimateBusy: false,
  charge: { active: false, spell: null, progress: 0, tier: 1, inBlackFlashWindow: false },
  cooldowns: { slash: 0, nova: 0, fuga: 0, domain: 0, dash: 0 },
  timeScalePreset: 1.0,
  muted: false,
  impactFlashSeq: 0,
  impactInvert: false,
  inkFlashPhase: 0,
  callout: null,
  cutIn: null,
  enemiesRemaining: 0,
  elapsedTime: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ArenaEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);

  useEffect(() => {
    document.body.dataset.state = hud.phase;
  }, [hud.phase]);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new ArenaEngine(mountEl, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onGameOver: (summary) => {
        setRunSummary(summary);
      },
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    const classParam = params.get('class');
    const initialClass: SorcererClass = classParam === 'void' ? 'void' : 'pyro';
    if (classParam === 'void' || classParam === 'pyro') {
      engine.setSorcererClass(initialClass);
    }

    const autostart = params.get('autostart');
    if (autostart === '1' || autostart === 'true') {
      document.body.dataset.state = 'playing';
      engine.startGame('arena', initialClass);
    } else if (autostart === 'sandbox') {
      document.body.dataset.state = 'playing';
      engine.startGame('sandbox', initialClass);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSelectClass = useCallback((cls: SorcererClass) => {
    engineRef.current?.setSorcererClass(cls);
  }, []);

  const handleStart = useCallback((mode: GameMode) => {
    setRunSummary(null);
    document.body.dataset.state = 'playing';
    engineRef.current?.startGame(mode);
  }, []);

  const handleStartCharge = useCallback((spell: SpellId) => {
    engineRef.current?.startCharge(spell);
  }, []);

  const handleReleaseCharge = useCallback((spell: SpellId) => {
    engineRef.current?.releaseCharge(spell);
  }, []);

  const handleSetTimeScale = useCallback((scale: number) => {
    engineRef.current?.setTimeScalePreset(scale);
  }, []);

  const handleToggleCinemaMode = useCallback(() => {
    engineRef.current?.toggleCinemaMode();
  }, []);

  const handleToggleGraphicsMode = useCallback(() => {
    engineRef.current?.toggleGraphicsMode();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.setPaused(true);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setPaused(false);
  }, []);

  const handleRestart = useCallback(() => {
    setRunSummary(null);
    engineRef.current?.startGame(hud.mode);
  }, [hud.mode]);

  const handleReturnTitle = useCallback(() => {
    setRunSummary(null);
    engineRef.current?.returnToTitle();
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#070609]">
      <div
        ref={canvasMountRef}
        data-testid="arena-viewport"
        className="w-full h-full cursor-crosshair"
      />

      {hud.phase === 'title' && (
        <TitleScreen
          bestScore={hud.bestScore}
          sorcererClass={hud.sorcererClass}
          onSelectClass={handleSelectClass}
          onStart={handleStart}
        />
      )}

      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <GameHud
          hud={hud}
          onStartCharge={handleStartCharge}
          onReleaseCharge={handleReleaseCharge}
          onSetTimeScale={handleSetTimeScale}
          onToggleCinemaMode={handleToggleCinemaMode}
          onToggleGraphicsMode={handleToggleGraphicsMode}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onRestart={handleRestart}
        />
      )}

      {hud.phase === 'paused' && (
        <PauseModal
          mode={hud.mode}
          sorcererClass={hud.sorcererClass}
          onResume={handleResume}
          onRestart={handleRestart}
          onTitle={handleReturnTitle}
        />
      )}

      {hud.phase === 'gameover' && runSummary && (
        <GameOverModal
          summary={runSummary}
          onRetry={handleRestart}
          onTitle={handleReturnTitle}
        />
      )}
    </main>
  );
}
