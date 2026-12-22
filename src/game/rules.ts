import type {
  CataclysmStage,
  ChargeTier,
  ClassProfile,
  EnemyArchetype,
  GameMode,
  SorcererClass,
  SpellId,
  SpellSpec,
} from './types';

export const ARENA_RADIUS = 33.5;
export const PLAYER_MAX_HP = 100;
export const PLAYER_MAX_ENERGY = 100;
export const DOMAIN_DURATION = 14.0;
export const DASH_COOLDOWN = 1.1;
export const MAX_CONCURRENT_ATTACKERS = 3;
export const VOID_DOMAIN_ENEMY_TIME_SCALE = 0.22;

export const BLACK_FLASH_MIN = 0.80;
export const BLACK_FLASH_MAX = 0.96;
export const BLACK_FLASH_DAMAGE_MULT = 2.2;
export const BLACK_FLASH_MAX_STREAK = 4;
export const BLACK_FLASH_ZONE_DURATION = 11.0;
export const MAX_PERSISTENT_CRATERS = 18;
export const MAX_RESONANCE_ZONES = 4;
export const SPELL_INPUT_BUFFER_SEC = 0.15;
export const MAX_ACTIVE_VFX_FAST = 44;
export const MAX_ACTIVE_VFX_HIGH = 58;
export const MAX_ACTIVE_LIGHTNING = 4;

export const CLASS_PROFILES: Record<SorcererClass, ClassProfile> = {
  pyro: {
    id: 'pyro',
    name: 'Pyromancer of Ash',
    epithet: 'Flame · Fuga · Shrine of Ash',
    summary:
      'Sculpts molten fire bows, scorching magma trenches, multi-stage cluster blasts, and the Malevolent Shrine sure-hit slash domain.',
    accentHex: '#FF4D1A',
    domainName: 'Shrine of Ash',
    domainSubtitle: 'Sure-Hit Crimson Barrage Active',
    overdriveTitle: 'KAMINO · BLACK-SUN FURNACE',
    overdriveSubtitle: 'Inverted Negative-Eclipse Cathedral Detonation',
    spells: {
      slash: {
        id: 'slash',
        name: 'Cinder Cleave',
        role: 'Hold: Flame Path',
        domainName: 'Abyssal Cleave',
        domainRole: 'Hold: Bone Hydra',
        keyHint: 'LMB',
        cooldown: 0.26,
        energyCost: 0,
        damage: 26,
        radius: 3.6,
        chargeable: true,
        maxChargeTime: 0.95,
      },
      nova: {
        id: 'nova',
        name: 'Ignis Cluster',
        role: 'Hold: Chain Blasts',
        domainName: 'Inverted Shrine',
        domainRole: 'Hanging Guillotine',
        keyHint: 'RMB',
        cooldown: 2.7,
        energyCost: 18,
        damage: 78,
        radius: 7.4,
        chargeable: true,
        maxChargeTime: 1.15,
      },
      fuga: {
        id: 'fuga',
        name: 'Fuga: Arrow',
        role: 'Hold: Furnace Path',
        domainName: 'Black-Sun Furnace',
        domainRole: 'Inverted Sky Lotus',
        keyHint: 'Q',
        cooldown: 5.5,
        energyCost: 60,
        damage: 280,
        radius: 14.0,
        chargeable: true,
        maxChargeTime: 1.3,
      },
      domain: {
        id: 'domain',
        name: 'Shrine of Ash',
        role: 'Domain Override',
        domainName: 'Shrine Active',
        domainRole: 'Skills Inverted',
        keyHint: 'E',
        cooldown: 16.0,
        energyCost: 100,
        damage: 20,
        radius: 40.0,
        chargeable: false,
        maxChargeTime: 0,
      },
    },
  },
  void: {
    id: 'void',
    name: 'Architect of Infinity',
    epithet: 'Lapse · Hollow Purple · Unlimited Void',
    summary:
      'Bends space with Azure pull tethers, Crimson repulsion corridors, Imaginary Mass vaporization spheres, and cosmic Unlimited Void stasis.',
    accentHex: '#8E38FF',
    domainName: 'Unlimited Void',
    domainSubtitle: 'Cosmic Sensory Overload · Stasis Field',
    overdriveTitle: 'HOLLOW WHITE · ABSOLUTE ZERO',
    overdriveSubtitle: 'Photographic-Negative White-Hole Supernova',
    spells: {
      slash: {
        id: 'slash',
        name: 'Lapse: Azure',
        role: 'Hold: Pull Path',
        domainName: 'Prism Astrolabe',
        domainRole: 'Hold: White Orrery',
        keyHint: 'LMB',
        cooldown: 0.28,
        energyCost: 0,
        damage: 24,
        radius: 4.0,
        chargeable: true,
        maxChargeTime: 0.95,
      },
      nova: {
        id: 'nova',
        name: 'Reversal: Red',
        role: 'Hold: Shock Path',
        domainName: 'Zero Inversion',
        domainRole: 'Cyan-Gold Prism',
        keyHint: 'RMB',
        cooldown: 2.8,
        energyCost: 18,
        damage: 82,
        radius: 7.8,
        chargeable: true,
        maxChargeTime: 1.15,
      },
      fuga: {
        id: 'fuga',
        name: 'Hollow Purple',
        role: 'Hold: Void Beam',
        domainName: 'Hollow White',
        domainRole: 'Negative Supernova',
        keyHint: 'Q',
        cooldown: 5.8,
        energyCost: 60,
        damage: 300,
        radius: 13.5,
        chargeable: true,
        maxChargeTime: 1.35,
      },
      domain: {
        id: 'domain',
        name: 'Unlimited Void',
        role: 'Cosmic Domain',
        domainName: 'Void Active',
        domainRole: 'Skills Inverted',
        keyHint: 'E',
        cooldown: 16.5,
        energyCost: 100,
        damage: 16,
        radius: 42.0,
        chargeable: false,
        maxChargeTime: 0,
      },
    },
  },
};

