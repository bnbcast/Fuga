import React, { useEffect, useRef, useState } from 'react';
import type { CutInEvent, HudSnapshot, SpellId } from '../game/types';
import {
  BLACK_FLASH_MAX,
  BLACK_FLASH_MIN,
  CLASS_PROFILES,
  canCastSpell,
  getActiveSpellDisplay,
} from '../game/rules';
import {
  CinemaCamIcon,
  GraphicsFxIcon,
  MuteIcon,
  PauseIcon,
  RestartIcon,
  SpellIcon,
} from './SpellIcons';

interface GameHudProps {
  hud: HudSnapshot;
  onStartCharge: (spell: SpellId) => void;
  onReleaseCharge: (spell: SpellId) => void;
  onSetTimeScale: (scale: number) => void;
  onToggleCinemaMode: () => void;
  onToggleGraphicsMode: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
}

const SPELL_ORDER: SpellId[] = ['slash', 'nova', 'fuga', 'domain'];
const SPEED_PRESETS = [
  { label: '1.0x', value: 1.0 },
  { label: '0.25x', value: 0.25 },
  { label: '0.1x', value: 0.1 },
];

const CUTIN_PALETTES: Record<
  CutInEvent['accent'],
  {
    bg: string;
    edge: string;
    slash: string;
    kanji: string;
    title: string;
    subtitle: string;
    emblem: string;
  }
> = {
  blackFlash: {
    bg: 'rgba(8, 3, 6, 0.94)',
    edge: '#FF1F42',
    slash: '#FF3854',
    kanji: '#FF2A48',
    title: '#FFF2F4',
    subtitle: '#FF98A6',
    emblem: '#FF1E3C',
  },
  pyro: {
    bg: 'rgba(18, 6, 6, 0.92)',
    edge: '#FF5E24',
    slash: '#FFD26A',
    kanji: '#FF6B28',
    title: '#FFF4E2',
    subtitle: '#FFC98A',
    emblem: '#FF4618',
  },
  void: {
    bg: 'rgba(6, 10, 24, 0.93)',
    edge: '#38C8FF',
    slash: '#B878FF',
    kanji: '#64D8FF',
    title: '#F0F9FF',
    subtitle: '#A9DCFF',
    emblem: '#52B4FF',
  },
  invertedPyro: {
    bg: 'rgba(22, 5, 10, 0.94)',
    edge: '#F5E6EA',
    slash: '#FF2A4A',
    kanji: '#FFF0F4',
    title: '#FFEBF0',
    subtitle: '#FF7C92',
    emblem: '#F4DCE2',
  },
  invertedVoid: {
    bg: 'rgba(12, 14, 26, 0.94)',
    edge: '#F4E2A2',
    slash: '#78D8FF',
    kanji: '#FFF0BE',
    title: '#FFF7DD',
    subtitle: '#B8E8FF',
    emblem: '#F2DE96',
  },
  clash: {
    bg: 'rgba(15, 7, 24, 0.94)',
    edge: '#C46BFF',
    slash: '#FF4E78',
    kanji: '#DF8CFF',
    title: '#FAF0FF',
    subtitle: '#FFB8D0',
    emblem: '#A855FF',
  },
};

const CATACLYSM_LABELS = ['', 'Storm I', 'Tempest II', 'Cataclysm III'] as const;

