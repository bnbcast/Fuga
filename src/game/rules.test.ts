import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_RADIUS,
  BLACK_FLASH_MAX,
  BLACK_FLASH_MAX_STREAK,
  BLACK_FLASH_MIN,
  CLASS_PROFILES,
  MAX_CONCURRENT_ATTACKERS,
  PLAYER_MAX_ENERGY,
  VOID_DOMAIN_ENEMY_TIME_SCALE,
  advanceCataclysmLevel,
  applyPlayerDamage,
  applyPropDamage,
  buildWavePlan,
  canAcquireAttackToken,
  canCastSpell,
  clampToArena,
  computeBlackFlashResult,
  computeCataclysmStage,
  computeChargeTier,
  computeEnergyAfterCast,
  computeKillScore,
  computeSpellDamage,
  computeTrenchCoolingHeat,
  findResonanceMatch,
  getActiveSpellDisplay,
  getEnemyDomainTimeScale,
  isBlackFlashProgress,
  resolveAutoAimTarget,
  selectVfxEvictionIndex,
} from './rules';

test('spell casting respects cooldowns, cursed energy, class profiles, and sandbox infinity', () => {
  assert.equal(
    canCastSpell({
      sorcererClass: 'pyro',
      spell: 'fuga',
      energy: 59,
      cooldownRemaining: 0,
      mode: 'arena',
      domainActive: false,
      fugaBusy: false,
    }),
    false,
  );

  assert.equal(
    canCastSpell({
      sorcererClass: 'void',
      spell: 'fuga',
      energy: 60,
      cooldownRemaining: 0,
      mode: 'arena',
      domainActive: false,
      fugaBusy: false,
    }),
    true,
  );

  assert.equal(
    canCastSpell({
      sorcererClass: 'void',
      spell: 'domain',
      energy: 0,
      cooldownRemaining: 0,
      mode: 'sandbox',
      domainActive: false,
      fugaBusy: false,
    }),
    true,
  );

  assert.equal(computeEnergyAfterCast(80, 'fuga', 'arena', 'void'), 20);
  assert.equal(computeEnergyAfterCast(10, 'fuga', 'sandbox', 'pyro'), PLAYER_MAX_ENERGY);
  assert.equal(CLASS_PROFILES.void.spells.fuga.name, 'Hollow Purple');
  assert.equal(CLASS_PROFILES.void.spells.domain.name, 'Unlimited Void');
});

test('entering domain expansion transforms all spells into distinct inverted forms', () => {
  for (const cls of ['pyro', 'void'] as const) {
    for (const spell of ['slash', 'nova', 'fuga'] as const) {
      const normal = getActiveSpellDisplay(cls, spell, false);
      const inverted = getActiveSpellDisplay(cls, spell, true);
      assert.equal(normal.inverted, false);
      assert.equal(inverted.inverted, true);
      assert.notEqual(inverted.name, normal.name);
      assert.notEqual(inverted.role, normal.role);
    }
  }
  assert.equal(getActiveSpellDisplay('pyro', 'fuga', true).name, 'Black-Sun Furnace');
  assert.equal(getActiveSpellDisplay('void', 'fuga', true).name, 'Hollow White');
});

test('hold-to-charge escalates cleanly across Tier I, II, and III', () => {
  const t1 = computeChargeTier(0.1, 1.2);
  const t2 = computeChargeTier(0.6, 1.2);
  const t3 = computeChargeTier(1.1, 1.2);

  assert.equal(t1.tier, 1);
  assert.equal(t2.tier, 2);
  assert.equal(t3.tier, 3);
  assert.ok(t3.powerMultiplier > t2.powerMultiplier);
  assert.ok(t2.powerMultiplier > t1.powerMultiplier);
});

test('fuga and hollow purple trigger overdrive bonus and scale with charge tier and black flash', () => {
  const t1 = computeSpellDamage('fuga', false, 0, 1, 'pyro');
  const t3 = computeSpellDamage('fuga', false, 0, 3, 'pyro');
  const overdriveVoid = computeSpellDamage('fuga', true, 0, 3, 'void');
  const blackFlashVoid = computeSpellDamage('fuga', true, 0, 3, 'void', true, 2);

  assert.ok(t3.damage > t1.damage * 1.6);
  assert.equal(overdriveVoid.overdrive, true);
  assert.ok(overdriveVoid.damage > t3.damage * 1.4);
  assert.ok(blackFlashVoid.damage > overdriveVoid.damage * 2.0);
  assert.ok(blackFlashVoid.radius > overdriveVoid.radius);
});

test('black flash triggers cleanly inside sweet-spot window and caps zone streak', () => {
  assert.equal(isBlackFlashProgress(BLACK_FLASH_MIN - 0.02), false);
  assert.equal(isBlackFlashProgress((BLACK_FLASH_MIN + BLACK_FLASH_MAX) * 0.5), true);
  assert.equal(isBlackFlashProgress(1.0), false);

  const hit1 = computeBlackFlashResult(0.88, 0);
  assert.equal(hit1.triggered, true);
  assert.equal(hit1.nextStreak, 1);
  assert.ok(hit1.damageMultiplier >= 2.2);
  assert.ok(hit1.energyBonus > 0);
  assert.ok(hit1.cooldownRefundRatio > 0.3);

  const capped = computeBlackFlashResult(0.88, BLACK_FLASH_MAX_STREAK);
  assert.equal(capped.nextStreak, BLACK_FLASH_MAX_STREAK);

  const miss = computeBlackFlashResult(0.5, 2);
  assert.equal(miss.triggered, false);
  assert.equal(miss.nextStreak, 2);
  assert.equal(miss.energyBonus, 0);
});

