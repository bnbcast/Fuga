import * as THREE from 'three';
import type { ChargeTier } from './types';
import {
  createAuroraBeamMaterial,
  createChiseledCrystalShaderMaterial,
  createForgedRelicShaderMaterial,
  createInkRibbonMaterial,
  createInvertedNegativeMaterial,
  createPremiumEnergyRingMaterial,
  createRunicMandalaMaterial,
  createStainedGlassPrismMaterial,
  createVolumetricSlashWaveMaterial,
} from './vfxShaders';

export interface InvertedTimedEffect {
  mesh: THREE.Object3D;
  age: number;
  duration: number;
  update: (t: number, dt: number) => void;
  disposeOnEnd?: boolean;
  critical?: boolean;
}

export interface InvertedVfxGeometries {
  sphereGeo: THREE.BufferGeometry;
  lowSphereGeo: THREE.BufferGeometry;
  planeGeo: THREE.BufferGeometry;
  coneGeo: THREE.BufferGeometry;
  boxGeo: THREE.BufferGeometry;
  ringGeo: THREE.BufferGeometry;
  thinRingGeo: THREE.BufferGeometry;
  arcRibbonGeo: THREE.BufferGeometry;
  helixRibbonGeoA: THREE.BufferGeometry;
  helixRibbonGeoB: THREE.BufferGeometry;
  taperedBeamGeo: THREE.BufferGeometry;
  voidShardGeo: THREE.BufferGeometry;
  fangSpireGeo: THREE.BufferGeometry;
  guillotineBladeGeo: THREE.BufferGeometry;
  hexGlassGeo: THREE.BufferGeometry;
  obsidianMonolithGeo: THREE.BufferGeometry;
  lotusPetalGeo: THREE.BufferGeometry;
  sunBladeTipGeo: THREE.BufferGeometry;
  stamenGeo: THREE.BufferGeometry;
  katanaBladeGeo: THREE.BufferGeometry;
}

export interface InvertedVfxHost {
  scene: THREE.Scene;
  effects: InvertedTimedEffect[];
  geos: InvertedVfxGeometries;
  hdrCol: (r: number, g: number, b: number) => THREE.Color;
  pulseLight: (pos: THREE.Vector3, hex: number, intensity: number) => void;
  triggerGpuBurst: (
    pos: THREE.Vector3,
    intensity: number,
    style: 'pyro' | 'void' | 'red',
    speedScale: number,
    inward: boolean,
    spread: number,
  ) => void;
  registerGroundTrench: (
    start: THREE.Vector3,
    end: THREE.Vector3,
    speed: number,
    width: number,
    style: 'pyro' | 'void' | 'red',
  ) => void;
  spawnImplosionBeat: (
    center: THREE.Vector3,
    radius: number,
    style: 'pyro' | 'void' | 'red',
    onComplete: () => void,
    duration?: number,
  ) => void;
  spawnRealityTear: (
    center: THREE.Vector3,
    length: number,
    width: number,
    euler: THREE.Euler,
    duration: number,
    style: 'pyro' | 'void' | 'red',
  ) => void;
  spawnRunicMandala: (
    center: THREE.Vector3,
    radius: number,
    duration: number,
    coreColor: THREE.Color,
    outerColor: THREE.Color,
    euler?: THREE.Euler,
    spinSpeed?: number,
    riseSpeed?: number,
    includeAstrolabe?: boolean,
  ) => void;
  spawnGroundFracture: (
    pos: THREE.Vector3,
    radius: number,
    style: 'pyro' | 'void' | 'red',
    duration?: number,
  ) => void;
  spawnCraterSlabs: (
    center: THREE.Vector3,
    radius: number,
    count: number,
    style: 'pyro' | 'void' | 'red',
    scaleBoost?: number,
  ) => void;
  spawnShockwaveRing: (
    pos: THREE.Vector3,
    maxRadius: number,
    duration: number,
    coreColor: THREE.Color,
    rimColor: THREE.Color,
    tiltX?: number,
    tiltZ?: number,
  ) => void;
  spawnShockwaveDome: (
    pos: THREE.Vector3,
    maxRadius: number,
    duration: number,
    style: 'pyro' | 'void' | 'red',
  ) => void;
  spawnStarFlash: (
    pos: THREE.Vector3,
    scale: number,
    duration: number,
    style: 'pyro' | 'void' | 'red',
    forceRed?: boolean,
  ) => void;
  spawnYutaponDebris: (origin: THREE.Vector3, count: number, power: number) => void;
  spawnOfudaTalismanSwarm: (
    center: THREE.Vector3,
    count: number,
    radius: number,
    duration: number,
    style: 'pyro' | 'void' | 'red',
    riseSpeed?: number,
    forwardDir?: THREE.Vector3,
  ) => void;
  spawnLanternAscension: (
    center: THREE.Vector3,
    count: number,
    radius: number,
    duration: number,
    style: 'pyro' | 'void' | 'red',
  ) => void;
  spawnPetalDriftCloud: (
    center: THREE.Vector3,
    count: number,
    radius: number,
    duration: number,
    style: 'pyro' | 'void' | 'red',
  ) => void;
  spawnHexGlassBurst: (
    center: THREE.Vector3,
    count: number,
    style: 'pyro' | 'void' | 'red',
    speed: number,
    radius: number,
    dirHint?: THREE.Vector3,
    scaleBoost?: number,
  ) => void;
  spawnEquatorialShockDisc: (
    center: THREE.Vector3,
    maxRadius: number,
    duration: number,
    style: 'pyro' | 'void' | 'red',
  ) => void;
  spawnDarkSmokeCluster: (
    center: THREE.Vector3,
    count: number,
    spreadRadius: number,
    style: 'pyro' | 'void' | 'red',
    duration: number,
    scaleBoost?: number,
  ) => void;
}

/**
 * Reusable Sculpted Inverted Deity Face Builder:
 * - 'shrine_king': Inverted Bone-White & Pitch-Obsidian Four-Eyed King of Curses Visage
 *   (4 blazing arterial-crimson eyes, weeping bone-silver crown, 4 swept curved obsidian-bone horns)
 * - 'void_seraph': Inverted Pearl-White & Pitch-Obsidian Six-Winged Negative Seraph Archon
 *   (6 PITCH-BLACK negative diamond eyes, 7-spire obsidian-gold diadem, 6 fanned luminous crystal wings)
 * - 'void_archangel': Inverted Pearl-Gold & Cyan-Obsidian Cathedral Archangel Visage
 */
function spawnInvertedDeityVisage(
  host: InvertedVfxHost,
  center: THREE.Vector3,
  yaw: number,
  scale: number,
  duration: number,
  variant: 'shrine_king' | 'void_seraph' | 'void_archangel',
  upsideDown = false,
): void {
  const { geos, hdrCol } = host;
  const root = new THREE.Group();
  root.position.copy(center);
  root.rotation.set(upsideDown ? 0.14 : 0.16, yaw, upsideDown ? Math.PI : 0);
  host.scene.add(root);

  const isShrine = variant === 'shrine_king';
  const isArchangel = variant === 'void_archangel';

  // Photographic-Negative sculptural materials!
  const faceMat = createInvertedNegativeMaterial(
    isShrine
      ? new THREE.Color(0.03, 0.015, 0.025) // Pitch-obsidian mask core
      : new THREE.Color(0.92, 0.90, 0.96), // Incandescent pearl-white negative core
    isShrine
      ? hdrCol(3.4, 3.2, 3.6) // Bone-white photographic negative rim
      : isArchangel
        ? hdrCol(1.8, 3.6, 3.8) // Inverted platinum-cyan prism rim
        : hdrCol(3.6, 2.7, 0.85), // Liquid solar-gold prism rim
    isShrine
      ? hdrCol(3.2, 0.18, 0.34) // Arterial crimson horror veins
      : isArchangel
        ? hdrCol(3.4, 2.4, 0.65)
        : hdrCol(1.4, 2.8, 3.8),
    isShrine ? 0 : 1,
  );

  const trimMat = createInvertedNegativeMaterial(
    isShrine
      ? new THREE.Color(0.84, 0.82, 0.86) // Negative bone-ivory horns & fangs
      : new THREE.Color(0.025, 0.02, 0.05), // Pitch-obsidian ink-gold diadem
    isShrine
      ? hdrCol(1.2, 3.2, 3.4) // Spectral cyan-teal negative edge flash
      : hdrCol(3.6, 2.8, 0.95), // Liquid gold negative edge
    isShrine
      ? hdrCol(3.0, 0.14, 0.28)
      : hdrCol(2.2, 3.6, 3.8),
    isShrine ? 1 : 0,
  );

  const wingMat = createChiseledCrystalShaderMaterial(
    isShrine
      ? new THREE.Color(0.18, 0.01, 0.04)
      : isArchangel
        ? new THREE.Color(0.04, 0.32, 0.42)
        : new THREE.Color(0.38, 0.24, 0.04),
    isShrine
      ? hdrCol(2.6, 0.24, 0.42)
      : isArchangel
        ? hdrCol(1.4, 3.4, 3.8)
        : hdrCol(3.6, 2.6, 0.85),
    isShrine
      ? hdrCol(3.4, 3.2, 3.6)
      : hdrCol(3.8, 3.6, 3.2),
  );

  const haloMat = createPremiumEnergyRingMaterial(
    isShrine
      ? hdrCol(3.5, 3.3, 3.7)
      : isArchangel
        ? hdrCol(1.6, 3.6, 3.8)
        : hdrCol(3.6, 2.8, 0.95),
    isShrine
      ? hdrCol(3.2, 0.18, 0.36)
      : hdrCol(0.08, 0.06, 0.14),
    isShrine ? -2.2 : 2.4,
  );

  // Inverted Eye Material: Arterial Crimson for Shrine King, Pitch-Black Void-Negative for Void Seraph!
  const eyeMat = new THREE.MeshBasicMaterial({
    color: isShrine
      ? hdrCol(3.8, 0.16, 0.28)
      : new THREE.Color(0.015, 0.01, 0.03),
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    fog: false,
  });
  const eyeRimMat = new THREE.MeshBasicMaterial({
    color: isShrine
      ? hdrCol(3.4, 3.3, 3.6)
      : isArchangel
        ? hdrCol(1.4, 3.6, 3.8)
        : hdrCol(3.8, 2.9, 0.95),
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    fog: false,
  });

  // Core sculpted face geometry
  const faceCore = new THREE.Mesh(geos.lowSphereGeo, faceMat);
  faceCore.scale.set(1.26, 1.72, 0.74);
  const brow = new THREE.Mesh(geos.boxGeo, faceMat);
  brow.scale.set(1.94, 0.36, 0.58);
  brow.position.set(0, 0.52, 0.58);
  const browRim = new THREE.Mesh(geos.boxGeo, trimMat);
  browRim.scale.set(2.08, 0.11, 0.64);
  browRim.position.set(0, 0.72, 0.62);
  const nose = new THREE.Mesh(geos.coneGeo, faceMat);
  nose.scale.set(0.24, 0.92, 0.24);
  nose.rotation.x = 0.24;
  nose.position.set(0, 0.02, 0.88);
  const chin = new THREE.Mesh(geos.coneGeo, faceMat);
  chin.rotation.x = Math.PI;
  chin.scale.set(0.74, 1.02, 0.54);
  chin.position.set(0, -1.32, 0.34);
  root.add(faceCore, brow, browRim, nose, chin);

  // Sculpted Cheekbone Planes & Primary + Secondary Eyes!
  for (const s of [-1, 1]) {
    const cheek = new THREE.Mesh(geos.voidShardGeo, faceMat);
    cheek.scale.set(0.92, 0.76, 0.50);
    cheek.position.set(s * 0.86, -0.18, 0.50);
    cheek.rotation.set(0.16, s * 0.38, -s * 0.24);
    root.add(cheek);

    // Main Eyes (with glowing negative eyelid rim)
    const eyeBg = new THREE.Mesh(geos.voidShardGeo, eyeRimMat);
    eyeBg.scale.set(0.68, 0.28, 0.18);
    eyeBg.position.set(s * 0.58, 0.28, 0.82);
    eyeBg.rotation.set(0, s * 0.22, s * (isShrine ? 0.30 : 0.16));
    const eyeCore = new THREE.Mesh(geos.voidShardGeo, eyeMat);
    eyeCore.scale.set(0.50, 0.16, 0.22);
    eyeCore.position.set(s * 0.58, 0.28, 0.88);
    eyeCore.rotation.set(0, s * 0.22, s * (isShrine ? 0.30 : 0.16));
    root.add(eyeBg, eyeCore);

    // Lower Secondary Eyes (Sukuna 4-Eye King & Six-Eyed Seraph!)
    const lowEyeBg = new THREE.Mesh(geos.voidShardGeo, eyeRimMat);
    lowEyeBg.scale.set(0.48, 0.19, 0.16);
    lowEyeBg.position.set(s * 0.54, -0.22, 0.80);
    lowEyeBg.rotation.set(0, s * 0.22, -s * 0.18);
    const lowEye = new THREE.Mesh(geos.voidShardGeo, eyeMat);
    lowEye.scale.set(0.36, 0.11, 0.20);
    lowEye.position.set(s * 0.54, -0.22, 0.85);
    lowEye.rotation.set(0, s * 0.22, -s * 0.18);
    root.add(lowEyeBg, lowEye);
  }

  if (isShrine) {
    // FOUR-EYED KING OF CURSES: Glowing Crimson Maw + Bone Fangs + 4 Sweeping Negative Bone Horns!
    const maw = new THREE.Mesh(geos.boxGeo, eyeMat);
    maw.scale.set(1.36, 0.48, 0.26);
    maw.position.set(0, -0.78, 0.64);
    const foreheadMark = new THREE.Mesh(geos.voidShardGeo, eyeMat);
    foreheadMark.scale.set(0.28, 0.68, 0.20);
    foreheadMark.position.set(0, 1.08, 0.82);
    root.add(maw, foreheadMark);

    for (const fx of [-0.50, -0.20, 0.20, 0.50]) {
      const fang = new THREE.Mesh(geos.coneGeo, trimMat);
      fang.rotation.x = Math.PI;
      fang.scale.set(0.12, 0.48, 0.12);
      fang.position.set(fx, -0.62, 0.80);
      root.add(fang);
    }
    for (const s of [-1, 1]) {
      // Lower tusks
      const tusk = new THREE.Mesh(geos.coneGeo, trimMat);
      tusk.scale.set(0.15, 0.56, 0.15);
      tusk.position.set(s * 0.42, -0.92, 0.82);
      // Primary colossal curved bone horns
      const horn1 = new THREE.Mesh(geos.fangSpireGeo, trimMat);
      horn1.position.set(s * 0.96, 1.56, 0.30);
      horn1.rotation.set(0.18, 0, -s * 0.48);
      horn1.scale.set(0.50, 2.75, 0.50);
      // Secondary outer crown horns
      const horn2 = new THREE.Mesh(geos.fangSpireGeo, wingMat);
      horn2.position.set(s * 1.42, 0.92, 0.12);
      horn2.rotation.set(0.10, 0, -s * 0.88);
      horn2.scale.set(0.38, 2.15, 0.38);
      root.add(tusk, horn1, horn2);
    }
  } else {
    // SIX-EYED NEGATIVE SERAPH / ARCHANGEL: Upper Pair of Black-Negative Eyes + 7-Spire Obsidian-Gold Crown + 6 Fanned Crystal Wings!
    for (const s of [-1, 1]) {
      const topEyeBg = new THREE.Mesh(geos.voidShardGeo, eyeRimMat);
      topEyeBg.scale.set(0.46, 0.18, 0.16);
      topEyeBg.position.set(s * 0.64, 0.82, 0.74);
      topEyeBg.rotation.set(0, s * 0.22, s * 0.24);
      const topEye = new THREE.Mesh(geos.voidShardGeo, eyeMat);
      topEye.scale.set(0.34, 0.11, 0.20);
      topEye.position.set(s * 0.64, 0.82, 0.79);
      topEye.rotation.set(0, s * 0.22, s * 0.24);
      root.add(topEyeBg, topEye);
    }
    // 7-Spire Obsidian & Gold Negative Diadem
    for (let k = -3; k <= 3; k++) {
      const spireH = 2.05 - Math.abs(k) * 0.28;
      const spire = new THREE.Mesh(geos.sunBladeTipGeo, k % 2 === 0 ? trimMat : wingMat);
      spire.position.set(k * 0.38, 1.56 + spireH * 0.36, 0.34 - Math.abs(k) * 0.08);
      spire.rotation.z = -k * 0.15;
      spire.scale.set(0.28, spireH, 0.24);
      root.add(spire);
    }
    // 6 Sweeping Fanned Negative Crystal Seraph Wings (3 tiers per side!)
    const wingTiers = variant === 'void_seraph' ? 6 : 4;
    for (const s of [-1, 1]) {
      for (let f = 0; f < wingTiers; f++) {
        const tf = f / Math.max(1, wingTiers - 1);
        const fLen = 4.2 - tf * 1.15;
        const feather = new THREE.Mesh(geos.sunBladeTipGeo, f % 2 === 0 ? wingMat : trimMat);
        const ang = 0.78 - tf * 1.62;
        feather.position.set(
          s * (1.82 + Math.cos(ang) * fLen * 0.46),
          0.45 + Math.sin(ang) * fLen * 0.52 - tf * 0.28,
          -0.42 - tf * 0.16,
        );
        feather.rotation.z = -s * (Math.PI / 2 - ang);
        feather.scale.set(0.52 - tf * 0.05, fLen, 0.28);
        root.add(feather);
      }
    }
  }

  // Counter-Rotating 12-Spoked Negative Sacred Wheel behind the Deity Visage!
  const haloGroup = new THREE.Group();
  haloGroup.position.set(0, 0.25, -0.82);
  const haloOuter = new THREE.Mesh(geos.thinRingGeo, trimMat);
  haloOuter.scale.setScalar(3.55);
  const haloInner = new THREE.Mesh(geos.thinRingGeo, haloMat);
  haloInner.scale.setScalar(2.65);
  haloGroup.add(haloOuter, haloInner);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const spoke = new THREE.Mesh(geos.sunBladeTipGeo, i % 2 === 0 ? trimMat : wingMat);
    spoke.position.set(Math.cos(a) * 3.78, Math.sin(a) * 3.78, 0);
    spoke.rotation.z = a - Math.PI / 2;
    spoke.scale.set(0.24, 1.15, 0.18);
    haloGroup.add(spoke);
  }
  root.add(haloGroup);

  host.effects.push({
    mesh: root,
    age: 0,
    duration,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * duration;
      const rise = Math.min(1, t / 0.16);
      const easeRise = 1 - Math.pow(1 - rise, 3);
      const fade = t > 0.72 ? 1 - Math.pow((t - 0.72) / 0.28, 1.4) : 1.0;

      root.scale.setScalar(scale * (0.28 + easeRise * 0.72) * (0.86 + fade * 0.14));
      const slideSign = upsideDown ? -1 : 1;
      root.position.y = center.y - slideSign * (1 - easeRise) * 2.4 * scale + Math.sin(el * 1.4) * 0.26;
      haloGroup.rotation.z += dt * (isShrine ? -0.78 : 0.72);

      faceMat.uniforms.uTime.value = el;
      faceMat.uniforms.uOpacity.value = 0.98 * fade;
      trimMat.uniforms.uTime.value = el;
      trimMat.uniforms.uOpacity.value = 0.98 * fade;
      wingMat.uniforms.uTime.value = el;
      wingMat.uniforms.uOpacity.value = 0.95 * fade;
      haloMat.uniforms.uTime.value = el;
      haloMat.uniforms.uOpacity.value = 0.94 * fade;
      eyeMat.opacity = 0.98 * fade;
      eyeRimMat.opacity = 0.96 * fade;
    },
  });
}

