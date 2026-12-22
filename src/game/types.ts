export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type GameMode = 'arena' | 'sandbox';

export type SorcererClass = 'pyro' | 'void';

export type SpellId = 'slash' | 'nova' | 'fuga' | 'domain';

export type ChargeTier = 1 | 2 | 3;

export type EnemyArchetype = 'hound' | 'sentinel' | 'golem' | 'overlord';

export interface SpellSpec {
  id: SpellId;
  name: string;
  role: string;
  domainName: string;
  domainRole: string;
  keyHint: string;
  cooldown: number;
  energyCost: number;
  damage: number;
  radius: number;
  chargeable: boolean;
  maxChargeTime: number;
}

export interface ClassProfile {
  id: SorcererClass;
  name: string;
  epithet: string;
  summary: string;
  accentHex: string;
  domainName: string;
  domainSubtitle: string;
  overdriveTitle: string;
  overdriveSubtitle: string;
  spells: Record<SpellId, SpellSpec>;
}

export interface SpellCooldownState {
  slash: number;
  nova: number;
  fuga: number;
  domain: number;
  dash: number;
}

export type CinemaMode = 'full' | 'steady';

export type GraphicsMode = 'fast' | 'high';

export type CataclysmStage = 0 | 1 | 2 | 3;

export interface ChargeHudState {
  active: boolean;
  spell: SpellId | null;
  progress: number; // 0..1
  tier: ChargeTier;
  inBlackFlashWindow: boolean;
}

export interface CalloutEvent {
  id: number;
  title: string;
  subtitle: string;
  accent: 'fuga' | 'domain' | 'void' | 'wave' | 'overdrive';
}

export interface CutInEvent {
  id: number;
  kind: 'blackFlash' | 'domain' | 'overdrive' | 'resonance' | 'clash';
  kanji: string;
  title: string;
  subtitle: string;
  accent: 'blackFlash' | 'pyro' | 'void' | 'invertedPyro' | 'invertedVoid' | 'clash';
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  sorcererClass: SorcererClass;
  cinemaMode: CinemaMode;
  graphicsMode: GraphicsMode;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  score: number;
  bestScore: number;
  wave: number;
  kills: number;
  combo: number;
  blackFlashStreak: number;
  zoneRemaining: number;
  cataclysmLevel: number;
  cataclysmStage: CataclysmStage;
  destroyedProps: number;
  totalProps: number;
  domainActive: boolean;
  domainType: SorcererClass;
  domainRemaining: number;
  domainDuration: number;
  ultimateBusy: boolean;
  charge: ChargeHudState;
  cooldowns: SpellCooldownState;
  timeScalePreset: number;
  muted: boolean;
  impactFlashSeq: number;
  impactInvert: boolean;
  inkFlashPhase: number;
  callout: CalloutEvent | null;
  cutIn: CutInEvent | null;
  enemiesRemaining: number;
  elapsedTime: number;
}

export interface RunSummary {
  score: number;
  bestScore: number;
  wave: number;
  kills: number;
  elapsedTime: number;
  mode: GameMode;
  sorcererClass: SorcererClass;
  newRecord: boolean;
}
