import * as THREE from 'three';
import type { EnemyArchetype, SorcererClass } from './types';
import { ARENA_RADIUS } from './rules';
import {
  GLSL_PROCEDURAL_NOISE,
  type WorldShaderUniforms,
  createChiseledCrystalShaderMaterial,
  createCourtyardTextures,
  createForgedRelicShaderMaterial,
  createVoidCrystalRimMaterial,
  patchDomainWorldMaterial,
} from './vfxShaders';

export interface SorcererRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  haloRing: THREE.Mesh;
  haloRing2: THREE.Mesh;
  catalystGroup: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  groundSigil: THREE.Mesh;
  contactShadow: THREE.Mesh;
  handSealCore: THREE.Mesh;
  blackFlashRing: THREE.Mesh;
  zoneAuraGroup: THREE.Group;
  cloakRibbons: THREE.Mesh[];
  setClass: (cls: SorcererClass) => void;
}

export interface EnemyRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  hitFlashMaterials: THREE.MeshStandardMaterial[];
  telegraphRing: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  hpBarBg: THREE.Mesh;
}

export interface DestructiblePropRecord {
  id: number;
  kind: 'lantern' | 'pillar';
  x: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  intactGroup: THREE.Group;
  stumpGroup: THREE.Group;
}

export interface ArenaWorldAssets {
  groundMesh: THREE.Mesh;
  rocks: THREE.InstancedMesh;
  shrineMonument: THREE.Group;
  voidMonument: THREE.Group;
  voidDiskMaterial: THREE.ShaderMaterial;
  tickShrineRealm: (time: number, blend: number) => void;
  tickVoidRealm: (time: number, blend: number) => void;
  tickAtmosphere: (time: number, cataclysm?: number) => void;
  skyDome: THREE.Mesh;
  skyMaterial: THREE.ShaderMaterial;
  toriiGates: THREE.Group[];
  lanternLights: THREE.Mesh[];
  destructibleProps: DestructiblePropRecord[];
  resetDestructibles: () => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.75)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.35)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;
let sharedShadowGeo: THREE.CircleGeometry | null = null;
let sharedShadowMat: THREE.MeshBasicMaterial | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  return sharedShadowTex;
}

function createContactShadowMesh(radius: number): THREE.Mesh {
  if (!sharedShadowGeo) {
    sharedShadowGeo = new THREE.CircleGeometry(1, 20);
    sharedShadowGeo.rotateX(-Math.PI / 2);
  }
  if (!sharedShadowMat) {
    sharedShadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
  }
  const mesh = new THREE.Mesh(sharedShadowGeo, sharedShadowMat);
  mesh.scale.setScalar(radius);
  mesh.position.y = 0.025;
  return mesh;
}

// Reusable scratch transforms for instanced atmosphere updates (zero per-frame GC)
const _atmoMat = new THREE.Matrix4();
const _atmoPos = new THREE.Vector3();
const _atmoQuat = new THREE.Quaternion();
const _atmoEuler = new THREE.Euler();
const _atmoScale = new THREE.Vector3();

// Shared enemy HUD/telegraph geometries (zero geometry allocation on spawn)
let sharedTeleGeo: THREE.RingGeometry | null = null;
let sharedHpBgGeo: THREE.PlaneGeometry | null = null;
let sharedHpFillGeo: THREE.PlaneGeometry | null = null;

/**
 * Cleanly disposes per-instance enemy materials and non-shared geometries so GPU memory stays flat across waves.
 */
export function disposeEnemyRig(rig: EnemyRig): void {
  const disposedMats = new Set<THREE.Material>();
  rig.root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (
      obj.geometry &&
      obj.geometry !== sharedShadowGeo &&
      obj.geometry !== sharedTeleGeo &&
      obj.geometry !== sharedHpBgGeo &&
      obj.geometry !== sharedHpFillGeo
    ) {
      obj.geometry.dispose();
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m && m !== sharedShadowMat && !disposedMats.has(m)) {
        disposedMats.add(m);
        m.dispose();
      }
    }
  });
}

/**
 * Dual-Class composite dark-sakuga Sorcerer model (bottom-center grounded pivot).
 * Instantly morphs between Pyromancer of Ash ('pyro') and Architect of Infinity ('void').
 */