/**
 * Reusable Upside-Down Hanging Negative Sky Torii Gate (flipped 180 degrees from the heavens!)
 */
function spawnInvertedSkyTorii(
  host: InvertedVfxHost,
  center: THREE.Vector3,
  scale: number,
  yaw: number,
  duration: number,
): void {
  const { geos, hdrCol } = host;
  const gate = new THREE.Group();
  gate.position.copy(center);
  // INVERTED UPSIDE-DOWN: hanging down from the sky!
  gate.rotation.set(0, yaw, Math.PI);
  host.scene.add(gate);

  const pillarMat = createInvertedNegativeMaterial(
    new THREE.Color(0.03, 0.01, 0.02),
    hdrCol(3.4, 3.2, 3.6), // Bone-white negative rim
    hdrCol(3.2, 0.16, 0.30), // Arterial crimson fissures
    0,
  );
  const beamMat = createInvertedNegativeMaterial(
    new THREE.Color(0.86, 0.84, 0.88), // Inverted bone-ivory crossbeams
    hdrCol(1.2, 3.2, 3.4), // Spectral cyan negative highlight
    hdrCol(3.0, 0.16, 0.32),
    1,
  );
  const portalMat = createRunicMandalaMaterial(
    hdrCol(3.4, 3.2, 3.6),
    hdrCol(3.2, 0.14, 0.28),
    -1.9,
  );

  // Twin vertical hanging columns + inverted curved Kasagi lintel + Nuki tie beam + suspended tablet
  for (const s of [-1, 1]) {
    const col = new THREE.Mesh(geos.boxGeo, pillarMat);
    col.position.set(s * 2.15, 0, 0);
    col.scale.set(0.42, 4.8, 0.42);
    const cap = new THREE.Mesh(geos.boxGeo, beamMat);
    cap.position.set(s * 2.15, 2.25, 0);
    cap.scale.set(0.62, 0.32, 0.62);
    gate.add(col, cap);
  }
  const topLint = new THREE.Mesh(geos.boxGeo, beamMat);
  topLint.position.set(0, 2.52, 0);
  topLint.scale.set(6.4, 0.42, 0.64);
  const subLint = new THREE.Mesh(geos.boxGeo, pillarMat);
  subLint.position.set(0, 1.55, 0);
  subLint.scale.set(5.2, 0.28, 0.42);
  const plaque = new THREE.Mesh(geos.boxGeo, beamMat);
  plaque.position.set(0, 2.02, 0.08);
  plaque.scale.set(0.62, 0.92, 0.18);
  const portal = new THREE.Mesh(geos.planeGeo, portalMat);
  portal.position.set(0, 0.25, 0);
  portal.scale.set(4.1, 4.1, 1);
  gate.add(topLint, subLint, plaque, portal);

  host.effects.push({
    mesh: gate,
    age: 0,
    duration,
    disposeOnEnd: true,
    update: (t) => {
      const el = t * duration;
      const open = Math.min(1, t / 0.16);
      const ease = 1 - Math.pow(1 - open, 3);
      const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;

      gate.scale.setScalar(scale * (0.25 + ease * 0.75));
      gate.position.y = center.y + (1 - ease) * 3.4 * scale;
      pillarMat.uniforms.uTime.value = el;
      pillarMat.uniforms.uOpacity.value = 0.96 * fade;
      beamMat.uniforms.uTime.value = el;
      beamMat.uniforms.uOpacity.value = 0.96 * fade;
      portalMat.uniforms.uTime.value = el;
      portalMat.uniforms.uOpacity.value = 0.88 * fade;
    },
  });
}

// =============================================================================
// PART A: MALEVOLENT SHRINE (PYROMANCER) — 4 INVERTED DOMAIN-AWAKENED SKILLS
// =============================================================================

/**
 * 1. PYRO LMB TAP (DOMAIN INVERTED): "ABYSSAL CLEAVE — NEGATIVE DISMANTLE CUBE & SNAPPING ONI JAW"
 * Completely transforms Cinder Cleave into a photographic-negative 3D Dismantle Wireframe Guillotine Cage
 * pierced by 10 pitch-black/bone-white slashing planes + an upside-down bone Oni jaw snapping shut from above!
 */
export function spawnInvertedAbyssalCleave(
  host: InvertedVfxHost,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  tier: ChargeTier = 1,
): void {
  const { geos, hdrCol } = host;
  const yaw = Math.atan2(dir.x, dir.z);
  const s = 1.42 + (tier - 1) * 0.35;
  const strikePt = new THREE.Vector3(origin.x + dir.x * 4.2, 2.05, origin.z + dir.z * 4.2);

  // 1. Twin Inverted Photographic-Negative Slash Ribbons (Pitch-Black Core / Blinding Bone-White Edge / Crimson Wake)
  const slashMatA = createVolumetricSlashWaveMaterial(
    hdrCol(3.8, 3.6, 4.0), // Dazzling bone-white negative edge
    hdrCol(3.2, 0.14, 0.30), // Arterial blood-crimson mid
    new THREE.Color(0.01, 0.005, 0.015), // Abyssal ink wake
  );
  const arcA = new THREE.Mesh(geos.arcRibbonGeo, slashMatA);
  arcA.position.set(origin.x + dir.x * 1.6, 1.65, origin.z + dir.z * 1.6);
  arcA.rotation.set(0.32, yaw - Math.PI / 2, 0.44);
  arcA.scale.setScalar(s * 1.12);
  host.scene.add(arcA);

  const slashMatB = createInkRibbonMaterial(
    hdrCol(1.2, 3.4, 3.6), // Spectral negative cyan-silver glint
    hdrCol(3.4, 3.2, 3.6), // Bone-white negative rim
    6.2,
    true,
  );
  const arcB = new THREE.Mesh(geos.arcRibbonGeo, slashMatB);
  arcB.position.set(origin.x + dir.x * 1.85, 1.95, origin.z + dir.z * 1.85);
  arcB.rotation.set(-0.42, yaw - Math.PI / 2 + 0.24, -0.52);
  arcB.scale.setScalar(s * 1.24);
  host.scene.add(arcB);

  // 2. EXCLUSIVE INVERTED HERO SCULPTURE: 3D Negative Dismantle Guillotine Cube + 10 Crossing Razor Planes + Snapping Inverted Oni Jaw!
  const cageRoot = new THREE.Group();
  cageRoot.position.copy(strikePt);
  cageRoot.rotation.y = yaw;
  host.scene.add(cageRoot);

  const wireMat = createInvertedNegativeMaterial(
    new THREE.Color(0.86, 0.84, 0.90),
    hdrCol(1.4, 3.4, 3.6),
    hdrCol(3.2, 0.16, 0.30),
    1,
  );
  const bladeMat = createInvertedNegativeMaterial(
    new THREE.Color(0.02, 0.008, 0.018),
    hdrCol(3.8, 3.6, 4.0),
    hdrCol(3.4, 0.14, 0.28),
    0,
  );
  const jawEyeMat = new THREE.MeshBasicMaterial({
    color: hdrCol(3.8, 0.14, 0.26),
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
  });

  // 12-edge 3D Negative Wireframe Guillotine Cube
  const cubeHalf = 1.85 * s;
  const barThick = 0.085 * s;
  const edgeLen = cubeHalf * 2;
  const addBar = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const b = new THREE.Mesh(geos.boxGeo, wireMat);
    b.position.set(x, y, z);
    b.scale.set(sx, sy, sz);
    cageRoot.add(b);
  };
  for (const a of [-cubeHalf, cubeHalf]) {
    for (const b of [-cubeHalf, cubeHalf]) {
      addBar(a, b, 0, barThick, barThick, edgeLen);
      addBar(a, 0, b, barThick, edgeLen, barThick);
      addBar(0, a, b, edgeLen, barThick, barThick);
    }
  }

  // 10 Razor Intersecting Negative Guillotine Blades slashing across the cube!
  const blades: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const blade = new THREE.Mesh(geos.guillotineBladeGeo, bladeMat);
    const phi = (i / 10) * Math.PI * 2;
    blade.position.set(
      Math.cos(phi) * 0.45 * s,
      ((i % 5) - 2) * 0.55 * s,
      Math.sin(phi) * 0.45 * s,
    );
    blade.rotation.set(
      (i % 2 === 0 ? 1 : -1) * (0.48 + (i % 3) * 0.35),
      phi,
      (i % 3 - 1) * 0.62,
    );
    blade.scale.set(2.8 * s, 1.35 * s, 1.35 * s);
    cageRoot.add(blade);
    blades.push(blade);
  }

  // Upside-Down Snapping Skeletal Oni Jaw crowning the Guillotine Cube!
  const upperJaw = new THREE.Group();
  upperJaw.position.set(0, 2.35 * s, 0);
  const lowerJaw = new THREE.Group();
  lowerJaw.position.set(0, -1.95 * s, 0);
  const skullBridge = new THREE.Mesh(geos.boxGeo, wireMat);
  skullBridge.scale.set(2.4 * s, 0.38 * s, 1.2 * s);
  upperJaw.add(skullBridge);
  for (const sgn of [-1, 1]) {
    const horn = new THREE.Mesh(geos.fangSpireGeo, bladeMat);
    horn.position.set(sgn * 1.15 * s, 0.45 * s, 0);
    horn.rotation.z = -sgn * 0.68;
    horn.scale.set(0.32 * s, 1.45 * s, 0.32 * s);
    const eye = new THREE.Mesh(geos.voidShardGeo, jawEyeMat);
    eye.position.set(sgn * 0.62 * s, 0.12 * s, 0.68 * s);
    eye.scale.set(0.45 * s, 0.16 * s, 0.16 * s);
    upperJaw.add(horn, eye);
  }
  const lowerBridge = new THREE.Mesh(geos.boxGeo, wireMat);
  lowerBridge.scale.set(2.1 * s, 0.32 * s, 1.05 * s);
  lowerJaw.add(lowerBridge);
  for (let f = -2; f <= 2; f++) {
    const uFang = new THREE.Mesh(geos.coneGeo, wireMat);
    uFang.rotation.x = Math.PI;
    uFang.position.set(f * 0.42 * s, -0.42 * s, 0.38 * s);
    uFang.scale.set(0.11 * s, 0.56 * s, 0.11 * s);
    upperJaw.add(uFang);

    const lFang = new THREE.Mesh(geos.coneGeo, bladeMat);
    lFang.position.set(f * 0.38 * s, 0.38 * s, 0.34 * s);
    lFang.scale.set(0.10 * s, 0.48 * s, 0.10 * s);
    lowerJaw.add(lFang);
  }
  cageRoot.add(upperJaw, lowerJaw);

  // Inverted Negative Floor Mandala + Crossing Crimson-Silver Tears + Petals & Ofuda
  host.spawnRunicMandala(
    new THREE.Vector3(strikePt.x, 0.12, strikePt.z),
    4.6 * s,
    1.15,
    hdrCol(3.6, 3.4, 3.8),
    hdrCol(3.2, 0.16, 0.32),
    undefined,
    -1.9,
    0,
    true,
  );
  host.spawnRealityTear(
    new THREE.Vector3(strikePt.x, 2.2, strikePt.z),
    8.2 * s,
    1.85,
    new THREE.Euler(0.18, yaw, 0.46),
    0.85,
    'red',
  );
  host.spawnRealityTear(
    new THREE.Vector3(strikePt.x, 2.4, strikePt.z),
    8.2 * s,
    1.85,
    new THREE.Euler(-0.18, yaw, -0.46),
    0.85,
    'red',
  );
  host.spawnOfudaTalismanSwarm(strikePt, 14 + tier * 2, 3.4 * s, 1.45, 'red', 2.6, dir);
  host.spawnPetalDriftCloud(strikePt, 18 + tier * 3, 4.8 * s, 1.55, 'red');
  host.spawnShockwaveRing(
    new THREE.Vector3(strikePt.x, 0.22, strikePt.z),
    4.8 * s,
    0.42,
    hdrCol(3.8, 3.6, 4.0),
    hdrCol(3.2, 0.16, 0.32),
  );
  host.pulseLight(strikePt, 0xeef6ff, 18 + tier * 3);
  host.triggerGpuBurst(strikePt, 0.68 + tier * 0.1, 'red', 1.45, false, 0.26);

  const cageDur = 0.96;
  host.effects.push({
    mesh: cageRoot,
    age: 0,
    duration: cageDur,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * cageDur;
      const snap = Math.min(1, t / 0.24);
      const easeSnap = 1 - Math.pow(1 - snap, 3);
      const fade = t > 0.66 ? 1 - (t - 0.66) / 0.34 : 1.0;

      cageRoot.rotation.y += dt * 1.45;
      cageRoot.rotation.x = Math.sin(el * 2.2) * 0.16;
      cageRoot.scale.setScalar(0.58 + easeSnap * 0.56);

      // Jaws snap dramatically shut!
      upperJaw.position.y = (2.35 - easeSnap * 1.38) * s;
      lowerJaw.position.y = (-1.95 + easeSnap * 1.18) * s;

      for (let i = 0; i < blades.length; i++) {
        blades[i].scale.x = (1.2 + easeSnap * 2.4) * s;
      }

      wireMat.uniforms.uTime.value = el;
      wireMat.uniforms.uOpacity.value = 0.96 * fade;
      bladeMat.uniforms.uTime.value = el;
      bladeMat.uniforms.uOpacity.value = 0.96 * fade;
      jawEyeMat.opacity = 0.98 * fade;
    },
  });

  host.effects.push({
    mesh: arcA,
    age: 0,
    duration: 0.44,
    disposeOnEnd: true,
    update: (t) => {
      slashMatA.uniforms.uTime.value = t * 0.44;
      arcA.rotation.y += 0.14;
      arcA.scale.setScalar(s * (1.05 + t * 0.68));
      slashMatA.uniforms.uHead.value = Math.min(1.0, t * 5.6);
      slashMatA.uniforms.uTail.value = Math.max(0.0, (t - 0.28) * 1.4);
      slashMatA.uniforms.uOpacity.value = 1 - Math.pow(t, 1.6);
    },
  });
  host.effects.push({
    mesh: arcB,
    age: 0,
    duration: 0.48,
    disposeOnEnd: true,
    update: (t) => {
      slashMatB.uniforms.uTime.value = t * 0.48;
      arcB.rotation.y -= 0.15;
      arcB.scale.setScalar(s * (1.15 + t * 0.72));
      slashMatB.uniforms.uHead.value = Math.min(1.0, t * 5.2);
      slashMatB.uniforms.uTail.value = Math.max(0.0, (t - 0.25) * 1.4);
      slashMatB.uniforms.uOpacity.value = 1 - Math.pow(t, 1.6);
    },
  });
}