export function getSpellSpec(sorcererClass: SorcererClass, spell: SpellId): SpellSpec {
  return CLASS_PROFILES[sorcererClass].spells[spell];
}

export function getActiveSpellDisplay(
  sorcererClass: SorcererClass,
  spell: SpellId,
  domainActive: boolean,
): { name: string; role: string; inverted: boolean } {
  const spec = getSpellSpec(sorcererClass, spell);
  if (domainActive && spell !== 'domain') {
    return {
      name: spec.domainName,
      role: spec.domainRole,
      inverted: true,
    };
  }
  return {
    name: domainActive ? spec.domainName : spec.name,
    role: domainActive ? spec.domainRole : spec.role,
    inverted: domainActive,
  };
}

// Keep legacy default export alias for compatibility
export const SPELL_SPECS = CLASS_PROFILES.pyro.spells;

export interface ArchetypeStats {
  hp: number;
  speed: number;
  damage: number;
  scoreValue: number;
  energyReward: number;
  radius: number;
  preferredRange: number;
  telegraphDuration: number;
}

export const ENEMY_STATS: Record<EnemyArchetype, ArchetypeStats> = {
  hound: {
    hp: 54,
    speed: 7.4,
    damage: 14,
    scoreValue: 120,
    energyReward: 9,
    radius: 0.95,
    preferredRange: 2.4,
    telegraphDuration: 0.36,
  },
  sentinel: {
    hp: 78,
    speed: 4.5,
    damage: 16,
    scoreValue: 190,
    energyReward: 13,
    radius: 1.05,
    preferredRange: 14.5,
    telegraphDuration: 0.58,
  },
  golem: {
    hp: 185,
    speed: 4.0,
    damage: 24,
    scoreValue: 320,
    energyReward: 20,
    radius: 1.55,
    preferredRange: 4.2,
    telegraphDuration: 0.68,
  },
  overlord: {
    hp: 580,
    speed: 3.6,
    damage: 28,
    scoreValue: 1100,
    energyReward: 42,
    radius: 2.2,
    preferredRange: 6.0,
    telegraphDuration: 0.72,
  },
};

export interface CastCheckInput {
  sorcererClass?: SorcererClass;
  spell: SpellId;
  energy: number;
  cooldownRemaining: number;
  mode: GameMode;
  domainActive: boolean;
  fugaBusy: boolean;
}

