import React from 'react';
import type { GameMode, SorcererClass } from '../game/types';
import { CLASS_PROFILES } from '../game/rules';

interface TitleScreenProps {
  bestScore: number;
  sorcererClass: SorcererClass;
  onSelectClass: (cls: SorcererClass) => void;
  onStart: (mode: GameMode) => void;
}

const CLASSES: SorcererClass[] = ['pyro', 'void'];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  bestScore,
  sorcererClass,
  onSelectClass,
  onStart,
}) => {
  const isVoid = sorcererClass === 'void';
  const profile = CLASS_PROFILES[sorcererClass];
  const primaryAccent = isVoid ? '#7C4DFF' : '#FF3B1F';
  const secondaryAccent = isVoid ? '#48C8FF' : '#FF6B24';

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none"
      style={{
        background:
          'linear-gradient(90deg, rgba(7,6,11,0.93) 0%, rgba(7,6,11,0.72) 40%, rgba(7,6,11,0.14) 70%, rgba(7,6,11,0.0) 100%)',
      }}
    >
      {/* Top safe spacer with quiet best score if achieved */}
      <div className="px-6 sm:px-12 pt-7 flex items-center justify-between">
        <div className="text-xs tracking-[0.22em] text-[#C8BEB5] uppercase">
          {bestScore > 0 ? (
            <span className="tabular-nums">Best Record · {bestScore.toLocaleString()}</span>
          ) : (
            <span>3D Sorcery Arena</span>
          )}
        </div>
      </div>

      {/* Left-third negative-space title lockup + Dual-Class Switcher + Primary Actions */}
      <div className="px-6 sm:px-12 max-w-xl pointer-events-auto">
        {/* Bespoke inline SVG Cursed Seal Crest & Title Emblem */}
        <div className="mb-5">
          <svg
            viewBox="0 0 380 126"
            className="w-full max-w-[350px] h-auto overflow-visible"
            role="img"
            aria-label="Fuga: Shrine of Ash"
          >
            <g transform="translate(46, 62)">
              <circle
                cx="0"
                cy="0"
                r="38"
                fill="rgba(14,10,20,0.88)"
                stroke={primaryAccent}
                strokeWidth="2.2"
              />
              <circle
                cx="0"
                cy="0"
                r="31"
                fill="none"
                stroke={isVoid ? 'rgba(110,214,255,0.45)' : 'rgba(255,212,138,0.45)'}
                strokeWidth="1"
              />
              <rect
                x="-21"
                y="-21"
                width="42"
                height="42"
                fill="none"
                stroke={secondaryAccent}
                strokeWidth="1.5"
                transform="rotate(45)"
              />
              {isVoid ? (
                <>
                  <ellipse
                    cx="0"
                    cy="0"
                    rx="20"
                    ry="8"
                    transform="rotate(-24)"
                    fill="none"
                    stroke="#6ED6FF"
                    strokeWidth="2"
                  />
                  <circle cx="0" cy="0" r="9.5" fill="#07040F" stroke="#B678FF" strokeWidth="2.2" />
                </>
              ) : (
                <>
                  <path
                    d="M-16 -9H16M-12 -3H12M-8 -3V14M8 -3V14"
                    stroke="#F7EFE6"
                    strokeWidth="2.2"
                    strokeLinecap="square"
                  />
                  <path d="M0 -18C4 -12 5 -8 0 -3C-5 -8 -4 -12 0 -18Z" fill="#FFD26A" />
                </>
              )}
            </g>

            <text
              x="104"
              y="72"
              fill="#FAF3EB"
              fontFamily="Cinzel, Georgia, serif"
              fontWeight="900"
              fontSize="60"
              letterSpacing="8"
            >
              FUGA
            </text>
            <line x1="106" y1="84" x2="342" y2="84" stroke={primaryAccent} strokeWidth="1.8" />
            <text
              x="108"
              y="105"
              fill={isVoid ? '#C7DCFF' : '#E7CFC0'}
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontWeight="600"
              fontSize="13.5"
              letterSpacing="5.2"
            >
              {isVoid ? 'UNLIMITED VOID' : 'SHRINE OF ASH'}
            </text>
          </svg>
        </div>

        {/* Dual Playable Sorcerer Class Selector (live morphs 3D Hero behind Title!) */}
        <div className="mb-5">
          <div className="text-[10px] font-semibold tracking-[0.22em] text-[#A49A9E] uppercase mb-2">
            Select Sorcerer Discipline
          </div>
          <div className="grid grid-cols-2 gap-2.5 max-w-[500px]">
            {CLASSES.map((cls) => {
              const active = sorcererClass === cls;
              const isVoidCard = cls === 'void';
              const shortTitle = isVoidCard ? 'Void Architect' : 'Pyromancer';
              const shortTag = isVoidCard ? 'Azure · Purple · Void' : 'Flame · Fuga · Shrine';
              return (
                <button
                  key={cls}
                  type="button"
                  data-class-select={cls}
                  aria-pressed={active}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectClass(cls);
                  }}
                  className={`px-3.5 py-3 text-left border transition-all duration-150 cursor-pointer ${
                    active
                      ? isVoidCard
                        ? 'border-[#7C5CFF] bg-[#16122A]'
                        : 'border-[#FF5B2E] bg-[#241114]'
                      : 'border-[#2E2635] bg-[#110E17] hover:border-[#4D3F57]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs sm:text-sm font-bold tracking-[0.06em] text-[#FAF3EB] uppercase whitespace-nowrap">
                      {shortTitle}
                    </span>
                    <span
                      className="w-2 h-2 shrink-0"
                      style={{
                        backgroundColor: active
                          ? isVoidCard
                            ? '#56C4FF'
                            : '#FF5A26'
                          : '#3B3144',
                      }}
                    />
                  </div>
                  <div
                    className="text-[11px] mt-1 whitespace-nowrap"
                    style={{ color: active ? (isVoidCard ? '#A8D2FF' : '#FFB085') : '#928890' }}
                  >
                    {shortTag}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <p className="text-sm text-[#D3C7BE] leading-relaxed max-w-md mb-6">
          {profile.summary}
        </p>

        {/* Primary & Secondary Actions */}
        <div className="flex flex-wrap items-center gap-3.5">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart('arena');
            }}
            className="px-7 py-3.5 text-[#FFF8F2] font-semibold text-sm tracking-[0.12em] uppercase border transition-all duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD26A]"
            style={{
              backgroundColor: isVoid ? '#5B34E8' : '#D92D1A',
              borderColor: isVoid ? '#8E78FF' : '#FF7A45',
              boxShadow: isVoid
                ? '0 8px 28px rgba(91, 52, 232, 0.42)'
                : '0 8px 28px rgba(217, 45, 26, 0.36)',
            }}
          >
            Play Arena
          </button>

          <button
            type="button"
            data-sandbox="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart('sandbox');
            }}
            className="px-6 py-3.5 bg-[#14111B] hover:bg-[#1E1928] active:scale-[0.98] text-[#F5EFEA] font-semibold text-sm tracking-[0.1em] uppercase border border-[#3E3345] hover:border-[#8C7A9E] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD26A]"
          >
            VFX Sandbox
          </button>
        </div>
      </div>

      {/* Flat, borderless single-line control hint */}
      <div className="px-6 sm:px-12 pb-6">
        <p className="text-xs text-[#9E928C] tracking-wide truncate">
          WASD Move · LMB/J Slash · RMB/K Nova · Q/L Ultimate · E/U Domain · Space Dash · G FX · C Cam
        </p>
      </div>
    </div>
  );
};