/**
 * 2. PYRO LMB HOLD (DOMAIN INVERTED): "SKELETAL ABYSSAL HYDRA & 3 UPSIDE-DOWN TORII GATES"
 * Unleashes TWIN intertwining Negative Bone-White & Obsidian Skeletal Serpent Leviathans
 * spiraling in opposite double-helices through 3 UPSIDE-DOWN HANGING SKY TORII GATES,
 * dropping inverted ossuary sky-fang stalactites along the path!
 */
export function spawnInvertedBoneHydraCorridor(
  host: InvertedVfxHost,
  start: THREE.Vector3,
  end: THREE.Vector3,
  tier: ChargeTier,
): void {
  const { geos, hdrCol } = host;
  const dist = Math.max(6, start.distanceTo(end));
  const speed = 24 + tier * 4.2;
  const width = 2.4 + tier * 0.7;
  const yaw = Math.atan2(end.x - start.x, end.z - start.z);
  const forward = new THREE.Vector3().subVectors(end, start).normalize();
  const right = new THREE.Vector3(forward.z, 0, -forward.x);

  host.registerGroundTrench(start, end, speed, width, 'red');

  // 1. 3 UPSIDE-DOWN HANGING NEGATIVE SKY TORII GATES suspended along the Hydra corridor!
  for (let g = 0; g < 3; g++) {
    const gf = 0.22 + g * 0.30;
    const gatePt = new THREE.Vector3().lerpVectors(start, end, gf);
    gatePt.y = 6.2 + (g % 2) * 0.85;
    spawnInvertedSkyTorii(host, gatePt, 1.05 + tier * 0.14, yaw, 1.95 + g * 0.24);
  }

  // 2. TWIN INTERTWINING SKELETAL BONE-OBSIDIAN HYDRA SERPENTS!
  const hydraRoot = new THREE.Group();
  host.scene.add(hydraRoot);

  const boneMat = createInvertedNegativeMaterial(
    new THREE.Color(0.88, 0.85, 0.90), // Negative bone-ivory core
    hdrCol(1.4, 3.4, 3.6), // Spectral negative cyan rim
    hdrCol(3.2, 0.16, 0.30), // Arterial crimson spine veins
    1,
  );
  const obsidianMat = createInvertedNegativeMaterial(
    new THREE.Color(0.025, 0.01, 0.022), // Pitch-obsidian shadow ribs
    hdrCol(3.6, 3.4, 3.8), // Bone-white negative edge
    hdrCol(3.2, 0.16, 0.30),
    0,
  );
  const eyeMat = new THREE.MeshBasicMaterial({
    color: hdrCol(3.8, 0.14, 0.26),
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
  });

  const buildSerpent = (phaseSign: number) => {
    const head = new THREE.Group();
    const cranium = new THREE.Mesh(geos.coneGeo, phaseSign > 0 ? boneMat : obsidianMat);
    cranium.rotation.x = Math.PI / 2;
    cranium.scale.set(1.15, 2.35, 0.95);
    const lowerJaw = new THREE.Mesh(geos.boxGeo, phaseSign > 0 ? obsidianMat : boneMat);
    lowerJaw.position.set(0, -0.45, 0.65);
    lowerJaw.scale.set(0.85, 0.26, 1.45);
    head.add(cranium, lowerJaw);
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(geos.fangSpireGeo, boneMat);
      horn.position.set(s * 0.55, 0.52, -0.65);
      horn.rotation.set(-0.65, s * 0.35, -s * 0.38);
      horn.scale.set(0.32, 2.25, 0.32);
      const eye = new THREE.Mesh(geos.voidShardGeo, eyeMat);
      eye.position.set(s * 0.48, 0.22, 0.45);
      eye.scale.set(0.36, 0.16, 0.22);
      const whisker = new THREE.Mesh(geos.stamenGeo, boneMat);
      whisker.position.set(s * 0.88, -0.15, 0.25);
      whisker.rotation.set(0.65, 0, s * 1.15);
      whisker.scale.set(2.2, 2.4, 2.2);
      head.add(horn, eye, whisker);
    }
    hydraRoot.add(head);

    const segs: THREE.Group[] = [];
    const segCount = 13;
    for (let i = 0; i < segCount; i++) {
      const sf = 1 - i / (segCount + 1);
      const g = new THREE.Group();
      const vertebra = new THREE.Mesh(geos.lowSphereGeo, i % 2 === 0 ? boneMat : obsidianMat);
      vertebra.scale.set(0.66 * sf, 0.62 * sf, 0.88 * sf);
      const ribRing = new THREE.Mesh(geos.thinRingGeo, i % 2 === 0 ? obsidianMat : boneMat);
      ribRing.scale.setScalar(1.05 * sf);
      const dorsal = new THREE.Mesh(geos.fangSpireGeo, boneMat);
      dorsal.position.set(0, 0.48 * sf, 0);
      dorsal.rotation.x = -0.35;
      dorsal.scale.set(0.28 * sf, 1.35 * sf, 0.28 * sf);
      g.add(vertebra, ribRing, dorsal);
      hydraRoot.add(g);
      segs.push(g);
    }
    return { head, segs, phaseSign };
  };

  const serpA = buildSerpent(1);
  const serpB = buildSerpent(-1);
  const hydraDur = Math.max(1.45, dist / speed + 0.92);

  host.effects.push({
    mesh: hydraRoot,
    age: 0,
    duration: hydraDur,
    disposeOnEnd: true,
    update: (t) => {
      const el = t * hydraDur;
      const fade = t > 0.72 ? 1 - Math.pow((t - 0.72) / 0.28, 1.5) : 1.0;
      const headProg = Math.min(1.12, t * 1.38);

      for (const serp of [serpA, serpB]) {
        const sgn = serp.phaseSign;
        const posAt = (u: number, out: THREE.Vector3) => {
          const cu = Math.max(0, Math.min(1.1, u));
          out.copy(start).addScaledVector(forward, cu * dist);
          const helixAng = cu * Math.PI * 3.6 - el * 4.2 + (sgn > 0 ? 0 : Math.PI);
          const rad = 1.65 + Math.sin(cu * Math.PI) * 1.15;
          out.addScaledVector(right, Math.cos(helixAng) * rad);
          out.y = 2.65 + Math.sin(helixAng) * 1.35;
        };

        const hp = new THREE.Vector3();
        const ahead = new THREE.Vector3();
        posAt(headProg, hp);
        posAt(headProg + 0.06, ahead);
        serp.head.position.copy(hp);
        serp.head.lookAt(ahead);
        serp.head.scale.setScalar((0.95 + tier * 0.14) * Math.min(1, t * 5.0));

        for (let i = 0; i < serp.segs.length; i++) {
          const su = headProg - (i + 1) * 0.055;
          const sp = new THREE.Vector3();
          const sn = new THREE.Vector3();
          posAt(su, sp);
          posAt(su + 0.04, sn);
          serp.segs[i].visible = su >= -0.02;
          serp.segs[i].position.copy(sp);
          serp.segs[i].lookAt(sn);
        }
      }

      boneMat.uniforms.uTime.value = el;
      boneMat.uniforms.uOpacity.value = 0.96 * fade;
      obsidianMat.uniforms.uTime.value = el;
      obsidianMat.uniforms.uOpacity.value = 0.96 * fade;
      eyeMat.opacity = 0.98 * fade;
    },
  });

  // 3. Inverted Hanging Ossuary Sky-Fang Stalactites dropping along the corridor!
  const dropCount = tier === 3 ? 5 : 4;
  for (let i = 1; i <= dropCount; i++) {
    const f = i / dropCount;
    const p = new THREE.Vector3().lerpVectors(start, end, f);
    const delay = (dist * f) / speed;
    let fired = false;
    const dummy = new THREE.Object3D();
    host.effects.push({
      mesh: dummy,
      age: 0,
      duration: delay + 0.05,
      update: (t) => {
        if (!fired && t >= 0.92) {
          fired = true;
          const stalGroup = new THREE.Group();
          stalGroup.position.set(p.x, 7.6, p.z);
          const sMat = createInvertedNegativeMaterial(
            new THREE.Color(0.03, 0.01, 0.02),
            hdrCol(3.6, 3.4, 3.8),
            hdrCol(3.2, 0.16, 0.30),
            0,
          );
          for (let k = 0; k < 4; k++) {
            const ka = (k / 4) * Math.PI * 2 + i * 0.4;
            const fang = new THREE.Mesh(geos.fangSpireGeo, sMat);
            fang.position.set(Math.cos(ka) * 1.45, 0, Math.sin(ka) * 1.45);
            fang.rotation.set(Math.PI, -ka, 0.14); // Pointing DOWNWARD from the sky!
            fang.scale.set(1.25, 5.2 + (k % 2) * 1.4, 1.25);
            stalGroup.add(fang);
          }
          host.scene.add(stalGroup);
          host.effects.push({
            mesh: stalGroup,
            age: 0,
            duration: 1.55,
            disposeOnEnd: true,
            update: (st) => {
              const dropEase = 1 - Math.pow(1 - Math.min(1, st / 0.18), 3);
              const sf = st > 0.68 ? 1 - (st - 0.68) / 0.32 : 1.0;
              stalGroup.position.y = 9.4 - dropEase * 3.8;
              sMat.uniforms.uTime.value = st * 1.55;
              sMat.uniforms.uOpacity.value = 0.95 * sf;
            },
          });
          host.spawnRunicMandala(
            new THREE.Vector3(p.x, 0.12, p.z),
            3.6 + tier * 0.5,
            1.4,
            hdrCol(3.6, 3.4, 3.8),
            hdrCol(3.2, 0.16, 0.32),
            undefined,
            1.6,
            0,
            false,
          );
          host.spawnGroundFracture(p, 3.4 + tier * 0.6, 'red', 4.8);
          host.spawnStarFlash(new THREE.Vector3(p.x, 1.8, p.z), 3.4, 0.18, 'red', true);
          host.triggerGpuBurst(p, 0.55, 'red', 1.35, false, 0.22);
          host.pulseLight(p, 0xffeef4, 20);
        }
      },
    });
  }

  host.spawnOfudaTalismanSwarm(
    new THREE.Vector3(start.x + forward.x * 2.5, 2.2, start.z + forward.z * 2.5),
    18 + tier * 3,
    3.6,
    1.85,
    'red',
    2.8,
    forward,
  );
}

/**
 * 3. PYRO RMB (DOMAIN INVERTED): "INVERTED HANGING SHRINE PAGODA & 7 SKY-GUILLOTINE SCYTHES"
 * Drops an UPSIDE-DOWN Hanging Gothic Obsidian-Bone Shrine Pagoda from a negative sky rift,
 * ringed by an 8-spoked Negative Bone Wheel, 7 sky-plunging curved Scythe-Blades, and a
 * towering Inverted Four-Eyed King of Curses Visage!
 */
export function spawnInvertedHangingShrine(
  host: InvertedVfxHost,
  origin: THREE.Vector3,
  target: THREE.Vector3,
  radius: number,
  tier: ChargeTier,
  onDetonate: () => void,
): void {
  const { geos, hdrCol } = host;
  const travelDur = 0.28;
  host.registerGroundTrench(origin, target, origin.distanceTo(target) / travelDur, 2.0 + tier * 0.5, 'red');

  // Projectile: Spinning Negative Bone-Chakram Guillotine Wheel!
  const chakram = new THREE.Group();
  const chakMat = createInvertedNegativeMaterial(
    new THREE.Color(0.02, 0.008, 0.02),
    hdrCol(3.8, 3.6, 4.0),
    hdrCol(3.2, 0.16, 0.30),
    0,
  );
  const chakRing = new THREE.Mesh(geos.thinRingGeo, chakMat);
  chakRing.scale.setScalar(1.35);
  chakram.add(chakRing);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tooth = new THREE.Mesh(geos.katanaBladeGeo, chakMat);
    tooth.position.set(Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15);
    tooth.rotation.set(0, -a + 0.65, 0);
    tooth.scale.set(1.4, 1.4, 1.5);
    chakram.add(tooth);
  }
  const startVec = new THREE.Vector3(origin.x, 1.9, origin.z);
  const endVec = new THREE.Vector3(target.x, 1.2, target.z);
  chakram.position.copy(startVec);
  host.scene.add(chakram);

  let detonated = false;
  host.effects.push({
    mesh: chakram,
    age: 0,
    duration: travelDur,
    disposeOnEnd: true,
    critical: true,
    update: (t, dt) => {
      chakMat.uniforms.uTime.value = t * travelDur;
      chakram.position.lerpVectors(startVec, endVec, t);
      chakram.rotation.y += dt * 18;
      if (t >= 0.95 && !detonated) {
        detonated = true;
        host.spawnImplosionBeat(
          target,
          radius * 0.96,
          'red',
          () => {
            onDetonate();
            detonateInvertedShrine(host, origin, target, radius, tier);
          },
          0.11,
        );
      }
    },
  });
}