export function createSorcererModel(magicCircleTex: THREE.Texture): SorcererRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const coatMat = new THREE.MeshStandardMaterial({
    color: 0x12101a,
    roughness: 0.62,
    metalness: 0.24,
  });
  const trimSilkMat = new THREE.MeshStandardMaterial({
    color: 0x9e121c,
    roughness: 0.38,
    metalness: 0.28,
    emissive: 0x42040a,
    emissiveIntensity: 0.72,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x483d42,
    roughness: 0.20,
    metalness: 0.94,
  });
  const accentGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffc88a,
    emissive: 0xff5a1a,
    emissiveIntensity: 0.92,
    roughness: 0.24,
    metalness: 0.1,
  });
  const secondaryGlowMat = new THREE.MeshStandardMaterial({
    color: 0xc2ecff,
    emissive: 0x7b42f5,
    emissiveIntensity: 0.96,
    roughness: 0.24,
    metalness: 0.1,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x15131c,
    roughness: 0.72,
    metalness: 0.12,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe6d6cb,
    roughness: 0.72,
    metalness: 0.02,
  });

  // 1. Lower flared sorcerer coat (LatheGeometry silhouette)
  const coatPoints = [
    new THREE.Vector2(0.56, 0.06),
    new THREE.Vector2(0.46, 0.52),
    new THREE.Vector2(0.32, 1.02),
    new THREE.Vector2(0.38, 1.48),
    new THREE.Vector2(0.24, 1.62),
  ];
  const coatMesh = new THREE.Mesh(new THREE.LatheGeometry(coatPoints, 16), coatMat);
  coatMesh.castShadow = true;
  coatMesh.receiveShadow = true;
  bodyGroup.add(coatMesh);

  // 2. Sash & layered collar mantle
  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.37, 0.22, 14), trimSilkMat);
  sash.position.y = 1.04;
  bodyGroup.add(sash);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.43, 0.34, 0.25, 14, 1, true),
    trimSilkMat,
  );
  collar.position.y = 1.62;
  bodyGroup.add(collar);

  // 3. Armored pauldrons
  const pauldronGeo = new THREE.BoxGeometry(0.33, 0.14, 0.35);
  const leftPauldron = new THREE.Mesh(pauldronGeo, armorMat);
  leftPauldron.position.set(-0.42, 1.54, 0);
  leftPauldron.rotation.z = 0.28;
  bodyGroup.add(leftPauldron);

  const rightPauldron = new THREE.Mesh(pauldronGeo, armorMat);
  rightPauldron.position.set(0.42, 1.54, 0);
  rightPauldron.rotation.z = -0.28;
  bodyGroup.add(rightPauldron);

  // 4. Sculpted arms (sleeves + arcane wrist rings)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.44, 1.44, 0);
  const leftSleeve = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.66, 10), coatMat);
  leftSleeve.position.set(0, -0.24, 0.06);
  leftSleeve.rotation.x = 0.35;
  const leftCuff = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 8, 16), accentGlowMat);
  leftCuff.position.set(0, -0.48, 0.16);
  leftCuff.rotation.x = Math.PI / 2;
  leftArm.add(leftSleeve, leftCuff);
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.44, 1.44, 0);
  const rightSleeve = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.66, 10), coatMat);
  rightSleeve.position.set(0, -0.24, 0.14);
  rightSleeve.rotation.x = 0.65;
  const rightCuff = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 8, 16), accentGlowMat);
  rightCuff.position.set(0, -0.45, 0.26);
  rightCuff.rotation.x = Math.PI / 2;
  rightArm.add(rightSleeve, rightCuff);
  bodyGroup.add(rightArm);

  // 5. Head + swept hair crest + glowing eyes + optional Void blindfold band
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), skinMat);
  head.position.set(0, 1.84, 0);
  head.castShadow = true;
  bodyGroup.add(head);

  const hairBack = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.48, 8), hairMat);
  hairBack.position.set(0, 2.0, -0.05);
  hairBack.rotation.x = -0.32;
  bodyGroup.add(hairBack);

  const voidBlindfold = new THREE.Mesh(
    new THREE.CylinderGeometry(0.248, 0.248, 0.085, 16),
    new THREE.MeshStandardMaterial({ color: 0x0b0c15, roughness: 0.6, metalness: 0.1 }),
  );
  voidBlindfold.position.set(0, 1.86, 0.01);
  voidBlindfold.visible = false;
  bodyGroup.add(voidBlindfold);

  const eyeGeo = new THREE.BoxGeometry(0.085, 0.034, 0.045);
  const leftEye = new THREE.Mesh(eyeGeo, accentGlowMat);
  leftEye.position.set(-0.08, 1.85, 0.22);
  const rightEye = new THREE.Mesh(eyeGeo, accentGlowMat);
  rightEye.position.set(0.08, 1.85, 0.22);
  bodyGroup.add(leftEye, rightEye);

  // Sculpted Class Mask Crests (Pyro: Gilded Crimson-Obsidian Oni Brow Crest; Void: Celestial Six-Eyes Golden Visor Diadem)
  const pyroMaskCrest = new THREE.Group();
  pyroMaskCrest.position.set(0, 1.94, 0.16);
  const crestGoldMat = createForgedRelicShaderMaterial(
    new THREE.Color(0.55, 0.36, 0.10),
    new THREE.Color(2.15, 1.45, 0.36),
    new THREE.Color(2.4, 1.75, 0.55),
    2,
  );
  const browPlate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.075, 0.08), armorMat);
  browPlate.rotation.x = 0.18;
  const browTrim = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.025, 0.09), crestGoldMat);
  browTrim.position.y = 0.042;
  const sunGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), accentGlowMat);
  sunGem.position.set(0, 0.055, 0.055);
  sunGem.scale.set(0.85, 1.35, 0.55);
  pyroMaskCrest.add(browPlate, browTrim, sunGem);
  for (const s of [-1, 1]) {
    const miniHorn = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.24, 5), crestGoldMat);
    miniHorn.position.set(s * 0.16, 0.11, -0.02);
    miniHorn.rotation.set(0.24, 0, -s * 0.42);
    pyroMaskCrest.add(miniHorn);
  }
  bodyGroup.add(pyroMaskCrest);

  const voidMaskCrown = new THREE.Group();
  voidMaskCrown.position.set(0, 1.89, 0.18);
  const visorArc = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.015, 6, 20, Math.PI), crestGoldMat);
  visorArc.rotation.set(Math.PI / 2 - 0.15, 0, Math.PI);
  visorArc.position.set(0, 0.02, -0.14);
  const crownPrism = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), accentGlowMat);
  crownPrism.position.set(0, 0.10, 0.06);
  crownPrism.scale.set(0.65, 1.45, 0.55);
  voidMaskCrown.add(visorArc, crownPrism);
  for (const s of [-1, 1]) {
    const templeGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0), accentGlowMat);
    templeGem.position.set(s * 0.125, 0.055, 0.05);
    templeGem.scale.set(1.3, 0.65, 0.5);
    voidMaskCrown.add(templeGem);
  }
  voidMaskCrown.visible = false;
  bodyGroup.add(voidMaskCrown);

  // 6. Floating Arcane Halo Rings behind shoulders (Pyro: 1 fiery halo, Void: twin counter-rotating orbital rings)
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.64, 0.03, 10, 32),
    accentGlowMat,
  );
  haloRing.position.set(0, 1.72, -0.32);
  bodyGroup.add(haloRing);

  const haloRing2 = new THREE.Mesh(
    new THREE.TorusGeometry(0.84, 0.022, 10, 36),
    secondaryGlowMat,
  );
  haloRing2.position.set(0, 1.72, -0.34);
  haloRing2.rotation.x = 0.55;
  haloRing2.visible = false;
  bodyGroup.add(haloRing2);

  // 7. Orbiting Cursed Catalyst Arsenal:
  // Pyro: 4 Floating Miniature Obsidian-Gold Shrine Blades fanned behind halo + Twin Flowing Crimson Sash Tails
  // Void: Twin Orbiting Azure (Lapse) & Crimson (Reversal) Equilibrium Spheres + Celestial Star-Compass Crest
  const catalystGroup = new THREE.Group();
  catalystGroup.position.set(0, 1.42, 0);

  const pyroArsenal = new THREE.Group();
  const pyroBladeMat = createForgedRelicShaderMaterial(
    new THREE.Color(0.18, 0.14, 0.16),
    new THREE.Color(2.15, 0.95, 0.24),
    new THREE.Color(2.25, 1.35, 0.42),
    1,
  );
  const bladeGeo = new THREE.ConeGeometry(0.068, 0.78, 4);
  for (let i = 0; i < 4; i++) {
    const a = ((i - 1.5) / 1.5) * 0.78;
    const bladeWrap = new THREE.Group();
    bladeWrap.position.set(Math.sin(a) * 0.94, 0.36 + Math.cos(a) * 0.22, -0.34);
    bladeWrap.rotation.z = -a * 0.85;
    const bMesh = new THREE.Mesh(bladeGeo, pyroBladeMat);
    const bGuard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.085), armorMat);
    bGuard.position.y = -0.34;
    bladeWrap.add(bMesh, bGuard);
    pyroArsenal.add(bladeWrap);
  }
  // Sweeping twin crimson shrine scarf tails billowing behind the Pyromancer
  for (const side of [-1, 1]) {
    const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 0.04), trimSilkMat);
    scarf.position.set(side * 0.26, -0.15, -0.44);
    scarf.rotation.set(0.38, side * 0.14, side * 0.16);
    pyroArsenal.add(scarf);
  }
  catalystGroup.add(pyroArsenal);

  const voidArsenal = new THREE.Group();
  const lapseOrbMat = createChiseledCrystalShaderMaterial(
    new THREE.Color(0.06, 0.24, 0.65),
    new THREE.Color(0.18, 0.72, 1.55),
    new THREE.Color(0.65, 1.95, 2.45),
  );
  const reversalOrbMat = createChiseledCrystalShaderMaterial(
    new THREE.Color(0.45, 0.04, 0.16),
    new THREE.Color(1.45, 0.14, 0.34),
    new THREE.Color(2.35, 0.55, 0.85),
  );
  const voidFiligreeMat = createForgedRelicShaderMaterial(
    new THREE.Color(0.42, 0.38, 0.55),
    new THREE.Color(0.75, 1.85, 2.35),
    new THREE.Color(1.55, 0.85, 2.35),
    2,
  );
  const blueOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), lapseOrbMat);
  blueOrb.position.set(-0.88, 0.18, 0.22);
  const blueRim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 8, 24), voidFiligreeMat);
  blueRim.position.copy(blueOrb.position);
  blueRim.rotation.x = 0.6;

  const redOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 1), reversalOrbMat);
  redOrb.position.set(0.88, 0.18, 0.22);
  const redRim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 8, 24), voidFiligreeMat);
  redRim.position.copy(redOrb.position);
  redRim.rotation.x = -0.6;

  const compassStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), lapseOrbMat);
  compassStar.position.set(0, 0.88, -0.36);
  compassStar.scale.set(0.65, 1.65, 0.45);
  voidArsenal.add(blueOrb, blueRim, redOrb, redRim, compassStar);
  voidArsenal.visible = false;
  catalystGroup.add(voidArsenal);

  bodyGroup.add(catalystGroup);

  // 8. Grounding arcane sigil around sorcerer feet
  const sigilGeo = new THREE.PlaneGeometry(2.6, 2.6);
  sigilGeo.rotateX(-Math.PI / 2);
  const sigilMat = new THREE.MeshBasicMaterial({
    map: magicCircleTex,
    color: 0xff4b1f,
    transparent: true,
    opacity: 0.44,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const groundSigil = new THREE.Mesh(sigilGeo, sigilMat);
  groundSigil.position.y = 0.04;
  root.add(groundSigil);

  // 9. Soft radial contact shadow
  const contactShadow = createContactShadowMesh(0.85);
  root.add(contactShadow);

  // 10. Articulated Flowing Cursed-Energy Cloak Ribbons (billow dynamically on movement, dashes & charging!)
  const cloakRibbons: THREE.Mesh[] = [];
  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0xff4b24,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let r = 0; r < 4; r++) {
    const side = r < 2 ? -1 : 1;
    const tierIdx = r % 2;
    const ribbonGeo = new THREE.PlaneGeometry(0.14 - tierIdx * 0.03, 1.35 + tierIdx * 0.25, 1, 6);
    ribbonGeo.translate(0, -0.68, 0);
    const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbon.position.set(side * (0.28 + tierIdx * 0.14), 1.48 - tierIdx * 0.22, -0.34 - tierIdx * 0.06);
    ribbon.rotation.set(0.32, side * 0.2, side * (0.14 + tierIdx * 0.12));
    bodyGroup.add(ribbon);
    cloakRibbons.push(ribbon);
  }

  // 11. Hand-Seal Mudra Convergence Core (ignites between the palms during charge & Domain Expansion!)
  const handSealMat = new THREE.MeshBasicMaterial({
    color: 0xffd26a,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const handSealCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 1), handSealMat);
  handSealCore.position.set(0, 1.34, 0.56);
  handSealCore.visible = false;
  bodyGroup.add(handSealCore);

  // 12. 3D Contracting Black Flash Precision Timing Ring around sorcerer
  const bfRingGeo = new THREE.RingGeometry(0.92, 1.06, 48);
  bfRingGeo.rotateX(-Math.PI / 2);
  const bfRingMat = new THREE.MeshBasicMaterial({
    color: 0xff1c3c,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const blackFlashRing = new THREE.Mesh(bfRingGeo, bfRingMat);
  blackFlashRing.position.y = 1.05;
  blackFlashRing.visible = false;
  root.add(blackFlashRing);

  // 13. "In The Zone" Black Flash Orbiting Spatial Lightning Aura Shards
  const zoneAuraGroup = new THREE.Group();
  zoneAuraGroup.position.y = 1.15;
  zoneAuraGroup.visible = false;
  const zoneCrimsonMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.08, 0.24),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const zoneInkMat = new THREE.MeshBasicMaterial({
    color: 0x050208,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  for (let z = 0; z < 8; z++) {
    const za = (z / 8) * Math.PI * 2;
    const shard = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.58 + (z % 3) * 0.16, 4),
      z % 2 === 0 ? zoneCrimsonMat : zoneInkMat,
    );
    shard.position.set(Math.cos(za) * 1.08, ((z % 3) - 1) * 0.34, Math.sin(za) * 1.08);
    shard.rotation.set(0.45, za, -0.55);
    zoneAuraGroup.add(shard);
  }
  root.add(zoneAuraGroup);

  const setClass = (cls: SorcererClass) => {
    if (cls === 'void') {
      coatMat.color.setHex(0x111528);
      trimSilkMat.color.setHex(0x302360);
      trimSilkMat.emissive.setHex(0x1f1452);
      trimSilkMat.emissiveIntensity = 0.55;
      armorMat.color.setHex(0xb8c8e8);
      hairMat.color.setHex(0xe8effc); // Iconic alabaster-white anime hair for Void Sorcerer
      accentGlowMat.color.setHex(0xd8f8ff);
      accentGlowMat.emissive.setHex(0x38c8ff);
      accentGlowMat.emissiveIntensity = 0.95;
      secondaryGlowMat.color.setHex(0xf0d2ff);
      secondaryGlowMat.emissive.setHex(0x9b3dff);
      secondaryGlowMat.emissiveIntensity = 1.0;
      sigilMat.color.setHex(0x6e4dff);
      ribbonMat.color.setHex(0x46b8ff);
      handSealMat.color.setHex(0x88e6ff);
      haloRing2.visible = true;
      voidBlindfold.visible = true;
      pyroMaskCrest.visible = false;
      voidMaskCrown.visible = true;
      pyroArsenal.visible = false;
      voidArsenal.visible = true;
    } else {
      coatMat.color.setHex(0x16141d);
      trimSilkMat.color.setHex(0x8e121a);
      trimSilkMat.emissive.setHex(0x3b0408);
      trimSilkMat.emissiveIntensity = 0.45;
      armorMat.color.setHex(0x3c3438);
      hairMat.color.setHex(0x15131c);
      accentGlowMat.color.setHex(0xffc88a);
      accentGlowMat.emissive.setHex(0xff5a1a);
      accentGlowMat.emissiveIntensity = 0.92;
      sigilMat.color.setHex(0xff4b1f);
      ribbonMat.color.setHex(0xff4d1e);
      handSealMat.color.setHex(0xffc85a);
      haloRing2.visible = false;
      voidBlindfold.visible = false;
      pyroMaskCrest.visible = true;
      voidMaskCrown.visible = false;
      pyroArsenal.visible = true;
      voidArsenal.visible = false;
    }
  };

  return {
    root,
    bodyGroup,
    haloRing,
    haloRing2,
    catalystGroup,
    leftArm,
    rightArm,
    groundSigil,
    contactShadow,
    handSealCore,
    blackFlashRing,
    zoneAuraGroup,
    cloakRibbons,
    setClass,
  };
}

/**
 * Creates 4 distinct composite enemy archetypes with unique silhouettes & telegraph ground rings.
 */
export function createEnemyModel(archetype: EnemyArchetype): EnemyRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const hitFlashMaterials: THREE.MeshStandardMaterial[] = [];

  const registerMat = (params: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial(params);
    hitFlashMaterials.push(m);
    return m;
  };

  if (archetype === 'hound') {
    // CURSED KITSUNE-ONI STALKER (Porcelain Fox-Demon Mask + Twin Swept Ears + 3 Blazing Flame Tails!)
    const darkHide = registerMat({ color: 0x17121e, roughness: 0.72, metalness: 0.22 });
    const porcelainMask = registerMat({ color: 0xf2ece2, roughness: 0.35, metalness: 0.08 });
    const vermilion = registerMat({
      color: 0xcc1b24,
      emissive: 0x6e080c,
      emissiveIntensity: 0.65,
      roughness: 0.42,
    });
    const emberCore = registerMat({
      color: 0xffd27a,
      emissive: 0xff4512,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });

    // Sleek arched feline-lupine body
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 1.28, 8), darkHide);
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.68, 0);
    torso.castShadow = true;
    bodyGroup.add(torso);

    // Sculpted Porcelain Fox-Demon Skull Mask + Tall Pointed Ears + Glowing Eyes
    const mask = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.78, 6), porcelainMask);
    mask.rotation.x = Math.PI / 2;
    mask.position.set(0, 0.88, 0.78);
    bodyGroup.add(mask);

    const earGeo = new THREE.ConeGeometry(0.11, 0.56, 4);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, vermilion);
      ear.position.set(side * 0.2, 1.22, 0.56);
      ear.rotation.set(-0.35, 0, side * -0.25);
      bodyGroup.add(ear);

      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.06), emberCore);
      eye.position.set(side * 0.14, 0.94, 0.92);
      bodyGroup.add(eye);
    }

    // 3 Sweeping Upward-Curling Kitsune Flame Tails!
    const tailGeo = new THREE.ConeGeometry(0.14, 1.05, 6);
    for (let t = -1; t <= 1; t++) {
      const tail = new THREE.Mesh(tailGeo, t === 0 ? emberCore : vermilion);
      tail.position.set(t * 0.24, 1.15, -0.78);
      tail.rotation.set(-0.62, t * 0.25, -t * 0.34);
      bodyGroup.add(tail);
    }

    // Tapered demon claws/legs
    const legGeo = new THREE.ConeGeometry(0.12, 0.68, 5);
    const legOffsets = [
      [-0.28, 0.34, 0.42],
      [0.28, 0.34, 0.42],
      [-0.28, 0.34, -0.42],
      [0.28, 0.34, -0.42],
    ];
    for (const [lx, ly, lz] of legOffsets) {
      const leg = new THREE.Mesh(legGeo, darkHide);
      leg.rotation.x = Math.PI;
      leg.position.set(lx, ly, lz);
      bodyGroup.add(leg);
    }

    root.add(createContactShadowMesh(0.95));
  } else if (archetype === 'sentinel') {
    // FLOATING HORNED HANNYA-MASK SHRINE SPECTER (Demon Mask + Tattered Ink Ribbons + 8 Glowing Prayer Beads!)
    const inkSilk = registerMat({ color: 0x161224, roughness: 0.62, metalness: 0.22 });
    const ivoryMask = registerMat({ color: 0xeee5d8, roughness: 0.34, metalness: 0.1 });
    const brass = registerMat({ color: 0xd4a24c, roughness: 0.22, metalness: 0.88 });
    const violetEye = registerMat({
      color: 0xf4c2ff,
      emissive: 0xc22bff,
      emissiveIntensity: 1.35,
      roughness: 0.18,
    });

    // Sculpted Hannya Demon Mask floating at center
    const maskFace = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 1), ivoryMask);
    maskFace.scale.set(0.86, 1.18, 0.62);
    maskFace.position.y = 1.78;
    maskFace.castShadow = true;
    bodyGroup.add(maskFace);

    // Curved Hannya Horns & Piercing Glowing Eyes
    const hornGeo = new THREE.ConeGeometry(0.11, 0.65, 6);
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(hornGeo, brass);
      horn.position.set(side * 0.32, 2.38, 0.08);
      horn.rotation.set(0.22, 0, side * -0.42);
      bodyGroup.add(horn);

      const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), violetEye);
      eye.scale.set(1.3, 0.55, 0.7);
      eye.position.set(side * 0.18, 1.88, 0.32);
      bodyGroup.add(eye);
    }

    // 4 Flowing Tattered Ink-Silk Shrine Robes hanging beneath the mask
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const ribbon = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.35, 4), inkSilk);
      ribbon.rotation.x = Math.PI;
      ribbon.position.set(Math.cos(a) * 0.26, 0.82, Math.sin(a) * 0.26);
      ribbon.rotation.z = Math.cos(a) * 0.18;
      bodyGroup.add(ribbon);
    }

    // Ring of 8 Orbiting Glowing Shrine Prayer Beads (Juzu) framing the Hannya Mask!
    const beadWheel = new THREE.Group();
    beadWheel.position.set(0, 1.82, -0.18);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.025, 8, 28), brass);
    beadWheel.add(haloRing);
    for (let b = 0; b < 8; b++) {
      const ba = (b / 8) * Math.PI * 2;
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), b % 2 === 0 ? violetEye : brass);
      bead.position.set(Math.cos(ba) * 0.95, Math.sin(ba) * 0.95, 0);
      beadWheel.add(bead);
    }
    bodyGroup.add(beadWheel);
    bodyGroup.userData.spinWheel = beadWheel;

    root.add(createContactShadowMesh(0.92));
  } else if (archetype === 'golem') {
    // EIGHT-HANDLED DIVINE GENERAL (Mahoraga-Inspired Mythological Titan with Forged-Gold Rotating Dharma Wheel!)
    const alabaster = registerMat({
      color: 0xd8d2dc,
      roughness: 0.28,
      metalness: 0.26,
      emissive: 0x161224,
      emissiveIntensity: 0.35,
    });
    const obsidianArmor = registerMat({
      color: 0x141020,
      roughness: 0.32,
      metalness: 0.72,
    });
    const crimsonSash = registerMat({
      color: 0xa81422,
      emissive: 0x4e040c,
      emissiveIntensity: 0.68,
      roughness: 0.36,
      metalness: 0.22,
    });
    const dharmaGold = registerMat({
      color: 0xffdf7e,
      emissive: 0xe68416,
      emissiveIntensity: 1.18,
      roughness: 0.14,
      metalness: 0.96,
    });
    const bladeGlow = registerMat({
      color: 0xfff2c8,
      emissive: 0xff6218,
      emissiveIntensity: 1.35,
      roughness: 0.16,
      metalness: 0.82,
    });

    // Sculpted athletic V-taper Divine General torso + obsidian waistplate + sacred crimson hakama sash
    const upperTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.52, 1.32, 8), alabaster);
    upperTorso.position.y = 1.78;
    upperTorso.scale.set(1.18, 1.0, 0.72);
    upperTorso.castShadow = true;
    bodyGroup.add(upperTorso);

    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.76, 0.68, 10), obsidianArmor);
    waist.position.y = 0.98;
    bodyGroup.add(waist);

    const sashRing = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.11, 8, 20), crimsonSash);
    sashRing.rotation.x = Math.PI / 2;
    sashRing.position.y = 1.22;
    bodyGroup.add(sashRing);

    // Glowing Divine Chest Sigil Emblem
    const chestSigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), dharmaGold);
    chestSigil.scale.set(0.85, 1.35, 0.45);
    chestSigil.position.set(0, 1.88, 0.52);
    bodyGroup.add(chestSigil);

    // Sculpted Armored Legs
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.95, 8), obsidianArmor);
      leg.position.set(side * 0.38, 0.48, 0);
      bodyGroup.add(leg);
    }

    // Iconic Winged Alabaster Head + 4 Flared Angelic Wing-Fins + Swept Crest Tail!
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 1), alabaster);
    head.scale.set(0.88, 1.12, 1.15);
    head.position.set(0, 2.74, 0.08);
    bodyGroup.add(head);

    const wingFinGeo = new THREE.ConeGeometry(0.16, 1.08, 4);
    for (const side of [-1, 1]) {
      const upperWing = new THREE.Mesh(wingFinGeo, alabaster);
      upperWing.position.set(side * 0.68, 2.94, 0.02);
      upperWing.rotation.set(-0.18, 0, side * -1.18);
      bodyGroup.add(upperWing);

      const lowerWing = new THREE.Mesh(wingFinGeo, alabaster);
      lowerWing.position.set(side * 0.62, 2.58, 0.04);
      lowerWing.rotation.set(-0.12, 0, side * -1.45);
      lowerWing.scale.setScalar(0.82);
      bodyGroup.add(lowerWing);
    }
    const headTail = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.55, 5), alabaster);
    headTail.position.set(0, 2.86, -0.78);
    headTail.rotation.x = -1.35;
    bodyGroup.add(headTail);

    // Sculpted Shoulders + Ornate Golden Collar Bands + Twin Forged "Sword of Extermination" Forearm Blades!
    const collarTrim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.065, 8, 24), dharmaGold);
    collarTrim.rotation.x = Math.PI / 2;
    collarTrim.position.y = 2.38;
    bodyGroup.add(collarTrim);

    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 0), obsidianArmor);
      pauldron.position.set(side * 1.05, 2.25, 0);
      bodyGroup.add(pauldron);

      const pauldronTrim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.042, 8, 18), dharmaGold);
      pauldronTrim.position.set(side * 1.05, 2.25, 0);
      pauldronTrim.rotation.y = Math.PI / 2;
      bodyGroup.add(pauldronTrim);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 1.1, 8), alabaster);
      arm.position.set(side * 1.14, 1.58, 0.18);
      arm.rotation.x = 0.35;
      bodyGroup.add(arm);

      const armBlade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.92, 4), bladeGlow);
      armBlade.scale.set(0.42, 1.0, 1.2);
      armBlade.position.set(side * 1.16, 1.25, 0.94);
      armBlade.rotation.x = Math.PI / 2 + 0.15;
      bodyGroup.add(armBlade);
    }

    // COLOSSAL 8-SPOKED GOLDEN DHARMA WHEEL ("Hōrin") floating heroically behind the Divine General!
    const dharmaWheel = new THREE.Group();
    dharmaWheel.position.set(0, 3.15, -0.52);
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.085, 10, 36), dharmaGold);
    const innerHub = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.065, 8, 24), dharmaGold);
    dharmaWheel.add(outerRim, innerHub);
    for (let s = 0; s < 8; s++) {
      const sa = (s / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.75, 6), dharmaGold);
      spoke.rotation.z = sa;
      dharmaWheel.add(spoke);

      const handleOrb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 10), dharmaGold);
      handleOrb.position.set(Math.cos(sa) * 1.62, Math.sin(sa) * 1.62, 0);
      dharmaWheel.add(handleOrb);
    }
    bodyGroup.add(dharmaWheel);
    bodyGroup.userData.spinWheel = dharmaWheel;

    root.add(createContactShadowMesh(1.65));
  } else {
    // CALAMITY SIX-ARMED ASHURA SHOGUN (Overlord Boss — Kabuto Crest + 4 Glowing Katana Arms + Dual Halos!)
    const obsidian = registerMat({ color: 0x130e1c, roughness: 0.62, metalness: 0.38 });
    const gilded = registerMat({ color: 0xd49c42, roughness: 0.22, metalness: 0.92 });
    const bloodCore = registerMat({
      color: 0xfff0d0,
      emissive: 0xff1e27,
      emissiveIntensity: 1.35,
      roughness: 0.18,
    });

    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 1.68, 2.7, 12), obsidian);
    robe.position.y = 1.35;
    robe.castShadow = true;
    bodyGroup.add(robe);

    const chest = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.78, 1.35, 8), obsidian);
    chest.position.y = 2.85;
    bodyGroup.add(chest);

    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 0), bloodCore);
    heart.position.set(0, 2.85, 0.56);
    bodyGroup.add(heart);

    // Horned Samurai Kabuto War-Helmet + Crescent Maedate Crest
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.44, 0.72, 8), gilded);
    helm.position.y = 3.85;
    bodyGroup.add(helm);
    for (const side of [-1, 1]) {
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.35, 4), gilded);
      crest.position.set(side * 0.55, 4.45, 0.22);
      crest.rotation.z = side * -0.58;
      bodyGroup.add(crest);
    }

    // 4 Sweeping Glowing Magma Katana Arms radiating like an Ashura War-God!
    const katanaGeo = new THREE.ConeGeometry(0.14, 2.65, 4);
    for (let a = 0; a < 4; a++) {
      const side = a < 2 ? -1 : 1;
      const row = a % 2;
      const blade = new THREE.Mesh(katanaGeo, bloodCore);
      blade.scale.set(0.45, 1.0, 1.2);
      blade.position.set(side * (1.75 + row * 0.45), 2.55 + row * 0.85, 0.45);
      blade.rotation.set(0.45, 0, side * -(0.72 + row * 0.42));
      bodyGroup.add(blade);
    }

    // Rotating Dual Cursed Shogun Halos behind shoulders
    const haloWheel = new THREE.Group();
    haloWheel.position.set(0, 3.4, -0.58);
    const halo1 = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.085, 10, 32), bloodCore);
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.055, 8, 32), gilded);
    haloWheel.add(halo1, halo2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), gilded);
      node.position.set(Math.cos(a) * 2.45, Math.sin(a) * 2.45, 0);
      haloWheel.add(node);
    }
    bodyGroup.add(haloWheel);
    bodyGroup.userData.spinWheel = haloWheel;

    root.add(createContactShadowMesh(2.25));
  }

  const ringRadius = archetype === 'overlord' ? 2.6 : archetype === 'golem' ? 1.85 : 1.2;
  if (!sharedTeleGeo) {
    sharedTeleGeo = new THREE.RingGeometry(0.72, 1.0, 28);
    sharedTeleGeo.rotateX(-Math.PI / 2);
  }
  const teleMat = new THREE.MeshBasicMaterial({
    color: 0xff2233,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const telegraphRing = new THREE.Mesh(sharedTeleGeo, teleMat);
  telegraphRing.scale.setScalar(ringRadius);
  telegraphRing.userData.baseScale = ringRadius;
  telegraphRing.position.y = 0.055;
  root.add(telegraphRing);

  const barWidth = archetype === 'overlord' ? 2.8 : archetype === 'golem' ? 1.7 : 1.15;
  const barY = archetype === 'overlord' ? 4.8 : archetype === 'golem' ? 3.2 : 2.35;
  if (!sharedHpBgGeo) sharedHpBgGeo = new THREE.PlaneGeometry(1, 0.14);
  if (!sharedHpFillGeo) sharedHpFillGeo = new THREE.PlaneGeometry(0.95, 0.085);
  const hpBarBg = new THREE.Mesh(
    sharedHpBgGeo,
    new THREE.MeshBasicMaterial({ color: 0x09070c, side: THREE.DoubleSide }),
  );
  hpBarBg.scale.set(barWidth, 1, 1);
  hpBarBg.position.set(0, barY, 0);
  hpBarBg.visible = false;

  const hpBarFill = new THREE.Mesh(
    sharedHpFillGeo,
    new THREE.MeshBasicMaterial({ color: 0xff3b22, side: THREE.DoubleSide }),
  );
  hpBarFill.position.set(0, 0, 0.01);
  hpBarBg.add(hpBarFill);
  root.add(hpBarBg);

  return {
    root,
    bodyGroup,
    hitFlashMaterials,
    telegraphRing,
    hpBarFill,
    hpBarBg,
  };
}

/**
 * Deterministic PRNG for sculpted Domain Expansion architectural props.
 */
function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Procedural 3D Mythological Deity Face & Mask Sculptor:
 * - 'oni': Colossal Hannya/Oni Demon Deity Face (brow ridges, fangs, slanted glowing eyes, third eye, sweeping curved horns)
 * - 'seraph': Towering Six-Eyed Celestial Archon Face (6 luminous diamond eyes, golden astronomical diadem, 12-spoke halo, twin multi-feathered chiseled crystal Seraph Wings)
 * - 'kitsune': Traditional Carved Shrine Kitsune-Komainu Guardian Mask (pointed snout, tall gold-trimmed fox ears, crimson kumadori cheek crests, glowing slit eyes)
 */
function buildSculptedDeityFace(
  style: 'oni' | 'seraph' | 'kitsune',
  scale: number,
  faceMat: THREE.Material,
  goldMat: THREE.Material,
  eyeMat: THREE.Material,
  accentMat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);

  // 1. Sculpted Multi-Plane Face Shield (Cranium + Cheekbones + Nose Bridge + Tapered Chin)
  const faceCore = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 1), faceMat);
  faceCore.scale.set(0.92, style === 'kitsune' ? 1.05 : 1.24, style === 'kitsune' ? 0.72 : 0.62);
  g.add(faceCore);

  // Chiseled Brow Ridge & Nasal Bridge for unmistakable facial silhouette
  const browBridge = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.24, 0.42), faceMat);
  browBridge.position.set(0, 0.36, 0.46);
  const browGold = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.065, 0.46), goldMat);
  browGold.position.set(0, 0.48, 0.48);
  g.add(browBridge, browGold);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.16, style === 'kitsune' ? 0.92 : 0.68, 4), faceMat);
  if (style === 'kitsune') {
    nose.rotation.x = Math.PI / 2 - 0.14;
    nose.position.set(0, -0.08, 0.86);
  } else {
    nose.rotation.x = 0.24;
    nose.position.set(0, 0.02, 0.66);
  }
  const noseGold = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.54, 0.12), goldMat);
  noseGold.position.set(0, 0.14, 0.66);
  g.add(nose, noseGold);

  // Sculpted High Cheekbone Plates & Temple Crest Flanges
  for (const s of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), faceMat);
    cheek.scale.set(0.95, 0.78, 0.56);
    cheek.position.set(s * 0.62, -0.14, 0.36);
    cheek.rotation.set(0.18, s * 0.38, -s * 0.25);
    g.add(cheek);

    const cheekTrim = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.075, 0.12), style === 'kitsune' ? accentMat : goldMat);
    cheekTrim.position.set(s * 0.58, -0.10, 0.60);
    cheekTrim.rotation.set(0.12, s * 0.34, -s * 0.32);
    g.add(cheekTrim);

    // Fierce Slanted Main Eyes + Golden Eyelid Frames
    const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), eyeMat);
    eye.scale.set(1.42, 0.46, 0.38);
    eye.position.set(s * 0.42, 0.20, 0.62);
    eye.rotation.set(0, s * 0.24, s * (style === 'seraph' ? 0.14 : 0.28));
    g.add(eye);

    const eyelid = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.055, 0.14), goldMat);
    eyelid.position.set(s * 0.43, 0.31, 0.62);
    eyelid.rotation.set(0, s * 0.24, s * (style === 'seraph' ? 0.16 : 0.30));
    g.add(eyelid);
  }

  // Tapered Chin / Jaw Plate
  const chin = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.72, 5), faceMat);
  chin.rotation.x = Math.PI;
  chin.position.set(0, -0.96, 0.26);
  g.add(chin);

  if (style === 'oni') {
    // Blazing Forehead Third-Eye Seal + Sculpted Fanged Maw Hearth + Twin Sweeping Curved Demon Horns!
    const thirdEye = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), eyeMat);
    thirdEye.scale.set(0.62, 1.48, 0.42);
    thirdEye.position.set(0, 0.78, 0.62);
    const thirdRim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 8, 20), goldMat);
    thirdRim.scale.set(0.74, 1.32, 1);
    thirdRim.position.set(0, 0.78, 0.61);
    g.add(thirdEye, thirdRim);

    // Glowing Crimson Hearth Maw Cavity
    const mawBack = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.38, 0.26), eyeMat);
    mawBack.position.set(0, -0.56, 0.48);
    const mawFrame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 0.32), goldMat);
    mawFrame.position.set(0, -0.36, 0.54);
    const jawFrame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 0.34), faceMat);
    jawFrame.position.set(0, -0.78, 0.52);
    g.add(mawBack, mawFrame, jawFrame);

    // 6 Sculpted Ivory/Bone Fangs framing the roaring demon maw
    const fangGeo = new THREE.ConeGeometry(0.085, 0.34, 5);
    for (const fx of [-0.36, -0.14, 0.14, 0.36]) {
      const upperFang = new THREE.Mesh(fangGeo, accentMat);
      upperFang.rotation.x = Math.PI;
      upperFang.position.set(fx, -0.45, 0.62);
      g.add(upperFang);
    }
    for (const fx of [-0.28, 0.28]) {
      const lowerFang = new THREE.Mesh(fangGeo, accentMat);
      lowerFang.scale.set(1.15, 1.25, 1.15);
      lowerFang.position.set(fx, -0.64, 0.64);
      g.add(lowerFang);
    }

    // Sweeping Curved Demon Horns + Golden Crown Collar
    for (const s of [-1, 1]) {
      const hCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.56, 0.88, 0.22),
        new THREE.Vector3(s * 1.12, 1.48, 0.35),
        new THREE.Vector3(s * 1.48, 2.25, 0.08),
        new THREE.Vector3(s * 1.05, 2.86, -0.25),
      ]);
      const hornMesh = new THREE.Mesh(new THREE.TubeGeometry(hCurve, 18, 0.14, 8, false), goldMat);
      g.add(hornMesh);

      const hornBase = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.045, 6, 16), goldMat);
      hornBase.position.set(s * 0.58, 0.92, 0.24);
      hornBase.rotation.set(Math.PI / 2, 0, -s * 0.45);
      g.add(hornBase);
    }
  } else if (style === 'seraph') {
    // SIX-EYED CELESTIAL ARCHON: Add 4 additional sapphire diamond eyes (upper brow + lower cheeks)!
    for (const s of [-1, 1]) {
      const upperEye = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), eyeMat);
      upperEye.scale.set(1.38, 0.45, 0.36);
      upperEye.position.set(s * 0.46, 0.58, 0.56);
      upperEye.rotation.set(0, s * 0.24, s * 0.22);

      const lowerEye = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), eyeMat);
      lowerEye.scale.set(1.32, 0.44, 0.34);
      lowerEye.position.set(s * 0.38, -0.18, 0.58);
      lowerEye.rotation.set(0, s * 0.22, -s * 0.16);
      g.add(upperEye, lowerEye);
    }

    // Regal 7-Spire Golden Astronomical Diadem Crown
    for (let k = -3; k <= 3; k++) {
      const spireH = 1.15 - Math.abs(k) * 0.18;
      const crownSpire = new THREE.Mesh(new THREE.ConeGeometry(0.085, spireH, 4), k % 2 === 0 ? goldMat : accentMat);
      crownSpire.position.set(k * 0.26, 1.15 + spireH * 0.38, 0.30 - Math.abs(k) * 0.08);
      crownSpire.rotation.z = -k * 0.14;
      g.add(crownSpire);
    }

    // 12-Spoked Golden Constellation Halo orbiting directly behind the Seraph Face
    const haloGroup = new THREE.Group();
    haloGroup.name = 'deityHalo';
    haloGroup.position.set(0, 0.22, -0.55);
    const haloOuter = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.065, 8, 56), goldMat);
    const haloInner = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.038, 8, 48), accentMat);
    haloGroup.add(haloOuter, haloInner);
    const rayGeo = new THREE.ConeGeometry(0.06, 0.88, 4);
    for (let r = 0; r < 12; r++) {
      const ra = (r / 12) * Math.PI * 2;
      const ray = new THREE.Mesh(rayGeo, r % 2 === 0 ? goldMat : accentMat);
      ray.position.set(Math.cos(ra) * 2.55, Math.sin(ra) * 2.55, 0);
      ray.rotation.z = ra - Math.PI / 2;
      haloGroup.add(ray);
    }
    g.add(haloGroup);

    // TWIN MONUMENTAL CHISELED CRYSTAL SERAPH WINGS (7 Sculpted Feathers per Wing!)
    for (const s of [-1, 1]) {
      const wing = new THREE.Group();
      wing.name = s < 0 ? 'seraphWingL' : 'seraphWingR';
      wing.position.set(s * 1.45, 0.18, -0.42);
      for (let f = 0; f < 7; f++) {
        const t = f / 6;
        const fLen = 3.85 - t * 1.35 + Math.sin(t * Math.PI) * 1.25;
        const feather = new THREE.Mesh(
          new THREE.ConeGeometry(0.24 - t * 0.05, fLen, 4),
          f % 2 === 0 ? accentMat : goldMat,
        );
        const fanAng = 0.65 - t * 1.55;
        feather.position.set(
          s * (1.25 + Math.cos(fanAng) * fLen * 0.44),
          Math.sin(fanAng) * fLen * 0.52 + 0.45 - t * 0.45,
          -t * 0.22,
        );
        feather.rotation.z = -s * (Math.PI / 2 - fanAng);
        wing.add(feather);
      }
      g.add(wing);
    }
  } else {
    // KITSUNE-KOMAINU SHRINE GUARDIAN MASK: Tall Gold-Trimmed Fox Ears + Forehead Sun Crest + Snout Ridge
    const sunCrest = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), goldMat);
    sunCrest.scale.set(0.85, 1.35, 0.45);
    sunCrest.position.set(0, 0.72, 0.58);
    g.add(sunCrest);

    const snoutTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), goldMat);
    snoutTip.position.set(0, -0.12, 1.28);
    g.add(snoutTip);

    for (const s of [-1, 1]) {
      const earOuter = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.45, 5), faceMat);
      earOuter.position.set(s * 0.54, 1.32, -0.05);
      earOuter.rotation.set(0.12, 0, -s * 0.24);
      const earInner = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.02, 4), accentMat);
      earInner.position.set(s * 0.54, 1.28, 0.08);
      earInner.rotation.set(0.12, 0, -s * 0.24);
      const earRim = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.42, 4), goldMat);
      earRim.position.set(s * 0.68, 1.98, -0.02);
      earRim.rotation.z = -s * 0.24;
      g.add(earOuter, earInner, earRim);

      // Crimson Kumadori temple swirl markings under each fox eye
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.08), accentMat);
      mark.position.set(s * 0.50, 0.02, 0.66);
      mark.rotation.set(0, s * 0.30, s * 0.38);
      g.add(mark);
    }
  }

  return g;
}