export function canCastSpell(input: CastCheckInput): boolean {
  const cls = input.sorcererClass ?? 'pyro';
  const spec = getSpellSpec(cls, input.spell);
  if (input.cooldownRemaining > 0.001) return false;
  if (input.spell === 'fuga' && input.fugaBusy) return false;
  if (input.spell === 'domain' && input.domainActive) return false;
  if (input.mode === 'sandbox') return true;
  return input.energy >= spec.energyCost;
}

export function computeEnergyAfterCast(
  energy: number,
  spell: SpellId,
  mode: GameMode,
  sorcererClass: SorcererClass = 'pyro',
): number {
  if (mode === 'sandbox') return PLAYER_MAX_ENERGY;
  return Math.max(0, energy - getSpellSpec(sorcererClass, spell).energyCost);
}

/**
 * Pure 3-tier hold-to-charge calculation:
 * < 0.38 progress => Tier 1 (Quick cast)
 * 0.38..0.84      => Tier 2 (Amplified path & secondary bursts)
 * >= 0.85         => Tier 3 (Cataclysmic full-length continuous path & cluster explosion)
 */
export function computeChargeTier(chargeSeconds: number, maxChargeSeconds: number): {
  progress: number;
  tier: ChargeTier;
  powerMultiplier: number;
  radiusMultiplier: number;
} {
  if (maxChargeSeconds <= 0.001) {
    return { progress: 1, tier: 1, powerMultiplier: 1, radiusMultiplier: 1 };
  }
  const progress = Math.max(0, Math.min(1, chargeSeconds / maxChargeSeconds));
  if (progress >= 0.85) {
    return { progress, tier: 3, powerMultiplier: 1.75, radiusMultiplier: 1.38 };
  }
  if (progress >= 0.38) {
    return { progress, tier: 2, powerMultiplier: 1.35, radiusMultiplier: 1.18 };
  }
  return { progress, tier: 1, powerMultiplier: 1.0, radiusMultiplier: 1.0 };
}

export function isBlackFlashProgress(progress: number): boolean {
  return progress >= BLACK_FLASH_MIN && progress <= BLACK_FLASH_MAX;
}

export function computeBlackFlashResult(
  progress: number,
  currentStreak: number,
): {
  triggered: boolean;
  nextStreak: number;
  damageMultiplier: number;
  energyBonus: number;
  cooldownRefundRatio: number;
} {
  if (!isBlackFlashProgress(progress)) {
    return {
      triggered: false,
      nextStreak: Math.max(0, Math.min(BLACK_FLASH_MAX_STREAK, Math.floor(currentStreak))),
      damageMultiplier: 1.0,
      energyBonus: 0,
      cooldownRefundRatio: 0,
    };
  }
  const nextStreak = Math.min(BLACK_FLASH_MAX_STREAK, Math.max(0, Math.floor(currentStreak)) + 1);
  return {
    triggered: true,
    nextStreak,
    damageMultiplier: BLACK_FLASH_DAMAGE_MULT + (nextStreak - 1) * 0.15,
    energyBonus: 18 + nextStreak * 4,
    cooldownRefundRatio: 0.42,
  };
}

export interface ResonanceZoneRecord {
  id: number;
  spell: SpellId;
  sorcererClass: SorcererClass;
  inverted: boolean;
  x: number;
  z: number;
  radius: number;
  remaining: number;
}

export function findResonanceMatch(
  zones: readonly ResonanceZoneRecord[],
  castX: number,
  castZ: number,
  castRadius: number,
  spell: SpellId,
): ResonanceZoneRecord | null {
  for (let i = zones.length - 1; i >= 0; i--) {
    const z = zones[i];
    if (z.remaining <= 0) continue;
    // Different spells resonate cleanly; ultimates always resonate with any lingering zone
    if (z.spell === spell && spell !== 'fuga') continue;
    const dx = castX - z.x;
    const dz = castZ - z.z;
    const reach = z.radius + Math.max(2.5, castRadius * 0.85);
    if (dx * dx + dz * dz <= reach * reach) {
      return z;
    }
  }
  return null;
}

export function computeCataclysmStage(level: number): CataclysmStage {
  const clamped = Math.max(0, Math.min(1, level));
  if (clamped >= 0.82) return 3;
  if (clamped >= 0.54) return 2;
  if (clamped >= 0.24) return 1;
  return 0;
}

export function advanceCataclysmLevel(current: number, delta: number): number {
  return Math.max(0, Math.min(1, current + delta));
}