test('resonance clash detects overlapping complementary spell zones without self-triggering', () => {
  const zones = [
    {
      id: 1,
      spell: 'slash' as const,
      sorcererClass: 'pyro' as const,
      inverted: false,
      x: 4,
      z: -6,
      radius: 5.5,
      remaining: 4.0,
    },
  ];

  // Same non-ultimate spell should not self-resonate
  assert.equal(findResonanceMatch(zones, 4.5, -5.8, 4.0, 'slash'), null);
  // Complementary spell within reach triggers Resonance Clash
  const match = findResonanceMatch(zones, 8.0, -6.0, 5.0, 'nova');
  assert.equal(match?.id, 1);
  // Out of range returns null
  assert.equal(findResonanceMatch(zones, 24.0, 20.0, 4.0, 'nova'), null);
});

test('cataclysm weather escalation and destructible prop integrity work deterministically', () => {
  assert.equal(computeCataclysmStage(0.0), 0);
  assert.equal(computeCataclysmStage(0.3), 1);
  assert.equal(computeCataclysmStage(0.62), 2);
  assert.equal(computeCataclysmStage(0.9), 3);
  assert.equal(advanceCataclysmLevel(0.95, 0.25), 1.0);
  assert.equal(advanceCataclysmLevel(0.1, -0.5), 0.0);

  const chipped = applyPropDamage(100, 45);
  assert.equal(chipped.hp, 55);
  assert.equal(chipped.shattered, false);

  const broken = applyPropDamage(55, 80);
  assert.equal(broken.hp, 0);
  assert.equal(broken.shattered, true);

  // Already destroyed prop doesn't re-shatter
  const alreadyBroken = applyPropDamage(0, 50);
  assert.equal(alreadyBroken.shattered, false);
});

test('unlimited void applies sensory-overload time dilation while shrine of ash keeps normal speed', () => {
  assert.equal(getEnemyDomainTimeScale(false, 'void'), 1.0);
  assert.equal(getEnemyDomainTimeScale(true, 'pyro'), 1.0);
  assert.equal(getEnemyDomainTimeScale(true, 'void'), VOID_DOMAIN_ENEMY_TIME_SCALE);
});

test('cooling ground trench heat activates only after projectile passes and cools smoothly to zero', () => {
  assert.equal(computeTrenchCoolingHeat(0.2, 20, 40, 5.0), 0);
  assert.equal(computeTrenchCoolingHeat(0.5, 20, 40, 5.0), 1.0);
  assert.equal(computeTrenchCoolingHeat(3.0, 20, 40, 5.0), 0.5);
  assert.equal(computeTrenchCoolingHeat(6.0, 20, 40, 5.0), 0);
});

test('kill score, damage floor, clamping, waves, and attack tokens remain rock-solid', () => {
  assert.ok(computeKillScore('golem', 5, true) > computeKillScore('golem', 0, false));
  assert.equal(applyPlayerDamage(15, 25), 0);
  const clamped = clampToArena(100, 0, 1.5);
  assert.ok(Math.abs(clamped.x - (ARENA_RADIUS - 1.5)) < 1e-6);

  const w3 = buildWavePlan(3);
  assert.ok(w3.spawns.includes('overlord'));
  assert.equal(canAcquireAttackToken(MAX_CONCURRENT_ATTACKERS - 1), true);
  assert.equal(canAcquireAttackToken(MAX_CONCURRENT_ATTACKERS), false);
});

test('auto-aim prioritizes recent cursor aim, snaps to nearest enemy for keyboard play, and falls back forward', () => {
  const enemies = [
    { x: 12, z: -4 },
    { x: 3, z: -5 },
  ];
  // Active mouse aiming takes precedence
  const cursorTarget = resolveAutoAimTarget({
    playerX: 0,
    playerZ: 0,
    playerYaw: 0,
    aimX: -10,
    aimZ: -8,
    pointerRecentlyMoved: true,
    enemies,
  });
  assert.equal(cursorTarget.x, -10);
  assert.equal(cursorTarget.z, -8);

  // Idle mouse (keyboard-only play) snaps cleanly to nearest enemy
  const snapTarget = resolveAutoAimTarget({
    playerX: 0,
    playerZ: 0,
    playerYaw: 0,
    aimX: -10,
    aimZ: -8,
    pointerRecentlyMoved: false,
    enemies,
  });
  assert.equal(snapTarget.x, 3);
  assert.equal(snapTarget.z, -5);

  // No enemies and cursor on player falls back forward along yaw
  const fwdTarget = resolveAutoAimTarget({
    playerX: 0,
    playerZ: 0,
    playerYaw: 0,
    aimX: 0,
    aimZ: 0,
    pointerRecentlyMoved: false,
    enemies: [],
    minForwardDist: 10,
  });
  assert.ok(Math.abs(fwdTarget.x) < 1e-6);
  assert.ok(Math.abs(fwdTarget.z - 10) < 1e-6);
});

test('VFX eviction picks oldest decorative effect and never evicts critical spell callbacks', () => {
  const idx = selectVfxEvictionIndex([
    { critical: true, age: 1.5 },
    { critical: false, age: 0.2 },
    { critical: false, age: 0.9 },
    { critical: true, age: 2.2 },
  ]);
  assert.equal(idx, 2);
  assert.equal(selectVfxEvictionIndex([{ critical: true, age: 1.0 }]), -1);
});