/**
 * Colossal 3D Malevolent Shrine ("伏魔御廚子") Realm:
 * 5-Tiered Demon Pagoda with ember-lit eaves & sweeping 3D bone horns,
 * arching colossal bone ribcage over the battlefield, instanced mountains of skulls,
 * and flickering overhead Dismantle air-slash planes.
 */
export function createShrineMonument(): {
  group: THREE.Group;
  tick: (time: number, blend: number) => void;
} {
  const realm = new THREE.Group();
  const r = seededRng(7713);

  const darkWood = new THREE.MeshStandardMaterial({
    color: 0x16090b,
    roughness: 0.84,
    metalness: 0.16,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x0d0406,
    roughness: 0.56,
    metalness: 0.24,
  });
  const crimsonLacquer = new THREE.MeshStandardMaterial({
    color: 0x720e15,
    roughness: 0.42,
    metalness: 0.3,
    emissive: 0x3b0408,
    emissiveIntensity: 0.75,
  });
  const boneMat = new THREE.MeshStandardMaterial({
    color: 0x483b34,
    roughness: 0.88,
    metalness: 0.12,
  });
  const emberMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.45, 0.06, 0.04),
    fog: false,
  });

  // Reusable helper materials for the Colossal Sculpted Hannya-Oni Deity Face mounted on the Shrine Sanctum
  const oniGoldMat = createForgedRelicShaderMaterial(
    new THREE.Color(0.46, 0.28, 0.08),
    new THREE.Color(1.65, 0.92, 0.20),
    new THREE.Color(1.85, 1.28, 0.32),
    2,
  );
  const oniFaceMat = createForgedRelicShaderMaterial(
    new THREE.Color(0.055, 0.015, 0.025),
    new THREE.Color(1.55, 0.08, 0.04),
    new THREE.Color(1.65, 0.62, 0.14),
    0,
  );

  // 1. Central 5-Tiered Malevolent Shrine Pagoda positioned prominently at north horizon (z = -21)
  const pagoda = new THREE.Group();
  pagoda.position.set(0, 0, -21);
  realm.add(pagoda);

  const platform = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 13.4, 2.2, 32), boneMat);
  platform.position.y = 1.1;
  pagoda.add(platform);

  const altarStep = new THREE.Mesh(new THREE.BoxGeometry(14.5, 1.4, 11.2), darkWood);
  altarStep.position.y = 2.8;
  pagoda.add(altarStep);

  // 4 lacquered shrine pillars + glowing maw heart
  const pillarGeo = new THREE.CylinderGeometry(0.45, 0.58, 5.4, 10);
  for (const [px, pz] of [
    [-4.2, 2.8],
    [4.2, 2.8],
    [-4.2, -2.8],
    [4.2, -2.8],
  ]) {
    const p = new THREE.Mesh(pillarGeo, crimsonLacquer);
    p.position.set(px, 6.0, pz);
    pagoda.add(p);
  }

  const mawCore = new THREE.Mesh(new THREE.OctahedronGeometry(1.75, 0), emberMat);
  mawCore.scale.set(0.95, 1.45, 0.72);
  mawCore.position.set(0, 6.2, 2.4);
  pagoda.add(mawCore);

  // 5 Tapered Pagoda Tiers with ember-lit friezes and upturned pyramid eaves
  let y = 3.5;
  for (let tier = 0; tier < 5; tier++) {
    const w = 10.6 - tier * 1.65;
    const h = 2.65 - tier * 0.14;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.88), darkWood);
    body.position.y = y + h * 0.5;
    pagoda.add(body);

    const emberBand = new THREE.Mesh(
      new THREE.BoxGeometry(w * 1.03, 0.36, w * 0.91),
      emberMat,
    );
    emberBand.position.y = y + h * 0.68;
    pagoda.add(emberBand);

    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.24, w * 1.04, 1.65, 4),
      roofMat,
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = y + h + 0.72;
    pagoda.add(roof);

    y += h + 1.48;
  }

  // Tall Demon Spire Finial
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.65, 5.6, 8), roofMat);
  spire.position.y = y + 2.2;
  pagoda.add(spire);

  // Massive Sweeping 3D Curved Bone Demon Horns (TubeGeometry)
  for (const side of [-1, 1]) {
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 2.2, y - 3.6, 0.5),
      new THREE.Vector3(side * 6.8, y - 0.8, 0.8),
      new THREE.Vector3(side * 9.4, y + 4.4, -0.5),
      new THREE.Vector3(side * 6.2, y + 8.8, -2.2),
    ]);
    const horn = new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 32, 0.68, 10, false), boneMat);
    pagoda.add(horn);

    // Lower jaw fang horns flanking the altar
    const lowerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 5.6, 5.5, 2.8),
      new THREE.Vector3(side * 9.8, 8.2, 4.4),
      new THREE.Vector3(side * 11.4, 12.6, 3.6),
    ]);
    const lowerHorn = new THREE.Mesh(new THREE.TubeGeometry(lowerCurve, 20, 0.44, 8, false), boneMat);
    pagoda.add(lowerHorn);
  }

  // Blazing Shrine Halo + Counter-Rotating 12-Spoked Imperial Dharmachakra Wheel behind the pagoda!
  const shrineHalo = new THREE.Mesh(new THREE.TorusGeometry(10.4, 0.28, 12, 64), oniGoldMat);
  shrineHalo.position.set(0, 14.5, -4.5);
  pagoda.add(shrineHalo);

  const shrineWheel = new THREE.Group();
  shrineWheel.position.set(0, 14.5, -4.8);
  const wheelInner = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.16, 10, 48), emberMat);
  shrineWheel.add(wheelInner);
  const spokeGeo = new THREE.BoxGeometry(0.24, 19.6, 0.16);
  for (let sp = 0; sp < 6; sp++) {
    const spoke = new THREE.Mesh(spokeGeo, oniGoldMat);
    spoke.rotation.z = (sp / 6) * Math.PI;
    shrineWheel.add(spoke);
  }
  pagoda.add(shrineWheel);

  // COLOSSAL SCULPTED CRIMSON-OBSIDIAN HANNYA / ONI DEITY FACE mounted prominently on the Shrine Front Sanctum!
  const shrineDeityFace = buildSculptedDeityFace('oni', 2.85, oniFaceMat, oniGoldMat, emberMat, boneMat);
  shrineDeityFace.position.set(0, 8.2, 5.2);
  pagoda.add(shrineDeityFace);

  // 2. Arching Colossal Gothic Bone Ribcage Tunnel framing the north horizon (wide & ominous, zero white glare!)
  const ribGeo = new THREE.TorusGeometry(28.5, 0.52, 10, 48, Math.PI);
  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(ribGeo, boneMat);
    rib.position.set(0, -1.8, 10 - i * 8.2);
    rib.scale.set(1.0 + i * 0.015, 1.15 - i * 0.02, 1);
    rib.rotation.z = Math.sin(i * 1.4) * 0.035;
    realm.add(rib);
  }

  // 3. Instanced Mountains of Skulls along the flanking & northern ridges around the shrine
  const skullMounds: [number, number, number, number][] = [
    [-22, -24, 10.5, 12.0],
    [22, -24, 11.0, 11.5],
    [-31, -8, 9.0, 8.5],
    [31, -8, 9.0, 8.5],
    [-16, -37, 12.5, 14.5],
    [16, -37, 12.5, 14.0],
  ];
  const skullCount = 540;
  const skulls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.75, 0), boneMat, skullCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < skullCount; i++) {
    const [cx, cz, R, H] = skullMounds[i % skullMounds.length];
    const rr = R * Math.sqrt(r());
    const a = r() * Math.PI * 2;
    const yMax = H * (1 - rr / R);
    dummy.position.set(
      cx + Math.cos(a) * rr,
      Math.max(0.3, yMax * (0.45 + 0.55 * r())),
      cz + Math.sin(a) * rr,
    );
    dummy.rotation.set(r() * 6, r() * 6, r() * 6);
    const s = 0.75 + r() * 1.1;
    dummy.scale.set(s * 0.95, s * 1.08, s * 0.92);
    dummy.updateMatrix();
    skulls.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.08, 0.24, 0.48 + r() * 0.36);
    skulls.setColorAt(i, tint);
  }
  skulls.instanceMatrix.needsUpdate = true;
  if (skulls.instanceColor) skulls.instanceColor.needsUpdate = true;
  skulls.computeBoundingSphere();
  realm.add(skulls);

  // 4. Sweeping Overhead Dismantle Air-Slash Planes flickering across the blood sky
  const slashGeo = new THREE.PlaneGeometry(1, 1);
  const skySlashes = Array.from({ length: 14 }, () => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.15, 0.38, 0.28),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    const m = new THREE.Mesh(slashGeo, mat);
    m.position.set((r() - 0.5) * 52, 5 + r() * 24, -4 - r() * 34);
    m.rotation.set((r() - 0.5) * 0.5, (r() - 0.5) * 1.1, (r() - 0.5) * Math.PI);
    m.scale.set(16 + r() * 26, 0.14 + r() * 0.22, 1);
    realm.add(m);
    return { mat, phase: r() * 10, rate: 0.45 + r() * 0.95 };
  });

  const tick = (time: number, blend: number) => {
    shrineHalo.rotation.z = time * 0.32;
    shrineWheel.rotation.z = -time * 0.22;
    shrineDeityFace.position.y = 8.2 + Math.sin(time * 1.15) * 0.28;
    mawCore.rotation.y = time * 1.25;
    for (const s of skySlashes) {
      const f = (time * s.rate + s.phase) % 1;
      s.mat.opacity = f < 0.09 ? (1 - f / 0.09) * 0.85 * blend : 0;
    }
  };

  realm.position.set(0, -32, 0);
  realm.visible = false;
  return { group: realm, tick };
}