function detonateInvertedShrine(
  host: InvertedVfxHost,
  origin: THREE.Vector3,
  target: THREE.Vector3,
  radius: number,
  tier: ChargeTier,
): void {
  const { geos, hdrCol } = host;
  const dur = 2.45 + tier * 0.2;
  const faceYaw = Math.atan2(origin.x - target.x, origin.z - target.z);
  const s = 1.12 + tier * 0.16;

  host.pulseLight(target, 0xfff0f5, 34 + tier * 6);

  // HERO SETPIECE 1: UPSIDE-DOWN HANGING GOTHIC BLOOD-OBSIDIAN SHRINE PAGODA!
  const pagoda = new THREE.Group();
  pagoda.position.set(target.x, 9.6 * s, target.z);
  // FLIPPED UPSIDE-DOWN! Spire points straight down at the floor!
  pagoda.rotation.set(0, faceYaw, Math.PI);
  host.scene.add(pagoda);

  const roofMat = createInvertedNegativeMaterial(
    new THREE.Color(0.025, 0.01, 0.022),
    hdrCol(3.8, 3.6, 4.0), // Dazzling bone-white negative eaves
    hdrCol(3.4, 0.14, 0.30), // Arterial crimson fissures
    0,
  );
  const boneMat = createInvertedNegativeMaterial(
    new THREE.Color(0.88, 0.86, 0.90), // Negative bone-ivory inner sanctum & Dharmachakra wheel
    hdrCol(1.2, 3.4, 3.6), // Spectral negative teal highlight
    hdrCol(3.2, 0.16, 0.30),
    1,
  );
  const heartMat = new THREE.MeshBasicMaterial({
    color: hdrCol(3.8, 0.14, 0.28),
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });

  // Sanctum core + glowing crimson hearth + 2-tier inverted pagoda roofs + downward dagger finial!
  const baseBody = new THREE.Mesh(geos.boxGeo, roofMat);
  baseBody.position.y = 1.6;
  baseBody.scale.set(3.4, 3.0, 3.4);
  const hearth = new THREE.Mesh(geos.lowSphereGeo, heartMat);
  hearth.position.y = 1.7;
  hearth.scale.set(1.25, 1.45, 1.25);
  const roof1 = new THREE.Mesh(geos.coneGeo, roofMat);
  roof1.position.y = 3.55;
  roof1.rotation.y = Math.PI / 4;
  roof1.scale.set(5.6, 1.85, 5.6);
  const roof1Rim = new THREE.Mesh(geos.boxGeo, boneMat);
  roof1Rim.position.y = 2.95;
  roof1Rim.scale.set(6.2, 0.22, 6.2);
  const roof2 = new THREE.Mesh(geos.coneGeo, roofMat);
  roof2.position.y = 5.35;
  roof2.rotation.y = Math.PI / 4;
  roof2.scale.set(4.1, 1.75, 4.1);
  const finial = new THREE.Mesh(geos.sunBladeTipGeo, boneMat);
  finial.position.y = 7.25;
  finial.scale.set(0.68, 2.85, 0.68);
  pagoda.add(baseBody, hearth, roof1, roof1Rim, roof2, finial);

  // 4 Upside-down hanging corner rib-horns on the pagoda eaves
  for (let c = 0; c < 4; c++) {
    const ca = (c / 4) * Math.PI * 2 + Math.PI / 4;
    const horn = new THREE.Mesh(geos.fangSpireGeo, boneMat);
    horn.position.set(Math.cos(ca) * 3.85, 3.05, Math.sin(ca) * 3.85);
    horn.rotation.set(0.28, -ca, -0.58);
    horn.scale.set(0.55, 2.35, 0.55);
    pagoda.add(horn);
  }

  // Spinning 8-Spoked Negative Bone-Dharmachakra Wheel crowning the skyward base of the hanging shrine!
  const wheel = new THREE.Group();
  wheel.position.y = 0.25;
  const wOuter = new THREE.Mesh(geos.thinRingGeo, boneMat);
  wOuter.rotation.x = Math.PI / 2;
  wOuter.scale.setScalar(4.8);
  wheel.add(wOuter);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(geos.boxGeo, boneMat);
    spoke.position.set(Math.cos(a) * 2.4, 0, Math.sin(a) * 2.4);
    spoke.rotation.y = -a;
    spoke.scale.set(4.8, 0.22, 0.22);
    wheel.add(spoke);
  }
  pagoda.add(wheel);

  host.effects.push({
    mesh: pagoda,
    age: 0,
    duration: dur,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * dur;
      const slam = Math.min(1, t / 0.18);
      const easeSlam = 1 - Math.pow(1 - slam, 3);
      const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;

      pagoda.scale.setScalar(s * (0.45 + easeSlam * 0.55));
      pagoda.position.y = (11.6 - easeSlam * 3.4) * s + Math.sin(el * 2.0) * 0.22;
      wheel.rotation.y += dt * 1.85;
      roofMat.uniforms.uTime.value = el;
      roofMat.uniforms.uOpacity.value = 0.98 * fade;
      boneMat.uniforms.uTime.value = el;
      boneMat.uniforms.uOpacity.value = 0.98 * fade;
      heartMat.opacity = 0.96 * fade;
    },
  });

  // HERO SETPIECE 2: 7 GIGANTIC INVERTED SKY-PLUNGING CRESCENT SCYTHE-GUILLOTINES!
  const scytheCount = tier === 1 ? 5 : 7;
  const cageR = Math.max(5.8, radius * 1.04);
  for (let i = 0; i < scytheCount; i++) {
    const a = (i / scytheCount) * Math.PI * 2 + 0.22;
    const sx = target.x + Math.cos(a) * cageR;
    const sz = target.z + Math.sin(a) * cageR;
    const scythe = new THREE.Group();
    scythe.position.set(sx, 14.0, sz);
    scythe.rotation.y = -a + Math.PI / 2;

    const scMat = createInvertedNegativeMaterial(
      new THREE.Color(0.02, 0.008, 0.018),
      hdrCol(3.8, 3.6, 4.0),
      hdrCol(3.4, 0.16, 0.30),
      0,
    );
    const pole = new THREE.Mesh(geos.boxGeo, scMat);
    pole.position.y = 4.2;
    pole.scale.set(0.22, 8.6, 0.22);
    const curvedBlade = new THREE.Mesh(geos.katanaBladeGeo, scMat);
    curvedBlade.position.set(0, 1.25, 0);
    curvedBlade.rotation.set(0.45, Math.PI / 2, 0.22);
    curvedBlade.scale.set(3.4, 3.2, 4.4);
    const guardBlade = new THREE.Mesh(geos.fangSpireGeo, scMat);
    guardBlade.position.set(0, 2.2, 0.65);
    guardBlade.rotation.set(Math.PI * 0.72, 0, 0);
    guardBlade.scale.set(0.55, 2.4, 0.55);
    scythe.add(pole, curvedBlade, guardBlade);
    host.scene.add(scythe);

    const delay = i * 0.055;
    host.effects.push({
      mesh: scythe,
      age: 0,
      duration: dur,
      disposeOnEnd: true,
      update: (t) => {
        const el = t * dur;
        const lt = Math.max(0, (el - delay) / Math.max(0.1, dur - delay));
        const drop = Math.min(1, lt / 0.14);
        const easeDrop = 1 - Math.pow(1 - drop, 3);
        const fade = lt > 0.72 ? 1 - (lt - 0.72) / 0.28 : 1.0;
        scythe.position.y = 14.5 * (1 - easeDrop) + 0.15;
        scythe.scale.setScalar(s * (0.9 + (i % 2) * 0.18));
        scMat.uniforms.uTime.value = el;
        scMat.uniforms.uOpacity.value = (el >= delay ? 0.96 : 0) * fade;
      },
    });
  }

  // HERO SETPIECE 3: INVERTED FOUR-EYED KING OF CURSES VISAGE + NEGATIVE FLOOR MANDALA + HOLLOW SKY RING!
  spawnInvertedDeityVisage(
    host,
    new THREE.Vector3(target.x, 5.8 * s, target.z - 2.4),
    faceYaw,
    1.62 * s,
    dur * 0.96,
    'shrine_king',
    false,
  );

  host.spawnRunicMandala(
    new THREE.Vector3(target.x, 0.12, target.z),
    cageR * 1.48,
    dur,
    hdrCol(3.8, 3.6, 4.0),
    hdrCol(3.2, 0.14, 0.28),
    undefined,
    -1.15,
    0,
    true,
  );
  // Hollow overhead negative halo ring (never occludes the upside-down hanging pagoda!)
  const skyHaloMat = createPremiumEnergyRingMaterial(
    hdrCol(3.8, 3.6, 4.0),
    hdrCol(3.4, 0.14, 0.30),
    1.85,
  );
  const skyHalo = new THREE.Mesh(geos.thinRingGeo, skyHaloMat);
  skyHalo.position.set(target.x, 9.8 * s, target.z);
  skyHalo.rotation.x = Math.PI / 2;
  skyHalo.scale.setScalar(cageR * 1.08);
  host.scene.add(skyHalo);
  host.effects.push({
    mesh: skyHalo,
    age: 0,
    duration: dur,
    disposeOnEnd: true,
    update: (t, dt) => {
      skyHaloMat.uniforms.uTime.value = t * dur;
      skyHalo.rotation.z += dt * 1.45;
      skyHaloMat.uniforms.uOpacity.value = 0.92 * (t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0);
    },
  });

  for (let w = 0; w < 3; w++) {
    host.spawnShockwaveRing(
      new THREE.Vector3(target.x, 0.35 + w * 1.4, target.z),
      radius * (2.6 - w * 0.35),
      0.88 + w * 0.24,
      hdrCol(3.8, 3.6, 4.0),
      w === 1 ? hdrCol(1.2, 3.2, 3.4) : hdrCol(3.2, 0.14, 0.28),
      (w - 1) * 0.16,
      (1 - w) * 0.14,
    );
  }

  host.spawnStarFlash(new THREE.Vector3(target.x, 2.4, target.z), radius * 1.55, 0.26, 'red', true);
  host.spawnGroundFracture(target, radius * 1.48, 'red', 6.4);
  host.spawnCraterSlabs(target, radius * 1.1, 10 + tier * 2, 'red', 1.55);
  host.spawnLanternAscension(target, 16 + tier * 2, radius * 1.35, 2.4, 'red');
  host.spawnPetalDriftCloud(target, 24 + tier * 3, radius * 1.45, 2.2, 'red');
  host.spawnYutaponDebris(target, 28 + tier * 8, 16 + tier * 3);
  host.triggerGpuBurst(target, 0.88 + tier * 0.1, 'red', 2.0, false, 0.4);
}

/**
 * 4A. PYRO Q FLIGHT (DOMAIN INVERTED): "KAMINO — ABYSSAL BONE-ECLIPSE ARROW & GUILLOTINE HALOS"
 */
export function spawnInvertedBlackSunFlight(
  host: InvertedVfxHost,
  origin: THREE.Vector3,
  target: THREE.Vector3,
  tier: ChargeTier,
  onImpact: () => void,
): void {
  const { geos, hdrCol } = host;
  const flightDur = 0.56;
  const dist = Math.max(6, origin.distanceTo(target));
  const yaw = Math.atan2(target.x - origin.x, target.z - origin.z);
  const startPos = new THREE.Vector3(origin.x, 2.8, origin.z);
  const endPos = new THREE.Vector3(target.x, 2.2, target.z);

  host.registerGroundTrench(origin, target, dist / flightDur, 4.8, 'red');

  // 4 Counter-Rotating Negative Guillotine-Blade Flight Halos!
  for (let i = 0; i < 4; i++) {
    const f = 0.18 + i * 0.22;
    const gp = new THREE.Vector3().lerpVectors(startPos, endPos, f);
    const ringMat = createPremiumEnergyRingMaterial(
      hdrCol(3.8, 3.6, 4.0),
      hdrCol(3.2, 0.16, 0.30),
      i % 2 === 0 ? 3.2 : -3.2,
    );
    const ring = new THREE.Mesh(geos.thinRingGeo, ringMat);
    ring.position.copy(gp);
    ring.rotation.y = yaw;
    ring.scale.setScalar(3.2 + i * 0.65);
    host.scene.add(ring);
    host.effects.push({
      mesh: ring,
      age: 0,
      duration: 1.05,
      disposeOnEnd: true,
      update: (t, dt) => {
        ringMat.uniforms.uTime.value = t * 1.05;
        ring.rotation.z += dt * (i % 2 === 0 ? 4.5 : -4.5);
        ring.scale.setScalar((3.2 + i * 0.65) * (0.76 + t * 0.78));
        ringMat.uniforms.uOpacity.value = 0.96 * (1 - Math.pow(t, 1.55));
      },
    });
  }

  // Inverted Twin-Winged Abyssal Bone-Eclipse Arrow!
  const arrowGroup = new THREE.Group();
  const negMat = createInvertedNegativeMaterial(
    new THREE.Color(0.02, 0.008, 0.018),
    hdrCol(3.8, 3.6, 4.0),
    hdrCol(3.4, 0.16, 0.30),
    0,
  );
  const boneMat = createInvertedNegativeMaterial(
    new THREE.Color(0.90, 0.88, 0.92),
    hdrCol(1.4, 3.4, 3.6),
    hdrCol(3.2, 0.16, 0.30),
    1,
  );
  const shaft = new THREE.Mesh(geos.taperedBeamGeo, boneMat);
  shaft.rotation.x = Math.PI / 2;
  shaft.scale.set(0.36, 7.2, 0.36);
  const head = new THREE.Mesh(geos.sunBladeTipGeo, negMat);
  head.rotation.x = Math.PI / 2;
  head.position.z = 3.8;
  head.scale.set(1.45, 2.85, 1.45);
  arrowGroup.add(shaft, head);

  for (const s of [-1, 1]) {
    for (let w = 0; w < 3; w++) {
      const wing = new THREE.Mesh(geos.katanaBladeGeo, w % 2 === 0 ? negMat : boneMat);
      wing.position.set(s * (0.65 + w * 0.55), 0.15 * w, 0.8 - w * 1.1);
      wing.rotation.set(0.18, s * (Math.PI * 0.72 + w * 0.12), s * 0.24);
      wing.scale.set(2.4, 2.2, 3.8 - w * 0.55);
      arrowGroup.add(wing);
    }
  }
  arrowGroup.position.copy(startPos);
  arrowGroup.lookAt(endPos);
  host.scene.add(arrowGroup);

  let impacted = false;
  host.effects.push({
    mesh: arrowGroup,
    age: 0,
    duration: flightDur,
    disposeOnEnd: true,
    critical: true,
    update: (t, dt) => {
      const el = t * flightDur;
      negMat.uniforms.uTime.value = el;
      boneMat.uniforms.uTime.value = el;
      arrowGroup.position.lerpVectors(startPos, endPos, t);
      arrowGroup.rotation.z += dt * 4.5;
      arrowGroup.scale.setScalar(1.0 + tier * 0.14);
      if (t >= 0.95 && !impacted) {
        impacted = true;
        onImpact();
      }
    },
  });
}