export const GameHud: React.FC<GameHudProps> = React.memo(({
  hud,
  onStartCharge,
  onReleaseCharge,
  onSetTimeScale,
  onToggleCinemaMode,
  onToggleGraphicsMode,
  onToggleMute,
  onPause,
  onRestart,
}) => {
  const [ghostHp, setGhostHp] = useState(hud.hp);
  const ghostTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (hud.hp >= ghostHp) {
      setGhostHp(hud.hp);
      return;
    }
    if (ghostTimerRef.current) window.clearTimeout(ghostTimerRef.current);
    ghostTimerRef.current = window.setTimeout(() => {
      setGhostHp(hud.hp);
    }, 320);
    return () => {
      if (ghostTimerRef.current) window.clearTimeout(ghostTimerRef.current);
    };
  }, [hud.hp, ghostHp]);

  const profile = CLASS_PROFILES[hud.sorcererClass];
  const isVoid = hud.sorcererClass === 'void';
  const isVoidDomain = hud.domainType === 'void';
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (ghostHp / hud.maxHp) * 100));
  const energyPct = Math.max(0, Math.min(100, (hud.energy / hud.maxEnergy) * 100));
  const lowHp = hud.mode === 'arena' && hud.hp <= 30;
  const inZone = hud.blackFlashStreak > 0 && hud.zoneRemaining > 0;

  const energyFillColor = isVoid
    ? energyPct >= 100
      ? '#A855FF'
      : energyPct >= 60
        ? '#38C8FF'
        : '#3A5CC8'
    : energyPct >= 100
      ? '#FF2E38'
      : energyPct >= 60
        ? '#FF9424'
        : '#B84A24';

  const chargingDisplay =
    hud.charge.active && hud.charge.spell
      ? getActiveSpellDisplay(hud.sorcererClass, hud.charge.spell, hud.domainActive)
      : null;

  const cutInStyle = hud.cutIn ? CUTIN_PALETTES[hud.cutIn.accent] : null;
  const hasSpectacleMeta = inZone || hud.cataclysmStage > 0 || hud.destroyedProps > 0;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Low-HP peripheral crimson vignette */}
      {lowHp && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            boxShadow: 'inset 0 0 110px rgba(210, 20, 26, 0.55)',
          }}
        />
      )}

      {/* High-contrast sumi-e ink impact frame perimeter flash (synced with shader) */}
      {hud.inkFlashPhase > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            opacity: Math.min(0.85, hud.inkFlashPhase * 0.85),
            boxShadow: hud.impactInvert
              ? 'inset 0 0 0 6px #FF1F42, inset 0 0 84px rgba(10, 2, 6, 0.82)'
              : 'inset 0 0 0 4px #FFF6EA, inset 0 0 64px rgba(255, 240, 224, 0.28)',
          }}
        />
      )}

      {/* Top Perimeter Row: Vitality/Energy (Left) · Score + Utilities + Sandbox Speed (Right) */}
      <div className="flex items-start justify-between p-2.5 sm:p-5 gap-2 sm:gap-4">
        {/* Top-Left Cluster */}
        <div
          className="w-[160px] sm:w-68 px-2.5 sm:px-3.5 py-2 sm:py-3 border shrink-0"
          style={{
            backgroundColor: 'rgba(10, 8, 14, 0.88)',
            borderColor: inZone ? '#FF2A48' : '#342938',
          }}
        >
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-[9px] sm:text-[10px] font-semibold tracking-[0.14em] sm:tracking-[0.18em] text-[#C6B9B0] uppercase">
              Vitality
            </span>
            <span className="font-mono text-xs sm:text-sm font-bold tabular-nums text-[#FAF3EB] hud-text-stroke">
              {hud.hp}
              <span className="hidden sm:inline text-[11px] text-[#8E817A] font-normal">/{hud.maxHp}</span>
            </span>
          </div>
          <div className="relative h-2 sm:h-2.5 w-full bg-[#1C1622] border border-[#322736] overflow-hidden mb-2 sm:mb-3">
            <div
              className="absolute inset-y-0 left-0 bg-[#FFD49E] transition-all duration-300"
              style={{ width: `${ghostPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 transition-all duration-100"
              style={{
                width: `${hpPct}%`,
                backgroundColor: lowHp ? '#FF2B2B' : '#D93524',
              }}
            />
          </div>

          <div className="flex items-baseline justify-between mb-1">
            <span className="text-[9px] sm:text-[10px] font-semibold tracking-[0.14em] sm:tracking-[0.18em] text-[#C6B9B0] uppercase truncate">
              <span className="sm:hidden">{hud.mode === 'sandbox' ? 'Energy · Inf' : 'Energy'}</span>
              <span className="hidden sm:inline">
                {hud.mode === 'sandbox' ? 'Cursed Energy · Infinite' : 'Cursed Energy'}
              </span>
            </span>
            <span
              className="font-mono text-xs sm:text-sm font-bold tabular-nums hud-text-stroke"
              style={{ color: isVoid ? '#8AE0FF' : '#FFD26A' }}
            >
              {hud.energy}%
            </span>
          </div>
          <div className="relative h-1.5 sm:h-2 w-full bg-[#1C1622] border border-[#322736] overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 transition-all duration-100"
              style={{
                width: `${energyPct}%`,
                backgroundColor: energyFillColor,
              }}
            />
            <div
              className="absolute inset-y-0 w-[2px] bg-[#0B080F]"
              style={{ left: '60%' }}
              aria-hidden="true"
            />
          </div>

          {/* Inline Spectacle Metadata Strip (Zero pills, crisp typography) */}
          {hasSpectacleMeta && (
            <div
              data-testid="spectacle-meta"
              className="mt-2 pt-1.5 border-t border-[#292030] flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] tracking-[0.06em] uppercase tabular-nums"
            >
              {inZone && (
                <span className="text-[#FF4262] font-bold">
                  Zone ×{hud.blackFlashStreak} {hud.zoneRemaining.toFixed(0)}s
                </span>
              )}
              {inZone && (hud.cataclysmStage > 0 || hud.destroyedProps > 0) && (
                <span className="text-[#5C4E62]" aria-hidden="true">
                  ·
                </span>
              )}
              {hud.cataclysmStage > 0 && (
                <span
                  className={
                    hud.cataclysmStage >= 3
                      ? 'text-[#FF8452] font-semibold'
                      : 'text-[#D8B89A]'
                  }
                >
                  {CATACLYSM_LABELS[hud.cataclysmStage]}
                </span>
              )}
              {hud.cataclysmStage > 0 && hud.destroyedProps > 0 && (
                <span className="text-[#5C4E62]" aria-hidden="true">
                  ·
                </span>
              )}
              {hud.destroyedProps > 0 && (
                <span className="text-[#B4A6A0]">
                  Ruins {hud.destroyedProps}/{hud.totalProps}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-Right Cluster */}
        <div className="flex flex-col items-end gap-1.5 sm:gap-2 shrink-0">
          <div className="flex flex-col sm:flex-row items-end sm:items-start gap-1.5 sm:gap-3">
            <div
              className="px-2.5 sm:px-3.5 py-2 sm:py-2.5 border border-[#342938] text-right"
              style={{ backgroundColor: 'rgba(10, 8, 14, 0.88)' }}
            >
              <div className="flex items-baseline justify-end gap-2.5 sm:gap-4">
                <div>
                  <div className="text-[9px] sm:text-[10px] font-semibold tracking-[0.14em] sm:tracking-[0.18em] text-[#A89B94] uppercase">
                    {hud.mode === 'sandbox' ? 'Mode' : 'Wave'}
                  </div>
                  <div className="font-display text-sm sm:text-2xl font-bold tabular-nums text-[#FAF3EB] leading-none mt-0.5 hud-text-stroke">
                    {hud.mode === 'sandbox' ? 'SANDBOX' : hud.wave}
                  </div>
                </div>
                <div className="border-l border-[#2C2330] pl-2.5 sm:pl-4">
                  <div className="text-[9px] sm:text-[10px] font-semibold tracking-[0.14em] sm:tracking-[0.18em] text-[#A89B94] uppercase">
                    Score
                  </div>
                  <div
                    data-testid="hud-score"
                    className="font-mono text-sm sm:text-2xl font-bold tabular-nums text-[#FFD26A] leading-none mt-0.5 hud-text-stroke"
                  >
                    {hud.score.toLocaleString()}
                  </div>
                </div>
              </div>
              <div className="hidden sm:flex mt-1.5 items-center justify-end gap-2 text-[11px] text-[#9E918B] tabular-nums">
                {hud.combo > 1 && (
                  <>
                    <span className="text-[#FF7842] font-semibold">{hud.combo}x Combo</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>Slain {hud.kills}</span>
                <span aria-hidden="true">·</span>
                <span>Best {hud.bestScore.toLocaleString()}</span>
              </div>
            </div>

            {/* Square SVG utility controls */}
            <div className="flex flex-row gap-1.5 pointer-events-auto">
              <button
                type="button"
                tabIndex={-1}
                data-testid="graphics-mode-toggle"
                data-graphics-mode={hud.graphicsMode}
                aria-label={
                  hud.graphicsMode === 'high'
                    ? 'Graphics: HDR FX — click for Fast Lite'
                    : 'Graphics: Fast Lite — click for HDR FX'
                }
                title={
                  hud.graphicsMode === 'high'
                    ? 'Graphics: HDR FX (G)'
                    : 'Graphics: Fast Lite (G)'
                }
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleGraphicsMode();
                }}
                className={`w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center border transition-colors cursor-pointer ${
                  hud.graphicsMode === 'high'
                    ? 'border-[#FFD26A] text-[#FFF1E2] hover:border-[#FF8A38]'
                    : 'border-[#3A2F40] text-[#9EE8C8] hover:text-white hover:border-[#5CE0A8]'
                }`}
                style={{ backgroundColor: 'rgba(12, 9, 16, 0.9)' }}
              >
                <GraphicsFxIcon high={hud.graphicsMode === 'high'} />
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="cinema-cam-toggle"
                data-cinema-mode={hud.cinemaMode}
                aria-label={
                  hud.cinemaMode === 'full'
                    ? 'Cinema Camera: Full — click for Steady'
                    : 'Cinema Camera: Steady — click for Full'
                }
                title={
                  hud.cinemaMode === 'full'
                    ? 'Cinema Cam: Full (C)'
                    : 'Cinema Cam: Steady (C)'
                }
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleCinemaMode();
                }}
                className={`w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center border transition-colors cursor-pointer ${
                  hud.cinemaMode === 'full'
                    ? 'border-[#C85A2B] text-[#FFF1E2] hover:border-[#FFD26A]'
                    : 'border-[#3A2F40] text-[#9F92A4] hover:text-white hover:border-[#FF5B2E]'
                }`}
                style={{ backgroundColor: 'rgba(12, 9, 16, 0.9)' }}
              >
                <CinemaCamIcon active={hud.cinemaMode === 'full'} />
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                title="Mute (M)"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center border border-[#3A2F40] text-[#E6DDD6] hover:text-white hover:border-[#FF5B2E] transition-colors cursor-pointer"
                style={{ backgroundColor: 'rgba(12, 9, 16, 0.9)' }}
              >
                <MuteIcon muted={hud.muted} />
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Pause game"
                title="Pause (P / Esc)"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPause();
                }}
                className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center border border-[#3A2F40] text-[#E6DDD6] hover:text-white hover:border-[#FF5B2E] transition-colors cursor-pointer"
                style={{ backgroundColor: 'rgba(12, 9, 16, 0.9)' }}
              >
                <PauseIcon />
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Restart arena"
                title="Restart (R)"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRestart();
                }}
                className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center border border-[#3A2F40] text-[#E6DDD6] hover:text-white hover:border-[#FF5B2E] transition-colors cursor-pointer"
                style={{ backgroundColor: 'rgba(12, 9, 16, 0.9)' }}
              >
                <RestartIcon />
              </button>
            </div>
          </div>

          {/* Sandbox Time-Scale Frame Inspector (1.0x / 0.25x / 0.1x) */}
          {hud.mode === 'sandbox' && (
            <div
              className="flex items-center border border-[#342938] pointer-events-auto"
              style={{ backgroundColor: 'rgba(10, 8, 14, 0.9)' }}
              role="group"
              aria-label="Sandbox VFX Speed Inspector"
            >
              <span className="hidden sm:inline px-2 text-[9px] font-semibold tracking-[0.16em] text-[#9E928C] uppercase">
                VFX Speed
              </span>
              {SPEED_PRESETS.map((preset) => {
                const active = Math.abs(hud.timeScalePreset - preset.value) < 0.02;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    tabIndex={-1}
                    data-speed={preset.value}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSetTimeScale(preset.value);
                    }}
                    className={`px-2 sm:px-2.5 py-1 font-mono text-[10px] sm:text-[11px] font-bold tabular-nums border-l border-[#2C2332] transition-colors cursor-pointer ${
                      active
                        ? isVoid
                          ? 'bg-[#3C2B82] text-[#E8F6FF]'
                          : 'bg-[#7A1E14] text-[#FFF4DC]'
                        : 'text-[#B4A7A0] hover:text-white hover:bg-[#1A1422]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Active Domain Expansion Timer Strip */}
      {hud.domainActive && (
        <div
          className={`fixed ${
            hud.mode === 'sandbox' ? 'top-[142px]' : 'top-[106px]'
          } sm:top-5 left-1/2 -translate-x-1/2 w-60 sm:w-72 px-3 py-1.5 border text-center pointer-events-none`}
          style={{
            backgroundColor: 'rgba(8, 7, 14, 0.86)',
            borderColor: isVoidDomain ? '#D9C789' : '#D9BAC4',
          }}
        >
          <div
            className="text-[10px] font-semibold tracking-[0.18em] uppercase hud-text-stroke mb-1 whitespace-nowrap"
            style={{ color: isVoidDomain ? '#9CE4FF' : '#FF646C' }}
          >
            {isVoidDomain ? '無量空処 · Unlimited Void' : '伏魔御廚子 · Malevolent Shrine'} ·{' '}
            {hud.domainRemaining.toFixed(1)}s
          </div>
          <div
            className="h-1.5 w-full overflow-hidden border"
            style={{
              backgroundColor: isVoidDomain ? '#0B0F26' : '#1C0B0E',
              borderColor: isVoidDomain ? '#3C58B8' : '#7A181F',
            }}
          >
            <div
              className="h-full transition-all duration-100"
              style={{
                width: `${Math.max(0, Math.min(100, (hud.domainRemaining / hud.domainDuration) * 100))}%`,
                backgroundColor: isVoidDomain ? '#48C8FF' : '#FF2E38',
              }}
            />
          </div>
          <div
            className="text-[9px] font-mono font-bold tracking-[0.22em] uppercase mt-1 whitespace-nowrap"
            style={{ color: isVoidDomain ? '#F5E7B8' : '#F4E8EC' }}
          >
            INVERTED FORMS ACTIVE
          </div>
        </div>
      )}

      {/* Diagonal Anime Widescreen Cut-In Strip (Black Flash, Domain, Overdrive, Resonance, Counter-Clash) */}
      {hud.cutIn && cutInStyle && (
        <div
          key={hud.cutIn.id}
          data-testid="anime-cutin"
          data-cutin-kind={hud.cutIn.kind}
          className="fixed top-[158px] sm:top-[146px] left-[-4vw] w-[108vw] pointer-events-none anime-cutin-strip overflow-hidden"
          style={{
            backgroundColor: cutInStyle.bg,
            borderTop: `2px solid ${cutInStyle.edge}`,
            borderBottom: `2px solid ${cutInStyle.edge}`,
            boxShadow: `0 0 28px rgba(0,0,0,0.85)`,
          }}
        >
          {/* Dynamic diagonal speed-line SVG backdrop */}
          <svg
            viewBox="0 0 1200 120"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
            aria-hidden="true"
          >
            <line x1="0" y1="18" x2="1200" y2="18" stroke={cutInStyle.slash} strokeWidth="1.5" />
            <line x1="0" y1="102" x2="1200" y2="102" stroke={cutInStyle.edge} strokeWidth="1" />
            <polygon points="80,0 165,0 115,120 30,120" fill={cutInStyle.emblem} opacity="0.24" />
            <polygon points="1020,0 1135,0 1075,120 960,120" fill={cutInStyle.slash} opacity="0.2" />
            <path
              d="M210 60 L480 28 L440 60 L690 42 L640 72 L960 54"
              stroke={cutInStyle.slash}
              strokeWidth="2.2"
              fill="none"
              opacity="0.55"
            />
          </svg>

          {/* Sweeping kinetic blade flare */}
          <div
            className="absolute inset-y-0 left-0 w-1/3 pointer-events-none anime-cutin-slash"
            style={{
              background: `linear-gradient(90deg, transparent 0%, ${cutInStyle.slash} 50%, transparent 100%)`,
              opacity: 0.35,
            }}
          />

          <div className="relative z-10 max-w-4xl mx-auto px-8 sm:px-14 py-2.5 sm:py-3.5 flex items-center justify-center gap-4 sm:gap-7">
            {/* Kanji Seal Emblem */}
            <div
              className="font-display text-2xl sm:text-5xl font-black tracking-[0.06em] leading-none shrink-0 hud-text-stroke"
              style={{ color: cutInStyle.kanji }}
            >
              {hud.cutIn.kanji}
            </div>

            {/* Vertical razor divider */}
            <div
              className="w-[2px] h-9 sm:h-12 shrink-0"
              style={{ backgroundColor: cutInStyle.edge }}
              aria-hidden="true"
            />

            {/* Technique Title & Subtitle */}
            <div className="text-left min-w-0">
              <div
                className="font-display text-lg sm:text-3xl font-black tracking-[0.12em] uppercase leading-tight hud-text-stroke truncate"
                style={{ color: cutInStyle.title }}
              >
                {hud.cutIn.title}
              </div>
              <div
                className="font-mono text-[10px] sm:text-xs font-semibold tracking-[0.2em] uppercase mt-0.5 truncate"
                style={{ color: cutInStyle.subtitle }}
              >
                {hud.cutIn.subtitle}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transient Anime Technique Callout Banner (suppressed while cut-in occupies center stage) */}
      {hud.callout && !hud.cutIn && (
        <div
          key={hud.callout.id}
          className="fixed top-[178px] sm:top-28 left-1/2 -translate-x-1/2 text-center pointer-events-none callout-banner max-w-[92vw]"
        >
          <div
            className="font-display text-xl sm:text-3xl font-black tracking-[0.08em] uppercase hud-text-stroke whitespace-nowrap"
            style={{
              color:
                hud.callout.accent === 'void'
                  ? '#8AD8FF'
                  : hud.callout.accent === 'domain'
                    ? '#FF3640'
                    : hud.callout.accent === 'overdrive'
                      ? '#FFE27A'
                      : hud.callout.accent === 'fuga'
                        ? '#FF8A38'
                        : '#F7EFE6',
            }}
          >
            {hud.callout.title}
          </div>
          <div className="text-[11px] sm:text-xs tracking-[0.16em] text-[#E8D9CE] uppercase mt-1 hud-text-stroke whitespace-nowrap">
            {hud.callout.subtitle}
          </div>
        </div>
      )}

      {/* Live Hold-to-Charge Tier Escalation Meter with Black Flash Sweet-Spot Window */}
      {hud.charge.active && chargingDisplay && (
        <div
          data-testid="charge-meter"
          data-black-flash-ready={hud.charge.inBlackFlashWindow ? 'true' : 'false'}
          className="fixed bottom-[114px] sm:bottom-[120px] left-1/2 -translate-x-1/2 w-64 sm:w-76 px-3 py-2 border pointer-events-none"
          style={{
            backgroundColor: hud.charge.inBlackFlashWindow
              ? 'rgba(22, 4, 10, 0.96)'
              : chargingDisplay.inverted
                ? isVoid
                  ? 'rgba(18, 22, 34, 0.94)'
                  : 'rgba(20, 6, 12, 0.94)'
                : 'rgba(10, 8, 16, 0.92)',
            borderColor: hud.charge.inBlackFlashWindow
              ? '#FF2448'
              : chargingDisplay.inverted
                ? isVoid
                  ? '#F4E3A8'
                  : '#F2E6EA'
                : hud.charge.tier === 3
                  ? isVoid
                    ? '#B678FF'
                    : '#FFD26A'
                  : isVoid
                    ? '#3888E8'
                    : '#C8441E',
            boxShadow: hud.charge.inBlackFlashWindow
              ? '0 0 18px rgba(255, 30, 64, 0.65)'
              : undefined,
          }}
        >
          <div className="flex items-baseline justify-between mb-1 gap-2">
            <span className="text-[10px] font-semibold tracking-[0.16em] text-[#EDE3DA] uppercase truncate">
              {chargingDisplay.name}
            </span>
            <span
              className="font-mono text-[11px] font-bold tracking-wider uppercase whitespace-nowrap"
              style={{
                color: hud.charge.inBlackFlashWindow
                  ? '#FF3654'
                  : chargingDisplay.inverted
                    ? isVoid
                      ? '#F6E5A6'
                      : '#FF4B68'
                    : hud.charge.tier === 3
                      ? '#FFE47A'
                      : isVoid
                        ? '#6ED6FF'
                        : '#FF9242',
              }}
            >
              {hud.charge.inBlackFlashWindow
                ? '黒閃 · FLASH'
                : `Tier ${hud.charge.tier === 3 ? 'III' : hud.charge.tier === 2 ? 'II' : 'I'}`}
            </span>
          </div>
          <div className="relative h-2.5 w-full bg-[#1C1626] overflow-hidden">
            {/* Black Flash Sweet-Spot Band (80% - 96%) */}
            <div
              className="absolute inset-y-0 pointer-events-none"
              style={{
                left: `${BLACK_FLASH_MIN * 100}%`,
                width: `${(BLACK_FLASH_MAX - BLACK_FLASH_MIN) * 100}%`,
                backgroundColor: hud.charge.inBlackFlashWindow
                  ? 'rgba(255, 36, 70, 0.65)'
                  : 'rgba(255, 32, 64, 0.28)',
                borderLeft: '1.5px solid #FFD26A',
                borderRight: '1.5px solid #FFD26A',
              }}
            />
            <div
              className="relative z-10 h-full transition-all duration-75"
              style={{
                width: `${Math.round(hud.charge.progress * 100)}%`,
                backgroundColor: hud.charge.inBlackFlashWindow
                  ? '#FF1F42'
                  : chargingDisplay.inverted
                    ? isVoid
                      ? '#F2DE98'
                      : '#F2E8EC'
                    : hud.charge.tier === 3
                      ? isVoid
                        ? '#B86BFF'
                        : '#FFD26A'
                      : isVoid
                        ? '#38C8FF'
                        : '#FF5B24',
              }}
            />
            {/* Tier II threshold marker */}
            <div className="absolute inset-y-0 w-[2px] bg-[#09070E] z-20" style={{ left: '38%' }} />
          </div>
        </div>
      )}

      {/* Bottom-Center Compact 4-Spell Action Bar (Supports Tap & Hold-to-Charge) */}
      <div className="fixed bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 max-w-[96vw] pointer-events-auto">
        <div
          className={`flex items-stretch gap-1.5 sm:gap-2 p-1.5 border ${
            hud.domainActive
              ? isVoid
                ? 'border-[#D9C789]'
                : 'border-[#D9BAC4]'
              : 'border-[#342938]'
          }`}
          style={{ backgroundColor: 'rgba(10, 8, 14, 0.92)' }}
        >
          {SPELL_ORDER.map((id) => {
            const spec = profile.spells[id];
            const display = getActiveSpellDisplay(hud.sorcererClass, id, hud.domainActive);
            const cd = hud.cooldowns[id];
            const onCooldown = cd > 0.05;
            const ready = canCastSpell({
              spell: id,
              sorcererClass: hud.sorcererClass,
              energy: hud.energy,
              cooldownRemaining: cd,
              mode: hud.mode,
              domainActive: hud.domainActive,
              fugaBusy: hud.ultimateBusy,
            });
            const isChargingThis = hud.charge.active && hud.charge.spell === id;
            const isOverdrive = id === 'fuga' && hud.domainActive && ready;
            const isInvertedSlot = display.inverted && id !== 'domain';
            const cdRatio = Math.max(0, Math.min(1, cd / spec.cooldown));

            return (
              <button
                key={id}
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.blur();
                  onStartCharge(id);
                }}
                onPointerUp={() => onReleaseCharge(id)}
                onPointerCancel={() => onReleaseCharge(id)}
                onPointerLeave={() => {
                  if (isChargingThis) onReleaseCharge(id);
                }}
                aria-label={`${display.name} (${spec.keyHint})`}
                className={`relative w-[84px] sm:w-[148px] px-2 sm:px-3 py-2 text-left border transition-colors cursor-pointer overflow-hidden ${
                  isChargingThis
                    ? isVoid
                      ? 'border-[#F5E6A6] bg-[#1D243C]'
                      : 'border-[#F5E8EC] bg-[#360E18]'
                    : isOverdrive
                      ? isVoid
                        ? 'border-[#F5E6A6] bg-[#21253D]'
                        : 'border-[#F4E6EA] bg-[#2E0B14]'
                      : isInvertedSlot && ready
                        ? isVoid
                          ? 'border-[#A89A68] bg-[#161B2E] hover:border-[#F5E6A6]'
                          : 'border-[#A6485A] bg-[#1E0A10] hover:border-[#F4E6EA]'
                        : ready
                          ? isVoid
                            ? 'border-[#3E3558] bg-[#131120] hover:border-[#6ED6FF]'
                            : 'border-[#4D3B46] bg-[#16121D] hover:border-[#FF5B2E]'
                          : 'border-[#251E29] bg-[#0F0C14]'
                }`}
              >
                {onCooldown && (
                  <div
                    className="absolute inset-x-0 bottom-0 bg-black/55 pointer-events-none"
                    style={{ height: `${cdRatio * 100}%` }}
                  />
                )}

                <div className="relative z-10 flex items-center justify-between gap-1.5">
                  <SpellIcon
                    id={id}
                    sorcererClass={hud.sorcererClass}
                    className={`w-5 h-5 sm:w-6 sm:h-6 shrink-0 ${onCooldown ? 'opacity-55' : ''}`}
                  />
                  {onCooldown ? (
                    <span className="font-mono text-[11px] font-bold tabular-nums text-[#FFD26A] bg-[#231419] px-1.5 py-0.5 whitespace-nowrap">
                      {cd.toFixed(1)}s
                    </span>
                  ) : (
                    <span
                      className={`font-mono text-[10px] font-bold tracking-wider px-1.5 py-0.5 whitespace-nowrap ${
                        isInvertedSlot
                          ? isVoid
                            ? 'text-[#121622] bg-[#F2E3AA]'
                            : 'text-[#18070B] bg-[#F2E6EA]'
                          : 'text-[#F4E6DA] bg-[#241C2B]'
                      }`}
                    >
                      {spec.keyHint}
                    </span>
                  )}
                </div>

                <div className={`relative z-10 mt-1.5 ${onCooldown ? 'opacity-70' : ''}`}>
                  <div
                    className={`text-[11px] sm:text-xs font-semibold truncate ${
                      isInvertedSlot
                        ? isVoid
                          ? 'text-[#FFF4CE]'
                          : 'text-[#FFF0F4]'
                        : 'text-[#FAF3EB]'
                    }`}
                  >
                    {display.name}
                  </div>
                  <div className="hidden sm:flex items-center justify-between text-[10px] mt-0.5 tabular-nums">
                    <span
                      className={`truncate ${
                        isInvertedSlot
                          ? isVoid
                            ? 'text-[#8EE6FF]'
                            : 'text-[#FF6E84]'
                          : 'text-[#A99B93]'
                      }`}
                    >
                      {isChargingThis
                        ? `Charging T${hud.charge.tier}`
                        : isOverdrive
                          ? 'Inverted Overdrive'
                          : display.role}
                    </span>
                    {spec.energyCost > 0 && hud.mode === 'arena' && (
                      <span
                        className={
                          hud.energy >= spec.energyCost
                            ? isVoid
                              ? 'text-[#7AD8FF]'
                              : 'text-[#FFD26A]'
                            : 'text-[#7F716B]'
                        }
                      >
                        {spec.energyCost}%
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
