import React from 'react';
import type { GameMode, RunSummary, SorcererClass } from '../game/types';
import { CLASS_PROFILES } from '../game/rules';

interface PauseModalProps {
  mode: GameMode;
  sorcererClass: SorcererClass;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  mode,
  sorcererClass,
  onResume,
  onRestart,
  onTitle,
}) => {
  const isVoid = sorcererClass === 'void';
  const profile = CLASS_PROFILES[sorcererClass];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 5, 10, 0.78)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-modal-title"
    >
      <div
        className="w-full max-w-sm border border-[#453440] p-7 text-center"
        style={{
          backgroundColor: '#100C16',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.72)',
        }}
      >
        <h2
          id="pause-modal-title"
          className="font-display text-2xl font-black tracking-[0.18em] text-[#FAF3EB] uppercase"
        >
          Paused
        </h2>
        <p className="text-xs tracking-[0.16em] text-[#A89B94] uppercase mt-1.5 mb-7">
          {profile.name} · {mode === 'sandbox' ? 'VFX Sandbox' : 'Arena Survival'}
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 text-[#FFF8F2] font-semibold text-sm tracking-[0.12em] uppercase border transition-colors cursor-pointer"
            style={{
              backgroundColor: isVoid ? '#5B34E8' : '#D92D1A',
              borderColor: isVoid ? '#8E78FF' : '#FF7A45',
            }}
          >
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-3 bg-[#191422] hover:bg-[#241D31] text-[#F5EFEA] font-semibold text-sm tracking-[0.1em] uppercase border border-[#3B2F42] transition-colors cursor-pointer"
          >
            Restart
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-3 bg-transparent hover:bg-[#191422] text-[#BFB3AC] hover:text-[#FAF3EB] font-medium text-sm tracking-[0.1em] uppercase border border-[#2C2332] transition-colors cursor-pointer"
          >
            Change Class / Title
          </button>
        </div>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  summary: RunSummary;
  onRetry: () => void;
  onTitle: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  summary,
  onRetry,
  onTitle,
}) => {
  const mins = Math.floor(summary.elapsedTime / 60);
  const secs = Math.floor(summary.elapsedTime % 60);
  const timeLabel = `${mins}:${String(secs).padStart(2, '0')}`;
  const isVoid = summary.sorcererClass === 'void';
  const profile = CLASS_PROFILES[summary.sorcererClass];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 4, 8, 0.84)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-modal-title"
    >
      <div
        className="w-full max-w-md border p-7 sm:p-8 text-center"
        style={{
          backgroundColor: '#100C14',
          borderColor: isVoid ? '#43307A' : '#5C2428',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.82)',
        }}
      >
        <h2
          id="gameover-modal-title"
          className="font-display text-3xl font-black tracking-[0.16em] uppercase"
          style={{ color: isVoid ? '#9D7BFF' : '#FF4638' }}
        >
          {isVoid ? 'Domain Collapsed' : 'Extinguished'}
        </h2>
        <p className="text-xs tracking-[0.18em] text-[#B8AAA2] uppercase mt-1.5 mb-6">
          {profile.name} ·{' '}
          {summary.newRecord ? 'New High Score Recorded' : `Fallen on Wave ${summary.wave}`}
        </p>

        <div className="grid grid-cols-3 gap-2.5 mb-7 border-y border-[#2A202D] py-4">
          <div>
            <div className="text-[10px] tracking-[0.16em] text-[#9A8D87] uppercase">Score</div>
            <div className="font-mono text-xl font-bold tabular-nums text-[#FFD26A] mt-1">
              {summary.score.toLocaleString()}
            </div>
          </div>
          <div className="border-x border-[#2A202D]">
            <div className="text-[10px] tracking-[0.16em] text-[#9A8D87] uppercase">Wave</div>
            <div className="font-mono text-xl font-bold tabular-nums text-[#FAF3EB] mt-1">
              {summary.wave}
            </div>
          </div>
          <div>
            <div className="text-[10px] tracking-[0.16em] text-[#9A8D87] uppercase">Slain</div>
            <div className="font-mono text-xl font-bold tabular-nums text-[#FAF3EB] mt-1">
              {summary.kills}
            </div>
          </div>
        </div>

        <div className="text-xs text-[#9E918B] tabular-nums mb-6">
          Best Record {summary.bestScore.toLocaleString()} · Survived {timeLabel}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRetry}
            className="flex-1 py-3.5 text-[#FFF8F2] font-semibold text-sm tracking-[0.12em] uppercase border transition-colors cursor-pointer"
            style={{
              backgroundColor: isVoid ? '#5B34E8' : '#D92D1A',
              borderColor: isVoid ? '#8E78FF' : '#FF7A45',
            }}
          >
            Try Again
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="sm:w-32 py-3.5 bg-[#191422] hover:bg-[#241D31] text-[#D8CCC5] font-semibold text-sm tracking-[0.1em] uppercase border border-[#3B2F42] transition-colors cursor-pointer"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
};