/**
 * Colossal 3D Infinite Void ("無量空処") Cosmic Realm:
 * Pitch-black Event Horizon with Photon Ring, Dual-Plane Gargantua Accretion Disk & Lensed Halo,
 * 2,200-particle GPU Spiral Information Flow, 48 Levitating Obsidian Crystal Monoliths with
 * electric cyan Fresnel rims, Deep Starfield Dome, and Rotating 3-Arm Spiral Galaxy!
 */
export function createVoidBlackHoleMonument(): {
  group: THREE.Group;
  diskMaterial: THREE.ShaderMaterial;
  tick: (time: number, blend: number) => void;
} {
  const realm = new THREE.Group();
  const r = seededRng(4209);

  // 1. Black Hole Singularity & Six-Eyed Celestial Seraph Archon positioned prominently above the north horizon
  const bh = new THREE.Group();
  bh.position.set(0, 12.4, -24);
  realm.add(bh);

  // Absolute Event Horizon
  const horizonSphere = new THREE.Mesh(
    new THREE.SphereGeometry(6.6, 40, 28),
    new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }),
  );
  bh.add(horizonSphere);

  // Blazing Cyan-White Photon Ring hugging the horizon
  const photonRim = new THREE.Mesh(
    new THREE.TorusGeometry(6.95, 0.22, 14, 96),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 2.15, 2.45), fog: false }),
  );
  bh.add(photonRim);

  // Dual-Plane Smooth Gargantua Accretion Disk + Gravitationally-Lensed Vertical Halo Shader
  const diskMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uInner: { value: 7.4 },
      uOuter: { value: 25.5 },
      uBlend: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uInner;
      uniform float uOuter;
      uniform float uBlend;
      varying vec3 vLocal;
      void main() {
        float rad = length(vLocal.xy);
        float f = clamp((rad - uInner) / max(uOuter - uInner, 0.01), 0.0, 1.0);
        float ang = atan(vLocal.y, vLocal.x);
        float bands = 0.56 + 0.44 * sin(ang * 3.0 + rad * 0.65 - uTime * 2.4) * sin(rad * 1.45 - uTime * 1.5);
        float fineStreams = 0.72 + 0.28 * sin(ang * 7.0 - rad * 1.2 + uTime * 3.2);
        vec3 hot = vec3(1.85, 2.05, 2.35);
        vec3 mid = vec3(0.28, 1.25, 2.05);
        vec3 cold = vec3(0.58, 0.22, 1.65);
        vec3 col = mix(mix(hot, mid, smoothstep(0.0, 0.34, f)), cold, smoothstep(0.34, 1.0, f));
        float env = pow(max(0.0001, 1.0 - f), 1.85) * smoothstep(0.0, 0.055, f);
        float a = clamp(env * bands * fineStreams * uBlend * 0.92, 0.0, 1.0);
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    fog: false,
  });

  const disk = new THREE.Mesh(new THREE.RingGeometry(7.4, 25.5, 128, 1), diskMaterial);
  disk.rotation.x = -Math.PI / 2 + 0.28;
  bh.add(disk);

  const lensedHalo = new THREE.Mesh(new THREE.RingGeometry(7.1, 15.2, 96, 1), diskMaterial);
  lensedHalo.position.z = -0.9;
  bh.add(lensedHalo);

  // Three delicate sacred celestial horizon rings
  const ringMatCyan = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.42, 1.38, 2.1),
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const ringMatViolet = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.95, 0.34, 1.9),
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });

  const orbit1 = new THREE.Mesh(new THREE.TorusGeometry(10.8, 0.11, 10, 80), ringMatCyan);
  orbit1.rotation.set(1.15, 0.35, 0.15);
  orbit1.name = 'voidOrbit1';
  const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(14.8, 0.09, 10, 80), ringMatViolet);
  orbit2.rotation.set(0.65, -0.5, 0.4);
  orbit2.name = 'voidOrbit2';
  const orbit3 = new THREE.Mesh(new THREE.TorusGeometry(19.2, 0.07, 10, 80), ringMatCyan);
  orbit3.rotation.set(-0.4, 0.25, 0.8);
  orbit3.name = 'voidOrbit3';
  bh.add(orbit1, orbit2, orbit3);

  // TOWERING SCULPTED SIX-EYED CELESTIAL ARCHON / SERAPH FACE & TWIN CHISELED CRYSTAL WINGS framing the Event Horizon!
  const seraphPorcelainMat = createForgedRelicShaderMaterial(
    new THREE.Color(0.06, 0.07, 0.16),
    new THREE.Color(0.32, 0.92, 2.15),
    new THREE.Color(1.95, 1.55, 0.58),
    1,
  );
  const seraphGoldMat = createForgedRelicShaderMaterial(
    new THREE.Color(0.56, 0.40, 0.12),
    new THREE.Color(2.25, 1.62, 0.42),
    new THREE.Color(2.45, 1.98, 0.72),
    2,
  );
  const seraphCrystalMat = createChiseledCrystalShaderMaterial(
    new THREE.Color(0.05, 0.18, 0.55),
    new THREE.Color(0.45, 1.38, 2.35),
    new THREE.Color(1.45, 0.72, 2.35),
  );
  const seraphEyeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.55, 1.85, 2.45),
    fog: false,
  });
  const seraphArchon = buildSculptedDeityFace(
    'seraph',
    2.55,
    seraphPorcelainMat,
    seraphGoldMat,
    seraphEyeMat,
    seraphCrystalMat,
  );
  seraphArchon.position.set(0, 1.8, 7.8);
  bh.add(seraphArchon);
  const seraphWingL = seraphArchon.getObjectByName('seraphWingL');
  const seraphWingR = seraphArchon.getObjectByName('seraphWingR');
  const seraphCrownHalo = seraphArchon.getObjectByName('deityHalo');

  // 2. GPU Spiral Information Stream (2,200 luminous data motes spiralling continuously into the Event Horizon!)
  const flowCount = 2200;
  const flowStart = new Float32Array(flowCount * 3);
  const flowOffset = new Float32Array(flowCount);
  for (let i = 0; i < flowCount; i++) {
    const theta = r() * Math.PI * 2;
    const phi = Math.acos(2 * r() - 1);
    const rad = 24 + r() * 54;
    flowStart[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
    flowStart[i * 3 + 1] = rad * Math.cos(phi) * 0.42;
    flowStart[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
    flowOffset[i] = r();
  }
  const flowGeo = new THREE.BufferGeometry();
  flowGeo.setAttribute('position', new THREE.BufferAttribute(flowStart, 3));
  flowGeo.setAttribute('aOffset', new THREE.BufferAttribute(flowOffset, 1));
  const flowMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBlend: { value: 1.0 },
    },
    vertexShader: `
      attribute float aOffset;
      uniform float uTime;
      varying float vLife;
      void main() {
        float f = fract(uTime * 0.14 + aOffset);
        float ang = f * 5.2;
        vec3 p = position * (1.0 - f * f * 0.88);
        float c = cos(ang);
        float s = sin(ang);
        p.xz = mat2(c, -s, s, c) * p.xz;
        vLife = f;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((2.2 + f * 3.2) * (48.0 / max(4.0, -mv.z)), 1.5, 6.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uBlend;
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.05, d) * sin(vLife * 3.14159) * uBlend;
        vec3 col = mix(vec3(0.32, 1.15, 2.05), vec3(1.85, 2.15, 2.45), vLife);
        gl_FragColor = vec4(col, a * 0.9);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const infoFlow = new THREE.Points(flowGeo, flowMat);
  infoFlow.frustumCulled = false;
  bh.add(infoFlow);

  // 3. 48 Levitating Obsidian Crystal Monoliths with Electric Cyan Fresnel Rims
  const crystalMat = createVoidCrystalRimMaterial(0x030714, 0x24e6ff, 1.85, 1.7);
  const crystalCount = 48;
  const crystals = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), crystalMat, crystalCount);
  const crystalData = Array.from({ length: crystalCount }, (_, i) => {
    const angle = (i / crystalCount) * Math.PI * 2 + (r() - 0.5) * 0.18;
    const dist = 25 + r() * 24;
    return {
      x: Math.cos(angle) * dist,
      y: 2.5 + r() * 20,
      z: Math.sin(angle) * dist - 4,
      s: 0.7 + r() * 1.45,
      h: 2.1 + r() * 1.8,
      spin: (r() - 0.5) * 0.85,
      bob: r() * Math.PI * 2,
    };
  });
  crystals.frustumCulled = false;
  realm.add(crystals);

  // 4. Deep Space Starfield (2,400 stars) + Distant Rotating 3-Arm Spiral Galaxy (2,600 stars)
  const starCount = 2400;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = r() * Math.PI * 2;
    const phi = Math.acos(2 * r() - 1);
    const rr = 85 + r() * 48;
    starPos[i * 3] = rr * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = Math.abs(rr * Math.cos(phi)) * 0.85 + 2;
    starPos[i * 3 + 2] = rr * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xd6efff,
    size: 1.5,
    sizeAttenuation: false,
    fog: false,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const starfield = new THREE.Points(starGeo, starMat);
  realm.add(starfield);

  const gCount = 2600;
  const gPos = new Float32Array(gCount * 3);
  const gCol = new Float32Array(gCount * 3);
  const gc1 = new THREE.Color('#78dcff');
  const gc2 = new THREE.Color('#b06eff');
  for (let i = 0; i < gCount; i++) {
    const arm = i % 3;
    const rad = Math.pow(r(), 0.72) * 34;
    const ang = arm * ((Math.PI * 2) / 3) + rad * 0.16 + (r() - 0.5) * 0.45;
    gPos[i * 3] = Math.cos(ang) * rad + (r() - 0.5) * 1.8;
    gPos[i * 3 + 1] = (r() - 0.5) * 1.4;
    gPos[i * 3 + 2] = Math.sin(ang) * rad + (r() - 0.5) * 1.8;
    const c = gc1.clone().lerp(gc2, rad / 34).multiplyScalar(1.25 - rad / 52);
    gCol[i * 3] = c.r;
    gCol[i * 3 + 1] = c.g;
    gCol[i * 3 + 2] = c.b;
  }
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  gGeo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
  const gMat = new THREE.PointsMaterial({
    size: 1.85,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const galaxy = new THREE.Points(gGeo, gMat);
  galaxy.position.set(-28, 34, -56);
  galaxy.rotation.set(1.05, 0, 0.38);
  realm.add(galaxy);

  const cm = new THREE.Matrix4();
  const cPos = new THREE.Vector3();
  const cQuat = new THREE.Quaternion();
  const cEuler = new THREE.Euler();
  const cScale = new THREE.Vector3();

  const tick = (time: number, blend: number) => {
    diskMaterial.uniforms.uTime.value = time;
    diskMaterial.uniforms.uBlend.value = blend;
    flowMat.uniforms.uTime.value = time;
    flowMat.uniforms.uBlend.value = blend;
    crystalMat.uniforms.uOpacity.value = Math.min(1, blend * 1.15);
    starMat.opacity = 0.88 * blend;
    gMat.opacity = 0.82 * blend;

    orbit1.rotation.z = time * 0.72;
    orbit2.rotation.z = -time * 0.56;
    orbit3.rotation.y = time * 0.44;
    galaxy.rotation.y = time * 0.08;
    seraphArchon.position.y = 1.8 + Math.sin(time * 0.95) * 0.55;
    if (seraphCrownHalo) seraphCrownHalo.rotation.z = time * 0.26;
    if (seraphWingL) seraphWingL.rotation.z = 0.08 + Math.sin(time * 0.85) * 0.045;
    if (seraphWingR) seraphWingR.rotation.z = -0.08 - Math.sin(time * 0.85) * 0.045;

    for (let i = 0; i < crystalCount; i++) {
      const c = crystalData[i];
      cPos.set(c.x, c.y + Math.sin(time * 0.9 + c.bob) * 1.15, c.z);
      cEuler.set(0.12, time * c.spin, 0.16);
      cQuat.setFromEuler(cEuler);
      cScale.set(c.s, c.s * c.h, c.s);
      cm.compose(cPos, cQuat, cScale);
      crystals.setMatrixAt(i, cm);
    }
    crystals.instanceMatrix.needsUpdate = true;
  };
  tick(0, 1);

  realm.position.set(0, -34, 0);
  realm.visible = false;
  return { group: realm, diskMaterial, tick };
}

/**
 * Builds a jagged, angular stratified volcanic basalt cliff spire geometry
 * (replaces smooth rounded rock blobs with crisp chiseled dark-anime mountain crags!).
 */
function createBasaltCliffGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.45, 3.6, 8.8, 7, 5);
  geo.translate(0, 4.4, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const hNorm = y / 8.8;
    const ang = Math.atan2(z, x);
    // Crisp faceted angular basalt ridge ledges & jagged peaks
    const ridge = 1.0 + Math.sin(ang * 3.0 + 0.7) * 0.24 + Math.cos(ang * 5.0 - hNorm * 3.2) * 0.16;
    const shelf = 1.0 - Math.floor(hNorm * 4.0) * 0.06;
    const skewX = Math.sin(hNorm * Math.PI) * 0.55;
    pos.setX(i, x * ridge * shelf + skewX);
    pos.setZ(i, z * ridge * shelf);
    if (hNorm > 0.92) {
      pos.setY(i, y + Math.sin(ang * 3.0) * 0.95);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function createToriiGate(
  worldUniforms: WorldShaderUniforms,
  scale = 1,
): THREE.Group {
  const gate = new THREE.Group();

  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x8f151b,
    roughness: 0.44,
    metalness: 0.22,
  });
  patchDomainWorldMaterial(pillarMat, worldUniforms, false);

  const capMat = new THREE.MeshStandardMaterial({
    color: 0x15131d,
    roughness: 0.62,
    metalness: 0.32,
  });
  patchDomainWorldMaterial(capMat, worldUniforms, false);

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xc89a42,
    roughness: 0.24,
    metalness: 0.92,
  });

  const goldInlayMat = new THREE.MeshStandardMaterial({
    color: 0xffd67a,
    emissive: 0xc95a14,
    emissiveIntensity: 0.65,
    roughness: 0.22,
    metalness: 0.85,
  });

  const ropeMat = new THREE.MeshStandardMaterial({
    color: 0x9b8258,
    roughness: 0.92,
    metalness: 0.04,
  });

  const shideMat = new THREE.MeshStandardMaterial({
    color: 0xf0ece6,
    emissive: 0x261e2a,
    emissiveIntensity: 0.35,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const baseGeo = new THREE.CylinderGeometry(0.60, 0.78, 1.25, 12);
  const colGeo = new THREE.CylinderGeometry(0.39, 0.48, 8.9, 14);
  const collarGeo = new THREE.CylinderGeometry(0.47, 0.49, 0.24, 14);

  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(baseGeo, capMat);
    base.position.set(side * 3.1, 0.625, 0);
    gate.add(base);

    const baseRim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.055, 8, 18), bronzeMat);
    baseRim.rotation.x = Math.PI / 2;
    baseRim.position.set(side * 3.1, 1.22, 0);
    gate.add(baseRim);

    const col = new THREE.Mesh(colGeo, pillarMat);
    col.position.set(side * 3.1, 4.95, 0);
    col.castShadow = true;
    col.receiveShadow = true;
    gate.add(col);

    // Brushed antique bronze kanagu collar bands
    const bandMid = new THREE.Mesh(collarGeo, bronzeMat);
    bandMid.position.set(side * 3.1, 7.6, 0);
    const bandTop = new THREE.Mesh(collarGeo, bronzeMat);
    bandTop.position.set(side * 3.1, 8.85, 0);
    gate.add(bandMid, bandTop);
  }

  // Tie beam (Nuki) with bronze end caps
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(8.9, 0.56, 0.54), pillarMat);
  nuki.position.y = 7.6;
  gate.add(nuki);

  for (const side of [-1, 1]) {
    const endCap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.62, 0.60), bronzeMat);
    endCap.position.set(side * 4.46, 7.6, 0);
    gate.add(endCap);
  }

  // Lower crimson lintel (Shimaki) + sweeping upturned dark roof lintel (Kasagi)
  const shimaki = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.42, 0.72), pillarMat);
  shimaki.position.y = 9.05;
  gate.add(shimaki);

  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.64, 1.02), capMat);
  kasagi.position.y = 9.52;
  gate.add(kasagi);

  // Sculpted upturned pagoda roof wing tips on left & right of Kasagi
  const wingGeo = new THREE.BoxGeometry(1.55, 0.52, 1.06);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, capMat);
    wing.position.set(side * 5.65, 9.74, 0);
    wing.rotation.z = side * 0.28;
    gate.add(wing);

    const goldTip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 1.12), bronzeMat);
    goldTip.position.set(side * 6.32, 9.94, 0);
    goldTip.rotation.z = side * 0.28;
    gate.add(goldTip);
  }

  // Ornate Gilded Gakuzuka Plaque with glowing crimson-gold emblem inlay
  const plaqueFrame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.56, 0.36), bronzeMat);
  plaqueFrame.position.y = 8.38;
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.36, 0.40), capMat);
  plaque.position.y = 8.38;
  const plaqueGlyph = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), goldInlayMat);
  plaqueGlyph.scale.set(0.85, 1.45, 0.42);
  plaqueGlyph.position.set(0, 8.38, 0.14);
  gate.add(plaqueFrame, plaque, plaqueGlyph);

  // Hanging Sacred Braided Shimenawa Rope + 5 Crisp White Shide Lightning Talismans
  const ropePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = (t - 0.5) * 5.8;
    const sag = Math.sin(t * Math.PI) * 0.72;
    ropePts.push(new THREE.Vector3(x, 7.22 - sag, 0.34));
  }
  const ropeCurve = new THREE.CatmullRomCurve3(ropePts);
  const ropeMesh = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 18, 0.14, 8, false), ropeMat);
  gate.add(ropeMesh);

  for (let i = -2; i <= 2; i++) {
    const frac = (i + 2.5) / 5;
    const sx = i * 1.12;
    const sy = 7.18 - Math.sin(frac * Math.PI) * 0.72;
    const shide = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.68), shideMat);
    shide.position.set(sx, sy - 0.38, 0.38);
    shide.rotation.z = i * 0.08;
    gate.add(shide);
  }

  gate.scale.setScalar(scale);
  return gate;
}

/**
 * Builds the outdoor nocturnal volcanic courtyard, jagged basalt mountain gorge,
 * 4 ornate bronze-trimmed crimson Torii gates, sculpted shrine lanterns,
 * HD+ Starlit Nebula & Cloud Sky Dome, Shrine of Ash monument, and Unlimited Void Black Hole monument.
 */
export function buildArenaEnvironment(
  scene: THREE.Scene,
  worldUniforms: WorldShaderUniforms,
  anisotropy: number,
): ArenaWorldAssets {
  const { map, bumpMap, roughnessMap } = createCourtyardTextures(anisotropy);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    bumpMap,
    bumpScale: 0.24,
    roughnessMap,
    roughness: 0.92,
    metalness: 0.22,
  });
  patchDomainWorldMaterial(groundMat, worldUniforms, true);

  const groundGeo = new THREE.CircleGeometry(140, 64);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // Carved double-tiered obsidian & tarnished bronze arena perimeter sanctuary curb
  const curbGeo = new THREE.RingGeometry(ARENA_RADIUS - 0.55, ARENA_RADIUS + 0.95, 72);
  curbGeo.rotateX(-Math.PI / 2);
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x2a2434,
    bumpMap,
    bumpScale: 0.14,
    roughness: 0.52,
    metalness: 0.42,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  patchDomainWorldMaterial(curbMat, worldUniforms, false);
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.position.y = 0.025;
  curbMesh.receiveShadow = true;
  scene.add(curbMesh);

  const goldTrimGeo = new THREE.RingGeometry(ARENA_RADIUS - 0.12, ARENA_RADIUS + 0.08, 72);
  goldTrimGeo.rotateX(-Math.PI / 2);
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xc69642,
    emissive: 0x5c2e0a,
    emissiveIntensity: 0.55,
    roughness: 0.28,
    metalness: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const goldTrimMesh = new THREE.Mesh(goldTrimGeo, goldTrimMat);
  goldTrimMesh.position.y = 0.032;
  scene.add(goldTrimMesh);

  // Jagged Stratified Volcanic Basalt Cliff Ring (68 crisp flat-shaded angular mountain crags!)
  const rockCount = 68;
  const rockGeo = createBasaltCliffGeo();
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x241e34,
    roughness: 0.62,
    metalness: 0.32,
    flatShading: true,
  });
  patchDomainWorldMaterial(rockMat, worldUniforms, false);

  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const dummy = new THREE.Object3D();
  const rockColor = new THREE.Color();
  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.035;
    const isOuterPeak = i % 2 === 1;
    const ringDist = ARENA_RADIUS + (isOuterPeak ? 23.5 : 16.5) + (i % 4) * 4.2;
    const sx = (isOuterPeak ? 1.55 : 0.92) + ((i * 19) % 10) * 0.14;
    const sy = (isOuterPeak ? 1.45 : 0.85) + ((i * 29) % 10) * 0.22;
    const sz = (isOuterPeak ? 1.45 : 0.92) + ((i * 13) % 10) * 0.14;
    dummy.position.set(
      Math.cos(angle) * ringDist,
      -0.65,
      Math.sin(angle) * ringDist,
    );
    dummy.rotation.set(
      (i % 5 - 2) * 0.05,
      angle + i * 1.17,
      ((i + 1) % 5 - 2) * 0.05,
    );
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);

    // Rich nocturnal indigo-basalt & subtle iron-obsidian mineral stratification
    const tint = 0.82 + ((i * 17) % 10) * 0.045;
    rockColor.setRGB(
      (isOuterPeak ? 0.14 : 0.19) * tint,
      (isOuterPeak ? 0.12 : 0.16) * tint,
      (isOuterPeak ? 0.22 : 0.27) * tint,
    );
    rocks.setColorAt(i, rockColor);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  rocks.receiveShadow = true;
  scene.add(rocks);

  const toriiGates: THREE.Group[] = [];
  const toriiPositions = [
    { x: 0, z: -ARENA_RADIUS - 1.2, rotY: 0, scale: 1.38 },
    { x: ARENA_RADIUS + 1.4, z: 0, rotY: -Math.PI / 2, scale: 1.12 },
    { x: -ARENA_RADIUS - 1.4, z: 0, rotY: Math.PI / 2, scale: 1.12 },
    { x: 0, z: ARENA_RADIUS + 1.4, rotY: Math.PI, scale: 1.12 },
  ];
  for (const tp of toriiPositions) {
    const gate = createToriiGate(worldUniforms, tp.scale);
    gate.position.set(tp.x, 0, tp.z);
    gate.rotation.y = tp.rotY;
    scene.add(gate);
    toriiGates.push(gate);
  }

  // 8 Ornate Multi-Tiered Destructible Shrine Stone Lanterns (Toro) + 6 Mid-Ring Ritual Basalt Pillars
  const lanternLights: THREE.Mesh[] = [];
  const destructibleProps: DestructiblePropRecord[] = [];
  let nextPropId = 1;

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x302b3c,
    roughness: 0.78,
    metalness: 0.16,
  });
  patchDomainWorldMaterial(stoneMat, worldUniforms, false);

  const lanternBronze = new THREE.MeshStandardMaterial({
    color: 0xc2933f,
    roughness: 0.28,
    metalness: 0.88,
  });

  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xfff0b8,
    emissive: 0xff6e18,
    emissiveIntensity: 1.35,
    roughness: 0.18,
  });

  const stumpEmberMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 0.45, 0.14),
    transparent: true,
    opacity: 0.88,
  });

  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const dist = ARENA_RADIUS - 1.5;
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;

    const lantern = new THREE.Group();
    const intactGroup = new THREE.Group();
    const stumpGroup = new THREE.Group();
    stumpGroup.visible = false;

    const pedBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 1.18), stoneMat);
    pedBase.position.y = 0.14;
    const pedUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.34, 6), stoneMat);
    pedUpper.position.y = 0.45;
    lantern.add(pedBase, pedUpper);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.55, 8), stoneMat);
    post.position.y = 1.38;
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.34, 0.26, 6), stoneMat);
    tray.position.y = 2.22;
    const firebox = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), flameMat);
    firebox.scale.set(0.95, 1.25, 0.95);
    firebox.position.y = 2.62;
    for (let s = 0; s < 4; s++) {
      const sa = (s / 4) * Math.PI * 2 + Math.PI / 4;
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.62, 0.09), stoneMat);
      strut.position.set(Math.cos(sa) * 0.34, 2.62, Math.sin(sa) * 0.34);
      intactGroup.add(strut);
    }
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.98, 0.56, 6), stoneMat);
    cap.position.y = 3.18;
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), lanternBronze);
    finial.scale.set(0.85, 1.5, 0.85);
    finial.position.y = 3.55;
    intactGroup.add(post, tray, firebox, cap, finial);

    // Jagged shattered stump + smoldering core
    const brokenPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.29, 0.56, 6), stoneMat);
    brokenPost.position.y = 0.82;
    brokenPost.rotation.set(0.12, i * 0.7, -0.18);
    const emberCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), stumpEmberMat);
    emberCore.position.y = 0.92;
    emberCore.scale.set(1.1, 0.45, 1.1);
    stumpGroup.add(brokenPost, emberCore);

    lantern.add(intactGroup, stumpGroup);
    lantern.position.set(px, 0, pz);
    lantern.rotation.y = -angle;
    scene.add(lantern);
    lanternLights.push(firebox);
    destructibleProps.push({
      id: nextPropId++,
      kind: 'lantern',
      x: px,
      z: pz,
      radius: 1.25,
      hp: 65,
      maxHp: 65,
      destroyed: false,
      intactGroup,
      stumpGroup,
    });
  }

  // 6 Sculpted Mid-Courtyard Destructible Ritual Basalt Pillars (radius 17.8m — open center, high-drama collateral destruction!)
  const pillarSealMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.7, 0.92, 0.34),
    transparent: true,
    opacity: 0.88,
  });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const dist = 17.8;
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;

    const pillar = new THREE.Group();
    const intactGroup = new THREE.Group();
    const stumpGroup = new THREE.Group();
    stumpGroup.visible = false;

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.18, 0.46, 6), stoneMat);
    plinth.position.y = 0.23;
    pillar.add(plinth);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.72, 3.65, 6), stoneMat);
    shaft.position.y = 2.25;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    const ringLow = new THREE.Mesh(new THREE.TorusGeometry(0.70, 0.055, 6, 18), lanternBronze);
    ringLow.rotation.x = Math.PI / 2;
    ringLow.position.y = 1.45;
    const ringHigh = new THREE.Mesh(new THREE.TorusGeometry(0.60, 0.048, 6, 18), pillarSealMat);
    ringHigh.rotation.x = Math.PI / 2;
    ringHigh.position.y = 3.25;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.86, 0.78, 6), stoneMat);
    crown.position.y = 4.42;
    const apexGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), pillarSealMat);
    apexGem.position.y = 5.02;
    apexGem.scale.set(0.75, 1.45, 0.75);
    intactGroup.add(shaft, ringLow, ringHigh, crown, apexGem);

    // Jagged fractured pillar stump + scattered broken chunks
    const jaggedStump = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.74, 1.05, 6), stoneMat);
    jaggedStump.position.y = 0.92;
    jaggedStump.rotation.set(0.14, i * 1.1, 0.16);
    const fractureGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), stumpEmberMat);
    fractureGlow.position.y = 1.28;
    fractureGlow.scale.set(1.15, 0.35, 1.15);
    for (let c = 0; c < 3; c++) {
      const ca = (c / 3) * Math.PI * 2 + i;
      const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 0), stoneMat);
      chunk.position.set(Math.cos(ca) * 1.15, 0.22, Math.sin(ca) * 1.15);
      chunk.rotation.set(c * 0.9, ca, c * 0.5);
      stumpGroup.add(chunk);
    }
    stumpGroup.add(jaggedStump, fractureGlow);

    pillar.add(intactGroup, stumpGroup);
    pillar.position.set(px, 0, pz);
    pillar.rotation.y = -angle;
    scene.add(pillar);
    destructibleProps.push({
      id: nextPropId++,
      kind: 'pillar',
      x: px,
      z: pz,
      radius: 1.45,
      hp: 95,
      maxHp: 95,
      destroyed: false,
      intactGroup,
      stumpGroup,
    });
  }

  const resetDestructibles = () => {
    for (const p of destructibleProps) {
      p.hp = p.maxHp;
      p.destroyed = false;
      p.intactGroup.visible = true;
      p.stumpGroup.visible = false;
    }
  };

  // HD+ Dual-Domain Starlit Nebula, Moonlit Cloud-Strata, Eclipse & Escalating Cataclysm Sky-Fracture Dome!
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uDomainBlend: { value: 0.0 },
      uDomainStyle: { value: 0.0 }, // 0 = Shrine of Ash, 1 = Unlimited Void
      uTime: { value: 0.0 },
      uCataclysm: { value: 0.0 }, // 0..1 escalating storm & dimensional sky fractures
      uLightningFlash: { value: 0.0 }, // 0..1 transient storm lightning sheet flash
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uDomainBlend;
      uniform float uDomainStyle;
      uniform float uTime;
      uniform float uCataclysm;
      uniform float uLightningFlash;
      varying vec3 vWorldDir;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = max(0.0001, clamp(dir.y, 0.0, 1.0));
        float az = atan(dir.x, -dir.z);

        // 1. Ultra-Bold Nocturnal Anime Sky Gradient
        vec3 normalHorizon = mix(vec3(0.34, 0.09, 0.28), vec3(0.54, 0.07, 0.16), uCataclysm * 0.65);
        vec3 normalMid = mix(vec3(0.06, 0.07, 0.22), vec3(0.11, 0.03, 0.16), uCataclysm * 0.55);
        vec3 normalZenith = vec3(0.008, 0.010, 0.038);
        vec3 normalSky = mix(normalHorizon, normalMid, smoothstep(0.0, 0.22, h));
        normalSky = mix(normalSky, normalZenith, pow(smoothstep(0.14, 0.85, h), 0.72));

        // Rich imperial vermilion-gold twilight glow tucked behind the northern Torii sanctuary!
        float northGlow = exp(-pow(az * 0.90, 2.0)) * exp(-h * 5.2);
        normalSky += vec3(0.46, 0.11, 0.08) * northGlow * (1.0 + uCataclysm * 0.55);

        // 2. Layered Drifting Moonlit Storm Clouds (churn faster & denser as Cataclysm rises!)
        float stormSpeed = 1.0 + uCataclysm * 3.4;
        vec2 cloudUv = vec2(az * 1.65 + uTime * 0.007 * stormSpeed, h * 4.4);
        float cWarp = fbm3(cloudUv * 1.2 + vec2(uTime * 0.010 * stormSpeed, 0.0));
        float clouds = fbm4(cloudUv * 2.1 + vec2(cWarp * 1.4, -cWarp * 0.6));
        float cloudBand = smoothstep(0.46 - uCataclysm * 0.12, 0.76, clouds) * smoothstep(0.01, 0.12, h) * smoothstep(0.68, 0.18, h);
        vec3 cloudLit = mix(vec3(0.08, 0.09, 0.24), vec3(0.42, 0.18, 0.44), smoothstep(0.52, 0.78, clouds));
        cloudLit = mix(cloudLit, vec3(0.68, 0.16, 0.24), uCataclysm * 0.45);
        normalSky = mix(normalSky, cloudLit, cloudBand * (0.76 + uCataclysm * 0.18));

        // Rich cobalt-violet Milky Way ribbon arching across upper sky
        float nebula = fbm4(vec2(az * 2.2 + h * 2.8, h * 3.0)) * smoothstep(0.14, 0.45, h);
        normalSky += vec3(0.12, 0.16, 0.44) * smoothstep(0.40, 0.76, nebula) * 0.78;

        // Crisp multi-tier breathing starfield above horizon clouds
        vec2 starUv = vec2(az * 46.0, h * 72.0);
        float sCell = hash21(floor(starUv));
        vec2 sLocal = fract(starUv) - 0.5;
        float starDot = smoothstep(0.22, 0.04, length(sLocal)) * step(0.968, sCell);
        float twinkle = 0.72 + 0.28 * sin(uTime * 2.2 + sCell * 120.0);
        vec3 starCol = mix(vec3(0.65, 0.88, 1.15), vec3(1.15, 0.88, 0.56), fract(sCell * 37.0));
        normalSky += starCol * starDot * twinkle * smoothstep(0.08, 0.24, h) * (1.0 - cloudBand * 0.8);

        // 3. Shrine of Ash sky
        vec3 pyroHorizon = vec3(0.28, 0.010, 0.014);
        vec3 pyroZenith = vec3(0.008, 0.002, 0.005);
        vec3 pyroSky = mix(pyroHorizon, pyroZenith, pow(h, 0.42));
        pyroSky += vec3(0.36, 0.018, 0.014) * cloudBand * 0.72;

        // 4. Unlimited Void sky
        vec3 voidHorizon = vec3(0.08, 0.14, 0.38);
        vec3 voidZenith = vec3(0.010, 0.008, 0.032);
        vec3 voidSky = mix(voidHorizon, voidZenith, pow(h, 0.45));

        float streakA = pow(max(0.0001, sin(az * 24.0 + uTime * 1.4)), 14.0);
        float streakB = pow(max(0.0001, sin(az * 42.0 - uTime * 2.1 + h * 8.0)), 18.0);
        float hBandD = (h - 0.16) * 4.2;
        float horizonBand = exp(-(hBandD * hBandD));
        voidSky += vec3(0.32, 0.78, 1.55) * streakA * horizonBand * 0.85;
        voidSky += vec3(0.88, 0.42, 1.65) * streakB * smoothstep(0.02, 0.38, h) * 0.6;
        voidSky += starCol * starDot * 1.4;

        vec3 domainSky = mix(pyroSky, voidSky, uDomainStyle);
        vec3 sky = mix(normalSky, domainSky, uDomainBlend);

        // 4b. Escalating Cataclysm Dimensional Sky Fractures & Storm Lightning Illumination!
        if (uCataclysm > 0.22) {
          float fracStrength = smoothstep(0.22, 0.92, uCataclysm);
          vec2 riftUv = vec2(az * 3.1, h * 5.2);
          float riftWarp = fbm3(riftUv * 1.8 + vec2(uTime * 0.06, -uTime * 0.04));
          float riftLines = pow(ridged4(riftUv * 2.4 + vec2(riftWarp * 1.8, -riftWarp * 1.2)), 6.5);
          float riftMask = smoothstep(0.28, 0.82, riftLines) * smoothstep(0.09, 0.28, h) * smoothstep(0.86, 0.38, h);
          vec3 riftCol = mix(vec3(2.2, 0.24, 0.14), vec3(0.45, 1.35, 2.35), uDomainStyle);
          vec3 riftCore = mix(vec3(2.8, 1.65, 0.72), vec3(1.85, 2.25, 2.8), uDomainStyle);
          sky += riftCol * riftMask * fracStrength * 1.15;
          sky += riftCore * pow(riftMask, 2.4) * fracStrength * 1.45;
        }
        if (uLightningFlash > 0.01) {
          vec3 boltSheet = mix(vec3(1.35, 0.38, 0.42), vec3(0.55, 0.85, 1.65), uDomainStyle);
          sky += boltSheet * cloudBand * uLightningFlash * 1.35;
        }

        // 5. Cratered Luminous Moon / Domain Eclipse in the North Sky (-Z)
        vec3 moonDir = normalize(vec3(0.0, 0.28, -1.0));
        float moonDot = dot(dir, moonDir);
        float moonDisk = smoothstep(0.9935, 0.9958, moonDot);
        float moonHalo = pow(max(0.0001, moonDot), 42.0);
        float moonCrater = fbm3(dir.xy * 26.0 + vec2(3.1, 7.4));
        vec3 normalMoonCol = mix(vec3(0.76, 0.80, 0.92), vec3(1.0, 0.96, 0.90), smoothstep(0.32, 0.72, moonCrater));
        vec3 haloDomain = mix(vec3(1.25, 0.15, 0.08), vec3(0.32, 0.88, 1.75), uDomainStyle);
        vec3 haloCol = mix(vec3(0.36, 0.30, 0.56), haloDomain, uDomainBlend);
        vec3 diskCol = mix(normalMoonCol, vec3(0.012, 0.005, 0.016), uDomainBlend);

        sky += haloCol * moonHalo * (0.72 + uDomainBlend * 0.95 + uCataclysm * 0.38);
        sky = mix(sky, diskCol, moonDisk);

        // Eclipsed corona ring during Domain Expansion or Stage 3 Cataclysm
        float cDiff = (moonDot - 0.9945) * 440.0;
        float corona = exp(-(cDiff * cDiff)) * max(uDomainBlend, smoothstep(0.65, 1.0, uCataclysm) * 0.8);
        vec3 coronaCol = mix(vec3(1.85, 0.22, 0.08), vec3(0.75, 1.65, 2.35), uDomainStyle);
        sky += coronaCol * corona;

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(155, 36, 24), skyMaterial);
  scene.add(skyDome);

  // =========================================================================
  // MONUMENTAL UNIQUE MYTHOLOGICAL LANDMARKS FRAMING THE SANCTUARY HORIZON:
  // 1. Twin Sculpted Guardian Kitsune-Demon Statues flanking the North Torii Gate
  // 2. 6 Levitating Ruined Shrine Obelisks bound in Glowing Golden Seal Rings
  // 3. 26 Gently Rising & Bobbing Warm Golden Floating Paper Sky-Lanterns (Toro)
  // =========================================================================
  const guardianObsidian = new THREE.MeshStandardMaterial({
    color: 0x161224,
    roughness: 0.34,
    metalness: 0.58,
  });
  patchDomainWorldMaterial(guardianObsidian, worldUniforms, false);

  const guardianGold = createForgedRelicShaderMaterial(
    new THREE.Color(0.55, 0.38, 0.14),
    new THREE.Color(2.1, 1.45, 0.42),
    new THREE.Color(2.35, 1.75, 0.65),
    2,
  );
  const guardianScarfMat = new THREE.MeshStandardMaterial({
    color: 0xa2141e,
    emissive: 0x48050a,
    emissiveIntensity: 0.55,
    roughness: 0.52,
  });

  const kitsuneIvoryMat = createForgedRelicShaderMaterial(
    new THREE.Color(0.16, 0.14, 0.20),
    new THREE.Color(1.95, 0.24, 0.16),
    new THREE.Color(2.25, 1.58, 0.48),
    0,
  );
  const kitsuneEyeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.25, 1.38, 0.28),
    fog: false,
  });

  for (const side of [-1, 1]) {
    const statue = new THREE.Group();
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.6, 2.9), stoneMat);
    plinth.position.y = 0.8;
    const plinthTrim = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.24, 3.15), lanternBronze);
    plinthTrim.position.y = 1.58;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 1.12, 2.45, 8), guardianObsidian);
    body.position.y = 2.82;
    const chestArmor = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), guardianGold);
    chestArmor.scale.set(1.05, 0.72, 0.52);
    chestArmor.position.set(0, 3.35, 0.56);
    const chestCollar = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.15, 8, 20), guardianScarfMat);
    chestCollar.rotation.x = Math.PI / 2;
    chestCollar.position.y = 3.62;

    // Detailed Sculpted Kitsune-Komainu Mask Face atop the Guardian Body!
    const kitsuneFace = buildSculptedDeityFace(
      'kitsune',
      0.86,
      kitsuneIvoryMat,
      guardianGold,
      kitsuneEyeMat,
      guardianScarfMat,
    );
    kitsuneFace.position.set(0, 4.45, 0.18);

    // Royal 3-Tail Fanned Kitsune Plume curving high behind each Guardian Statue
    for (const ts of [-1, 0, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.30, 2.75 + (ts === 0 ? 0.35 : 0), 6), guardianObsidian);
      tail.position.set(ts * 0.62, 3.72 + (ts === 0 ? 0.24 : 0), -1.02);
      tail.rotation.set(-0.48, ts * 0.18, -ts * 0.36);
      const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.72, 5), guardianGold);
      tailTip.position.set(0, 1.25, 0);
      tail.add(tailTip);
      statue.add(tail);
    }

    // Sacred Gilded Prayer-Bead Halo behind the Guardian Kitsune Mask
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.048, 8, 32), guardianGold);
    halo.position.set(0, 4.55, -0.52);
    const beadGeo = new THREE.OctahedronGeometry(0.11, 0);
    for (let b = 0; b < 10; b++) {
      const ba = (b / 10) * Math.PI * 2;
      const bead = new THREE.Mesh(beadGeo, b % 2 === 0 ? guardianGold : guardianScarfMat);
      bead.position.set(Math.cos(ba) * 1.38, 4.55 + Math.sin(ba) * 1.38, -0.52);
      statue.add(bead);
    }

    statue.add(plinth, plinthTrim, body, chestArmor, chestCollar, kitsuneFace, halo);
    statue.position.set(side * 9.6, 0, -ARENA_RADIUS + 0.6);
    statue.rotation.y = side * -0.34;
    scene.add(statue);
  }

  // 6 Levitating Chained Shrine Obelisks hovering above the perimeter chasm!
  const floatingMonoliths: { group: THREE.Group; ring: THREE.Mesh; baseY: number; phase: number }[] = [];
  const monolithAngles = [-2.55, -2.02, -1.12, -0.58, 0.72, 2.42];
  for (let i = 0; i < monolithAngles.length; i++) {
    const ma = monolithAngles[i];
    const dist = ARENA_RADIUS + 8.5 + (i % 2) * 3.5;
    const mg = new THREE.Group();
    const obelisk = new THREE.Mesh(new THREE.OctahedronGeometry(1.45, 0), guardianObsidian);
    obelisk.scale.set(0.92, 3.25, 0.92);
    const sealRing = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.055, 8, 32), guardianGold);
    sealRing.rotation.x = Math.PI / 2 + 0.25;
    mg.add(obelisk, sealRing);
    const baseY = 7.8 + (i % 3) * 2.4;
    mg.position.set(Math.cos(ma) * dist, baseY, Math.sin(ma) * dist);
    scene.add(mg);
    floatingMonoliths.push({ group: mg, ring: sealRing, baseY, phase: i * 1.15 });
  }

  // 26 Gently Rising & Bobbing Warm Golden Floating Paper Sky-Lanterns (InstancedMesh: 52 -> 2 draw calls!)
  const skyLanternCount = 26;
  const skyLanternBodyGeo = new THREE.CylinderGeometry(0.28, 0.22, 0.56, 6);
  const skyLanternCapGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.06, 6);
  const skyLanternMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.85, 1.15, 0.42),
    transparent: true,
    opacity: 0.92,
  });
  const skyLanternCapMat = new THREE.MeshBasicMaterial({ color: 0x221418 });
  const skyLanternBodyInst = new THREE.InstancedMesh(skyLanternBodyGeo, skyLanternMat, skyLanternCount);
  const skyLanternCapInst = new THREE.InstancedMesh(skyLanternCapGeo, skyLanternCapMat, skyLanternCount);
  skyLanternBodyInst.frustumCulled = false;
  skyLanternCapInst.frustumCulled = false;
  scene.add(skyLanternBodyInst, skyLanternCapInst);

  const skyLanterns: { baseAngle: number; dist: number; baseY: number; speed: number; phase: number }[] = [];
  for (let i = 0; i < skyLanternCount; i++) {
    const baseAngle = -Math.PI * 0.92 + (i / 25) * Math.PI * 0.84;
    const dist = ARENA_RADIUS + 4.5 + (i % 5) * 4.2;
    const baseY = 3.2 + (i % 7) * 2.3;
    skyLanterns.push({
      baseAngle,
      dist,
      baseY,
      speed: 0.35 + (i % 4) * 0.14,
      phase: i * 0.92,
    });
  }

  // 20 Levitating Courtyard Cataclysm Pebbles/Monolith Shards (InstancedMesh: 20 -> 1 draw call!)
  const levCount = 20;
  const levRockGeo = new THREE.DodecahedronGeometry(0.42, 0);
  const levDebrisInst = new THREE.InstancedMesh(levRockGeo, stoneMat, levCount);
  levDebrisInst.frustumCulled = false;
  levDebrisInst.visible = false;
  scene.add(levDebrisInst);

  const levitatingDebris: { angle: number; dist: number; phase: number; spin: number; sx: number; sy: number; sz: number }[] = [];
  for (let i = 0; i < levCount; i++) {
    const a = (i / levCount) * Math.PI * 2 + 0.18;
    const dist = 14.5 + (i % 5) * 4.1;
    const sc = 0.45 + (i % 4) * 0.24;
    levitatingDebris.push({
      angle: a,
      dist,
      phase: i * 1.37,
      spin: 0.7 + (i % 3) * 0.5,
      sx: sc,
      sy: sc * 1.45,
      sz: sc * 0.85,
    });
  }

  const tickAtmosphere = (time: number, cataclysm = 0) => {
    guardianGold.uniforms.uTime.value = time;
    const cat = Math.max(0, Math.min(1, cataclysm));
    for (const m of floatingMonoliths) {
      m.group.position.y = m.baseY + Math.sin(time * (0.85 + cat * 1.4) + m.phase) * (0.85 + cat * 1.15);
      m.group.rotation.y = time * (0.22 + cat * 0.65) + m.phase;
      m.ring.rotation.z = -time * (0.95 + cat * 2.2);
    }
    _atmoScale.set(1, 1, 1);
    for (let i = 0; i < skyLanterns.length; i++) {
      const l = skyLanterns[i];
      const riseCycle = ((time * (l.speed + cat * 0.65) + l.phase * 2.0) % 14.0);
      const a = l.baseAngle + Math.sin(time * (0.25 + cat * 0.8) + l.phase) * (0.04 + cat * 0.08);
      const lx = Math.cos(a) * l.dist;
      const ly = l.baseY + riseCycle * 0.72 + Math.sin(time * 1.4 + l.phase) * 0.25;
      const lz = Math.sin(a) * l.dist;
      _atmoEuler.set(0, time * 0.4 + l.phase, 0);
      _atmoQuat.setFromEuler(_atmoEuler);
      _atmoPos.set(lx, ly, lz);
      _atmoMat.compose(_atmoPos, _atmoQuat, _atmoScale);
      skyLanternBodyInst.setMatrixAt(i, _atmoMat);
      _atmoPos.y = ly + 0.28;
      _atmoMat.compose(_atmoPos, _atmoQuat, _atmoScale);
      skyLanternCapInst.setMatrixAt(i, _atmoMat);
    }
    skyLanternBodyInst.instanceMatrix.needsUpdate = true;
    skyLanternCapInst.instanceMatrix.needsUpdate = true;

    const levFactor = Math.max(0, (cat - 0.22) / 0.78);
    if (levFactor <= 0.01) {
      levDebrisInst.visible = false;
    } else {
      levDebrisInst.visible = true;
      for (let i = 0; i < levitatingDebris.length; i++) {
        const r = levitatingDebris[i];
        const orbAng = r.angle + time * (0.14 + levFactor * 0.35);
        const lift = levFactor * (2.4 + (r.phase % 4.5) * 1.65) + Math.sin(time * 2.4 + r.phase) * 0.55;
        _atmoPos.set(Math.cos(orbAng) * r.dist, 0.6 + lift, Math.sin(orbAng) * r.dist);
        _atmoEuler.set(time * r.spin, time * r.spin * 0.7 + r.phase, time * 0.4);
        _atmoQuat.setFromEuler(_atmoEuler);
        _atmoScale.set(r.sx, r.sy, r.sz);
        _atmoMat.compose(_atmoPos, _atmoQuat, _atmoScale);
        levDebrisInst.setMatrixAt(i, _atmoMat);
      }
      levDebrisInst.instanceMatrix.needsUpdate = true;
    }
  };
  tickAtmosphere(0, 0);

  const { group: shrineMonument, tick: tickShrineRealm } = createShrineMonument();
  scene.add(shrineMonument);

  const {
    group: voidMonument,
    diskMaterial: voidDiskMaterial,
    tick: tickVoidRealm,
  } = createVoidBlackHoleMonument();
  scene.add(voidMonument);

  return {
    groundMesh,
    rocks,
    shrineMonument,
    voidMonument,
    voidDiskMaterial,
    tickShrineRealm,
    tickVoidRealm,
    tickAtmosphere,
    skyDome,
    skyMaterial,
    toriiGates,
    lanternLights,
    destructibleProps,
    resetDestructibles,
  };
}