/**
 * 4B. PYRO Q DETONATION (DOMAIN INVERTED): "KAMINO — INVERTED BLACK-SUN LOTUS CHANDELIER & FOUR-EYED KING"
 * A 100% Inverted Apocalyptic Horror Masterpiece:
 * - Colossal 18m UPSIDE-DOWN Black-Obsidian & Bone-Silver Lotus Chandelier unfurling DOWNWARD from the sky!
 * - Blinding Bone-White Negative Black-Sun Eclipse ringed by 3 Orthogonal Guillotine-Blade Rings!
 * - Towering Sculpted Four-Eyed King of Curses Deity Visage + 3 Upside-Down Hanging Torii Arches +
 *   8 Descending Obsidian Sky-Fang Stalactites!
 */
export function spawnInvertedBlackSunDetonation(
  host: InvertedVfxHost,
  target: THREE.Vector3,
  radius: number,
): void {
  const { geos, hdrCol } = host;
  const scaleBoost = 1.44;
  const clampedR = Math.min(Math.max(radius, 8.2), 11.4);
  const dur = 3.1;

  host.pulseLight(target, 0xf8f4ff, 48);
  host.spawnStarFlash(new THREE.Vector3(target.x, 3.6, target.z), clampedR * 1.55, 0.34, 'red', true);

  // Layer 1: Colossal Ground Negative Mandala (clean floor anchor — ZERO mid-air blocking disc!)
  host.spawnRunicMandala(
    new THREE.Vector3(target.x, 0.12, target.z),
    13.6 * scaleBoost,
    dur * 1.06,
    hdrCol(3.8, 3.6, 4.0),
    hdrCol(3.4, 0.14, 0.28),
    undefined,
    -0.95,
    0,
    true,
  );

  // Layer 2: COLOSSAL 18m UPSIDE-DOWN INVERTED BLACK-SUN LOTUS CHANDELIER UNFURLING DOWNWARD FROM HEAVEN!
  const skyLotus = new THREE.Group();
  skyLotus.position.set(target.x, 12.8, target.z);
  // INVERTED UPSIDE-DOWN: Lotus opens downward toward the battlefield!
  skyLotus.rotation.x = Math.PI;
  host.scene.add(skyLotus);

  const outerPetalMat = createInvertedNegativeMaterial(
    new THREE.Color(0.02, 0.008, 0.018), // Pitch-obsidian petals
    hdrCol(3.8, 3.6, 4.0), // Blinding bone-white negative petal rim
    hdrCol(3.4, 0.14, 0.30), // Arterial crimson veins
    0,
  );
  const innerPetalMat = createInvertedNegativeMaterial(
    new THREE.Color(0.92, 0.90, 0.96), // Negative bone-silver inner petals
    hdrCol(1.2, 3.4, 3.6), // Spectral cyan negative highlight
    hdrCol(3.2, 0.16, 0.30),
    1,
  );

  const petalMeshes: { mesh: THREE.Mesh; baseRotX: number; tier: number }[] = [];
  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 12 : 8;
    const pScale = ring === 0 ? 10.6 : 7.4;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring * 0.26;
      const pivot = new THREE.Group();
      pivot.rotation.y = a;
      const petal = new THREE.Mesh(geos.lotusPetalGeo, ring === 0 ? outerPetalMat : innerPetalMat);
      petal.scale.set(pScale * 0.72, pScale, pScale * 0.85);
      pivot.add(petal);
      skyLotus.add(pivot);
      petalMeshes.push({ mesh: petal, baseRotX: ring === 0 ? 0.94 : 0.58, tier: ring });
    }
  }
  // Hanging Negative Crimson-Silver Stamens dangling down from the inverted lotus heart!
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const st = new THREE.Mesh(geos.stamenGeo, innerPetalMat);
    st.position.set(Math.cos(a) * 2.4, 3.2, Math.sin(a) * 2.4);
    st.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25);
    st.scale.set(3.0, 6.4, 3.0);
    skyLotus.add(st);
  }

  host.effects.push({
    mesh: skyLotus,
    age: 0,
    duration: dur * 1.06,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * dur * 1.06;
      const unfurl = Math.min(1, t / 0.24);
      const easeUnfurl = 1 - Math.pow(1 - unfurl, 3);
      const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;

      skyLotus.rotation.y -= dt * 0.34;
      for (const p of petalMeshes) {
        p.mesh.rotation.x = 0.14 + p.baseRotX * easeUnfurl;
      }
      outerPetalMat.uniforms.uTime.value = el;
      outerPetalMat.uniforms.uOpacity.value = 0.98 * fade;
      innerPetalMat.uniforms.uTime.value = el;
      innerPetalMat.uniforms.uOpacity.value = 0.96 * fade;
    },
  });

  // Layer 3: THE NEGATIVE BLACK-SUN ECLIPSE (Blazing Bone-White Core + Obsidian Eclipse Crown + 3 Guillotine-Blade Rings!)
  const sunRoot = new THREE.Group();
  sunRoot.position.set(target.x, 5.2, target.z);
  host.scene.add(sunRoot);

  const whiteCoreMat = createInvertedNegativeMaterial(
    new THREE.Color(0.96, 0.95, 0.99), // Blinding negative white sun core
    hdrCol(3.6, 0.14, 0.30), // Arterial crimson eclipse ring
    hdrCol(1.2, 3.4, 3.6),
    1,
  );
  const eclipseCoronaMat = createPremiumEnergyRingMaterial(
    hdrCol(3.8, 3.6, 4.0),
    hdrCol(3.4, 0.14, 0.30),
    -3.2,
  );
  const coreSun = new THREE.Mesh(geos.sphereGeo, whiteCoreMat);
  coreSun.scale.setScalar(3.15);
  const coronaRingA = new THREE.Mesh(geos.thinRingGeo, eclipseCoronaMat);
  coronaRingA.rotation.x = Math.PI / 2.2;
  coronaRingA.scale.setScalar(4.85);
  const coronaRingB = new THREE.Mesh(geos.thinRingGeo, eclipseCoronaMat);
  coronaRingB.rotation.y = Math.PI / 2.6;
  coronaRingB.scale.setScalar(4.35);
  sunRoot.add(coreSun, coronaRingA, coronaRingB);

  const bladeRingMat = createInvertedNegativeMaterial(
    new THREE.Color(0.02, 0.008, 0.02),
    hdrCol(3.8, 3.6, 4.0),
    hdrCol(3.4, 0.16, 0.30),
    0,
  );
  const bladeRings: THREE.Group[] = [];
  const ringTilts: [number, number, number][] = [
    [0.24, 0, 0.18],
    [1.18, 0.42, -0.32],
    [-0.95, 0.85, 0.54],
  ];
  for (let r = 0; r < 3; r++) {
    const rg = new THREE.Group();
    rg.rotation.set(ringTilts[r][0], ringTilts[r][1], ringTilts[r][2]);
    const orbitR = 5.8 + r * 1.75;
    const track = new THREE.Mesh(geos.thinRingGeo, bladeRingMat);
    track.scale.setScalar(orbitR);
    rg.add(track);
    for (let b = 0; b < 4; b++) {
      const ba = (b / 4) * Math.PI * 2;
      const blade = new THREE.Mesh(geos.katanaBladeGeo, bladeRingMat);
      blade.position.set(Math.cos(ba) * orbitR, 0, Math.sin(ba) * orbitR);
      blade.rotation.set(0, -ba, 0.25);
      blade.scale.set(2.4, 2.2, 4.2);
      rg.add(blade);
    }
    sunRoot.add(rg);
    bladeRings.push(rg);
  }

  host.effects.push({
    mesh: sunRoot,
    age: 0,
    duration: dur,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * dur;
      const pop = Math.min(1, t / 0.16);
      const easePop = 1 - Math.pow(1 - pop, 3);
      const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;

      sunRoot.scale.setScalar(0.32 + easePop * 0.82);
      coronaRingA.rotation.z += dt * 2.8;
      coronaRingB.rotation.z -= dt * 3.1;
      bladeRings[0].rotation.y += dt * 2.2;
      bladeRings[1].rotation.y -= dt * 2.6;
      bladeRings[2].rotation.y += dt * 1.9;

      whiteCoreMat.uniforms.uTime.value = el;
      whiteCoreMat.uniforms.uOpacity.value = 0.98 * fade;
      eclipseCoronaMat.uniforms.uTime.value = el;
      eclipseCoronaMat.uniforms.uOpacity.value = 0.96 * fade;
      bladeRingMat.uniforms.uTime.value = el;
      bladeRingMat.uniforms.uOpacity.value = 0.96 * fade;
    },
  });

  // Layer 4: COLOSSAL FOUR-EYED KING OF CURSES NEGATIVE DEITY VISAGE!
  spawnInvertedDeityVisage(
    host,
    new THREE.Vector3(target.x, 8.6, target.z - 3.8),
    0,
    2.25,
    dur * 1.05,
    'shrine_king',
    false,
  );

  // Layer 5: 3 UPSIDE-DOWN HANGING NEGATIVE TORII CATHEDRAL ARCHES + 8 DESCENDING OBSIDIAN SKY-FANG STALACTITES!
  for (let i = 0; i < 3; i++) {
    const ta = (i / 3) * Math.PI * 2 + 0.52;
    const tr = 12.6;
    spawnInvertedSkyTorii(
      host,
      new THREE.Vector3(target.x + Math.cos(ta) * tr, 9.8, target.z + Math.sin(ta) * tr),
      1.72,
      -ta + Math.PI / 2,
      dur * 1.04,
    );
  }

  const stalCathedral = new THREE.Group();
  stalCathedral.position.set(target.x, 18.0, target.z);
  const stalMat = createInvertedNegativeMaterial(
    new THREE.Color(0.025, 0.008, 0.02),
    hdrCol(3.8, 3.6, 4.0),
    hdrCol(3.4, 0.14, 0.28),
    0,
  );
  const stalFangs: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const r = clampedR * 1.38;
    const f = new THREE.Mesh(geos.fangSpireGeo, stalMat);
    f.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    f.rotation.set(Math.PI - 0.18, -a, 0); // Hanging DOWNWARD from heaven!
    f.scale.set(2.45, 0.1, 2.45);
    stalCathedral.add(f);
    stalFangs.push(f);
  }
  host.scene.add(stalCathedral);
  host.effects.push({
    mesh: stalCathedral,
    age: 0,
    duration: dur,
    disposeOnEnd: true,
    update: (t) => {
      const el = t * dur;
      const drop = Math.min(1, t / 0.18);
      const easeDrop = 1 - Math.pow(1 - drop, 3);
      const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;
      for (let i = 0; i < stalFangs.length; i++) {
        stalFangs[i].scale.y = Math.max(0.1, (11.5 + (i % 2) * 2.8) * easeDrop);
      }
      stalMat.uniforms.uTime.value = el;
      stalMat.uniforms.uOpacity.value = 0.96 * fade;
    },
  });

  // Layer 6: Inverted Equatorial Shock Disc, Crossing Reality Tears, Debris & Lanterns!
  host.spawnEquatorialShockDisc(new THREE.Vector3(target.x, 5.8, target.z), 17.5, dur * 0.85, 'red');
  host.spawnRealityTear(new THREE.Vector3(target.x, 6.2, target.z), 17.5, 2.5, new THREE.Euler(0.14, 0.28, 0.45), 1.9, 'red');
  host.spawnRealityTear(new THREE.Vector3(target.x, 6.8, target.z), 17.5, 2.5, new THREE.Euler(-0.14, -0.32, -0.45), 1.9, 'red');
  host.spawnGroundFracture(target, clampedR * 1.75, 'red', 7.4);
  host.spawnCraterSlabs(target, clampedR * 1.24, 14, 'red', 2.25);
  host.spawnShockwaveDome(target, clampedR * 1.95, 1.05, 'red');
  host.spawnShockwaveRing(target, clampedR * 3.6, 1.25, hdrCol(3.8, 3.6, 4.0), hdrCol(3.4, 0.14, 0.28));
  host.spawnDarkSmokeCluster(target, 8, clampedR * 1.28, 'red', 2.6, 2.05);
  host.spawnLanternAscension(target, 28, 14.5, dur * 1.08, 'red');
  host.spawnPetalDriftCloud(target, 34, 15.0, dur * 1.06, 'red');
  host.spawnOfudaTalismanSwarm(new THREE.Vector3(target.x, 1.8, target.z), 36, 12.2, dur * 1.05, 'red', 4.6);
  host.spawnYutaponDebris(target, 115, 24);
  host.triggerGpuBurst(new THREE.Vector3(target.x, 2.0, target.z), 1.4, 'red', 3.8, false, 0.56);
}

// =============================================================================
// PART B: UNLIMITED VOID (VOID ARCHITECT) — 4 INVERTED DOMAIN-AWAKENED SKILLS
// =============================================================================

/**
 * 5. VOID LMB TAP (DOMAIN INVERTED): "PRISM ASTROLABE — INVERTED NEGATIVE EYE & 6 IMPLODING GOLD LANCES"
 * Replaces the blue clockface with Twin Perpendicular Pearl-White & Pitch-Black Sundial Rings,
 * a PITCH-BLACK NEGATIVE IRIS inside a blinding Golden-White All-Seeing Eye, and 6 Diamond
 * Prism Lances imploding INWARD in anti-gravity shatter!
 */