export function applyPropDamage(
  currentHp: number,
  damage: number,
): { hp: number; shattered: boolean } {
  if (currentHp <= 0) return { hp: 0, shattered: false };
  const next = Math.max(0, currentHp - Math.max(0, damage));
  return { hp: next, shattered: next <= 0 };
}

export function computeSpellDamage(
  spell: SpellId,
  domainActive: boolean,
  combo: number,
  chargeTier: ChargeTier = 1,
  sorcererClass: SorcererClass = 'pyro',
  blackFlash = false,
  zoneStreak = 0,
): { damage: number; radius: number; overdrive: boolean } {
  const spec = getSpellSpec(sorcererClass, spell);
  const comboBoost = 1 + Math.min(combo, 25) * 0.02;
  const tierMult = chargeTier === 3 ? 1.75 : chargeTier === 2 ? 1.35 : 1.0;
  const tierRad = chargeTier === 3 ? 1.35 : chargeTier === 2 ? 1.16 : 1.0;
  const overdrive = spell === 'fuga' && domainActive;
  const domainMult = overdrive ? 1.5 : domainActive ? 1.2 : 1.0;
  const bfMult = blackFlash ? BLACK_FLASH_DAMAGE_MULT : 1.0;
  const zoneMult = 1 + Math.min(BLACK_FLASH_MAX_STREAK, Math.max(0, zoneStreak)) * 0.08;
  const radius = spec.radius * tierRad * (overdrive ? 1.3 : 1.0) * (blackFlash ? 1.18 : 1.0);
  return {
    damage: Math.round(spec.damage * tierMult * domainMult * comboBoost * bfMult * zoneMult),
    radius,
    overdrive,
  };
}

/**
 * Computes enemy movement/AI speed multiplier inside a Domain Expansion.
 * Unlimited Void slows enemies to 22% speed (sensory overload stasis);
 * Shrine of Ash keeps full speed while battering them with sure-hit slashes.
 */
export function getEnemyDomainTimeScale(
  domainActive: boolean,
  domainType: SorcererClass,
): number {
  if (!domainActive) return 1.0;
  return domainType === 'void' ? VOID_DOMAIN_ENEMY_TIME_SCALE : 1.0;
}

/**
 * Analytical helper matching the cooling ground trench shader's age calculation.
 * Returns normalized heat in [0, 1] for a pixel along a continuous path.
 */
export function computeTrenchCoolingHeat(
  elapsedSinceLaunch: number,
  distanceAlongPath: number,
  travelSpeed: number,
  coolDuration = 5.5,
): number {
  const passTime = distanceAlongPath / Math.max(0.1, travelSpeed);
  const age = elapsedSinceLaunch - passTime;
  if (age < 0) return 0;
  return Math.max(0, 1 - age / Math.max(0.1, coolDuration));
}

export function computeKillScore(
  archetype: EnemyArchetype,
  combo: number,
  domainActive: boolean,
): number {
  const base = ENEMY_STATS[archetype].scoreValue;
  const comboMult = 1 + Math.min(combo, 30) * 0.05;
  const domainMult = domainActive ? 1.35 : 1.0;
  return Math.round(base * comboMult * domainMult);
}

export function applyPlayerDamage(currentHp: number, incomingDamage: number): number {
  return Math.max(0, Math.round(currentHp - Math.max(0, incomingDamage)));
}

export function clampToArena(x: number, z: number, margin = 1.2): { x: number; z: number } {
  const maxR = Math.max(1, ARENA_RADIUS - margin);
  const distSq = x * x + z * z;
  if (distSq <= maxR * maxR) {
    return { x, z };
  }
  const dist = Math.sqrt(distSq);
  return {
    x: (x / dist) * maxR,
    z: (z / dist) * maxR,
  };
}

export interface WavePlan {
  wave: number;
  spawns: EnemyArchetype[];
  hpScale: number;
  speedScale: number;
  spawnInterval: number;
}

export function buildWavePlan(wave: number): WavePlan {
  const w = Math.max(1, Math.floor(wave));
  const spawns: EnemyArchetype[] = [];

  if (w === 1) {
    spawns.push('hound', 'hound', 'sentinel', 'hound');
  } else {
    const houndCount = 2 + Math.min(7, Math.floor(w * 1.1));
    const sentinelCount = Math.min(5, Math.floor((w + 1) * 0.65));
    const golemCount = w >= 2 ? Math.min(4, Math.floor(w * 0.5)) : 0;
    const hasOverlord = w % 3 === 0;

    for (let i = 0; i < houndCount; i++) spawns.push('hound');
    for (let i = 0; i < sentinelCount; i++) spawns.push('sentinel');
    for (let i = 0; i < golemCount; i++) spawns.push('golem');
    if (hasOverlord) spawns.push('overlord');
  }

  const interleaved: EnemyArchetype[] = [];
  const buckets: Record<EnemyArchetype, EnemyArchetype[]> = {
    hound: [],
    sentinel: [],
    golem: [],
    overlord: [],
  };
  for (const s of spawns) buckets[s].push(s);
  const order: EnemyArchetype[] = ['hound', 'sentinel', 'golem', 'overlord'];
  let remaining = spawns.length;
  while (remaining > 0) {
    for (const key of order) {
      const next = buckets[key].pop();
      if (next) {
        interleaved.push(next);
        remaining--;
      }
    }
  }

  return {
    wave: w,
    spawns: interleaved,
    hpScale: 1 + (w - 1) * 0.14,
    speedScale: 1 + Math.min(0.45, (w - 1) * 0.05),
    spawnInterval: Math.max(0.55, 1.55 - (w - 1) * 0.1),
  };
}

export function canAcquireAttackToken(activeAttackers: number): boolean {
  return activeAttackers < MAX_CONCURRENT_ATTACKERS;
}

const BEST_SCORE_STORAGE_KEY = 'fuga_shrine_of_ash_best_v1';

export function loadBestScore(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export interface AimCandidate {
  x: number;
  z: number;
}

/**
 * Resolves a reliable spell aim point:
 * - Uses pointer aim directly when pointer was moved recently and is far enough from the player
 * - Otherwise snaps smoothly to the nearest enemy within auto-aim range (great for keyboard/trackpad play)
 * - Falls back to a forward point along facing yaw, clamped safely inside the arena
 */
export function resolveAutoAimTarget(params: {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  aimX: number;
  aimZ: number;
  pointerRecentlyMoved: boolean;
  enemies: readonly AimCandidate[];
  minForwardDist?: number;
  autoAimRange?: number;
}): { x: number; z: number } {
  const minForwardDist = params.minForwardDist ?? 11;
  const autoAimRange = params.autoAimRange ?? 26;
  const dx = params.aimX - params.playerX;
  const dz = params.aimZ - params.playerZ;
  const aimDistSq = dx * dx + dz * dz;

  if (params.pointerRecentlyMoved && aimDistSq >= 4.5) {
    return clampToArena(params.aimX, params.aimZ, 1.2);
  }

  let best: AimCandidate | null = null;
  let bestDistSq = autoAimRange * autoAimRange;
  for (let i = 0; i < params.enemies.length; i++) {
    const e = params.enemies[i];
    const ex = e.x - params.playerX;
    const ez = e.z - params.playerZ;
    const dSq = ex * ex + ez * ez;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = e;
    }
  }

  if (best) {
    return clampToArena(best.x, best.z, 1.2);
  }

  if (aimDistSq >= 4.5) {
    return clampToArena(params.aimX, params.aimZ, 1.2);
  }

  return clampToArena(
    params.playerX + Math.sin(params.playerYaw) * minForwardDist,
    params.playerZ + Math.cos(params.playerYaw) * minForwardDist,
    2.5,
  );
}

/**
 * Selects the oldest non-critical transient VFX entry to evict when active VFX exceed the budget.
 * Returns -1 if every active entry is critical (gameplay callback carrier).
 */
export function selectVfxEvictionIndex(
  entries: readonly { critical?: boolean; age: number }[],
): number {
  let oldestIdx = -1;
  let oldestAge = -1;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.critical) continue;
    if (entry.age > oldestAge) {
      oldestAge = entry.age;
      oldestIdx = i;
    }
  }
  return oldestIdx;
}

export function saveBestScore(score: number): number {
  const prev = loadBestScore();
  const next = Math.max(prev, Math.round(score));
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(next));
    }
  } catch {
    // Ignore storage errors
  }
  return next;
}