export function spawnInvertedPrismAstrolabe(
  host: InvertedVfxHost,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  tier: ChargeTier = 1,
): void {
  const { geos, hdrCol } = host;
  const yaw = Math.atan2(dir.x, dir.z);
  const s = 1.44 + (tier - 1) * 0.36;
  const center = new THREE.Vector3(origin.x + dir.x * 4.2, 2.25, origin.z + dir.z * 4.2);

  // 1. Twin Inverted Pearl-White / Liquid-Gold / Ink-Black Slash Waves
  const slashMat1 = createVolumetricSlashWaveMaterial(
    hdrCol(3.8, 3.5, 2.8), // Pearl-gold negative edge
    hdrCol(3.4, 2.4, 0.55), // Solar amber-gold mid
    new THREE.Color(0.015, 0.01, 0.03), // Deep ink wake
  );
  const arc1 = new THREE.Mesh(geos.arcRibbonGeo, slashMat1);
  arc1.position.set(origin.x + dir.x * 1.55, 1.6, origin.z + dir.z * 1.55);
  arc1.rotation.set(0.22, yaw - Math.PI / 2, 0.32);
  arc1.scale.setScalar(s * 1.12);
  host.scene.add(arc1);

  const slashMat2 = createInkRibbonMaterial(
    hdrCol(3.8, 3.6, 3.2),
    hdrCol(1.6, 3.4, 3.8),
    5.8,
    true,
  );
  const arc2 = new THREE.Mesh(geos.arcRibbonGeo, slashMat2);
  arc2.position.set(origin.x + dir.x * 1.85, 1.48, origin.z + dir.z * 1.85);
  arc2.rotation.set(-0.30, yaw - Math.PI / 2 - 0.18, -0.38);
  arc2.scale.setScalar(s * 1.24);
  host.scene.add(arc2);

  // 2. EXCLUSIVE INVERTED HERO SCULPTURE: Twin Perpendicular Sundial Rings + Negative Black-Iris Eye + 6 Imploding Prism Lances!
  const root = new THREE.Group();
  root.position.copy(center);
  root.rotation.y = yaw;
  host.scene.add(root);

  const pearlGoldMat = createInvertedNegativeMaterial(
    new THREE.Color(0.95, 0.92, 0.86),
    hdrCol(3.6, 2.7, 0.85),
    hdrCol(1.6, 3.4, 3.8),
    1,
  );
  const inkRingMat = createInvertedNegativeMaterial(
    new THREE.Color(0.02, 0.015, 0.045),
    hdrCol(3.8, 3.4, 2.4),
    hdrCol(3.6, 2.6, 0.75),
    0,
  );
  const blackIrisMat = new THREE.MeshBasicMaterial({
    color: 0x030208,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
  });

  // Perpendicular interlocking sundial rings
  const ringA = new THREE.Mesh(geos.thinRingGeo, pearlGoldMat);
  ringA.scale.setScalar(3.3 * s);
  const ringB = new THREE.Mesh(geos.thinRingGeo, inkRingMat);
  ringB.rotation.x = Math.PI / 2;
  ringB.scale.setScalar(2.85 * s);
  const ringC = new THREE.Mesh(geos.thinRingGeo, pearlGoldMat);
  ringC.rotation.y = Math.PI / 2;
  ringC.scale.setScalar(2.35 * s);
  root.add(ringA, ringB, ringC);

  // Inverted All-Seeing Eye (Pearl-White Almond Sclera + Pitch-Black Negative Void Iris!)
  const sclera = new THREE.Mesh(geos.voidShardGeo, pearlGoldMat);
  sclera.scale.set(2.45 * s, 0.92 * s, 0.22 * s);
  const blackIris = new THREE.Mesh(geos.lowSphereGeo, blackIrisMat);
  blackIris.scale.set(0.68 * s, 0.68 * s, 0.28 * s);
  const slitRim = new THREE.Mesh(geos.thinRingGeo, pearlGoldMat);
  slitRim.scale.setScalar(0.76 * s);
  root.add(sclera, blackIris, slitRim);

  // 6 Radial White-Gold Prism Lances imploding INWARD toward the Negative Eye!
  const lances: { mesh: THREE.Mesh; angle: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    const lance = new THREE.Mesh(geos.sunBladeTipGeo, i % 2 === 0 ? pearlGoldMat : inkRingMat);
    lance.rotation.z = a + Math.PI / 2; // Pointing INWARD!
    lance.scale.set(0.46 * s, 2.45 * s, 0.34 * s);
    root.add(lance);
    lances.push({ mesh: lance, angle: a });
  }

  host.spawnRunicMandala(
    new THREE.Vector3(center.x, 0.12, center.z),
    4.6 * s,
    1.15,
    hdrCol(3.8, 3.4, 2.4),
    hdrCol(3.6, 2.4, 0.55),
    undefined,
    1.65,
    0,
    true,
  );
  host.spawnHexGlassBurst(center, 14 + tier * 2, 'pyro', 12, 1.55);
  host.spawnPetalDriftCloud(center, 18 + tier * 2, 4.6 * s, 1.55, 'pyro');
  host.pulseLight(center, 0xfff4d6, 20 + tier * 4);
  host.triggerGpuBurst(center, 0.62 + tier * 0.1, 'pyro', 0.42, true, 0.26);

  const dur = 1.18;
  host.effects.push({
    mesh: root,
    age: 0,
    duration: dur,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * dur;
      const implode = Math.min(1, t / 0.28);
      const easeImplode = 1 - Math.pow(1 - implode, 3);
      const fade = t > 0.68 ? 1 - (t - 0.68) / 0.32 : 1.0;

      ringA.rotation.z += dt * 2.4;
      ringB.rotation.y -= dt * 2.9;
      ringC.rotation.x += dt * 2.1;
      sclera.scale.y = (0.12 + easeImplode * 0.88) * s;

      for (const l of lances) {
        const distR = (4.8 - easeImplode * 3.15) * s;
        l.mesh.position.set(Math.cos(l.angle) * distR, Math.sin(l.angle) * distR, 0);
      }

      pearlGoldMat.uniforms.uTime.value = el;
      pearlGoldMat.uniforms.uOpacity.value = 0.98 * fade;
      inkRingMat.uniforms.uTime.value = el;
      inkRingMat.uniforms.uOpacity.value = 0.96 * fade;
      blackIrisMat.opacity = 0.98 * fade;
    },
  });

  host.effects.push({
    mesh: arc1,
    age: 0,
    duration: 0.42,
    disposeOnEnd: true,
    update: (t) => {
      slashMat1.uniforms.uTime.value = t * 0.42;
      arc1.rotation.y += 0.14;
      arc1.scale.setScalar(s * (1.02 + t * 0.66));
      slashMat1.uniforms.uHead.value = Math.min(1.0, t * 5.6);
      slashMat1.uniforms.uTail.value = Math.max(0.0, (t - 0.28) * 1.4);
      slashMat1.uniforms.uOpacity.value = 1 - Math.pow(t, 1.6);
    },
  });
  host.effects.push({
    mesh: arc2,
    age: 0,
    duration: 0.46,
    disposeOnEnd: true,
    update: (t) => {
      slashMat2.uniforms.uTime.value = t * 0.46;
      arc2.rotation.y -= 0.15;
      arc2.scale.setScalar(s * (1.12 + t * 0.70));
      slashMat2.uniforms.uHead.value = Math.min(1.0, t * 5.0);
      slashMat2.uniforms.uTail.value = Math.max(0.0, (t - 0.25) * 1.4);
      slashMat2.uniforms.uOpacity.value = 1 - Math.pow(t, 1.6);
    },
  });
}

/**
 * 6. VOID LMB HOLD (DOMAIN INVERTED): "ANTI-GRAVITY WHITE-HOLE ORRERY & UPSIDE-DOWN CRYSTAL CHANDELIER CATHEDRAL"
 * Glides a blinding Negative Pearl-White Core with 6 Pitch-Obsidian & Liquid-Gold Ringed Moons ->
 * materializes an UPSIDE-DOWN 11-SPIRE FLOATING GOLDEN-WHITE CRYSTAL CHANDELIER CATHEDRAL pointing
 * downward from the cosmos, orbited by 4 Inverted Pearl-Obsidian Archon Masks!
 */
export function spawnInvertedWhiteHoleOrrery(
  host: InvertedVfxHost,
  start: THREE.Vector3,
  end: THREE.Vector3,
  tier: ChargeTier,
  onArrive: () => void,
): void {
  const { geos, hdrCol } = host;
  const dur = 0.68;
  const dist = Math.max(5, start.distanceTo(end));
  host.registerGroundTrench(start, end, dist / dur, 2.4 + tier * 0.6, 'pyro');

  // Act 1: Gliding Negative White-Hole Celestial Orrery!
  const orrery = new THREE.Group();
  const whiteCoreMat = createInvertedNegativeMaterial(
    new THREE.Color(0.96, 0.94, 0.98),
    hdrCol(3.6, 2.7, 0.85),
    hdrCol(1.6, 3.4, 3.8),
    1,
  );
  const darkMoonMat = createInvertedNegativeMaterial(
    new THREE.Color(0.02, 0.015, 0.045),
    hdrCol(3.8, 3.2, 1.6),
    hdrCol(3.6, 2.6, 0.65),
    0,
  );
  const coreSphere = new THREE.Mesh(geos.sphereGeo, whiteCoreMat);
  coreSphere.scale.setScalar(1.35 + tier * 0.22);
  const eqRing = new THREE.Mesh(geos.thinRingGeo, darkMoonMat);
  eqRing.rotation.x = Math.PI / 2.2;
  eqRing.scale.setScalar(3.4 + tier * 0.35);
  orrery.add(coreSphere, eqRing);

  const moons: THREE.Group[] = [];
  for (let m = 0; m < 6; m++) {
    const mg = new THREE.Group();
    const orbitR = 2.4 + (m % 3) * 0.95;
    const ma = (m / 6) * Math.PI * 2;
    mg.position.set(Math.cos(ma) * orbitR, Math.sin(ma * 2) * 0.7, Math.sin(ma) * orbitR);
    const moon = new THREE.Mesh(geos.lowSphereGeo, m % 2 === 0 ? darkMoonMat : whiteCoreMat);
    moon.scale.setScalar(0.36 + (m % 2) * 0.16);
    const mRing = new THREE.Mesh(geos.thinRingGeo, m % 2 === 0 ? whiteCoreMat : darkMoonMat);
    mRing.rotation.x = Math.PI / 2.4;
    mRing.scale.setScalar(0.76);
    mg.add(moon, mRing);
    orrery.add(mg);
    moons.push(mg);
  }
  const startV = new THREE.Vector3(start.x, 3.2, start.z);
  const endV = new THREE.Vector3(end.x, 3.4, end.z);
  orrery.position.copy(startV);
  host.scene.add(orrery);

  let arrived = false;
  host.effects.push({
    mesh: orrery,
    age: 0,
    duration: dur,
    disposeOnEnd: true,
    critical: true,
    update: (t, dt) => {
      const el = t * dur;
      orrery.position.lerpVectors(startV, endV, t);
      orrery.rotation.y += dt * 4.2;
      eqRing.rotation.z -= dt * 3.8;
      whiteCoreMat.uniforms.uTime.value = el;
      darkMoonMat.uniforms.uTime.value = el;
      if (t >= 0.95 && !arrived) {
        arrived = true;
        host.spawnImplosionBeat(
          end,
          5.2 + tier * 1.2,
          'pyro',
          () => {
            onArrive();
            spawnUpsideDownCrystalChandelier(host, end, tier);
          },
          0.105,
        );
      }
    },
  });
}

function spawnUpsideDownCrystalChandelier(
  host: InvertedVfxHost,
  end: THREE.Vector3,
  tier: ChargeTier,
): void {
  const { geos, hdrCol } = host;
  const dur = 2.45;

  // UPSIDE-DOWN 11-SPIRE FLOATING GOLDEN-WHITE CRYSTAL CHANDELIER CATHEDRAL (pointing DOWNWARD from y=11.4m!)
  const chandelier = new THREE.Group();
  chandelier.position.set(end.x, 11.4 + tier * 0.7, end.z);
  chandelier.rotation.x = Math.PI; // INVERTED UPSIDE-DOWN!
  host.scene.add(chandelier);

  const pearlMat = createInvertedNegativeMaterial(
    new THREE.Color(0.95, 0.93, 0.98),
    hdrCol(3.6, 2.7, 0.85),
    hdrCol(1.6, 3.4, 3.8),
    1,
  );
  const obsidianGoldMat = createInvertedNegativeMaterial(
    new THREE.Color(0.025, 0.02, 0.05),
    hdrCol(3.8, 3.0, 1.0),
    hdrCol(3.6, 2.6, 0.75),
    0,
  );
  const haloRingMat = createPremiumEnergyRingMaterial(
    hdrCol(3.8, 3.4, 2.2),
    hdrCol(3.6, 2.5, 0.65),
    -2.2,
  );

  const spires: { mesh: THREE.Mesh; targetH: number }[] = [];
  for (let i = 0; i < 11; i++) {
    const isCenter = i === 0;
    const a = ((i - 1) / 10) * Math.PI * 2;
    const r = isCenter ? 0 : 2.9 + (i % 2) * 1.65;
    const h = isCenter ? 10.6 + tier * 1.5 : 5.4 + (i % 3) * 1.75 + tier * 0.65;
    const w = isCenter ? 1.24 : 0.68 + (i % 2) * 0.24;
    const sp = new THREE.Mesh(geos.sunBladeTipGeo, i % 3 === 0 ? obsidianGoldMat : pearlMat);
    sp.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    if (!isCenter) {
      sp.rotation.set(Math.sin(a) * 0.20, -a, -Math.cos(a) * 0.20);
    }
    sp.scale.set(w * 2.2, 0.1, w * 2.2);
    chandelier.add(sp);
    spires.push({ mesh: sp, targetH: h });
  }

  // Twin Glowing Inverted Chandelier Crown Rings + 4 Orbiting Negative Archon Masks!
  const crown = new THREE.Group();
  crown.position.y = 1.6;
  const rOut = new THREE.Mesh(geos.thinRingGeo, obsidianGoldMat);
  rOut.rotation.x = Math.PI / 2;
  rOut.scale.setScalar(5.4 + tier * 0.45);
  const rIn = new THREE.Mesh(geos.thinRingGeo, haloRingMat);
  rIn.rotation.x = Math.PI / 2;
  rIn.scale.setScalar(3.85 + tier * 0.35);
  crown.add(rOut, rIn);

  const maskR = 5.6 + tier * 0.45;
  for (let m = 0; m < 4; m++) {
    const ma = (m / 4) * Math.PI * 2;
    const mg = new THREE.Group();
    mg.position.set(Math.cos(ma) * maskR, 4.2, Math.sin(ma) * maskR);
    mg.rotation.set(Math.PI, -ma + Math.PI / 2, 0); // Upright faces orbiting the upside-down cathedral!
    const mFace = new THREE.Mesh(geos.voidShardGeo, pearlMat);
    mFace.scale.set(0.76, 1.12, 0.42);
    const mHalo = new THREE.Mesh(geos.thinRingGeo, obsidianGoldMat);
    mHalo.position.z = -0.25;
    mHalo.scale.setScalar(1.18);
    mg.add(mFace, mHalo);
    for (const ms of [-1, 1]) {
      const mWing = new THREE.Mesh(geos.sunBladeTipGeo, obsidianGoldMat);
      mWing.position.set(ms * 0.88, 0.12, -0.18);
      mWing.rotation.z = -ms * 1.15;
      mWing.scale.set(0.22, 1.25, 0.18);
      mg.add(mWing);
    }
    crown.add(mg);
  }
  chandelier.add(crown);

  host.effects.push({
    mesh: chandelier,
    age: 0,
    duration: dur,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * dur;
      const emerge = Math.min(1, t / 0.18);
      const ease = 1 - Math.pow(1 - emerge, 3);
      const fade = t > 0.70 ? 1 - (t - 0.70) / 0.30 : 1.0;

      for (const s of spires) {
        const curH = s.targetH * ease * (0.45 + fade * 0.55);
        s.mesh.scale.y = Math.max(0.08, curH);
        s.mesh.position.y = curH * 0.45;
      }
      chandelier.rotation.y += dt * 0.45;
      crown.rotation.y -= dt * 1.35;

      pearlMat.uniforms.uTime.value = el;
      pearlMat.uniforms.uOpacity.value = 0.98 * fade;
      obsidianGoldMat.uniforms.uTime.value = el;
      obsidianGoldMat.uniforms.uOpacity.value = 0.98 * fade;
      haloRingMat.uniforms.uTime.value = el;
      haloRingMat.uniforms.uOpacity.value = 0.94 * fade;
    },
  });

  // Floor Golden Mirror Mandala + Anti-Gravity Light Pillar + Shards!
  host.spawnRunicMandala(
    new THREE.Vector3(end.x, 0.12, end.z),
    6.4 + tier * 1.1,
    dur,
    hdrCol(3.8, 3.4, 2.2),
    hdrCol(3.6, 2.4, 0.55),
    undefined,
    -1.2,
    0,
    true,
  );
  host.spawnStarFlash(new THREE.Vector3(end.x, 3.2, end.z), 5.6 + tier * 1.2, 0.24, 'pyro');
  host.spawnGroundFracture(end, 5.4 + tier * 1.1, 'pyro', 5.8);
  host.spawnCraterSlabs(end, 4.2 + tier * 0.8, 10, 'pyro', 1.4);
  host.spawnHexGlassBurst(new THREE.Vector3(end.x, 2.6, end.z), 18 + tier * 2, 'pyro', 13, 2.2);
  host.spawnLanternAscension(end, 16 + tier * 2, 7.2, 2.45, 'pyro');
  host.spawnPetalDriftCloud(end, 22 + tier * 3, 6.8, 2.15, 'pyro');
  host.triggerGpuBurst(end, 0.85 + tier * 0.1, 'pyro', 1.95, false, 0.38);
  host.pulseLight(end, 0xfff2cf, 28 + tier * 5);
}

/**
 * 7. VOID RMB (DOMAIN INVERTED): "ZERO INVERSION — CYAN-GOLD NEGATIVE PRISM TUNNEL & 16-BLADE STARBURST WHEEL"
 * True chromatic inversion of Reversal Red -> Electric Platinum-Cyan & Molten Amber-Gold framed in Pitch-Black Ink!
 * Punches through 4 Diagonal Diamond Prism Arches -> erupts into a 16-Blade Negative Prism Rose Wheel
 * + Inverted Archangel Mask + Double Anti-Gravity Halo Crowns!
 */
export function spawnInvertedZeroPrismCorridor(
  host: InvertedVfxHost,
  origin: THREE.Vector3,
  target: THREE.Vector3,
  radius: number,
  tier: ChargeTier,
  onDetonate: () => void,
): void {
  const { geos, hdrCol } = host;
  const travelDur = 0.34;
  const startVec = new THREE.Vector3(origin.x, 2.1, origin.z);
  const endVec = new THREE.Vector3(target.x, 1.6, target.z);
  const dirVec = new THREE.Vector3().subVectors(endVec, startVec).normalize();
  const yaw = Math.atan2(target.x - origin.x, target.z - origin.z);

  host.registerGroundTrench(origin, target, origin.distanceTo(target) / travelDur, 2.5 + tier * 0.5, 'void');

  // 1. 4 INVERTED DIAGONAL DIAMOND MIRROR-PRISM ARCHES shattering in sequence!
  for (let i = 0; i < 4; i++) {
    const f = 0.18 + (i / 3) * 0.68;
    const gp = new THREE.Vector3().lerpVectors(startVec, endVec, f);
    gp.y = 2.6 + (i % 2) * 0.55;
    const archGroup = new THREE.Group();
    archGroup.position.copy(gp);
    archGroup.rotation.set(0, yaw, Math.PI / 4 + i * 0.22);

    const frameMat = createInvertedNegativeMaterial(
      new THREE.Color(0.92, 0.96, 0.98),
      hdrCol(1.2, 3.8, 3.8), // Electric Platinum-Cyan negative of crimson!
      hdrCol(3.6, 2.6, 0.65), // Liquid Amber-Gold
      1,
    );
    const glassMat = createStainedGlassPrismMaterial(
      hdrCol(1.0, 3.4, 3.8),
      hdrCol(3.6, 2.6, 0.72),
      hdrCol(0.12, 0.85, 1.35),
    );

    const sz = 2.35 + i * 0.32 + tier * 0.22;
    const pane = new THREE.Mesh(geos.planeGeo, glassMat);
    pane.scale.set(sz * 1.45, sz * 1.45, 1);
    const frameRing = new THREE.Mesh(geos.thinRingGeo, frameMat);
    frameRing.scale.setScalar(sz * 1.05);
    archGroup.add(pane, frameRing);
    host.scene.add(archGroup);

    const shatterT = Math.max(0.08, f * travelDur * 0.94);
    const totalD = shatterT + 1.15;
    let shattered = false;
    host.effects.push({
      mesh: archGroup,
      age: 0,
      duration: totalD,
      disposeOnEnd: true,
      update: (t, dt) => {
        const el = t * totalD;
        archGroup.rotation.z += dt * (i % 2 === 0 ? 1.4 : -1.4);
        frameMat.uniforms.uTime.value = el;
        glassMat.uniforms.uTime.value = el;
        if (el >= shatterT) {
          if (!shattered) {
            shattered = true;
            host.spawnHexGlassBurst(gp, 10, 'void', 13, 1.6, dirVec, 1.1);
          }
          const sf = (el - shatterT) / 1.15;
          const fade = Math.max(0, 1 - Math.pow(sf, 1.4));
          archGroup.scale.setScalar(1 + sf * 0.45);
          frameMat.uniforms.uOpacity.value = 0.96 * fade;
          glassMat.uniforms.uOpacity.value = 0.88 * fade;
        }
      },
    });
  }

  // 2. Inverted Pearl-White & Electric-Cyan Negative Singularity Projectile!
  const orb = new THREE.Group();
  const projMat = createInvertedNegativeMaterial(
    new THREE.Color(0.95, 0.98, 1.0),
    hdrCol(1.2, 3.8, 3.8),
    hdrCol(3.6, 2.6, 0.72),
    1,
  );
  const core = new THREE.Mesh(geos.sphereGeo, projMat);
  core.scale.setScalar(1.25);
  const hMat = createInkRibbonMaterial(hdrCol(1.2, 3.8, 3.8), hdrCol(3.6, 2.6, 0.72), 6.2, false);
  const helix = new THREE.Mesh(geos.helixRibbonGeoA, hMat);
  helix.rotation.x = Math.PI / 2;
  helix.position.z = -1.8;
  helix.scale.set(1.35 + tier * 0.22, 4.2, 1.35 + tier * 0.22);
  orb.add(core, helix);
  orb.position.copy(startVec);
  orb.lookAt(endVec);
  host.scene.add(orb);

  let detonated = false;
  host.effects.push({
    mesh: orb,
    age: 0,
    duration: travelDur,
    disposeOnEnd: true,
    critical: true,
    update: (t, dt) => {
      const el = t * travelDur;
      projMat.uniforms.uTime.value = el;
      hMat.uniforms.uTime.value = el;
      helix.rotation.y -= dt * 16;
      orb.position.lerpVectors(startVec, endVec, t);
      if (t >= 0.95 && !detonated) {
        detonated = true;
        host.spawnImplosionBeat(
          target,
          radius * 0.98,
          'void',
          () => {
            onDetonate();
            detonateInvertedZeroPrism(host, origin, target, radius, tier, dirVec, yaw);
          },
          0.10,
        );
      }
    },
  });
}

function detonateInvertedZeroPrism(
  host: InvertedVfxHost,
  origin: THREE.Vector3,
  target: THREE.Vector3,
  radius: number,
  tier: ChargeTier,
  dirVec: THREE.Vector3,
  yaw: number,
): void {
  const { geos, hdrCol } = host;
  const dur = 2.35 + tier * 0.2;
  const faceYaw = Math.atan2(origin.x - target.x, origin.z - target.z);
  const wheelR = Math.max(7.2, radius * 1.32 + tier * 0.85);

  host.pulseLight(target, 0xc8ffff, 36 + tier * 6);

  // HERO SETPIECE 1: COLOSSAL 16-BLADE INVERTED PLATINUM-CYAN & AMBER-GOLD STARBURST WHEEL!
  const wheel = new THREE.Group();
  wheel.position.set(target.x, 5.2, target.z);
  wheel.rotation.y = faceYaw;
  host.scene.add(wheel);

  const cyanPearlMat = createInvertedNegativeMaterial(
    new THREE.Color(0.92, 0.98, 1.0),
    hdrCol(1.2, 3.8, 3.8),
    hdrCol(3.6, 2.6, 0.65),
    1,
  );
  const inkGoldMat = createInvertedNegativeMaterial(
    new THREE.Color(0.02, 0.025, 0.055),
    hdrCol(3.8, 2.9, 0.85),
    hdrCol(1.2, 3.6, 3.8),
    0,
  );

  const outerRim = new THREE.Mesh(geos.thinRingGeo, inkGoldMat);
  outerRim.scale.setScalar(wheelR);
  const midRim = new THREE.Mesh(geos.thinRingGeo, cyanPearlMat);
  midRim.scale.setScalar(wheelR * 0.68);
  wheel.add(outerRim, midRim);

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const isMajor = i % 2 === 0;
    const blade = new THREE.Mesh(geos.sunBladeTipGeo, isMajor ? cyanPearlMat : inkGoldMat);
    const bLen = isMajor ? wheelR * 0.56 : wheelR * 0.38;
    blade.position.set(Math.cos(a) * wheelR * 0.64, Math.sin(a) * wheelR * 0.64, 0);
    blade.rotation.z = a - Math.PI / 2;
    blade.scale.set(isMajor ? 0.86 : 0.52, bLen, 0.34);
    wheel.add(blade);
  }

  // Double Horizontal Anti-Gravity Golden-Cyan Halo Crowns!
  const haloH1 = new THREE.Mesh(geos.thinRingGeo, cyanPearlMat);
  haloH1.rotation.x = Math.PI / 2;
  haloH1.position.y = 3.2;
  haloH1.scale.setScalar(wheelR * 0.92);
  const haloH2 = new THREE.Mesh(geos.thinRingGeo, inkGoldMat);
  haloH2.rotation.x = Math.PI / 2;
  haloH2.position.y = -2.4;
  haloH2.scale.setScalar(wheelR * 1.08);
  wheel.add(haloH1, haloH2);

  host.effects.push({
    mesh: wheel,
    age: 0,
    duration: dur,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * dur;
      const pop = Math.min(1, t / 0.16);
      const easePop = 1 - Math.pow(1 - pop, 3);
      const fade = t > 0.70 ? 1 - (t - 0.70) / 0.30 : 1.0;

      wheel.scale.setScalar(0.28 + easePop * 0.72);
      outerRim.rotation.z += dt * 1.25;
      midRim.rotation.z -= dt * 1.85;
      haloH1.rotation.z += dt * 2.1;
      haloH2.rotation.z -= dt * 1.7;

      cyanPearlMat.uniforms.uTime.value = el;
      cyanPearlMat.uniforms.uOpacity.value = 0.98 * fade;
      inkGoldMat.uniforms.uTime.value = el;
      inkGoldMat.uniforms.uOpacity.value = 0.98 * fade;
    },
  });

  // HERO SETPIECE 2: INVERTED NEGATIVE ARCHANGEL VISAGE emerging inside the Cyan-Gold Starburst Wheel!
  spawnInvertedDeityVisage(
    host,
    new THREE.Vector3(target.x, 5.4, target.z),
    faceYaw,
    1.68 + tier * 0.22,
    dur,
    'void_archangel',
    false,
  );

  host.spawnRunicMandala(
    new THREE.Vector3(target.x, 0.12, target.z),
    radius * 1.65,
    dur,
    hdrCol(1.2, 3.8, 3.8),
    hdrCol(3.6, 2.6, 0.65),
    undefined,
    -1.2,
    0,
    true,
  );
  host.spawnRealityTear(new THREE.Vector3(target.x, 4.4, target.z), 11.4 + tier * 1.5, 2.3, new THREE.Euler(0.14, yaw + 0.25, 0.48), 1.5, 'void');
  host.spawnRealityTear(new THREE.Vector3(target.x, 5.2, target.z), 10.6 + tier * 1.4, 2.1, new THREE.Euler(-0.16, yaw - 0.32, -0.48), 1.45, 'pyro');
  host.spawnStarFlash(new THREE.Vector3(target.x, 2.6, target.z), radius * 1.65, 0.24, 'void');
  host.spawnGroundFracture(target, radius * 1.45, 'void', 6.2);
  host.spawnHexGlassBurst(new THREE.Vector3(target.x, 2.4, target.z), 24 + tier * 3, 'void', 17 + tier * 3, 2.4, dirVec, 1.28);
  host.spawnCraterSlabs(target, radius * 1.12, 10 + tier * 2, 'void', 1.55);
  host.spawnShockwaveRing(target, radius * 2.9, 0.85, hdrCol(1.2, 3.8, 3.8), hdrCol(3.6, 2.6, 0.65));
  host.spawnLanternAscension(target, 18 + tier * 2, radius * 1.45, 2.45, 'void');
  host.spawnPetalDriftCloud(target, 24 + tier * 3, radius * 1.45, 2.2, 'pyro');
  host.spawnYutaponDebris(target, 26 + tier * 8, 16 + tier * 3);
  host.triggerGpuBurst(target, 0.88 + tier * 0.1, 'void', 2.0, false, 0.4);
}

/**
 * 8A. VOID Q BEAM (DOMAIN INVERTED): "HOLLOW WHITE — SOLAR-GOLD + PITCH-OBSIDIAN NEGATIVE FUSION BEAM"
 */
export function spawnInvertedHollowWhiteBeam(
  host: InvertedVfxHost,
  origin: THREE.Vector3,
  target: THREE.Vector3,
  tier: ChargeTier,
  onImpact: () => void,
): void {
  const { geos, hdrCol } = host;
  const travelDur = 0.54;
  const dist = Math.max(6, origin.distanceTo(target));
  const scaleBoost = 1.48;
  const startPos = new THREE.Vector3(origin.x, 2.8, origin.z);
  const endPos = new THREE.Vector3(target.x, 2.4, target.z);

  host.registerGroundTrench(origin, target, dist / travelDur, 4.8 * scaleBoost, 'pyro');

  // ACT 1: SOLAR-GOLD & PITCH-OBSIDIAN NEGATIVE ORB FUSION!
  const fusionGroup = new THREE.Group();
  fusionGroup.position.copy(startPos);
  fusionGroup.lookAt(endPos);

  const goldMat = createInvertedNegativeMaterial(
    new THREE.Color(0.98, 0.90, 0.68),
    hdrCol(3.8, 2.8, 0.65),
    hdrCol(3.8, 3.6, 3.2),
    1,
  );
  const voidMat = createInvertedNegativeMaterial(
    new THREE.Color(0.015, 0.01, 0.03),
    hdrCol(3.8, 3.8, 4.0),
    hdrCol(1.4, 3.6, 3.8),
    0,
  );
  const goldOrb = new THREE.Mesh(geos.sphereGeo, goldMat);
  goldOrb.scale.setScalar(1.6 * scaleBoost);
  const voidOrb = new THREE.Mesh(geos.sphereGeo, voidMat);
  voidOrb.scale.setScalar(1.6 * scaleBoost);
  fusionGroup.add(goldOrb, voidOrb);
  host.scene.add(fusionGroup);

  const fusionDur = 0.28;
  host.effects.push({
    mesh: fusionGroup,
    age: 0,
    duration: fusionDur,
    disposeOnEnd: true,
    update: (t) => {
      const el = t * fusionDur;
      goldMat.uniforms.uTime.value = el;
      voidMat.uniforms.uTime.value = el;
      const sep = (1 - Math.pow(t, 1.5)) * 4.2 * scaleBoost;
      const ang = t * Math.PI * 2.2;
      goldOrb.position.set(Math.cos(ang) * sep, Math.sin(ang) * sep * 0.5, 0);
      voidOrb.position.set(-Math.cos(ang) * sep, -Math.sin(ang) * sep * 0.5, 0);
      const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;
      goldMat.uniforms.uOpacity.value = fade;
      voidMat.uniforms.uOpacity.value = fade;
    },
  });

  // ACT 2: PHOTOGRAPHIC-NEGATIVE 6.0m WHITE-HOLE ORB + NEGATIVE INK ACCRETION RINGS + BEAM CORRIDOR!
  const orbGroup = new THREE.Group();
  const whiteHoleMat = createInvertedNegativeMaterial(
    new THREE.Color(0.98, 0.97, 1.0),
    hdrCol(3.8, 2.9, 0.85),
    hdrCol(1.4, 3.6, 3.8),
    1,
  );
  const coreMesh = new THREE.Mesh(geos.sphereGeo, whiteHoleMat);
  coreMesh.scale.setScalar(2.65 * scaleBoost);

  const inkRingMat = createInvertedNegativeMaterial(
    new THREE.Color(0.015, 0.01, 0.03),
    hdrCol(3.8, 3.6, 3.8),
    hdrCol(3.6, 2.6, 0.65),
    0,
  );
  const r1 = new THREE.Mesh(geos.thinRingGeo, inkRingMat);
  r1.scale.setScalar(3.65 * scaleBoost);
  const r2 = new THREE.Mesh(geos.thinRingGeo, whiteHoleMat);
  r2.rotation.x = Math.PI / 2.2;
  r2.scale.setScalar(4.35 * scaleBoost);
  const r3 = new THREE.Mesh(geos.thinRingGeo, inkRingMat);
  r3.rotation.y = Math.PI / 2.6;
  r3.scale.setScalar(4.95 * scaleBoost);
  orbGroup.add(coreMesh, r1, r2, r3);
  orbGroup.position.copy(startPos);
  orbGroup.lookAt(endPos);
  host.scene.add(orbGroup);

  // Inverted White-Gold & Ink-Black Negative Beam Corridor
  const beamGroup = new THREE.Group();
  const mid = new THREE.Vector3().lerpVectors(startPos, endPos, 0.5);
  beamGroup.position.copy(mid);
  beamGroup.lookAt(endPos);
  beamGroup.rotateX(Math.PI / 2);

  const beamMat = createAuroraBeamMaterial(
    hdrCol(3.8, 3.6, 3.2),
    hdrCol(3.6, 2.6, 0.72),
    new THREE.Color(0.03, 0.02, 0.08),
  );
  beamMat.uniforms.uOpacity.value = 0.68;
  const beamMesh = new THREE.Mesh(geos.taperedBeamGeo, beamMat);
  beamMesh.scale.set(1.55 * scaleBoost, dist, 1.55 * scaleBoost);

  const hMatA = createInkRibbonMaterial(hdrCol(3.8, 3.6, 3.2), hdrCol(3.6, 2.6, 0.65), 6.2, true);
  const hA = new THREE.Mesh(geos.helixRibbonGeoA, hMatA);
  hA.position.y = -dist * 0.5;
  hA.scale.set(3.4 * scaleBoost, dist, 3.4 * scaleBoost);

  const hMatB = createInkRibbonMaterial(hdrCol(1.2, 3.6, 3.8), hdrCol(3.8, 3.4, 2.2), 5.6, false);
  const hB = new THREE.Mesh(geos.helixRibbonGeoB, hMatB);
  hB.position.y = -dist * 0.5;
  hB.scale.set(4.1 * scaleBoost, dist, 4.1 * scaleBoost);

  beamGroup.add(beamMesh, hA, hB);
  host.scene.add(beamGroup);

  host.effects.push({
    mesh: beamGroup,
    age: 0,
    duration: 1.35,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * 1.35;
      beamMat.uniforms.uTime.value = el;
      hMatA.uniforms.uTime.value = el;
      hMatB.uniforms.uTime.value = el;
      hA.rotation.y += dt * 9.0;
      hB.rotation.y -= dt * 7.8;
      const w = 2.4 * scaleBoost * (1 - t * 0.45);
      beamMesh.scale.set(w, dist, w);
      const fade = 1 - Math.pow(t, 1.7);
      beamMat.uniforms.uOpacity.value = 0.68 * fade;
      hMatA.uniforms.uOpacity.value = fade;
      hMatB.uniforms.uOpacity.value = fade;
    },
  });

  let impacted = false;
  host.effects.push({
    mesh: orbGroup,
    age: 0,
    duration: travelDur,
    disposeOnEnd: true,
    critical: true,
    update: (t, dt) => {
      const el = t * travelDur;
      whiteHoleMat.uniforms.uTime.value = el;
      inkRingMat.uniforms.uTime.value = el;
      orbGroup.position.lerpVectors(startPos, endPos, t);
      orbGroup.scale.setScalar(1.0 + tier * 0.1);
      r1.rotation.x += dt * 11;
      r2.rotation.z -= dt * 13;
      r3.rotation.y += dt * 10;
      if (t >= 0.95 && !impacted) {
        impacted = true;
        onImpact();
      }
    },
  });
}

/**
 * 8B. VOID Q DETONATION (DOMAIN INVERTED): "HOLLOW WHITE — ABSOLUTE ZERO NEGATIVE SUPERNOVA & SIX-WINGED SERAPH"
 * - 7.4m Photographic-Negative Pearl-White Singularity wrapped in Pitch-Black Ink Accretion Discs!
 * - Triple Tetrahedral Inverted Celestial Armillary Chandelier!
 * - Monumental Six-Winged Negative Pearl-White & Pitch-Black Seraph Archon Visage (6 Black Eyes)!
 * - 8 Upside-Down Anti-Gravity Crystal Obelisks ascending into deep space!
 */
export function spawnInvertedHollowWhiteDetonation(
  host: InvertedVfxHost,
  target: THREE.Vector3,
  radius: number,
): void {
  const { geos, hdrCol } = host;
  const scaleBoost = 1.46;
  const clampedR = Math.min(Math.max(radius, 8.2), 11.4);
  const dur = 3.15;

  host.pulseLight(target, 0xfff8e6, 48);
  host.spawnStarFlash(new THREE.Vector3(target.x, 3.8, target.z), clampedR * 1.55, 0.34, 'pyro');

  // Layer 1: Colossal Floor Mirror Pearl-Gold & Cyan-Ink Runic Mandala (clean stage — ZERO mid-air blocking disc!)
  host.spawnRunicMandala(
    new THREE.Vector3(target.x, 0.12, target.z),
    13.8 * scaleBoost,
    dur * 1.06,
    hdrCol(3.8, 3.4, 2.2),
    hdrCol(1.2, 3.6, 3.8),
    undefined,
    0.92,
    0,
    true,
  );

  // Layer 2: PHOTOGRAPHIC-NEGATIVE 7.2m WHITE-HOLE SINGULARITY + TRIPLE TETRAHEDRAL ARMILLARY CHANDELIER!
  const whiteHoleGroup = new THREE.Group();
  whiteHoleGroup.position.set(target.x, 5.2, target.z);
  host.scene.add(whiteHoleGroup);

  const whiteMat = createInvertedNegativeMaterial(
    new THREE.Color(0.98, 0.97, 1.0), // Incandescent pearl-white event horizon
    hdrCol(3.8, 2.9, 0.78), // Liquid solar-gold rim
    hdrCol(1.2, 3.6, 3.8), // Electric cyan prism fissures
    1,
  );
  const inkAccretionMat = createInvertedNegativeMaterial(
    new THREE.Color(0.015, 0.01, 0.03), // Pitch-black ink negative rings!
    hdrCol(3.8, 3.6, 3.2),
    hdrCol(3.6, 2.6, 0.65),
    0,
  );
  const goldPrismMat = createForgedRelicShaderMaterial(
    new THREE.Color(0.84, 0.62, 0.16),
    hdrCol(3.8, 3.2, 1.2),
    hdrCol(1.2, 3.6, 3.8),
    2,
  );

  const whiteSphere = new THREE.Mesh(geos.sphereGeo, whiteMat);
  whiteSphere.scale.setScalar(3.4 * scaleBoost);
  whiteHoleGroup.add(whiteSphere);

  // Triple Tetrahedral Inverted Celestial Armillary Rings!
  const armillaryRings: THREE.Group[] = [];
  const tilts: [number, number, number][] = [
    [0.28, 0, 0.22],
    [1.22, 0.55, -0.38],
    [-1.02, 1.12, 0.48],
  ];
  for (let i = 0; i < 3; i++) {
    const rg = new THREE.Group();
    rg.rotation.set(tilts[i][0], tilts[i][1], tilts[i][2]);
    const rMain = (6.0 + i * 1.95) * scaleBoost;
    const outer = new THREE.Mesh(geos.thinRingGeo, i === 1 ? inkAccretionMat : goldPrismMat);
    outer.scale.setScalar(rMain);
    const inner = new THREE.Mesh(geos.thinRingGeo, i === 1 ? whiteMat : inkAccretionMat);
    inner.scale.setScalar(rMain * 0.86);
    rg.add(outer, inner);
    // 8 Astronomical Spires studded around each Armillary Ring!
    for (let k = 0; k < 8; k++) {
      const ka = (k / 8) * Math.PI * 2;
      const sp = new THREE.Mesh(geos.sunBladeTipGeo, k % 2 === 0 ? whiteMat : inkAccretionMat);
      sp.position.set(Math.cos(ka) * rMain, 0, Math.sin(ka) * rMain);
      sp.rotation.set(0, -ka, Math.PI / 2);
      sp.scale.set(0.45 * scaleBoost, 1.55 * scaleBoost, 0.35 * scaleBoost);
      rg.add(sp);
    }
    whiteHoleGroup.add(rg);
    armillaryRings.push(rg);
  }

  // Twin Binary Inverted Satellites (Pitch-Black Anti-Void + Radiant Solar-Gold)
  const satOrbit = new THREE.Group();
  const satDark = new THREE.Mesh(geos.lowSphereGeo, inkAccretionMat);
  satDark.scale.setScalar(1.45 * scaleBoost);
  satDark.position.set(6.4 * scaleBoost, 0.7 * scaleBoost, 0);
  const satGold = new THREE.Mesh(geos.lowSphereGeo, goldPrismMat);
  satGold.scale.setScalar(1.45 * scaleBoost);
  satGold.position.set(-6.4 * scaleBoost, -0.7 * scaleBoost, 0);
  satOrbit.add(satDark, satGold);
  whiteHoleGroup.add(satOrbit);

  host.effects.push({
    mesh: whiteHoleGroup,
    age: 0,
    duration: dur,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * dur;
      const pop = Math.min(1, t / 0.16);
      const easePop = 1 - Math.pow(1 - pop, 3);
      const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;

      whiteSphere.scale.setScalar(Math.max(0.15, 3.4 * scaleBoost * (0.35 + easePop * 0.75)));
      armillaryRings[0].rotation.y += dt * 1.45;
      armillaryRings[1].rotation.y -= dt * 1.85;
      armillaryRings[2].rotation.y += dt * 1.25;
      satOrbit.rotation.y -= dt * 2.4;
      satOrbit.rotation.z = Math.sin(el * 1.5) * 0.42;

      whiteMat.uniforms.uTime.value = el;
      whiteMat.uniforms.uOpacity.value = 0.98 * fade;
      inkAccretionMat.uniforms.uTime.value = el;
      inkAccretionMat.uniforms.uOpacity.value = 0.98 * fade;
      goldPrismMat.uniforms.uTime.value = el;
      goldPrismMat.uniforms.uOpacity.value = 0.98 * fade;
    },
  });

  // Layer 3: COLOSSAL SIX-WINGED NEGATIVE PEARL-WHITE & PITCH-BLACK SERAPH ARCHON VISAGE!
  spawnInvertedDeityVisage(
    host,
    new THREE.Vector3(target.x, 9.2, target.z - 3.6),
    0,
    2.25,
    dur * 1.06,
    'void_seraph',
    false,
  );

  // Layer 4: 8 UPSIDE-DOWN ANTI-GRAVITY CRYSTAL OBELISKS rising slowly into space!
  const obeliskRoot = new THREE.Group();
  obeliskRoot.position.set(target.x, 0, target.z);
  const obMat = createInvertedNegativeMaterial(
    new THREE.Color(0.94, 0.93, 0.98),
    hdrCol(3.8, 2.8, 0.75),
    hdrCol(1.2, 3.6, 3.8),
    1,
  );
  const obelisks: { mesh: THREE.Mesh; baseY: number }[] = [];
  const obR = clampedR * 1.32 * scaleBoost;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const ob = new THREE.Mesh(geos.obsidianMonolithGeo, obMat);
    const baseY = 5.4 + (i % 2) * 2.6;
    ob.position.set(Math.cos(a) * obR, baseY, Math.sin(a) * obR);
    // INVERTED UPSIDE-DOWN point-downward anti-gravity monoliths!
    ob.rotation.set(Math.PI + (i % 2 === 0 ? 0.22 : -0.22), -a, 0.18);
    ob.scale.set(1.75 * scaleBoost, 0.1, 1.75 * scaleBoost);
    obeliskRoot.add(ob);
    obelisks.push({ mesh: ob, baseY });
  }
  host.scene.add(obeliskRoot);
  host.effects.push({
    mesh: obeliskRoot,
    age: 0,
    duration: dur,
    disposeOnEnd: true,
    update: (t, dt) => {
      const el = t * dur;
      obeliskRoot.rotation.y -= dt * 0.62;
      const emerge = Math.min(1, t / 0.18);
      const ease = 1 - Math.pow(1 - emerge, 3);
      const fade = t > 0.70 ? 1 - (t - 0.70) / 0.30 : 1.0;
      for (let i = 0; i < obelisks.length; i++) {
        const item = obelisks[i];
        item.mesh.scale.y = Math.max(0.1, (9.4 + (i % 2) * 2.4) * scaleBoost * ease);
        // Anti-gravity upward levitation!
        item.mesh.position.y = item.baseY * scaleBoost + t * 4.8 + Math.sin(el * 2.0 + i) * 0.4;
      }
      obMat.uniforms.uTime.value = el;
      obMat.uniforms.uOpacity.value = 0.98 * fade;
    },
  });

  // Layer 5: Crossing Negative Prism Tears, Equatorial Shock Disc, Shards & Anti-Gravity Star-Lanterns!
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    const dr = 9.2 * scaleBoost;
    host.spawnRealityTear(
      new THREE.Vector3(target.x + Math.cos(a) * dr, 6.8 + (i % 2) * 3.8, target.z + Math.sin(a) * dr),
      12.4 * scaleBoost,
      2.5 * scaleBoost,
      new THREE.Euler(0.16, -a + Math.PI / 2, (i % 2 === 0 ? 1 : -1) * 0.62),
      dur * 0.88,
      i % 2 === 0 ? 'pyro' : 'void',
    );
  }
  host.spawnEquatorialShockDisc(new THREE.Vector3(target.x, 5.4 * scaleBoost, target.z), 16.5 * scaleBoost, dur * 0.86, 'pyro');
  host.spawnGroundFracture(target, clampedR * 1.65 * scaleBoost, 'pyro', 7.4);
  host.spawnCraterSlabs(target, clampedR * 1.18 * scaleBoost, 14, 'pyro', 2.15);
  host.spawnShockwaveDome(target, clampedR * 1.9 * scaleBoost, 1.02, 'pyro');
  host.spawnShockwaveRing(target, clampedR * 3.5 * scaleBoost, 1.25, hdrCol(3.8, 3.6, 3.2), hdrCol(1.2, 3.6, 3.8));
  host.spawnHexGlassBurst(new THREE.Vector3(target.x, 3.6, target.z), 24, 'pyro', 18 * scaleBoost, 3.2 * scaleBoost, undefined, 1.32);
  host.spawnLanternAscension(target, 30, 14.5 * scaleBoost, dur * 1.12, 'pyro');
  host.spawnPetalDriftCloud(target, 34, 14.8 * scaleBoost, dur * 1.08, 'void');
  host.spawnYutaponDebris(target, 115, 24);
  host.triggerGpuBurst(new THREE.Vector3(target.x, 1.8, target.z), 1.4, 'pyro', 3.8, false, 0.54);
}
