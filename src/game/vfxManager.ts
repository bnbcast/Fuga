import * as THREE from 'three';
import type { ChargeTier, SorcererClass, SpellId } from './types';
import {
  MAX_TRENCHES,
  type WorldShaderUniforms,
  createAnimeVfxMaterial,
  createAuroraBeamMaterial,
  createBlackHoleLensMaterial,
  createChiseledCrystalShaderMaterial,
  createForgedRelicShaderMaterial,
  createGroundFractureMaterial,
  createHorizonSlitMaterial,
  createInfernoPlasmaMaterial,
  createInkRibbonMaterial,
  createKintsugiPetalMaterial,
  createOfudaTalismanMaterial,
  createPremiumEnergyRingMaterial,
  createRealityTearMaterial,
  createRunicMandalaMaterial,
  createSorcererAuraMaterial,
  createStainedGlassPrismMaterial,
  createStarFlashMaterial,
  createVolumetricSlashWaveMaterial,
} from './vfxShaders';
import { GpuBallisticStorm } from './gpuParticles';
import {
  type InvertedVfxHost,
  spawnInvertedAbyssalCleave,
  spawnInvertedBlackSunDetonation,
  spawnInvertedBlackSunFlight,
  spawnInvertedBoneHydraCorridor,
  spawnInvertedHangingShrine,
  spawnInvertedHollowWhiteBeam,
  spawnInvertedHollowWhiteDetonation,
  spawnInvertedPrismAstrolabe,
  spawnInvertedWhiteHoleOrrery,
  spawnInvertedZeroPrismCorridor,
} from './domainInvertedVfx';

import {
  MAX_ACTIVE_LIGHTNING,
  MAX_ACTIVE_VFX_FAST,
  MAX_ACTIVE_VFX_HIGH,
  selectVfxEvictionIndex,
} from './rules';

interface TimedVfx {
  mesh: THREE.Object3D;
  age: number;
  duration: number;
  update: (t: number, dt: number) => void;
  disposeOnEnd?: boolean;
  critical?: boolean;
}

interface DebrisCube {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  scale: number;
  age: number;
  maxAge: number;
}

type VfxStyle = 'pyro' | 'void' | 'red';

interface JaggedLightningInstance {
  inkMesh: THREE.Mesh;
  inkMat: THREE.MeshBasicMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  center: THREE.Vector3;
  radius: number;
  height: number;
  boltCount: number;
  segmentsPerBolt: number;
  width: number;
  age: number;
  duration: number;
  stepAccum: number;
}

const DEBRIS_COUNT = 300;

/**
 * Builds a curved, twisted 3D anime slash / brush-stroke ribbon geometry.
 * UV.x = 0..1 along arc length, UV.y = 0..1 across ribbon width.
 */
function createArcRibbonGeo(
  radius: number,
  arcAngle: number,
  width: number,
  twist: number,
  segments: number,
): THREE.BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const angle = (f - 0.5) * arcAngle;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const rx = Math.cos(angle);
    const rz = Math.sin(angle);
    const localTwist = (f - 0.5) * twist;
    const halfW = width * 0.5 * (0.28 + Math.sin(f * Math.PI) * 0.72);

    const cosT = Math.cos(localTwist);
    const sinT = Math.sin(localTwist);

    const ox = rx * cosT * halfW;
    const oy = sinT * halfW;
    const oz = rz * cosT * halfW;

    const v0 = i * 2;
    const v1 = v0 + 1;

    positions[v0 * 3] = cx - ox;
    positions[v0 * 3 + 1] = -oy;
    positions[v0 * 3 + 2] = cz - oz;
    uvs[v0 * 2] = f;
    uvs[v0 * 2 + 1] = 0;

    positions[v1 * 3] = cx + ox;
    positions[v1 * 3 + 1] = oy;
    positions[v1 * 3 + 2] = cz + oz;
    uvs[v1 * 2] = f;
    uvs[v1 * 2 + 1] = 1;

    if (i < segments) {
      indices.push(v0, v1, v0 + 2, v1, v1 + 2, v0 + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a vertical corkscrew 3D helix ribbon geometry spanning y = 0..1 with unit radius.
 * Scale by (radius, height, radius) to wrap around beams, arrows, and furnace/void pillars!
 */
function createHelixRibbonGeo(
  turns: number,
  width: number,
  segments: number,
  phaseOffset = 0,
): THREE.BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const angle = phaseOffset + f * Math.PI * 2 * turns;
    const r = 0.72 + Math.sin(f * Math.PI) * 0.48;
    const cx = Math.cos(angle) * r;
    const cy = f;
    const cz = Math.sin(angle) * r;

    const halfW = width * 0.5 * (0.25 + Math.sin(f * Math.PI) * 0.75);
    // Tilt ribbon outward slightly so it reads sharply from isometric camera angles
    const rx = Math.cos(angle) * halfW * 0.45;
    const rz = Math.sin(angle) * halfW * 0.45;
    const ry = halfW * 0.85;

    const v0 = i * 2;
    const v1 = v0 + 1;

    positions[v0 * 3] = cx - rx;
    positions[v0 * 3 + 1] = cy - ry;
    positions[v0 * 3 + 2] = cz - rz;
    uvs[v0 * 2] = f;
    uvs[v0 * 2 + 1] = 0;

    positions[v1 * 3] = cx + rx;
    positions[v1 * 3 + 1] = cy + ry;
    positions[v1 * 3 + 2] = cz + rz;
    uvs[v1 * 2] = f;
    uvs[v1 * 2 + 1] = 1;

    if (i < segments) {
      indices.push(v0, v1, v0 + 2, v1, v1 + 2, v0 + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted thermobaric hourglass plume (y = 0..1) via LatheGeometry:
 * Wide boiling base skirt -> cinched high-velocity neck -> flaring mushroom anvil bell -> rounded cap.
 * Eliminates the flat open circular cylinder lip from isometric camera angles!
 */
function createHourglassPlumeGeo(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(1.52, 0.0),
    new THREE.Vector2(1.62, 0.07),
    new THREE.Vector2(1.18, 0.18),
    new THREE.Vector2(0.76, 0.30),
    new THREE.Vector2(0.66, 0.42),
    new THREE.Vector2(0.84, 0.56),
    new THREE.Vector2(1.26, 0.72),
    new THREE.Vector2(1.74, 0.84),
    new THREE.Vector2(1.88, 0.91),
    new THREE.Vector2(1.52, 0.96),
    new THREE.Vector2(0.78, 0.99),
    new THREE.Vector2(0.12, 1.0),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted serrated 12-petal upward-curling anime impact shock / flame crown (y = 0..1).
 * Modulates the upper rim into sharp jagged Sakuga eruption petals!
 */
function createImpactCrownGeo(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.62, 0.0),
    new THREE.Vector2(0.88, 0.2),
    new THREE.Vector2(1.18, 0.45),
    new THREE.Vector2(1.42, 0.72),
    new THREE.Vector2(1.52, 0.92),
    new THREE.Vector2(1.36, 1.0),
  ];
  const geo = new THREE.LatheGeometry(pts, 36);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0.25) {
      const ang = Math.atan2(z, x);
      const petal = Math.pow(0.5 + 0.5 * Math.sin(ang * 12.0), 1.5);
      const lift = (y - 0.25) / 0.75;
      pos.setY(i, y * (0.48 + petal * 0.78));
      const radialFlare = 1.0 + petal * 0.26 * lift;
      pos.setX(i, x * radialFlare);
      pos.setZ(i, z * radialFlare);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Bullet-tapered beam corridor (y = -0.5..0.5) via LatheGeometry:
 * Smoothly pinched aerodynamic nose & flaring wake so Hollow Purple beams never show a flat cut lip!
 */
function createTaperedBeamGeo(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.18, -0.5),
    new THREE.Vector2(0.62, -0.42),
    new THREE.Vector2(0.86, -0.22),
    new THREE.Vector2(0.98, 0.05),
    new THREE.Vector2(1.06, 0.28),
    new THREE.Vector2(0.82, 0.43),
    new THREE.Vector2(0.14, 0.5),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted flared anime cursed-energy aura cloak tightly hugging the Sorcerer silhouette (y = 0.04..2.38).
 */
function createSorcererAuraGeo(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.76, 0.04),
    new THREE.Vector2(0.72, 0.52),
    new THREE.Vector2(0.64, 1.08),
    new THREE.Vector2(0.54, 1.62),
    new THREE.Vector2(0.36, 2.08),
    new THREE.Vector2(0.14, 2.38),
  ];
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Fluted open supersonic Mach shock cone (axis +Y, tip at y=1.0, flared fluted skirt at y=0.0).
 * Used for Fuga Arrow aerodynamic Mach cones and Reversal Red particle-accelerator pressure gates!
 */
function createMachConeGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = 0.05 + Math.pow(1.0 - t, 1.15) * 0.95;
    pts.push(new THREE.Vector2(r, t));
  }
  const geo = new THREE.LatheGeometry(pts, 32);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const flute = 1.0 + Math.sin(ang * 8.0) * 0.075 * (1.0 - y);
    pos.setX(i, x * flute);
    pos.setZ(i, z * flute);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved, faceted volcanic obsidian dragon-fang spire (base y=0..tip y=1, curving forward along +Z).
 * Used for Blazing Fissure's "Inferno Dragon Backbone" and Fuga's Perimeter Fang Cathedral!
 */
function createFangSpireGeo(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(0.42, 1.0, 5, 7);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const bend = y * y * 0.42;
    const ridge = 1.0 + Math.sin(y * Math.PI * 3.0) * 0.08 * (1.0 - y * 0.5);
    pos.setX(i, x * 0.72 * ridge);
    pos.setZ(i, z * 1.15 * ridge + bend);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Razor-thin double-tapered 3D intersecting guillotine blade sliver (length 2.6 along X, needle tips).
 * Two orthogonal crossed blades so every Dismantle / Cleave plane reads crisply from every 3D camera angle!
 */
function createGuillotineBladeGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addDiamondPlane = (isVertical: boolean) => {
    const base = positions.length / 3;
    const halfLen = 1.35;
    const halfW = 0.095;
    if (isVertical) {
      positions.push(
        -halfLen, 0, 0,
        0, halfW, 0,
        halfLen, 0, 0,
        0, -halfW, 0,
      );
    } else {
      positions.push(
        -halfLen, 0, 0,
        0, 0, halfW * 0.75,
        halfLen, 0, 0,
        0, 0, -halfW * 0.75,
      );
    }
    uvs.push(0, 0.5, 0.5, 1, 1, 0.5, 0.5, 0);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  addDiamondPlane(true);
  addDiamondPlane(false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Beveled 6-sided hexagonal "shattered reality glass" mirror tile with subtle asymmetric crystal facet shear.
 * Used for Reversal Red shock-shatter, Hollow Purple reality wake, and Infinite Void fractures!
 */
function createHexGlassGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.46, 0.39, 0.055, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setX(i, x * 1.18 + z * 0.14);
    pos.setZ(i, z * 0.92);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted wide equatorial supersonic plasma / event-horizon accretion flare disc (r = 0.28..1.0).
 * Slightly arched aerodynamic inner lip flaring into a razor-thin horizontal shock edge!
 */
function createEquatorialDiscGeo(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.28, 0.08),
    new THREE.Vector2(0.42, 0.13),
    new THREE.Vector2(0.60, 0.07),
    new THREE.Vector2(0.80, 0.02),
    new THREE.Vector2(1.0, 0.0),
  ];
  const geo = new THREE.LatheGeometry(pts, 44);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted 3D Sacred Astrolabe / Cursed Seal Octagonal Frame with 8 outward cardinal spikes (flat XZ).
 * Razor-crisp geometric silhouette at any distance with zero texture aliasing!
 */
function createSacredAstrolabeGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sides = 8;
  const rIn = 0.88;
  const rOut = 0.94;
  const rInnerIn = 0.49;
  const rInnerOut = 0.53;
  const rSpike = 1.15;

  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;

    // Sleek outer octagonal band
    const base = positions.length / 3;
    positions.push(
      Math.cos(a0) * rIn, 0, Math.sin(a0) * rIn,
      Math.cos(a0) * rOut, 0, Math.sin(a0) * rOut,
      Math.cos(a1) * rOut, 0, Math.sin(a1) * rOut,
      Math.cos(a1) * rIn, 0, Math.sin(a1) * rIn,
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);

    // Delicate inner octagonal band
    const ibase = positions.length / 3;
    positions.push(
      Math.cos(a0) * rInnerIn, 0.005, Math.sin(a0) * rInnerIn,
      Math.cos(a0) * rInnerOut, 0.005, Math.sin(a0) * rInnerOut,
      Math.cos(a1) * rInnerOut, 0.005, Math.sin(a1) * rInnerOut,
      Math.cos(a1) * rInnerIn, 0.005, Math.sin(a1) * rInnerIn,
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(ibase, ibase + 1, ibase + 2, ibase, ibase + 2, ibase + 3);

    // Razor cross-star chord connecting i -> i+3 (sacred octagram filigree!)
    const a2 = ((i + 3) / sides) * Math.PI * 2;
    const nx = -(Math.sin(a2) - Math.sin(a0));
    const nz = Math.cos(a2) - Math.cos(a0);
    const nLen = Math.hypot(nx, nz) || 1;
    const hw = 0.014;
    const ox = (nx / nLen) * hw;
    const oz = (nz / nLen) * hw;
    const cBase = positions.length / 3;
    positions.push(
      Math.cos(a0) * rIn - ox, 0.01, Math.sin(a0) * rIn - oz,
      Math.cos(a0) * rIn + ox, 0.01, Math.sin(a0) * rIn + oz,
      Math.cos(a2) * rIn + ox, 0.01, Math.sin(a2) * rIn + oz,
      Math.cos(a2) * rIn - ox, 0.01, Math.sin(a2) * rIn - oz,
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(cBase, cBase + 1, cBase + 2, cBase, cBase + 2, cBase + 3);

    // Sleek outward cardinal spearhead spike on every vertex
    const spBase = positions.length / 3;
    const aL = a0 - 0.055;
    const aR = a0 + 0.055;
    positions.push(
      Math.cos(aL) * rOut, 0, Math.sin(aL) * rOut,
      Math.cos(a0) * rSpike, 0, Math.sin(a0) * rSpike,
      Math.cos(aR) * rOut, 0, Math.sin(aR) * rOut,
    );
    uvs.push(0, 0, 0.5, 1, 1, 0);
    indices.push(spBase, spBase + 1, spBase + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tall fractured obsidian monolith / reality-mirror obelisk (y = -0.5..0.5, asymmetric sheared crystal top).
 * Used for Hollow Purple's 6 orbiting fractured monoliths and Ignis Cluster's burning seal gates!
 */
function createObsidianMonolithGeo(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.22, 0.36, 1.0, 6, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0.35) {
      y += x * 0.65; // dramatic diagonal chisel-cut top!
    }
    pos.setX(i, x * 0.72);
    pos.setY(i, y);
    pos.setZ(i, z * 1.18);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted 3D cupped & gracefully recurved Japanese Lotus / Higanbana Spider-Lily Petal.
 * Base sits at origin (y=0), tapers to a delicate pointed tip at y=1.0, cups inward across X,
 * and curves elegantly outward in Z near the tip!
 */
function createLotusPetalGeo(): THREE.BufferGeometry {
  const segX = 6;
  const segY = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    // Tapered botanical silhouette: narrow stem -> full waist at v=0.45 -> pointed tip at v=1.0
    const width = Math.sin(Math.pow(v, 0.72) * Math.PI) * 0.44 + (1.0 - v) * 0.04;
    // Outward bloom curve + elegant recurved scroll at tip
    const curveZ = Math.pow(v, 1.55) * 0.42 + Math.pow(Math.max(0, v - 0.65), 2.0) * 0.65;
    const heightY = v - Math.pow(Math.max(0, v - 0.7), 2.2) * 0.28;

    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const sx = (u - 0.5) * 2.0; // -1..1
      const x = sx * width;
      // Cupped concave cross-section with gentle central spine ridge
      const cupZ = (1.0 - sx * sx) * 0.12 * Math.sin(v * Math.PI);
      positions.push(x, heightY, curveZ - cupZ);
      uvs.push(u, v);
    }
  }

  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * (segX + 1) + ix;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted 3D Hokusai Ukiyo-e Curling Wave Crest Arc!
 * Sweeps upward from base and curls inward like an ink-and-gold woodblock wave claw.
 */
function createHokusaiWaveArcGeo(): THREE.BufferGeometry {
  const segX = 14;
  const segY = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const arcAngle = (u - 0.5) * 1.15; // ~66 deg sweep per wave crest
      // Serrated woodblock wave finger-claws near top (v > 0.65)
      const clawRipple = v > 0.55 ? Math.sin(u * Math.PI * 7.0) * 0.14 * (v - 0.55) : 0;
      const heightEnvelope = Math.sin(u * Math.PI) * 0.72 + 0.28;
      const effV = Math.min(1.0, v * heightEnvelope + clawRipple);

      const radius = 1.0 + effV * 0.35 - Math.pow(Math.max(0, effV - 0.45), 1.8) * 0.82;
      const y = Math.sin(effV * Math.PI * 0.68) * 1.25;
      const x = Math.sin(arcAngle) * radius;
      const z = Math.cos(arcAngle) * radius - 1.0;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * (segX + 1) + ix;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Flared Japanese Buddhist Temple Bell (Bonsho) sculpted profile via LatheGeometry.
 * Height = 1.0 (y = 0 bottom sound-bow to y = 1.0 domed shoulder crown).
 */
function createBellDomeGeo(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.58, 0.0),
    new THREE.Vector2(0.55, 0.06),
    new THREE.Vector2(0.49, 0.16),
    new THREE.Vector2(0.45, 0.34),
    new THREE.Vector2(0.43, 0.56),
    new THREE.Vector2(0.41, 0.76),
    new THREE.Vector2(0.35, 0.89),
    new THREE.Vector2(0.22, 0.97),
    new THREE.Vector2(0.0, 1.0),
  ];
  return new THREE.LatheGeometry(pts, 28);
}

/**
 * Sculpted curved Japanese Nihonto Katana blade geometry spanning z = 0..1.
 * Features authentic gentle upward curvature (sori), diamond shinogi spine ridge,
 * razor hamon cutting edge (uv.x = 1), and tapered kissaki tip (uv.y = 1)!
 */
function createCurvedKatanaGeo(): THREE.BufferGeometry {
  const segZ = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segZ; i++) {
    const v = i / segZ; // 0 = habaki base, 1 = kissaki tip
    const z = v;
    const soriY = Math.pow(v, 2.05) * 0.14; // graceful upward Japanese katana curve!
    // Blade width & thickness taper sharply into the kissaki tip
    const tipTaper = v > 0.78 ? Math.max(0.015, 1.0 - Math.pow((v - 0.78) / 0.22, 1.35)) : 1.0 - v * 0.16;
    const halfThick = 0.018 * tipTaper;
    const chord = 0.095 * tipTaper;

    // 4-point diamond cross-section: 0 = spine back, 1 = left ridge, 2 = razor cutting edge, 3 = right ridge
    const spineY = soriY + chord * 0.52;
    const edgeY = soriY - chord * 0.48;
    const ridgeY = soriY + chord * 0.14;

    positions.push(
      0, spineY, z,
      -halfThick, ridgeY, z,
      0, edgeY, z,
      halfThick, ridgeY, z,
    );
    uvs.push(
      0.0, v,
      0.42, v,
      1.0, v,
      0.42, v,
    );
  }

  for (let i = 0; i < segZ; i++) {
    const b = i * 4;
    const n = (i + 1) * 4;
    for (let s = 0; s < 4; s++) {
      const sNext = (s + 1) % 4;
      indices.push(b + s, n + s, n + sNext, b + s, n + sNext, b + sNext);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * High-Detail Sakuga 3D VFX Manager:
 * - 135ms Anticipation Implosion Beats (inward vacuum needles + collapsing ring + horizon slit)
 * - Radial Voronoi Ground Caldera & Spatial Fault-Line Cooling Fracture Decals
 * - Sculpted Hourglass Thermobaric Plumes, Serrated 12-Petal Impact Crowns & Bullet-Tapered Beams
 * - 5-Lobe Billowing Cel Fireballs with Internal Band-Boundary Ink Cracks (NormalBlending)
 * - Rolling Mach-Stem Ground Vortex Toroids & Double-Tier Mushroom Anvil Crowns
 * - Erupting Tilted Crater Basalt Slab Rings
 * - Counter-Rotating 3D Corkscrew Helix Ribbons & Black-Core Sakuga Calligraphy Brush Arcs
 * - Dual-Layer Black-Core 12 Hz Ink Lightning + Live 12 Hz Sorcerer Cursed-Energy Aura
 * - Velocity-Stretched GPU Diamond-Needle Spark Storms (7 pooled emitters) + Yutapon Debris
 */
export class VfxManager {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly noiseMap: THREE.Texture;
  private readonly magicCircleTex: THREE.Texture;
  private readonly worldUniforms: WorldShaderUniforms;
  private readonly isSoftwareGl: boolean;
  private useHdrPipeline: boolean;
  private maxActiveEffects: number;
  private readonly gpuStorm: GpuBallisticStorm;

  private readonly effects: TimedVfx[] = [];
  private readonly lightningPool: JaggedLightningInstance[] = [];
  private trenchWriteIdx = 0;

  // Shared procedural sculpted geometries
  private readonly sphereGeo = new THREE.SphereGeometry(1, 24, 18);
  private readonly lowSphereGeo = new THREE.SphereGeometry(1, 14, 12);
  private readonly cylinderGeo = new THREE.CylinderGeometry(1, 1.38, 1, 28, 12, true);
  private readonly furnacePlumeGeo = createHourglassPlumeGeo();
  private readonly flameCrownGeo = createImpactCrownGeo();
  private readonly taperedBeamGeo = createTaperedBeamGeo();
  private readonly sorcererAuraGeo = createSorcererAuraGeo();
  private readonly ringGeo = new THREE.RingGeometry(0.45, 1.0, 40);
  private readonly planeGeo = new THREE.PlaneGeometry(1, 1);
  private readonly coneGeo = new THREE.ConeGeometry(0.42, 2.2, 10, 1, true);
  private readonly torusVortexGeo = new THREE.TorusGeometry(1.0, 0.34, 14, 36);
  private readonly craterSlabGeo = new THREE.ConeGeometry(0.65, 2.35, 5);
  private readonly arcRibbonGeo = createArcRibbonGeo(2.35, Math.PI * 0.98, 0.88, 0.42, 26);
  private readonly calligraphyArcGeo = createArcRibbonGeo(1.0, Math.PI * 0.82, 0.24, 0.52, 22);
  private readonly helixRibbonGeoA = createHelixRibbonGeo(2.1, 0.14, 40, 0);
  private readonly helixRibbonGeoB = createHelixRibbonGeo(-2.1, 0.14, 40, Math.PI);
  private readonly voidShardGeo = new THREE.OctahedronGeometry(0.32, 0);
  private readonly machConeGeo = createMachConeGeo();
  private readonly fangSpireGeo = createFangSpireGeo();
  private readonly guillotineBladeGeo = createGuillotineBladeGeo();
  private readonly hexGlassGeo = createHexGlassGeo();
  private readonly equatorialDiscGeo = createEquatorialDiscGeo();
  private readonly sacredAstrolabeGeo = createSacredAstrolabeGeo();
  private readonly obsidianMonolithGeo = createObsidianMonolithGeo();
  private readonly thinRingGeo = new THREE.TorusGeometry(1.0, 0.028, 8, 48);
  private readonly razorRingGeo = new THREE.RingGeometry(0.90, 1.0, 48);
  // Fine-Art Mythological Sculpture Geometries
  private readonly ofudaGeo = new THREE.PlaneGeometry(0.46, 1.12, 2, 10);
  private readonly lotusPetalGeo = createLotusPetalGeo();
  private readonly hokusaiWaveGeo = createHokusaiWaveArcGeo();
  private readonly hexPortalGeo = new THREE.CircleGeometry(1.0, 6);
  private readonly sunBladeTipGeo = new THREE.ConeGeometry(0.24, 1.0, 4);
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly stamenGeo = new THREE.CylinderGeometry(0.014, 0.028, 1.0, 5);
  private readonly bellDomeGeo = createBellDomeGeo();
  private readonly katanaBladeGeo = createCurvedKatanaGeo();

  // Persistent Live 12 Hz Sorcerer Cursed-Energy / Flame Aura Cloak
  private readonly sorcererAuraMat: THREE.ShaderMaterial;
  private readonly sorcererAuraMesh: THREE.Mesh;
  private auraClock = 0;

  // Tumbling Yutapon debris cubes (InstancedMesh)
  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly debris: DebrisCube[] = [];
  private readonly dummy = new THREE.Object3D();

  // Persistent Live Charge Preview Rig
  private readonly chargeRoot = new THREE.Group();
  private readonly pathRibbon: THREE.Mesh;
  private readonly pathRibbonMat: THREE.ShaderMaterial;
  private readonly aimSeal: THREE.Mesh;
  private readonly aimSealMat: THREE.MeshBasicMaterial;
  private readonly aimInnerRing: THREE.Mesh;
  private readonly aimInnerMat: THREE.MeshBasicMaterial;
  private readonly castHandSeal: THREE.Mesh;
  private readonly castHandSealMat: THREE.MeshBasicMaterial;
  private readonly levitatingPebbles: THREE.Mesh[] = [];

  // Primary (LMB) Charge Rig: Blazing Flame Crescent (Pyro) / Pitch-Black Gravity Lens (Void)
  private readonly lmbChargeGroup = new THREE.Group();
  private readonly lmbPyroBlade: THREE.Mesh;
  private readonly lmbVoidOrb: THREE.Group;
  private readonly lmbVoidRing: THREE.Mesh;

  // Sculpted 3D Molten Fuga Bow + spiraling flame ribbons (Pyro Q)
  private readonly fugaBowGroup = new THREE.Group();
  private readonly bowStringLine: THREE.Line;
  private readonly bowArrowGroup = new THREE.Group();
  private readonly bowGlowMat: THREE.MeshBasicMaterial;
  private readonly bowHelixA: THREE.Mesh;
  private readonly bowHelixB: THREE.Mesh;
  private readonly bowNockRing: THREE.Mesh;

  // Dual Converging Azure & Crimson Orbs + 3 Tilted Sacred Math Rings (Void Q)
  private readonly purpleChargeGroup = new THREE.Group();
  private readonly azureChargeOrb: THREE.Mesh;
  private readonly redChargeOrb: THREE.Mesh;
  private readonly purpleEventCore: THREE.Mesh;
  private readonly purpleSingularityCore: THREE.Mesh;
  private readonly purpleSacredRing1: THREE.Mesh;
  private readonly purpleSacredRing2: THREE.Mesh;
  private readonly purpleSacredRing3: THREE.Mesh;
  private readonly chargeArcLine: THREE.Line;
  private chargeArcAccum = 0;

  // Dedicated Secondary (RMB) Charge Rig: Pyro orbiting embers & Void compressed Red core
  private readonly pyroNovaChargeGroup = new THREE.Group();
  private readonly pyroNovaOrbs: THREE.Mesh[] = [];
  private readonly redChargeGroup = new THREE.Group();
  private readonly redChargeCore: THREE.Mesh;
  private readonly redChargeRing1: THREE.Mesh;
  private readonly redChargeRing2: THREE.Mesh;

  // Dynamic point light for spell illumination
  public readonly flashLight: THREE.PointLight;
  private flashLightIntensity = 0;

  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    noiseMap: THREE.Texture,
    magicCircleTex: THREE.Texture,
    worldUniforms: WorldShaderUniforms,
    isSoftwareGl: boolean,
    useHdrPipeline = !isSoftwareGl,
  ) {
    this.scene = scene;
    this.camera = camera;
    this.noiseMap = noiseMap;
    this.magicCircleTex = magicCircleTex;
    this.worldUniforms = worldUniforms;
    this.isSoftwareGl = isSoftwareGl;
    this.useHdrPipeline = useHdrPipeline;
    this.maxActiveEffects = isSoftwareGl
      ? 36
      : useHdrPipeline
        ? MAX_ACTIVE_VFX_HIGH
        : MAX_ACTIVE_VFX_FAST;
    this.gpuStorm = new GpuBallisticStorm(scene, isSoftwareGl, useHdrPipeline);

    this.ringGeo.rotateX(-Math.PI / 2);
    this.razorRingGeo.rotateX(-Math.PI / 2);
    this.torusVortexGeo.rotateX(Math.PI / 2);
    this.thinRingGeo.rotateX(Math.PI / 2);
    this.voidShardGeo.scale(0.42, 1.9, 0.14);

    // 0. Live 12 Hz Flickering Sorcerer Cursed-Energy / Flame Aura Cloak
    this.sorcererAuraMat = createSorcererAuraMaterial(
      this.hdrCol(9.4, 7.6, 3.6),
      this.hdrCol(5.2, 1.25, 0.14),
    );
    this.sorcererAuraMesh = new THREE.Mesh(this.sorcererAuraGeo, this.sorcererAuraMat);
    this.sorcererAuraMesh.position.set(0, 0, 2);
    this.scene.add(this.sorcererAuraMesh);

    // 1. Tumbling sculpted jagged volcanic basalt shards
    const cubeGeo = new THREE.DodecahedronGeometry(0.42, 0);
    const cubeMat = new THREE.MeshStandardMaterial({
      color: 0x201923,
      roughness: 0.78,
      metalness: 0.24,
      emissive: 0x5c180c,
      emissiveIntensity: 0.65,
    });
    this.debrisMesh = new THREE.InstancedMesh(cubeGeo, cubeMat, DEBRIS_COUNT);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      this.debris.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        scale: 0,
        age: 0,
        maxAge: 1,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.debrisMesh);

    // 2. Live 3D Aim Path Ribbon + Expanding Target Seal + Floating Hand Seal + Levitating Pebbles
    this.chargeRoot.visible = false;
    this.scene.add(this.chargeRoot);

    const ribbonGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
    ribbonGeo.rotateX(-Math.PI / 2);
    ribbonGeo.translate(0, 0, 0.5);
    this.pathRibbonMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCoreColor: { value: this.hdrCol(6.5, 4.2, 1.4) },
        uRimColor: { value: this.hdrCol(2.4, 0.45, 0.08) },
        uTier: { value: 1.0 },
        uOpacity: { value: 0.85 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uCoreColor;
        uniform vec3 uRimColor;
        uniform float uTier;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float edge = abs(vUv.x - 0.5) * 2.0;
          if (edge > 1.0) discard;
          float chevron = fract(vUv.y * 5.0 - uTime * (2.6 + uTier * 0.9) - edge * 0.8);
          float chevronBand = step(0.68, chevron) * (1.0 - smoothstep(0.55, 0.92, edge));
          float sideRail = smoothstep(0.76, 0.9, edge) * (1.0 - smoothstep(0.95, 1.0, edge));
          float centerSpine = smoothstep(0.18, 0.04, edge) * (0.45 + uTier * 0.22);
          float endFade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
          float mask = clamp(chevronBand * 0.95 + sideRail * 1.1 + centerSpine, 0.0, 1.0) * endFade;
          if (mask < 0.08) discard;
          vec3 col = mask > 0.65 ? uCoreColor : uRimColor;
          gl_FragColor = vec4(col, mask * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.pathRibbon = new THREE.Mesh(ribbonGeo, this.pathRibbonMat);
    this.pathRibbon.position.y = 0.075;
    this.chargeRoot.add(this.pathRibbon);

    const sealGeo = new THREE.PlaneGeometry(2, 2);
    sealGeo.rotateX(-Math.PI / 2);
    this.aimSealMat = new THREE.MeshBasicMaterial({
      map: this.magicCircleTex,
      color: this.hdrCol(4.2, 1.25, 0.25),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.aimSeal = new THREE.Mesh(sealGeo, this.aimSealMat);
    this.aimSeal.position.y = 0.09;
    this.chargeRoot.add(this.aimSeal);

    this.aimInnerMat = new THREE.MeshBasicMaterial({
      color: this.hdrCol(7.5, 5.2, 2.2),
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.aimInnerRing = new THREE.Mesh(this.ringGeo, this.aimInnerMat);
    this.aimInnerRing.position.y = 0.11;
    this.chargeRoot.add(this.aimInnerRing);

    // Floating vertical rotating magic-circle casting seal right in front of the sorcerer's hands
    this.castHandSealMat = new THREE.MeshBasicMaterial({
      map: this.magicCircleTex,
      color: this.hdrCol(6.4, 2.2, 0.45),
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.castHandSeal = new THREE.Mesh(this.planeGeo, this.castHandSealMat);
    this.castHandSeal.scale.setScalar(1.65);
    this.chargeRoot.add(this.castHandSeal);

    // Primary LMB charge constructs (Pyro blazing blade crescent / Void gravity lens)
    this.lmbPyroBlade = new THREE.Mesh(
      this.calligraphyArcGeo,
      createInkRibbonMaterial(this.hdrCol(9.8, 8.2, 4.0), this.hdrCol(5.5, 1.35, 0.15), 5.4, false),
    );
    this.lmbPyroBlade.scale.setScalar(0.92);
    this.lmbChargeGroup.add(this.lmbPyroBlade);

    this.lmbVoidOrb = new THREE.Group();
    const lmbDarkLens = new THREE.Mesh(
      this.lowSphereGeo,
      new THREE.MeshBasicMaterial({ color: 0x05020e }),
    );
    lmbDarkLens.scale.setScalar(0.28);
    this.lmbVoidRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.048, 8, 24),
      new THREE.MeshBasicMaterial({
        color: this.hdrCol(4.8, 8.6, 10.0),
        transparent: true,
        opacity: 0.9,
        blending: THREE.NormalBlending,
        depthWrite: false,
      }),
    );
    this.lmbVoidOrb.add(lmbDarkLens, this.lmbVoidRing);
    this.lmbChargeGroup.add(this.lmbVoidOrb);
    this.lmbChargeGroup.visible = false;
    this.chargeRoot.add(this.lmbChargeGroup);

    const pebbleGeo = new THREE.DodecahedronGeometry(0.16, 0);
    const pebbleMat = new THREE.MeshStandardMaterial({
      color: 0x241d29,
      roughness: 0.72,
      metalness: 0.28,
      emissive: 0x3b120c,
      emissiveIntensity: 0.6,
    });
    for (let i = 0; i < 12; i++) {
      const p = new THREE.Mesh(pebbleGeo, pebbleMat);
      p.visible = false;
      this.chargeRoot.add(p);
      this.levitatingPebbles.push(p);
    }

    // 3. Sculpted Double-Recurve 3D Molten Fuga Bow + Spiraling Flame Ribbons + Pulsing Heat Ring
    this.bowGlowMat = new THREE.MeshBasicMaterial({
      color: this.hdrCol(6.8, 2.6, 0.45),
      transparent: true,
      opacity: 0.95,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const bowHotMat = new THREE.MeshBasicMaterial({
      color: this.hdrCol(9.5, 8.2, 4.8),
      transparent: true,
      opacity: 0.98,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });
    const bowInkMat = new THREE.MeshBasicMaterial({
      color: 0x0b0509,
      transparent: true,
      opacity: 0.9,
      blending: THREE.NormalBlending,
      depthWrite: false,
    });

    const bowArcGeo = new THREE.TorusGeometry(1.55, 0.095, 8, 28, Math.PI * 0.92);
    const bowLimbs = new THREE.Mesh(bowArcGeo, this.bowGlowMat);
    bowLimbs.rotation.z = -Math.PI * 0.46;
    bowLimbs.rotation.y = Math.PI / 2;
    this.fugaBowGroup.add(bowLimbs);

    const bowOuterArcGeo = new THREE.TorusGeometry(1.76, 0.055, 8, 28, Math.PI * 0.78);
    const bowOuterLimbs = new THREE.Mesh(bowOuterArcGeo, bowInkMat);
    bowOuterLimbs.rotation.z = -Math.PI * 0.39;
    bowOuterLimbs.rotation.y = Math.PI / 2;
    this.fugaBowGroup.add(bowOuterLimbs);

    const bowGrip = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), bowHotMat);
    bowGrip.position.set(0, 0, 1.54);
    this.fugaBowGroup.add(bowGrip);

    const strGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 1.52, 0.12),
      new THREE.Vector3(0, 0, -0.55),
      new THREE.Vector3(0, -1.52, 0.12),
    ]);
    this.bowStringLine = new THREE.Line(
      strGeo,
      new THREE.LineBasicMaterial({ color: this.hdrCol(9.5, 7.2, 3.2) }),
    );
    this.fugaBowGroup.add(this.bowStringLine);

    const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 2.9, 8), bowHotMat);
    arrowShaft.rotation.x = Math.PI / 2;
    arrowShaft.position.z = 0.85;
    const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.85, 6), bowHotMat);
    arrowHead.rotation.x = Math.PI / 2;
    arrowHead.position.z = 2.48;
    const arrowPrism = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), this.bowGlowMat);
    arrowPrism.position.z = 2.15;
    const fletch1 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.025, 0.68), this.bowGlowMat);
    fletch1.position.z = -0.25;
    const fletch2 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.58, 0.68), this.bowGlowMat);
    fletch2.position.z = -0.25;
    this.bowArrowGroup.add(arrowShaft, arrowHead, arrowPrism, fletch1, fletch2);
    this.fugaBowGroup.add(this.bowArrowGroup);

    // Spiraling flame helix ribbons coiling around the drawn Fuga arrow
    this.bowHelixA = new THREE.Mesh(
      this.helixRibbonGeoA,
      createInkRibbonMaterial(this.hdrCol(9.6, 8.2, 4.2), this.hdrCol(5.4, 1.3, 0.14), 4.6, false),
    );
    this.bowHelixA.rotation.x = Math.PI / 2;
    this.bowHelixA.position.z = -0.4;
    this.bowHelixA.scale.set(0.55, 2.8, 0.55);

    this.bowHelixB = new THREE.Mesh(
      this.helixRibbonGeoB,
      createInkRibbonMaterial(this.hdrCol(8.8, 4.8, 1.0), this.hdrCol(4.2, 0.7, 0.08), 4.2, true),
    );
    this.bowHelixB.rotation.x = Math.PI / 2;
    this.bowHelixB.position.z = -0.4;
    this.bowHelixB.scale.set(0.68, 2.8, 0.68);

    this.bowNockRing = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: this.hdrCol(9.4, 6.2, 2.0),
        transparent: true,
        opacity: 0.82,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.bowNockRing.rotation.x = Math.PI / 2;
    this.bowNockRing.position.z = 1.55;
    this.fugaBowGroup.add(this.bowHelixA, this.bowHelixB, this.bowNockRing);
    this.fugaBowGroup.visible = false;
    this.chargeRoot.add(this.fugaBowGroup);

    // 4. Dual Converging Azure & Crimson Orbs + Tilted Sacred-Math Rings (Void Q)
    this.azureChargeOrb = new THREE.Mesh(
      this.lowSphereGeo,
      createAnimeVfxMaterial({
        noiseMap: this.noiseMap,
        coreColor: this.hdrCol(6.2, 8.8, 10.0),
        midColor: this.hdrCol(1.2, 3.8, 6.2),
        rimColor: this.hdrCol(0.35, 1.1, 3.4),
        displacement: 0.14,
        inkOutline: true,
        additive: false,
        steppedFps: 12,
      }),
    );
    this.azureChargeOrb.scale.setScalar(0.55);

    this.redChargeOrb = new THREE.Mesh(
      this.lowSphereGeo,
      createAnimeVfxMaterial({
        noiseMap: this.noiseMap,
        coreColor: this.hdrCol(10.0, 6.2, 4.8),
        midColor: this.hdrCol(5.8, 0.75, 0.65),
        rimColor: this.hdrCol(2.4, 0.12, 0.25),
        displacement: 0.14,
        inkOutline: true,
        additive: false,
        steppedFps: 12,
      }),
    );
    this.redChargeOrb.scale.setScalar(0.55);

    this.purpleEventCore = new THREE.Mesh(
      this.lowSphereGeo,
      new THREE.MeshBasicMaterial({ color: 0x05020d }),
    );
    this.purpleEventCore.scale.setScalar(0.01);

    this.purpleSingularityCore = new THREE.Mesh(
      this.lowSphereGeo,
      createAnimeVfxMaterial({
        noiseMap: this.noiseMap,
        coreColor: this.hdrCol(9.2, 7.2, 9.8),
        midColor: this.hdrCol(3.2, 0.55, 6.0),
        rimColor: this.hdrCol(0.95, 0.14, 2.8),
        displacement: 0.22,
        inkOutline: true,
        additive: false,
        steppedFps: 12,
      }),
    );
    this.purpleSingularityCore.scale.setScalar(0.01);

    const sacredMat1 = new THREE.MeshBasicMaterial({
      map: this.magicCircleTex,
      color: this.hdrCol(4.2, 7.6, 10.0),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sacredMat2 = new THREE.MeshBasicMaterial({
      map: this.magicCircleTex,
      color: this.hdrCol(6.8, 1.8, 8.6),
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sacredMat3 = new THREE.MeshBasicMaterial({
      map: this.magicCircleTex,
      color: this.hdrCol(8.8, 2.6, 4.2),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.purpleSacredRing1 = new THREE.Mesh(this.planeGeo, sacredMat1);
    this.purpleSacredRing1.scale.setScalar(3.4);
    this.purpleSacredRing2 = new THREE.Mesh(this.planeGeo, sacredMat2);
    this.purpleSacredRing2.scale.setScalar(2.6);
    this.purpleSacredRing2.rotation.x = Math.PI * 0.35;
    this.purpleSacredRing3 = new THREE.Mesh(this.planeGeo, sacredMat3);
    this.purpleSacredRing3.scale.setScalar(2.2);
    this.purpleSacredRing3.rotation.y = Math.PI * 0.42;

    const arcPts: THREE.Vector3[] = [];
    for (let i = 0; i < 9; i++) arcPts.push(new THREE.Vector3());
    this.chargeArcLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(arcPts),
      new THREE.LineBasicMaterial({ color: this.hdrCol(7.8, 5.2, 10.0) }),
    );
    this.purpleChargeGroup.add(
      this.azureChargeOrb,
      this.redChargeOrb,
      this.purpleEventCore,
      this.purpleSingularityCore,
      this.purpleSacredRing1,
      this.purpleSacredRing2,
      this.purpleSacredRing3,
      this.chargeArcLine,
    );
    this.purpleChargeGroup.visible = false;
    this.chargeRoot.add(this.purpleChargeGroup);

    // 5. Secondary RMB Charge Rigs (Pyro orbiting cinder cluster & Void compressed Red singularity)
    for (let i = 0; i < 3; i++) {
      const orb = new THREE.Mesh(
        this.lowSphereGeo,
        createAnimeVfxMaterial({
          noiseMap: this.noiseMap,
          coreColor: this.hdrCol(9.5, 8.0, 4.0),
          midColor: this.hdrCol(5.4, 1.35, 0.14),
          rimColor: this.hdrCol(1.6, 0.12, 0.04),
          displacement: 0.18,
          inkOutline: true,
          additive: false,
          steppedFps: 12,
        }),
      );
      orb.scale.setScalar(0.32);
      this.pyroNovaChargeGroup.add(orb);
      this.pyroNovaOrbs.push(orb);
    }
    this.pyroNovaChargeGroup.visible = false;
    this.chargeRoot.add(this.pyroNovaChargeGroup);

    this.redChargeCore = new THREE.Mesh(
      this.lowSphereGeo,
      createAnimeVfxMaterial({
        noiseMap: this.noiseMap,
        coreColor: this.hdrCol(10.0, 7.2, 6.2),
        midColor: this.hdrCol(6.4, 0.55, 0.48),
        rimColor: this.hdrCol(2.2, 0.06, 0.16),
        displacement: 0.2,
        inkOutline: true,
        additive: false,
        steppedFps: 12,
      }),
    );
    this.redChargeRing1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.055, 8, 28),
      new THREE.MeshBasicMaterial({
        color: this.hdrCol(9.2, 2.2, 2.0),
        transparent: true,
        opacity: 0.88,
        blending: THREE.NormalBlending,
        depthWrite: false,
      }),
    );
    this.redChargeRing2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.3, 0.045, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0x09040a,
        transparent: true,
        opacity: 0.9,
        blending: THREE.NormalBlending,
        depthWrite: false,
      }),
    );
    this.redChargeGroup.add(this.redChargeCore, this.redChargeRing1, this.redChargeRing2);
    this.redChargeGroup.visible = false;
    this.chargeRoot.add(this.redChargeGroup);

    // 6. Dynamic spell illumination light (tight falloff so courtyard stone never blooms white)
    this.flashLight = new THREE.PointLight(0xff6b22, 0, 28, 2.0);
    this.flashLight.position.set(0, 5, 0);
    this.scene.add(this.flashLight);
  }

  public setHdrPipeline(enabled: boolean): void {
    this.useHdrPipeline = enabled;
    this.maxActiveEffects = this.isSoftwareGl
      ? 36
      : enabled
        ? MAX_ACTIVE_VFX_HIGH
        : MAX_ACTIVE_VFX_FAST;
    this.gpuStorm.setHdrPipeline(enabled);
  }

  /**
   * Produces calibrated HDR radiance (core ~1.9-2.25 crosses 1.35 bloom threshold cleanly,
   * while mid ~0.95-1.25 and rim ~0.35-0.6 stay rich and un-washed!) on the Half-Float HDR
   * pipeline, and ACES-like pre-compressed vivid cel colors on direct software WebGL.
   */
  private hdrCol(r: number, g: number, b: number): THREE.Color {
    if (this.useHdrPipeline) {
      // Calibrated HDR radiance: ONLY innermost white-hot cel cores (~1.9..2.15) catch tight bloom (> 1.62)
      // while all mid-tones, characters & sumi-e black ink outlines stay razor-sharp with zero glare!
      const clampHdr = (x: number) => Math.min(2.15, x * 0.215);
      return new THREE.Color(clampHdr(r), clampHdr(g), clampHdr(b));
    }
    const map = (x: number) => Math.min(1.0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
    return new THREE.Color(map(r * 0.42), map(g * 0.42), map(b * 0.42));
  }

  private getPalette(style: VfxStyle): {
    core: THREE.Color;
    mid: THREE.Color;
    rim: THREE.Color;
    emissiveHex: number;
  } {
    if (style === 'void') {
      return {
        core: this.hdrCol(8.8, 7.6, 9.8),
        mid: this.hdrCol(2.4, 0.34, 5.6),
        rim: this.hdrCol(0.55, 0.12, 2.2),
        emissiveHex: 0x7a2cff,
      };
    }
    if (style === 'red') {
      return {
        core: this.hdrCol(10.0, 7.4, 6.2),
        mid: this.hdrCol(6.2, 0.55, 0.52),
        rim: this.hdrCol(2.1, 0.08, 0.18),
        emissiveHex: 0xff1e3c,
      };
    }
    return {
      core: this.hdrCol(9.8, 8.6, 4.6),
      mid: this.hdrCol(5.6, 1.45, 0.15),
      rim: this.hdrCol(1.85, 0.14, 0.04),
      emissiveHex: 0xff5a12,
    };
  }

  private getInvertedHost(): InvertedVfxHost {
    return {
      scene: this.scene,
      effects: this.effects,
      geos: {
        sphereGeo: this.sphereGeo,
        lowSphereGeo: this.lowSphereGeo,
        planeGeo: this.planeGeo,
        coneGeo: this.coneGeo,
        boxGeo: this.boxGeo,
        ringGeo: this.ringGeo,
        thinRingGeo: this.thinRingGeo,
        arcRibbonGeo: this.arcRibbonGeo,
        helixRibbonGeoA: this.helixRibbonGeoA,
        helixRibbonGeoB: this.helixRibbonGeoB,
        taperedBeamGeo: this.taperedBeamGeo,
        voidShardGeo: this.voidShardGeo,
        fangSpireGeo: this.fangSpireGeo,
        guillotineBladeGeo: this.guillotineBladeGeo,
        hexGlassGeo: this.hexGlassGeo,
        obsidianMonolithGeo: this.obsidianMonolithGeo,
        lotusPetalGeo: this.lotusPetalGeo,
        sunBladeTipGeo: this.sunBladeTipGeo,
        stamenGeo: this.stamenGeo,
        katanaBladeGeo: this.katanaBladeGeo,
      },
      hdrCol: (r, g, b) => this.hdrCol(r, g, b),
      pulseLight: (pos, hex, intensity) => this.pulseLight(pos, hex, intensity),
      triggerGpuBurst: (pos, intensity, style, speedScale, inward, spread) =>
        this.gpuStorm.triggerBurst(pos, intensity, style, speedScale, inward, spread),
      registerGroundTrench: (start, end, speed, width, style) =>
        this.registerGroundTrench(start, end, speed, width, style),
      spawnImplosionBeat: (center, radius, style, onComplete, duration) =>
        this.spawnImplosionBeat(center, radius, style, onComplete, duration),
      spawnRealityTear: (center, length, width, euler, duration, style) =>
        this.spawnRealityTear(center, length, width, euler, duration, style),
      spawnRunicMandala: (
        center,
        radius,
        duration,
        coreColor,
        outerColor,
        euler,
        spinSpeed,
        riseSpeed,
        includeAstrolabe,
      ) =>
        this.spawnRunicMandala(
          center,
          radius,
          duration,
          coreColor,
          outerColor,
          euler,
          spinSpeed,
          riseSpeed,
          includeAstrolabe,
        ),
      spawnGroundFracture: (pos, radius, style, duration) =>
        this.spawnGroundFracture(pos, radius, style, duration),
      spawnCraterSlabs: (center, radius, count, style, scaleBoost) =>
        this.spawnCraterSlabs(center, radius, count, style, scaleBoost ? 1.45 * scaleBoost : 1.45),
      spawnShockwaveRing: (pos, maxRadius, duration, coreColor, rimColor, tiltX, tiltZ) =>
        this.spawnShockwaveRing(pos, maxRadius, duration, coreColor, rimColor, tiltX, tiltZ),
      spawnShockwaveDome: (pos, maxRadius, duration, style) =>
        this.spawnShockwaveDome(
          pos,
          maxRadius,
          duration,
          style === 'void' ? 'void' : 'pyro',
          style === 'red',
        ),
      spawnStarFlash: (pos, scale, duration, style, forceRed) =>
        this.spawnStarFlash(
          pos,
          scale,
          duration,
          style === 'void' ? 'void' : 'pyro',
          Boolean(forceRed || style === 'red'),
        ),
      spawnYutaponDebris: (origin, count, power) => this.spawnYutaponDebris(origin, count, power),
      spawnOfudaTalismanSwarm: (center, count, radius, duration, style, riseSpeed, forwardDir) =>
        this.spawnOfudaTalismanSwarm(center, count, radius, duration, style, riseSpeed, forwardDir),
      spawnLanternAscension: (center, count, radius, duration, style) =>
        this.spawnLanternAscension(center, count, radius, duration, style),
      spawnPetalDriftCloud: (center, count, radius, duration, style) =>
        this.spawnPetalDriftCloud(center, count, radius, duration, style),
      spawnHexGlassBurst: (center, count, style, speed, radius, dirHint, scaleBoost) =>
        this.spawnHexGlassBurst(
          center,
          count,
          style === 'void' ? 'void' : 'red',
          speed,
          radius,
          dirHint,
          scaleBoost ?? 0.92,
        ),
      spawnEquatorialShockDisc: (center, maxRadius, duration, style) =>
        this.spawnEquatorialShockDisc(center, maxRadius, duration, style),
      spawnDarkSmokeCluster: (center, count, spreadRadius, style, duration, scaleBoost) =>
        this.spawnDarkSmokeCluster(
          center,
          count,
          spreadRadius,
          style === 'void' ? 'void' : 'pyro',
          duration,
          scaleBoost,
        ),
    };
  }

  public registerGroundTrench(
    start: THREE.Vector3,
    end: THREE.Vector3,
    speed: number,
    width: number,
    style: SorcererClass | 'red',
  ): void {
    const idx = this.trenchWriteIdx;
    this.trenchWriteIdx = (this.trenchWriteIdx + 1) % MAX_TRENCHES;
    const now = this.worldUniforms.uDomainTime.value;
    this.worldUniforms.uTrenchA.value[idx].set(start.x, start.z, now, Math.max(speed, 1));
    const styleCode = style === 'red' ? 2 : style === 'void' ? 1 : 0;
    this.worldUniforms.uTrenchB.value[idx].set(end.x, end.z, width, styleCode);
  }

  public clearGroundTrenches(): void {
    for (let i = 0; i < MAX_TRENCHES; i++) {
      this.worldUniforms.uTrenchA.value[i].set(0, 0, -999, 30);
    }
  }

  public pulseLight(pos: THREE.Vector3, colorHex: number, intensity: number): void {
    this.flashLight.position.set(pos.x, Math.max(2.6, pos.y + 2.2), pos.z);
    this.flashLight.color.setHex(colorHex);
    const capped = Math.min(13.5, intensity * 0.34);
    this.flashLightIntensity = Math.max(this.flashLightIntensity, capped);
    this.flashLight.intensity = this.flashLightIntensity;
  }

  /**
   * Updates the Live 12 Hz Flickering Anime Cursed-Energy / Flame Aura Cloak wrapping the Sorcerer.
   */
  public updateSorcererAura(
    pos: THREE.Vector3,
    cls: SorcererClass,
    intensity: number,
    dt: number,
  ): void {
    this.auraClock += dt;
    // Keep sorcerer crystal-clear while walking/idling — only manifest subtle inked aura when charging or in Domain!
    const activeAura = Math.max(0, (intensity - 0.52) / 0.65);
    this.sorcererAuraMesh.visible = activeAura > 0.02;
    if (!this.sorcererAuraMesh.visible) return;

    this.sorcererAuraMesh.position.set(pos.x, pos.y + 0.02, pos.z);
    this.sorcererAuraMesh.rotation.y += dt * (1.2 + activeAura * 2.0);
    const radial = 0.85 + activeAura * 0.36;
    const tall = 0.88 + activeAura * 0.38;
    this.sorcererAuraMesh.scale.set(radial, tall, radial);

    this.sorcererAuraMat.uniforms.uTime.value = this.auraClock;
    this.sorcererAuraMat.uniforms.uIntensity.value = activeAura * 0.58;
    if (cls === 'void') {
      // Sub-bloom crisp ink-edged azure/violet aura (zero blinding white glare on character!)
      this.sorcererAuraMat.uniforms.uCoreColor.value.copy(this.hdrCol(3.2, 5.2, 6.2));
      this.sorcererAuraMat.uniforms.uMidColor.value.copy(this.hdrCol(1.6, 0.45, 4.4));
    } else {
      this.sorcererAuraMat.uniforms.uCoreColor.value.copy(this.hdrCol(5.8, 4.2, 1.4));
      this.sorcererAuraMat.uniforms.uMidColor.value.copy(this.hdrCol(3.8, 0.9, 0.12));
    }
  }

  /**
   * Updates the Live 3D Hold-to-Charge Aim Path, Expanding Target Seal, Floating Hand Seal,
   * LMB Weapon/Singularity, Levitating Pebbles, Sculpted Molten Bow (Pyro Q),
   * Converging Orbs (Void Q), and Secondary RMB Charge Constructs!
   */
  public updateChargePreview(
    active: boolean,
    origin: THREE.Vector3,
    aimPoint: THREE.Vector3,
    tier: ChargeTier,
    progress: number,
    cls: SorcererClass,
    spell: SpellId | null,
    dt: number,
    domainActive = false,
  ): void {
    this.chargeRoot.visible = active;
    if (!active || !spell) {
      this.fugaBowGroup.visible = false;
      this.purpleChargeGroup.visible = false;
      this.pyroNovaChargeGroup.visible = false;
      this.redChargeGroup.visible = false;
      this.lmbChargeGroup.visible = false;
      return;
    }

    const time = this.worldUniforms.uDomainTime.value;
    const dx = aimPoint.x - origin.x;
    const dz = aimPoint.z - origin.z;
    const dist = Math.max(2.5, Math.hypot(dx, dz));
    const yaw = Math.atan2(dx, dz);

    // Path ribbon from caster to aim point
    const baseWidth = spell === 'fuga' ? 2.2 : spell === 'nova' ? 1.55 : 1.15;
    const ribbonWidth = baseWidth * (0.78 + tier * 0.24);
    this.pathRibbon.position.set(origin.x, 0.075, origin.z);
    this.pathRibbon.rotation.y = yaw;
    this.pathRibbon.scale.set(ribbonWidth, 1, dist);
    this.pathRibbonMat.uniforms.uTime.value = time;
    this.pathRibbonMat.uniforms.uTier.value = tier;
    this.pathRibbonMat.uniforms.uOpacity.value = 0.65 + progress * 0.35;

    if (domainActive) {
      if (cls === 'void') {
        // Inverted Unlimited Void charge ribbon: Pearl-Gold / Electric Cyan-White Negative!
        if (spell === 'nova') {
          this.pathRibbonMat.uniforms.uCoreColor.value.copy(this.hdrCol(3.2, 9.2, 9.8));
          this.pathRibbonMat.uniforms.uRimColor.value.copy(this.hdrCol(9.2, 6.2, 1.4));
          this.aimSealMat.color.copy(this.hdrCol(3.6, 9.0, 9.5));
        } else {
          this.pathRibbonMat.uniforms.uCoreColor.value.copy(this.hdrCol(9.8, 9.4, 8.2));
          this.pathRibbonMat.uniforms.uRimColor.value.copy(this.hdrCol(8.8, 6.2, 1.6));
          this.aimSealMat.color.copy(this.hdrCol(9.5, 8.2, 4.2));
        }
      } else {
        // Inverted Malevolent Shrine charge ribbon: Bone-Silver Negative & Arterial Blood-Crimson!
        this.pathRibbonMat.uniforms.uCoreColor.value.copy(this.hdrCol(9.4, 9.2, 9.6));
        this.pathRibbonMat.uniforms.uRimColor.value.copy(this.hdrCol(6.8, 0.32, 0.52));
        this.aimSealMat.color.copy(this.hdrCol(8.2, 0.55, 0.85));
      }
    } else if (cls === 'void') {
      if (spell === 'nova') {
        this.pathRibbonMat.uniforms.uCoreColor.value.copy(this.hdrCol(9.5, 5.2, 4.2));
        this.pathRibbonMat.uniforms.uRimColor.value.copy(this.hdrCol(4.8, 0.45, 0.55));
        this.aimSealMat.color.copy(this.hdrCol(5.5, 0.65, 0.6));
      } else if (spell === 'fuga') {
        this.pathRibbonMat.uniforms.uCoreColor.value.copy(this.hdrCol(8.5, 5.8, 10.0));
        this.pathRibbonMat.uniforms.uRimColor.value.copy(this.hdrCol(3.8, 0.6, 8.2));
        this.aimSealMat.color.copy(this.hdrCol(4.6, 1.2, 9.2));
      } else {
        this.pathRibbonMat.uniforms.uCoreColor.value.copy(this.hdrCol(6.2, 8.8, 10.0));
        this.pathRibbonMat.uniforms.uRimColor.value.copy(this.hdrCol(0.9, 3.2, 8.2));
        this.aimSealMat.color.copy(this.hdrCol(1.2, 4.2, 9.0));
      }
    } else {
      this.pathRibbonMat.uniforms.uCoreColor.value.copy(this.hdrCol(9.0, 7.2, 3.4));
      this.pathRibbonMat.uniforms.uRimColor.value.copy(this.hdrCol(4.5, 0.85, 0.14));
      this.aimSealMat.color.copy(this.hdrCol(5.2, 1.2, 0.22));
    }

    const sealRadius =
      (spell === 'fuga' ? 4.8 : spell === 'nova' ? 3.4 : 2.1) * (0.7 + tier * 0.28 + progress * 0.15);
    this.aimSeal.position.set(aimPoint.x, 0.09, aimPoint.z);
    this.aimSeal.scale.setScalar(sealRadius);
    this.aimSeal.rotation.y += dt * (1.8 + tier * 1.4);

    this.aimInnerRing.position.set(aimPoint.x, 0.11, aimPoint.z);
    this.aimInnerRing.scale.setScalar(sealRadius * (0.45 + 0.55 * progress));
    this.aimInnerRing.rotation.y -= dt * 3.5;

    // Levitating rubble rising around caster on Tier II+
    const showPebbles = progress > 0.15;
    for (let i = 0; i < this.levitatingPebbles.length; i++) {
      const p = this.levitatingPebbles[i];
      p.visible = showPebbles;
      if (!showPebbles) continue;
      const angle = (i / this.levitatingPebbles.length) * Math.PI * 2 + time * (1.6 + tier * 0.7);
      const orbitR = 1.65 + (i % 3) * 0.65 - progress * 0.35;
      const riseY = 0.25 + ((time * 1.4 + i * 0.37) % 1) * (1.4 + progress * 2.2);
      p.position.set(
        origin.x + Math.cos(angle) * orbitR,
        riseY,
        origin.z + Math.sin(angle) * orbitR,
      );
      p.rotation.x += dt * 3.2;
      p.rotation.y += dt * 2.4;
      p.scale.setScalar(0.55 + progress * 0.65);
    }

    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);

    // Floating vertical rotating magic-circle casting seal right in front of the sorcerer's hands
    this.castHandSeal.position.set(origin.x + fwdX * 1.15, 1.65, origin.z + fwdZ * 1.15);
    this.castHandSeal.rotation.set(0, yaw, time * (2.6 + tier * 1.5));
    this.castHandSeal.scale.setScalar((1.15 + progress * 0.95) * (spell === 'fuga' ? 1.35 : 0.92));
    this.castHandSealMat.color.copy(this.aimSealMat.color);

    // Primary LMB charge weapon / gravity lens
    const showLmb = spell === 'slash';
    this.lmbChargeGroup.visible = showLmb;
    if (showLmb) {
      this.lmbChargeGroup.position.set(origin.x + fwdX * 1.25, 1.55, origin.z + fwdZ * 1.25);
      this.lmbChargeGroup.rotation.y = yaw;
      this.lmbPyroBlade.visible = cls === 'pyro';
      this.lmbVoidOrb.visible = cls === 'void';
      if (cls === 'pyro') {
        (this.lmbPyroBlade.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
        this.lmbPyroBlade.rotation.set(0.35, -Math.PI / 2, time * 4.5);
        this.lmbPyroBlade.scale.setScalar(0.65 + progress * 0.72);
      } else {
        this.lmbVoidOrb.scale.setScalar(0.65 + progress * 0.75);
        this.lmbVoidRing.rotation.x += dt * 7.5;
        this.lmbVoidRing.rotation.y += dt * 6.0;
      }
    }

    // Sculpted 3D Molten Bow + spiraling ribbons for Pyro Q
    const showBow = cls === 'pyro' && spell === 'fuga';
    this.fugaBowGroup.visible = showBow;
    if (showBow) {
      this.fugaBowGroup.position.set(origin.x + fwdX * 0.85, 1.85, origin.z + fwdZ * 0.85);
      this.fugaBowGroup.rotation.y = yaw;
      const bowScale = 0.74 + progress * 0.62;
      this.fugaBowGroup.scale.setScalar(bowScale);

      const pull = -0.15 - progress * 1.15;
      this.bowArrowGroup.position.z = pull * 0.85;
      const posAttr = this.bowStringLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(1, 0, 0, pull);
      posAttr.needsUpdate = true;

      (this.bowHelixA.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
      (this.bowHelixB.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
      this.bowHelixA.rotation.y += dt * (4.5 + progress * 6.0);
      this.bowHelixB.rotation.y -= dt * (3.8 + progress * 5.0);
      const ringPulse = 0.52 + Math.sin(time * 14) * 0.14 + progress * 0.48;
      this.bowNockRing.scale.setScalar(ringPulse);
      this.bowNockRing.rotation.z += dt * 5.2;
    }

    // Dual Converging Azure & Crimson Orbs + 3 Tilted Sacred Math Rings for Void Q
    const showPurple = cls === 'void' && spell === 'fuga';
    this.purpleChargeGroup.visible = showPurple;
    if (showPurple) {
      this.purpleChargeGroup.position.set(origin.x + fwdX * 1.55, 2.05, origin.z + fwdZ * 1.55);
      this.purpleChargeGroup.rotation.y = yaw;

      const sep = Math.max(0.08, (1 - progress * 0.92) * 1.95);
      const spin = time * (5.2 + progress * 8.0);
      this.azureChargeOrb.position.set(-Math.cos(spin) * sep, Math.sin(spin) * sep * 0.45, 0);
      this.redChargeOrb.position.set(Math.cos(spin) * sep, -Math.sin(spin) * sep * 0.45, 0);

      (this.azureChargeOrb.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
      (this.redChargeOrb.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
      (this.purpleSingularityCore.material as THREE.ShaderMaterial).uniforms.uTime.value = time;

      const singScale = progress > 0.32 ? ((progress - 0.32) / 0.68) * 1.22 : 0.01;
      this.purpleSingularityCore.scale.setScalar(Math.max(0.01, singScale));
      this.purpleEventCore.scale.setScalar(Math.max(0.01, singScale * 0.58));

      this.purpleSacredRing1.rotation.z += dt * (2.6 + progress * 4.5);
      this.purpleSacredRing1.scale.setScalar(2.6 + progress * 1.75);
      this.purpleSacredRing2.rotation.z -= dt * (3.8 + progress * 5.5);
      this.purpleSacredRing2.rotation.y += dt * 1.8;
      this.purpleSacredRing2.scale.setScalar(2.0 + progress * 1.4);
      this.purpleSacredRing3.rotation.x += dt * (3.2 + progress * 4.0);
      this.purpleSacredRing3.rotation.z += dt * 2.8;
      this.purpleSacredRing3.scale.setScalar(1.7 + progress * 1.25);

      this.chargeArcAccum += dt;
      if (this.chargeArcAccum >= 1 / 12) {
        this.chargeArcAccum = 0;
        const arcAttr = this.chargeArcLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        const aPos = this.azureChargeOrb.position;
        const rPos = this.redChargeOrb.position;
        for (let i = 0; i < 9; i++) {
          const f = i / 8;
          const jitter = i === 0 || i === 8 ? 0 : (0.24 + progress * 0.42);
          arcAttr.setXYZ(
            i,
            THREE.MathUtils.lerp(aPos.x, rPos.x, f) + (Math.random() - 0.5) * jitter,
            THREE.MathUtils.lerp(aPos.y, rPos.y, f) + (Math.random() - 0.5) * jitter,
            THREE.MathUtils.lerp(aPos.z, rPos.z, f) + (Math.random() - 0.5) * jitter,
          );
        }
        arcAttr.needsUpdate = true;
      }
    }

    // Pyro Secondary (RMB) orbiting cinder spheres
    const showPyroNova = cls === 'pyro' && spell === 'nova';
    this.pyroNovaChargeGroup.visible = showPyroNova;
    if (showPyroNova) {
      this.pyroNovaChargeGroup.position.set(origin.x + fwdX * 1.1, 1.9, origin.z + fwdZ * 1.1);
      for (let i = 0; i < this.pyroNovaOrbs.length; i++) {
        const orb = this.pyroNovaOrbs[i];
        orb.visible = i < tier;
        const a = (i / Math.max(1, tier)) * Math.PI * 2 + time * 6.5;
        const r = 0.55 + progress * 0.45;
        orb.position.set(Math.cos(a) * r, Math.sin(a * 1.5) * 0.28, Math.sin(a) * r);
        orb.scale.setScalar(0.28 + progress * 0.26);
        (orb.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
      }
    }

    // Void Secondary (RMB — Reversal: Red) vibrating compressed crimson singularity
    const showRedCharge = cls === 'void' && spell === 'nova';
    this.redChargeGroup.visible = showRedCharge;
    if (showRedCharge) {
      const jitter = (0.04 + progress * 0.08);
      this.redChargeGroup.position.set(
        origin.x + fwdX * 1.45 + (Math.random() - 0.5) * jitter,
        1.95 + (Math.random() - 0.5) * jitter,
        origin.z + fwdZ * 1.45 + (Math.random() - 0.5) * jitter,
      );
      this.redChargeCore.scale.setScalar(0.32 + progress * 0.34);
      (this.redChargeCore.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
      const contract = 1.25 - progress * 0.55;
      this.redChargeRing1.scale.setScalar(contract);
      this.redChargeRing1.rotation.x += dt * 8.5;
      this.redChargeRing1.rotation.y += dt * 6.0;
      this.redChargeRing2.scale.setScalar(contract * 1.18);
      this.redChargeRing2.rotation.y -= dt * 9.0;
      this.redChargeRing2.rotation.z += dt * 7.5;
    }
  }

  // =========================================================================
  // SCULPTED SAKUGA BUILDING BLOCKS
  // =========================================================================

  /**
   * 130ms Sakuga Anticipation Implosion Beat:
   * Violent inward vacuum needles + collapsing black-rimmed compression ring + razor horizon slit!
   */
  public spawnImplosionBeat(
    pos: THREE.Vector3,
    radius: number,
    style: VfxStyle,
    onPeak: () => void,
    duration = 0.135,
  ): void {
    const pal = this.getPalette(style);

    // 1. Violent inward-sucking GPU velocity-stretched spark needles!
    this.gpuStorm.triggerBurst(
      new THREE.Vector3(pos.x, Math.max(1.2, pos.y + 1.0), pos.z),
      0.95,
      style,
      duration + 0.04,
      true,
    );

    // 2. Collapsing pitch-black-bordered compression ring shrinking into the pinpoint
    const ringMat = createInkRibbonMaterial(pal.core, pal.mid, 5.0, true);
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.set(pos.x, Math.max(0.25, pos.y + 0.2), pos.z);
    ring.scale.setScalar(radius * 1.1);
    this.scene.add(ring);

    // 3. Billboarded horizontal Sakuga ignition lens-slit pinching tight across the blast center!
    const slitMat = createHorizonSlitMaterial(pal.core, pal.mid);
    const slit = new THREE.Mesh(this.planeGeo, slitMat);
    slit.position.set(pos.x, Math.max(1.6, pos.y + 1.4), pos.z);
    slit.scale.set(radius * 2.2, radius * 0.9, 1);
    this.scene.add(slit);

    let fired = false;
    this.effects.push({
      mesh: ring,
      age: 0,
      duration,
      disposeOnEnd: true,
      critical: true,
      update: (t) => {
        ringMat.uniforms.uTime.value = t * duration;
        const shrink = Math.max(0.06, 1.0 - Math.pow(t, 1.8));
        ring.scale.setScalar(radius * 1.15 * shrink);
        ring.rotation.y += 0.25;
        ringMat.uniforms.uOpacity.value = 0.92;
        if (t >= 0.95 && !fired) {
          fired = true;
          onPeak();
        }
      },
    });

    this.effects.push({
      mesh: slit,
      age: 0,
      duration: duration + 0.04,
      disposeOnEnd: true,
      update: (t) => {
        slit.quaternion.copy(this.camera.quaternion);
        slitMat.uniforms.uPinch.value = Math.min(1, t * 1.25);
        const w = radius * (1.2 + Math.sin(t * Math.PI) * 1.5);
        const h = radius * (0.95 - t * 0.55);
        slit.scale.set(w, Math.max(0.25, h), 1);
        slitMat.uniforms.uOpacity.value = t < 0.85 ? 0.96 : (1 - t) / 0.15;
      },
    });
  }

  /**
   * 5-Lobe Clustered Billowing Anime Fireball (NormalBlending + internal hand-inked band cracks).
   * Completely eliminates the "single flat round sphere" look!
   */
  public spawnBillowingFireball(
    center: THREE.Vector3,
    radius: number,
    duration: number,
    style: VfxStyle,
    darkCoreCenter = false,
  ): void {
    const pal = this.getPalette(style);
    const group = new THREE.Group();
    group.position.set(center.x, Math.max(1.1, center.y + 0.9), center.z);

    const lobeDefs = [
      { ox: 0, oy: 0.1, oz: 0, s: 1.0, delay: 0.0, rotS: 0.3 },
      { ox: 0.44, oy: -0.05, oz: 0.28, s: 0.72, delay: 0.04, rotS: -0.5 },
      { ox: -0.42, oy: 0.18, oz: 0.24, s: 0.68, delay: 0.07, rotS: 0.45 },
      { ox: 0.12, oy: 0.48, oz: -0.34, s: 0.76, delay: 0.09, rotS: -0.35 },
      { ox: -0.25, oy: -0.1, oz: -0.4, s: 0.66, delay: 0.06, rotS: 0.4 },
    ];

    const lobeMeshes: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; def: typeof lobeDefs[0] }[] = [];
    for (let i = 0; i < lobeDefs.length; i++) {
      const def = lobeDefs[i];
      const mat = createAnimeVfxMaterial({
        noiseMap: this.noiseMap,
        coreColor: pal.core,
        midColor: pal.mid,
        rimColor: pal.rim,
        scrollSpeed: new THREE.Vector2(i % 2 === 0 ? 0.45 : -0.45, -2.5),
        uvScale: new THREE.Vector2(2.6 + i * 0.2, 2.6 + i * 0.2),
        displacement: 0.36 + (i === 0 ? 0.06 : 0),
        inkOutline: true,
        additive: false,
        steppedFps: 12,
      });
      const mesh = new THREE.Mesh(i === 0 ? this.sphereGeo : this.lowSphereGeo, mat);
      mesh.position.set(def.ox * radius * 0.55, def.oy * radius * 0.5, def.oz * radius * 0.55);
      mesh.scale.setScalar(0.05);
      group.add(mesh);
      lobeMeshes.push({ mesh, mat, def });
    }

    let eventHorizon: THREE.Mesh | null = null;
    if (darkCoreCenter) {
      eventHorizon = new THREE.Mesh(
        this.lowSphereGeo,
        new THREE.MeshBasicMaterial({ color: 0x05020d }),
      );
      eventHorizon.scale.setScalar(0.1);
      group.add(eventHorizon);
    }

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        for (const l of lobeMeshes) {
          const lt = THREE.MathUtils.clamp((t - l.def.delay) / (1 - l.def.delay), 0, 1);
          l.mat.uniforms.uTime.value = t * duration;
          const grow = 0.28 + Math.pow(lt, 0.35) * (radius * 0.88 * l.def.s);
          l.mesh.scale.set(grow, grow * 0.92, grow);
          l.mesh.rotation.y += dt * l.def.rotS;
          l.mat.uniforms.uDissolve.value = 0.06 + Math.pow(lt, 1.38) * 0.92;
          l.mat.uniforms.uOpacity.value = 1 - Math.pow(lt, 1.85);
        }
        if (eventHorizon) {
          const es = radius * 0.44 * Math.sin(Math.min(1, t * 1.25) * Math.PI);
          eventHorizon.scale.setScalar(Math.max(0.01, es));
        }
      },
    });
  }

  /**
   * Rolling 3D Vortex Torus Ring — UV scrolls continuously inside-out for
   * ground-hugging Mach-stem dust skirts AND mushroom cloud vortex crowns!
   */
  public spawnVortexTorus(
    center: THREE.Vector3,
    maxRadius: number,
    duration: number,
    style: VfxStyle,
    darkAsh: boolean,
    riseY = 0,
  ): void {
    const pal = this.getPalette(style);
    const mat = createAnimeVfxMaterial({
      noiseMap: this.noiseMap,
      coreColor: darkAsh ? pal.mid : pal.core,
      midColor: darkAsh ? pal.rim : pal.mid,
      rimColor: pal.rim,
      scrollSpeed: new THREE.Vector2(0.18, -3.4),
      uvScale: new THREE.Vector2(4.2, 2.2),
      displacement: darkAsh ? 0.24 : 0.2,
      fresnelPower: 2.0,
      darkSmoke: darkAsh,
      inkOutline: !darkAsh,
      additive: false,
      depthWrite: darkAsh,
      steppedFps: 12,
    });

    const torus = new THREE.Mesh(this.torusVortexGeo, mat);
    torus.position.set(center.x, Math.max(0.42, center.y), center.z);
    torus.scale.setScalar(0.35);
    this.scene.add(torus);

    this.effects.push({
      mesh: torus,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        mat.uniforms.uTime.value = t * duration;
        const r = 0.45 + Math.pow(t, 0.42) * maxRadius;
        const thickY = r * (darkAsh ? 0.42 : 0.36) * (1 - t * 0.25);
        torus.scale.set(r, thickY, r);
        torus.position.y += riseY * dt * (1 - t * 0.5);
        torus.rotation.y += dt * 0.45;
        mat.uniforms.uDissolve.value = 0.08 + Math.pow(t, 1.45) * 0.9;
        mat.uniforms.uOpacity.value = 1 - Math.pow(t, 1.9);
      },
    });
  }

  /**
   * Ring of Jagged Tilted Basalt Crater Slabs bursting diagonally out of the courtyard stone!
   */
  public spawnCraterSlabs(
    center: THREE.Vector3,
    radius: number,
    count: number,
    style: VfxStyle,
    duration = 1.45,
  ): void {
    const actualCount = this.isSoftwareGl ? Math.max(5, Math.floor(count * 0.65)) : count;
    const pal = this.getPalette(style);
    const group = new THREE.Group();
    group.position.set(center.x, 0, center.z);

    const slabMat = new THREE.MeshStandardMaterial({
      color: 0x1a1521,
      roughness: 0.78,
      metalness: 0.22,
      emissive: pal.emissiveHex,
      emissiveIntensity: 0.72,
    });

    const slabs: { mesh: THREE.Mesh; targetY: number; tiltOut: number }[] = [];
    for (let i = 0; i < actualCount; i++) {
      const a = (i / actualCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const dist = radius * (0.48 + Math.random() * 0.28);
      const slab = new THREE.Mesh(this.craterSlabGeo, slabMat);
      const sx = 0.7 + Math.random() * 0.85;
      const sy = 0.75 + Math.random() * 0.95;
      slab.scale.set(sx, sy, sx * 0.62);
      slab.position.set(Math.cos(a) * dist, -1.5, Math.sin(a) * dist);
      // Point outward away from crater center and tilt dramatically
      slab.rotation.y = -a + Math.PI / 2;
      const tiltOut = 0.48 + Math.random() * 0.36;
      slab.rotation.x = tiltOut;
      slab.rotation.z = (Math.random() - 0.5) * 0.35;
      group.add(slab);
      slabs.push({ mesh: slab, targetY: sy * 0.62, tiltOut });
    }

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        // Burst up instantaneously (0..0.12), hold dramatic silhouette (0.12..0.72), sink back (0.72..1.0)
        const rise = t < 0.12 ? Math.pow(t / 0.12, 0.45) : t < 0.72 ? 1.0 : Math.max(0, 1 - (t - 0.72) / 0.28);
        slabMat.emissiveIntensity = 0.85 * Math.max(0, 1 - t * 1.1);
        for (const s of slabs) {
          s.mesh.position.y = THREE.MathUtils.lerp(-1.4, s.targetY, rise);
        }
      },
    });
  }

  /**
   * Radial Voronoi & Spoke Fault-Line Ground Caldera Fracture Decal!
   * Etches jagged black-charred obsidian fractures with glowing molten/void fissures
   * that cool radially from the rim inward over ~5.5 seconds.
   */
  public spawnGroundFracture(
    center: THREE.Vector3,
    radius: number,
    style: VfxStyle,
    duration = 5.6,
  ): void {
    const pal = this.getPalette(style);
    const mat = createGroundFractureMaterial(pal.core, pal.mid, pal.rim);
    const mesh = new THREE.Mesh(this.planeGeo, mat);
    mesh.rotation.set(-Math.PI / 2, Math.random() * Math.PI * 2, 0);
    mesh.position.set(center.x, 0.045, center.z);
    const targetDiam = radius * 2.35;
    mesh.scale.setScalar(targetDiam * 0.25);
    this.scene.add(mesh);

    this.effects.push({
      mesh,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        const snap = t < 0.04 ? Math.pow(t / 0.04, 0.45) : 1.0;
        mesh.scale.setScalar(targetDiam * (0.28 + snap * 0.72));
        mat.uniforms.uCool.value = Math.min(1.0, Math.pow(t, 0.85));
        mat.uniforms.uOpacity.value = t < 0.72 ? 0.96 : Math.max(0, 0.96 * (1 - (t - 0.72) / 0.28));
      },
    });
  }

  /**
   * Sculpted 12-Petal Serrated Upward-Curling Sakuga Impact / Flame Crown!
   * Erupts around ground zero with hard-stepped ink-outlined cel bands (NormalBlending).
   */
  public spawnImpactCrown(
    center: THREE.Vector3,
    maxRadius: number,
    maxHeight: number,
    duration: number,
    style: VfxStyle,
  ): void {
    const pal = this.getPalette(style);
    const mat = createAnimeVfxMaterial({
      noiseMap: this.noiseMap,
      coreColor: pal.core,
      midColor: pal.mid,
      rimColor: pal.rim,
      scrollSpeed: new THREE.Vector2(0.18, -3.6),
      uvScale: new THREE.Vector2(3.6, 2.0),
      displacement: 0.16,
      inkOutline: true,
      additive: false,
      steppedFps: 12,
    });
    const crown = new THREE.Mesh(this.flameCrownGeo, mat);
    crown.position.set(center.x, 0.02, center.z);
    crown.rotation.y = Math.random() * Math.PI * 2;
    crown.scale.set(0.3, 0.2, 0.3);
    this.scene.add(crown);

    this.effects.push({
      mesh: crown,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        mat.uniforms.uTime.value = t * duration;
        const flare = Math.pow(t, 0.36);
        const r = maxRadius * (0.32 + flare * 0.88);
        const h = maxHeight * (0.35 + Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.65) * 0.82);
        crown.scale.set(r, h, r);
        crown.rotation.y += dt * 0.55;
        mat.uniforms.uDissolve.value = 0.06 + Math.pow(t, 1.38) * 0.9;
        mat.uniforms.uOpacity.value = 1 - Math.pow(t, 1.75);
      },
    });
  }

  /**
   * Shrine of Ash Ambient Detail: Rising Volcanic Cinder Embers + Occasional Mid-Air Crimson Dismantle Glints!
   */
  public spawnShrineAshDrift(center: THREE.Vector3): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 3.5 + Math.random() * 24;
    const x = center.x + Math.cos(angle) * dist;
    const z = center.z + Math.sin(angle) * dist;

    // 1. Rising glowing volcanic ash wisp
    const cinderMat = new THREE.MeshBasicMaterial({
      color: Math.random() > 0.4 ? this.hdrCol(9.4, 3.8, 0.65) : 0x160a0d,
      transparent: true,
      opacity: 0.85,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const wisp = new THREE.Mesh(this.planeGeo, cinderMat);
    wisp.position.set(x, 0.35 + Math.random() * 1.6, z);
    const sz = 0.16 + Math.random() * 0.28;
    wisp.scale.set(sz, sz * (1.8 + Math.random() * 1.4), 1);
    this.scene.add(wisp);

    const vx = (Math.random() - 0.5) * 2.2;
    const vz = (Math.random() - 0.5) * 2.2;
    const vy = 2.6 + Math.random() * 2.8;

    this.effects.push({
      mesh: wisp,
      age: 0,
      duration: 1.55,
      disposeOnEnd: true,
      update: (t, dt) => {
        wisp.position.x += vx * dt;
        wisp.position.y += vy * dt;
        wisp.position.z += vz * dt;
        wisp.quaternion.copy(this.camera.quaternion);
        wisp.rotateZ(t * 4.2);
        cinderMat.opacity = Math.sin(t * Math.PI) * 0.85;
      },
    });

    // 2. Occasional distant mid-air crimson Dismantle cross-slash glint in the Shrine air!
    if (Math.random() < 0.28) {
      this.spawnDomainSlash(new THREE.Vector3(x, 1.4 + Math.random() * 3.8, z), 'pyro');
    }
  }

  /**
   * Twin Counter-Rotating Corkscrew 3D Helix Ribbons climbing rapidly around pillars & columns!
   */
  public spawnHelixColumns(
    center: THREE.Vector3,
    radius: number,
    height: number,
    duration: number,
    style: VfxStyle,
  ): void {
    const pal = this.getPalette(style);
    const secondCore = style === 'void' ? this.hdrCol(5.4, 8.8, 10.0) : pal.core;
    const secondMid = style === 'void' ? this.hdrCol(1.0, 3.6, 7.6) : pal.mid;

    const matA = createInkRibbonMaterial(pal.core, pal.mid, 4.8, false);
    const matB = createInkRibbonMaterial(secondCore, secondMid, 4.4, true);

    const meshA = new THREE.Mesh(this.helixRibbonGeoA, matA);
    meshA.position.set(center.x, 0.2, center.z);
    this.scene.add(meshA);

    const meshB = new THREE.Mesh(this.helixRibbonGeoB, matB);
    meshB.position.set(center.x, 0.2, center.z);
    this.scene.add(meshB);

    this.effects.push({
      mesh: meshA,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        matA.uniforms.uTime.value = t * duration;
        const r = radius * (0.65 + Math.pow(t, 0.45) * 0.65);
        const h = height * Math.min(1, t / 0.18);
        meshA.scale.set(r, h, r);
        meshA.rotation.y += dt * 4.2;
        matA.uniforms.uHead.value = Math.min(1.0, t * 5.2);
        matA.uniforms.uTail.value = Math.max(0.0, (t - 0.32) * 1.48);
        matA.uniforms.uOpacity.value = 1 - Math.pow(t, 1.75);
      },
    });

    this.effects.push({
      mesh: meshB,
      age: 0,
      duration: duration * 0.92,
      disposeOnEnd: true,
      update: (t, dt) => {
        matB.uniforms.uTime.value = t * duration * 0.92;
        const r = radius * (0.8 + Math.pow(t, 0.45) * 0.72);
        const h = height * Math.min(1, t / 0.2);
        meshB.scale.set(r, h, r);
        meshB.rotation.y -= dt * 3.8;
        matB.uniforms.uHead.value = Math.min(1.0, t * 4.8);
        matB.uniforms.uTail.value = Math.max(0.0, (t - 0.28) * 1.42);
        matB.uniforms.uOpacity.value = 1 - Math.pow(t, 1.7);
      },
    });
  }

  /**
   * Whipping Black-Core Sakuga Calligraphy Brush-Stroke Arcs orbiting explosion perimeters!
   */
  public spawnCalligraphyArcs(
    center: THREE.Vector3,
    radius: number,
    count: number,
    style: VfxStyle,
    duration = 0.58,
  ): void {
    const pal = this.getPalette(style);
    const actualCount = this.isSoftwareGl ? Math.max(2, Math.floor(count * 0.65)) : count;
    for (let i = 0; i < actualCount; i++) {
      const mat = createInkRibbonMaterial(pal.core, pal.mid, 5.5, true);
      const arc = new THREE.Mesh(this.calligraphyArcGeo, mat);
      arc.position.set(center.x, Math.max(0.9, center.y + 0.6 + i * 0.65), center.z);
      arc.rotation.set(
        (Math.random() - 0.5) * 1.15,
        (i / actualCount) * Math.PI * 2 + Math.random() * 0.4,
        (Math.random() - 0.5) * 0.85,
      );
      const baseR = radius * (0.72 + Math.random() * 0.42);
      const spinDir = i % 2 === 0 ? 1 : -1;
      arc.scale.setScalar(baseR * 0.5);
      this.scene.add(arc);

      const dur = duration * (0.85 + Math.random() * 0.35);
      this.effects.push({
        mesh: arc,
        age: 0,
        duration: dur,
        disposeOnEnd: true,
        update: (t, dt) => {
          mat.uniforms.uTime.value = t * dur;
          arc.scale.setScalar(baseR * (0.55 + Math.pow(t, 0.35) * 0.65));
          arc.rotation.y += dt * 4.8 * spinDir;
          mat.uniforms.uHead.value = Math.min(1.0, t * 4.5);
          mat.uniforms.uTail.value = Math.max(0.0, (t - 0.25) * 1.38);
          mat.uniforms.uOpacity.value = 1 - Math.pow(t, 1.8);
        },
      });
    }
  }

  /**
   * Pure-math 4-point HDR Anime Star Flash billboarded to camera.
   */
  public spawnStarFlash(
    pos: THREE.Vector3,
    maxScale: number,
    duration: number,
    style: SorcererClass,
    crimsonOverride = false,
  ): void {
    const core = crimsonOverride
      ? this.hdrCol(10.0, 7.2, 6.2)
      : style === 'void'
        ? this.hdrCol(8.8, 8.2, 10.0)
        : this.hdrCol(10.0, 9.2, 6.5);
    const rim = crimsonOverride
      ? this.hdrCol(6.5, 0.55, 0.45)
      : style === 'void'
        ? this.hdrCol(4.2, 1.2, 9.5)
        : this.hdrCol(6.5, 1.85, 0.25);

    const clampedMax = Math.min(maxScale, 11.2);
    const mat = createStarFlashMaterial(core, rim);
    const mesh = new THREE.Mesh(this.planeGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(clampedMax * 0.35);
    this.scene.add(mesh);

    this.effects.push({
      mesh,
      age: 0,
      duration: duration * 0.8,
      disposeOnEnd: true,
      update: (t) => {
        mesh.quaternion.copy(this.camera.quaternion);
        mesh.rotateZ(t * 0.65);
        const pop = t < 0.2 ? 0.3 + (t / 0.2) * 0.72 : Math.max(0.01, 1.02 * (1 - (t - 0.2) / 0.8));
        mesh.scale.setScalar(clampedMax * pop);
        mat.uniforms.uOpacity.value = Math.max(0, (1 - t * t) * 0.68);
      },
    });
  }

  /**
   * Solid opaque pitch-black anime cel smoke puffs with razor-thin fiery/violet rims & ink folds.
   */
  public spawnDarkSmokeCluster(
    center: THREE.Vector3,
    count: number,
    spreadRadius: number,
    style: SorcererClass,
    riseSpeed = 3.2,
    puffScale = 1.65,
  ): void {
    const actualCount = Math.min(4, this.isSoftwareGl ? Math.max(2, Math.floor(count * 0.5)) : count);
    const coreRim = style === 'void'
      ? this.hdrCol(4.5, 2.2, 8.5)
      : this.hdrCol(6.5, 2.4, 0.35);
    const midRim = style === 'void'
      ? this.hdrCol(2.2, 0.55, 5.2)
      : this.hdrCol(3.4, 0.55, 0.08);
    const outerRim = style === 'void'
      ? this.hdrCol(0.55, 0.16, 1.65)
      : this.hdrCol(0.95, 0.14, 0.04);

    const cappedPuff = Math.min(puffScale, 2.35);
    for (let i = 0; i < actualCount; i++) {
      const mat = createAnimeVfxMaterial({
        noiseMap: this.noiseMap,
        coreColor: coreRim,
        midColor: midRim,
        rimColor: outerRim,
        scrollSpeed: new THREE.Vector2(0.15, -0.85),
        uvScale: new THREE.Vector2(2.4, 2.4),
        displacement: 0.28,
        fresnelPower: 2.1,
        darkSmoke: true,
        additive: false,
        depthWrite: true,
        steppedFps: 12.0,
      });

      const puff = new THREE.Mesh(this.lowSphereGeo, mat);
      const a = (i / actualCount) * Math.PI * 2 + Math.random() * 0.55;
      const r = spreadRadius * (0.48 + Math.random() * 0.65);
      const initY = Math.min(13.0, Math.max(0.45, center.y + (Math.random() - 0.2) * 1.2));
      puff.position.set(center.x + Math.cos(a) * r, initY, center.z + Math.sin(a) * r);
      const baseS = cappedPuff * (0.68 + Math.random() * 0.58);
      puff.scale.setScalar(baseS * 0.3);
      this.scene.add(puff);

      const driftX = Math.cos(a) * (1.8 + Math.random() * 2.4);
      const driftZ = Math.sin(a) * (1.8 + Math.random() * 2.4);
      const upV = Math.min(riseSpeed, 2.8) * (0.72 + Math.random() * 0.5);
      const dur = 0.95 + Math.random() * 0.6;

      this.effects.push({
        mesh: puff,
        age: 0,
        duration: dur,
        disposeOnEnd: true,
        update: (t, dt) => {
          mat.uniforms.uTime.value = t * dur;
          const expand = Math.pow(t, 0.35);
          puff.scale.setScalar(baseS * (0.45 + expand * 0.95));
          puff.position.x += driftX * dt * (1 - t * 0.6);
          puff.position.z += driftZ * dt * (1 - t * 0.6);
          puff.position.y += upV * dt * (1 - t * 0.4);
          mat.uniforms.uDissolve.value = 0.08 + Math.pow(t, 1.5) * 0.92;
          mat.uniforms.uOpacity.value = 1 - Math.pow(t, 2.2);
        },
      });
    }
  }

  /**
   * Dual-Layer Black-Core 12 Hz Jagged 3D Ink-Lightning Bolts!
   * Renders BOTH a pitch-black outer ink ribbon (NormalBlending) and a razor electric inner core
   * so lightning reads dramatically like Black Flash / JJK even over blazing fireballs!
   */
  public spawnJaggedLightning(
    center: THREE.Vector3,
    radius: number,
    height: number,
    boltCount: number,
    style: VfxStyle,
    duration = 0.65,
  ): void {
    while (this.lightningPool.length >= MAX_ACTIVE_LIGHTNING) {
      const oldest = this.lightningPool.shift();
      if (oldest) {
        this.scene.remove(oldest.inkMesh);
        this.scene.remove(oldest.coreMesh);
        oldest.inkMesh.geometry.dispose();
        oldest.inkMat.dispose();
        oldest.coreMesh.geometry.dispose();
        oldest.coreMat.dispose();
      }
    }

    const cappedBolts = Math.min(boltCount, 6);
    const segmentsPerBolt = 7;
    const totalQuads = cappedBolts * segmentsPerBolt;

    const inkPositions = new Float32Array(totalQuads * 6 * 3);
    const inkGeo = new THREE.BufferGeometry();
    inkGeo.setAttribute('position', new THREE.BufferAttribute(inkPositions, 3));
    const inkMat = new THREE.MeshBasicMaterial({
      color: 0x06030b,
      transparent: true,
      opacity: 0.94,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const inkMesh = new THREE.Mesh(inkGeo, inkMat);
    inkMesh.frustumCulled = false;
    inkMesh.renderOrder = 10;
    this.scene.add(inkMesh);

    const corePositions = new Float32Array(totalQuads * 6 * 3);
    const coreGeo = new THREE.BufferGeometry();
    coreGeo.setAttribute('position', new THREE.BufferAttribute(corePositions, 3));
    const color =
      style === 'red'
        ? this.hdrCol(9.5, 2.2, 2.0)
        : style === 'void'
          ? this.hdrCol(4.8, 7.6, 9.6)
          : this.hdrCol(9.6, 6.8, 2.4);
    const coreMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.96,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.frustumCulled = false;
    coreMesh.renderOrder = 11;
    this.scene.add(coreMesh);

    const inst: JaggedLightningInstance = {
      inkMesh,
      inkMat,
      coreMesh,
      coreMat,
      center: center.clone(),
      radius,
      height,
      boltCount: cappedBolts,
      segmentsPerBolt,
      width: Math.min(0.145, Math.max(0.068, radius * 0.02)),
      age: 0,
      duration,
      stepAccum: 1,
    };
    this.rebuildLightningVertices(inst);
    this.lightningPool.push(inst);
  }

  private rebuildLightningVertices(inst: JaggedLightningInstance): void {
    const inkAttr = inst.inkMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const coreAttr = inst.coreMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const inkArr = inkAttr.array as Float32Array;
    const coreArr = coreAttr.array as Float32Array;
    let ptr = 0;

    for (let b = 0; b < inst.boltCount; b++) {
      const a0 = Math.random() * Math.PI * 2;
      const a1 = a0 + (Math.random() - 0.5) * 1.25;
      const r0 = inst.radius * (0.25 + Math.random() * 0.65);
      const r1 = inst.radius * (0.35 + Math.random() * 0.85);
      let px = inst.center.x + Math.cos(a0) * r0;
      let py = Math.max(0.15, inst.center.y + Math.random() * 0.7);
      let pz = inst.center.z + Math.sin(a0) * r0;

      const tx = inst.center.x + Math.cos(a1) * r1;
      const ty = inst.center.y + inst.height * (0.45 + Math.random() * 0.55);
      const tz = inst.center.z + Math.sin(a1) * r1;

      for (let s = 1; s <= inst.segmentsPerBolt; s++) {
        const f = s / inst.segmentsPerBolt;
        const j = s === inst.segmentsPerBolt ? 0 : inst.radius * 0.3;
        const nx = THREE.MathUtils.lerp(px, tx, f) + (Math.random() - 0.5) * j;
        const ny = THREE.MathUtils.lerp(py, ty, f) + (Math.random() - 0.5) * j * 0.42;
        const nz = THREE.MathUtils.lerp(pz, tz, f) + (Math.random() - 0.5) * j;

        const wCore = inst.width * (1.15 - f * 0.75);
        const wInk = wCore * 2.35;

        const dx = nx - px;
        const dz = nz - pz;
        const len = Math.max(0.01, Math.hypot(dx, dz));
        const perpX = -dz / len;
        const perpZ = dx / len;

        const cx = perpX * wCore;
        const cz = perpZ * wCore;
        const cy = wCore * 0.45;

        const ix = perpX * wInk;
        const iz = perpZ * wInk;
        const iy = wInk * 0.45;

        // Write core quad
        coreArr[ptr] = px - cx; coreArr[ptr + 1] = py - cy; coreArr[ptr + 2] = pz - cz;
        coreArr[ptr + 3] = px + cx; coreArr[ptr + 4] = py + cy; coreArr[ptr + 5] = pz + cz;
        coreArr[ptr + 6] = nx + cx * 0.7; coreArr[ptr + 7] = ny + cy * 0.7; coreArr[ptr + 8] = nz + cz * 0.7;
        coreArr[ptr + 9] = px - cx; coreArr[ptr + 10] = py - cy; coreArr[ptr + 11] = pz - cz;
        coreArr[ptr + 12] = nx + cx * 0.7; coreArr[ptr + 13] = ny + cy * 0.7; coreArr[ptr + 14] = nz + cz * 0.7;
        coreArr[ptr + 15] = nx - cx * 0.7; coreArr[ptr + 16] = ny - cy * 0.7; coreArr[ptr + 17] = nz - cz * 0.7;

        // Write wider black ink border quad slightly behind
        inkArr[ptr] = px - ix; inkArr[ptr + 1] = py - iy - 0.02; inkArr[ptr + 2] = pz - iz;
        inkArr[ptr + 3] = px + ix; inkArr[ptr + 4] = py + iy - 0.02; inkArr[ptr + 5] = pz + iz;
        inkArr[ptr + 6] = nx + ix * 0.72; inkArr[ptr + 7] = ny + iy * 0.72 - 0.02; inkArr[ptr + 8] = nz + iz * 0.72;
        inkArr[ptr + 9] = px - ix; inkArr[ptr + 10] = py - iy - 0.02; inkArr[ptr + 11] = pz - iz;
        inkArr[ptr + 12] = nx + ix * 0.72; inkArr[ptr + 13] = ny + iy * 0.72 - 0.02; inkArr[ptr + 14] = nz + iz * 0.72;
        inkArr[ptr + 15] = nx - ix * 0.72; inkArr[ptr + 16] = ny - iy * 0.72 - 0.02; inkArr[ptr + 17] = nz - iz * 0.72;

        ptr += 18;
        px = nx;
        py = ny;
        pz = nz;
      }
    }
    inkAttr.needsUpdate = true;
    coreAttr.needsUpdate = true;
  }

  /**
   * Expanding Fresnel air-refraction dome shell.
   */
  public spawnShockwaveDome(
    pos: THREE.Vector3,
    maxRadius: number,
    duration: number,
    style: SorcererClass,
    crimsonOverride = false,
  ): void {
    const core = crimsonOverride
      ? this.hdrCol(9.5, 4.5, 3.8)
      : style === 'void'
        ? this.hdrCol(5.5, 7.8, 10.0)
        : this.hdrCol(9.5, 7.6, 4.2);
    const mid = crimsonOverride
      ? this.hdrCol(5.2, 0.55, 0.45)
      : style === 'void'
        ? this.hdrCol(3.2, 0.85, 7.2)
        : this.hdrCol(5.5, 1.5, 0.2);

    const domeMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: core },
        uRim: { value: mid },
        uOpacity: { value: 0.75 },
      },
      vertexShader: `
        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform vec3 uRim;
        uniform float uOpacity;
        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        void main() {
          vec3 vd = normalize(cameraPosition - vWorldPos);
          float f = pow(max(0.0001, clamp(1.0 - abs(dot(normalize(vNormalWorld), vd)), 0.0, 1.0)), 3.0);
          float rimMask = smoothstep(0.16, 0.62, f);
          if (rimMask < 0.02) discard;
          vec3 col = mix(uRim, uColor, smoothstep(0.45, 0.85, f));
          gl_FragColor = vec4(col, rimMask * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });

    const cappedRadius = Math.min(maxRadius, 14.5);
    const dome = new THREE.Mesh(this.sphereGeo, domeMat);
    dome.position.set(pos.x, Math.max(0.2, pos.y), pos.z);
    dome.scale.setScalar(0.5);
    this.scene.add(dome);

    this.effects.push({
      mesh: dome,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        const s = 0.5 + Math.pow(t, 0.42) * cappedRadius;
        dome.scale.set(s, s * 0.65, s);
        domeMat.uniforms.uOpacity.value = Math.max(0, (1 - t) * 0.36);
      },
    });
  }

  public spawnShockwaveRing(
    pos: THREE.Vector3,
    maxScale: number,
    duration: number,
    coreColor: THREE.Color,
    midColor: THREE.Color,
    tiltX = 0,
    tiltZ = 0,
  ): void {
    const mat = createAnimeVfxMaterial({
      noiseMap: this.noiseMap,
      coreColor,
      midColor,
      rimColor: midColor.clone().multiplyScalar(0.45),
      scrollSpeed: new THREE.Vector2(0.0, -2.5),
      uvScale: new THREE.Vector2(3.0, 2.2),
      polarUv: true,
      inkOutline: true,
      additive: false,
      steppedFps: 0,
    });
    const mesh = new THREE.Mesh(this.planeGeo, mat);
    mesh.rotation.set(-Math.PI / 2 + tiltX, Math.random() * Math.PI * 2, tiltZ);
    mesh.position.set(pos.x, Math.max(0.14, pos.y), pos.z);
    mesh.scale.setScalar(0.6);
    this.scene.add(mesh);

    this.effects.push({
      mesh,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        mat.uniforms.uTime.value = t * duration;
        const ease = 1 - Math.pow(1 - t, 3);
        mesh.scale.setScalar(0.6 + ease * maxScale);
        mat.uniforms.uDissolve.value = 0.14 + t * 0.82;
        mat.uniforms.uOpacity.value = Math.max(0, 1 - t * 1.12);
      },
    });
  }

  public spawnYutaponDebris(origin: THREE.Vector3, count: number, power: number): void {
    let spawned = 0;
    for (let i = 0; i < DEBRIS_COUNT && spawned < count; i++) {
      const d = this.debris[i];
      if (d.active) continue;
      d.active = true;
      d.age = 0;
      d.maxAge = 0.9 + Math.random() * 1.1;
      const angle = Math.random() * Math.PI * 2;
      const rad = Math.random() * 2.2;
      d.pos.set(origin.x + Math.cos(angle) * rad, 0.35 + Math.random() * 0.7, origin.z + Math.sin(angle) * rad);
      const speed = (0.42 + Math.random() * 0.92) * power;
      d.vel.set(Math.cos(angle) * speed, (0.65 + Math.random() * 0.85) * power, Math.sin(angle) * speed);
      d.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      d.rotVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      d.scale = 0.45 + Math.random() * 1.25;
      spawned++;
    }
  }

  // =========================================================================
  // PYROMANCER OF ASH SPELL VFX (BESPOKE 3D SAKUGA CONSTRUCTS)
  // =========================================================================

  /**
   * Sukuna-Style Floating 3D "Dismantle" Intersecting Razor Cleave Grid!
   * Crisp alternating pitch-black sumi-e ink blades & blazing crimson-gold edge planes
   * snapping violently across 3D space with zero bloom wash.
   */
  private spawnDismantleGrid(
    center: THREE.Vector3,
    scale: number,
    bladeCount: number,
    duration = 0.34,
    yawOffset = 0,
  ): void {
    const group = new THREE.Group();
    group.position.copy(center);
    group.rotation.y = yawOffset;

    const inkMat = new THREE.MeshBasicMaterial({
      color: 0x06030a,
      transparent: true,
      opacity: 0.96,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const edgeMat = new THREE.MeshBasicMaterial({
      color: this.hdrCol(7.8, 1.8, 0.35),
      transparent: true,
      opacity: 0.94,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const hotMat = new THREE.MeshBasicMaterial({
      color: this.hdrCol(9.8, 7.6, 3.4),
      transparent: true,
      opacity: 0.92,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    interface BladeRec {
      mesh: THREE.Mesh;
      baseLen: number;
      baseThk: number;
      slideDir: THREE.Vector3;
    }
    const blades: BladeRec[] = [];

    for (let i = 0; i < bladeCount; i++) {
      const mat = i % 3 === 0 ? inkMat : i % 3 === 1 ? edgeMat : hotMat;
      const blade = new THREE.Mesh(this.guillotineBladeGeo, mat);
      const spread = (i / Math.max(1, bladeCount - 1) - 0.5) * 1.4 * scale;
      const isCross = i % 2 === 1;
      blade.position.set(
        (Math.random() - 0.5) * 0.5 * scale,
        spread * 0.65,
        (Math.random() - 0.5) * 0.5 * scale,
      );
      blade.rotation.set(
        (Math.random() - 0.5) * 0.48,
        (Math.random() - 0.5) * 0.65,
        isCross ? Math.PI * (0.28 + Math.random() * 0.22) : -Math.PI * (0.22 + Math.random() * 0.24),
      );
      const baseLen = (1.15 + Math.random() * 0.65) * scale;
      const baseThk = (i % 3 === 0 ? 1.35 : 0.72) * scale;
      blade.scale.set(0.05, baseThk, baseThk);
      group.add(blade);
      blades.push({
        mesh: blade,
        baseLen,
        baseThk,
        slideDir: new THREE.Vector3(
          Math.cos(blade.rotation.z),
          Math.sin(blade.rotation.z),
          0,
        ).multiplyScalar((i % 2 === 0 ? 1 : -1) * 0.32 * scale),
      });
    }

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        // Snap open in first 18%, hold crisp tension, then thin to razor hairlines!
        const snap = Math.min(1, t / 0.16);
        const easeSnap = 1 - Math.pow(1 - snap, 3);
        const thin = Math.max(0.06, 1 - Math.pow(Math.max(0, t - 0.28) / 0.72, 1.4));
        const fade = 1 - Math.pow(t, 1.85);
        for (let i = 0; i < blades.length; i++) {
          const b = blades[i];
          b.mesh.scale.set(b.baseLen * (0.25 + easeSnap * 0.95), b.baseThk * thin, b.baseThk * thin);
          b.mesh.position.x += b.slideDir.x * 0.04;
          b.mesh.position.y += b.slideDir.y * 0.04;
        }
        inkMat.opacity = 0.96 * fade;
        edgeMat.opacity = 0.94 * fade;
        hotMat.opacity = 0.92 * fade;
      },
    });
  }

  /**
   * Curved Obsidian-and-Magma Volcanic Dragon-Fang Spine Cluster erupting diagonally out of the stone!
   */
  private spawnFangBackboneCluster(
    pos: THREE.Vector3,
    yaw: number,
    scale: number,
    count: number,
    duration: number,
  ): void {
    const group = new THREE.Group();
    group.position.set(pos.x, 0.02, pos.z);
    group.rotation.y = yaw;

    const fangMat = new THREE.MeshStandardMaterial({
      color: 0x120b14,
      roughness: 0.72,
      metalness: 0.22,
      emissive: 0xd9380c,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.98,
    });
    const magmaEdgeMat = createAnimeVfxMaterial({
      noiseMap: this.noiseMap,
      coreColor: this.hdrCol(8.8, 5.4, 1.4),
      midColor: this.hdrCol(4.8, 0.95, 0.12),
      rimColor: this.hdrCol(1.2, 0.08, 0.04),
      scrollSpeed: new THREE.Vector2(0.2, -3.2),
      uvScale: new THREE.Vector2(2.0, 2.4),
      displacement: 0.08,
      inkOutline: true,
      additive: false,
      steppedFps: 12,
    });

    interface FangRec {
      mesh: THREE.Mesh;
      targetH: number;
      targetW: number;
      basePitch: number;
    }
    const fangs: FangRec[] = [];
    for (let i = 0; i < count; i++) {
      const side = i === 0 ? 0 : i % 2 === 1 ? 1 : -1;
      const tierScale = i === 0 ? 1.18 : 0.72 + (i % 2) * 0.22;
      const fang = new THREE.Mesh(this.fangSpireGeo, fangMat);
      fang.position.set(side * (0.48 + i * 0.16) * scale, -0.15, (i === 0 ? 0.15 : -0.18 * i) * scale);
      const basePitch = 0.26 + (i === 0 ? 0.12 : 0.22);
      fang.rotation.set(basePitch, side * 0.38, -side * 0.28);
      fang.scale.set(0.1, 0.05, 0.1);
      group.add(fang);
      fangs.push({
        mesh: fang,
        targetH: (2.8 + tierScale * 1.45) * scale,
        targetW: (0.72 + tierScale * 0.28) * scale,
        basePitch,
      });

      // Wrap primary central fang in a hand-inked magma flame sheath!
      if (i === 0) {
        const sheath = new THREE.Mesh(this.fangSpireGeo, magmaEdgeMat);
        sheath.position.copy(fang.position);
        sheath.rotation.copy(fang.rotation);
        sheath.scale.set(0.1, 0.05, 0.1);
        group.add(sheath);
        fangs.push({
          mesh: sheath,
          targetH: (3.1 + tierScale * 1.6) * scale,
          targetW: (0.94 + tierScale * 0.34) * scale,
          basePitch,
        });
      }
    }

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        magmaEdgeMat.uniforms.uTime.value = t * duration;
        // Punch upward violently in first 16%, hold jagged silhouette, then sink back into ash!
        const erupt = Math.min(1, t / 0.16);
        const easeUp = 1 - Math.pow(1 - erupt, 3);
        const sink = t > 0.62 ? (t - 0.62) / 0.38 : 0;
        const hMul = easeUp * (1 - sink * sink * 0.72);
        for (const f of fangs) {
          f.mesh.scale.set(f.targetW * (0.55 + easeUp * 0.45), Math.max(0.05, f.targetH * hMul), f.targetW);
          f.mesh.rotation.x = f.basePitch + sink * 0.18;
        }
        fangMat.opacity = Math.max(0, 1 - Math.pow(sink, 1.5));
        magmaEdgeMat.uniforms.uDissolve.value = 0.08 + Math.pow(t, 1.3) * 0.88;
        magmaEdgeMat.uniforms.uOpacity.value = Math.max(0, 1 - Math.pow(t, 1.55));
      },
    });
  }

  /**
   * Sculpted Expanding Equatorial Supersonic Plasma / Event-Horizon Accretion Disc!
   * Iconic Shibuya / Hollow Purple horizontal razor slice framed by a crisp pitch-black ink ring underneath.
   */
  private spawnEquatorialShockDisc(
    center: THREE.Vector3,
    maxRadius: number,
    duration: number,
    style: VfxStyle,
  ): void {
    const group = new THREE.Group();
    group.position.copy(center);

    const pal = this.getPalette(style);
    const discMat = createAnimeVfxMaterial({
      noiseMap: this.noiseMap,
      coreColor: pal.core,
      midColor: pal.mid,
      rimColor: pal.rim,
      scrollSpeed: new THREE.Vector2(1.4, -3.4),
      uvScale: new THREE.Vector2(4.0, 1.8),
      displacement: 0.05,
      inkOutline: true,
      additive: false,
      steppedFps: 12,
    });
    const disc = new THREE.Mesh(this.equatorialDiscGeo, discMat);

    // Crisp pitch-black sumi-e contour ring directly beneath the plasma edge so it pops with zero glare!
    const inkRingMat = new THREE.MeshBasicMaterial({
      color: 0x05020a,
      transparent: true,
      opacity: 0.92,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const inkRing = new THREE.Mesh(this.razorRingGeo, inkRingMat);
    inkRing.position.y = -0.04;
    inkRing.scale.setScalar(1.03);

    // Razor outer luminous shock rim (sub-bloom vivid hue!)
    const outerRimMat = new THREE.MeshBasicMaterial({
      color: style === 'void' ? this.hdrCol(4.8, 8.6, 10.0) : this.hdrCol(7.8, 3.2, 0.55),
      transparent: true,
      opacity: 0.9,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const outerRim = new THREE.Mesh(this.razorRingGeo, outerRimMat);
    outerRim.position.y = 0.03;
    outerRim.scale.setScalar(1.01);

    group.add(disc, inkRing, outerRim);
    group.scale.set(0.4, 0.4, 0.4);
    this.scene.add(group);

    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        discMat.uniforms.uTime.value = t * duration;
        const ease = 1 - Math.pow(1 - t, 3.2);
        const r = 1.2 + ease * maxRadius;
        const thickness = 1.35 * (1 - t * 0.65);
        group.scale.set(r, thickness, r);
        group.rotation.y += dt * (style === 'void' ? -3.4 : 2.8);
        discMat.uniforms.uDissolve.value = 0.04 + Math.pow(t, 1.35) * 0.92;
        const fade = 1 - Math.pow(t, 1.65);
        discMat.uniforms.uOpacity.value = fade;
        inkRingMat.opacity = 0.92 * fade;
        outerRimMat.opacity = 0.9 * fade;
      },
    });
  }

  // =========================================================================
  // EXORBITANT PROCEDURAL GLSL SETPIECE HELPERS (MANDALA, RIFT, AURORA, DRAGON)
  // =========================================================================

  /**
   * Ultra-HD Procedural GLSL Sacred Runic Mandala Circle!
   * Animated outward spell-draw reveal (`uReveal`), dual counter-rotating concentric layers,
   * pitch-black sumi-e ink backing so EVERY kanji rune & geometric star pops with ZERO whiteout!
   */
  private spawnRunicMandala(
    pos: THREE.Vector3,
    radius: number,
    duration: number,
    primary: THREE.Color,
    secondary: THREE.Color,
    rotEuler?: THREE.Euler,
    spinSpeed = 1.15,
    riseSpeed = 0,
    dualNested = true,
  ): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    if (rotEuler) {
      group.rotation.copy(rotEuler);
    } else {
      group.rotation.x = -Math.PI / 2;
    }

    const matA = createRunicMandalaMaterial(primary, secondary, spinSpeed);
    matA.uniforms.uReveal.value = 0.06;
    const meshA = new THREE.Mesh(this.planeGeo, matA);
    const diam = radius * 2.0;
    meshA.scale.set(diam, diam, 1);
    group.add(meshA);

    let matB: THREE.ShaderMaterial | null = null;
    if (dualNested) {
      matB = createRunicMandalaMaterial(secondary, primary, -spinSpeed * 1.45);
      matB.uniforms.uReveal.value = 0.06;
      const meshB = new THREE.Mesh(this.planeGeo, matB);
      meshB.position.z = 0.14;
      meshB.scale.set(diam * 0.68, diam * 0.68, 1);
      group.add(meshB);
    }

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        const elapsed = t * duration;
        const reveal = Math.min(1.0, 0.06 + Math.pow(Math.min(1, t / 0.16), 0.65) * 0.94);
        const fade = t > 0.68 ? 1 - Math.pow((t - 0.68) / 0.32, 1.45) : 1.0;
        matA.uniforms.uTime.value = elapsed;
        matA.uniforms.uReveal.value = reveal;
        matA.uniforms.uOpacity.value = fade;
        if (matB) {
          matB.uniforms.uTime.value = elapsed;
          matB.uniforms.uReveal.value = reveal;
          matB.uniforms.uOpacity.value = fade * 0.92;
        }
        if (riseSpeed !== 0) {
          group.position.y += riseSpeed * dt;
        }
      },
    });
  }

  /**
   * Jagged Pitch-Black & Electric "Reality Tear" Dimensional Rift slicing open through 3D air!
   * Crossed dual-plane construction so the fracture reads sharply from any camera angle.
   */
  private spawnRealityTear(
    pos: THREE.Vector3,
    length: number,
    width: number,
    rotEuler: THREE.Euler,
    duration: number,
    style: VfxStyle,
  ): void {
    const edgeCol =
      style === 'void'
        ? this.hdrCol(4.2, 7.6, 10.0)
        : style === 'red'
          ? this.hdrCol(9.2, 1.6, 3.2)
          : this.hdrCol(9.4, 3.6, 0.75);
    const glowCol =
      style === 'void'
        ? this.hdrCol(7.8, 4.4, 10.0)
        : style === 'red'
          ? this.hdrCol(10.0, 6.2, 5.2)
          : this.hdrCol(10.0, 8.6, 4.2);

    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.copy(rotEuler);

    const mat1 = createRealityTearMaterial(edgeCol, glowCol);
    const p1 = new THREE.Mesh(this.planeGeo, mat1);
    p1.scale.set(length, width, 1);

    const mat2 = createRealityTearMaterial(edgeCol, glowCol);
    const p2 = new THREE.Mesh(this.planeGeo, mat2);
    p2.rotation.x = Math.PI * 0.42;
    p2.scale.set(length * 0.96, width * 0.85, 1);

    group.add(p1, p2);
    this.scene.add(group);

    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        const elapsed = t * duration;
        const snapOpen = Math.min(1, t / 0.12);
        const close = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;
        const openVal = (1 - Math.pow(1 - snapOpen, 3)) * close;
        mat1.uniforms.uTime.value = elapsed;
        mat1.uniforms.uOpen.value = openVal;
        mat1.uniforms.uOpacity.value = Math.min(1, close * 1.15);
        mat2.uniforms.uTime.value = elapsed + 0.37;
        mat2.uniforms.uOpen.value = openVal;
        mat2.uniforms.uOpacity.value = Math.min(1, close * 1.15);
      },
    });
  }

  /**
   * Towering 14m–34m Sky-Piercing Volumetric Anime Aurora Pillar!
   * Twin nested `createAuroraBeamMaterial` curtains (incandescent core + turbulent swirling outer column)
   * with crisp pitch-black sumi-e ink silhouette edge & zero bloom whiteout!
   */
  private spawnAuroraPillar(
    pos: THREE.Vector3,
    radius: number,
    height: number,
    duration: number,
    style: VfxStyle,
  ): void {
    const core =
      style === 'void'
        ? this.hdrCol(6.8, 9.2, 10.0)
        : style === 'red'
          ? this.hdrCol(10.0, 6.8, 5.4)
          : this.hdrCol(10.0, 8.8, 4.4);
    const mid =
      style === 'void'
        ? this.hdrCol(5.4, 2.2, 9.2)
        : style === 'red'
          ? this.hdrCol(8.2, 1.1, 2.2)
          : this.hdrCol(7.6, 2.2, 0.26);
    const outer =
      style === 'void'
        ? this.hdrCol(1.2, 0.5, 4.2)
        : style === 'red'
          ? this.hdrCol(3.2, 0.15, 0.55)
          : this.hdrCol(2.8, 0.35, 0.08);

    const group = new THREE.Group();
    group.position.set(pos.x, 0.04, pos.z);

    const innerMat = createAuroraBeamMaterial(core, mid, outer);
    const innerCyl = new THREE.Mesh(this.cylinderGeo, innerMat);
    innerCyl.position.y = height * 0.5;
    innerCyl.scale.set(radius * 0.52, height, radius * 0.52);

    const outerMat = createAuroraBeamMaterial(mid, outer, new THREE.Color(0.06, 0.02, 0.12));
    const outerCyl = new THREE.Mesh(this.cylinderGeo, outerMat);
    outerCyl.position.y = height * 0.5;
    outerCyl.scale.set(radius * 1.02, height * 1.04, radius * 1.02);

    group.add(innerCyl, outerCyl);
    this.scene.add(group);

    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        const elapsed = t * duration;
        const slam = Math.min(1, t / 0.1);
        const easeSlam = 1 - Math.pow(1 - slam, 3);
        const fade = t > 0.58 ? 1 - Math.pow((t - 0.58) / 0.42, 1.45) : 1.0;
        const pulseW = 0.72 + Math.sin(Math.min(1, t * 1.4) * Math.PI) * 0.48;
        innerCyl.scale.set(radius * 0.52 * pulseW, height * easeSlam, radius * 0.52 * pulseW);
        innerCyl.position.y = height * easeSlam * 0.5;
        outerCyl.scale.set(radius * 1.04 * (0.8 + t * 0.48), height * 1.04 * easeSlam, radius * 1.04 * (0.8 + t * 0.48));
        outerCyl.position.y = height * 1.04 * easeSlam * 0.5;
        innerCyl.rotation.y += dt * 3.8;
        outerCyl.rotation.y -= dt * 2.4;
        innerMat.uniforms.uTime.value = elapsed;
        innerMat.uniforms.uOpacity.value = fade;
        outerMat.uniforms.uTime.value = elapsed * 1.25;
        outerMat.uniforms.uOpacity.value = fade * 0.85;
      },
    });
  }

  /**
   * Sculpted 3D Undulating Fire Dragon Leviathan!
   * Roaring dragon head with obsidian-gold swept horns & incandescent eyes +
   * 10 undulating `createInfernoPlasmaMaterial` serpentine body coils & dorsal flame spines!
   */
  private spawnFireDragonLeviathan(
    start: THREE.Vector3,
    end: THREE.Vector3,
    tier: ChargeTier,
  ): void {
    const dist = Math.max(5, start.distanceTo(end));
    const speed = 26 + tier * 4.5;
    const dur = Math.max(0.75, dist / speed + 0.48);
    const dir = new THREE.Vector3().subVectors(end, start).setY(0).normalize();
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    const scaleS = 0.95 + tier * 0.24;

    const dragonRoot = new THREE.Group();
    const bodyMat = createInfernoPlasmaMaterial(
      this.hdrCol(9.8, 8.2, 3.6),
      this.hdrCol(6.8, 1.65, 0.16),
      this.hdrCol(1.2, 0.1, 0.04),
      4.4,
    );
    const obsidianMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.14, 0.08, 0.12),
      this.hdrCol(4.8, 1.95, 0.35),
      this.hdrCol(5.2, 2.85, 0.65),
      1,
    );
    const eyeMat = new THREE.MeshBasicMaterial({ color: this.hdrCol(10.0, 9.5, 5.2) });

    // Sculpted 3D Imperial Oriental Dragon Face (Brow Crests, Ridged Snout, Fangs, Branching Gold Horns & Sweeping Whiskers!)
    const goldDragonMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.68, 0.46, 0.12),
      this.hdrCol(5.4, 3.6, 0.95),
      this.hdrCol(5.6, 4.2, 1.45),
      2,
    );
    const headGroup = new THREE.Group();
    const skull = new THREE.Mesh(this.lowSphereGeo, bodyMat);
    skull.scale.set(0.84, 0.68, 1.2);
    const snout = new THREE.Mesh(this.coneGeo, obsidianMat);
    snout.rotation.x = Math.PI / 2;
    snout.scale.set(0.58, 1.95, 0.56);
    snout.position.set(0, 0.10, 1.22);
    const snoutRidge = new THREE.Mesh(this.boxGeo, goldDragonMat);
    snoutRidge.scale.set(0.14, 0.16, 1.45);
    snoutRidge.position.set(0, 0.44, 0.96);
    const lowerJaw = new THREE.Mesh(this.coneGeo, obsidianMat);
    lowerJaw.rotation.x = Math.PI / 2 + 0.28;
    lowerJaw.scale.set(0.44, 1.55, 0.44);
    lowerJaw.position.set(0, -0.36, 1.02);

    // Sculpted Fangs, Brow Crests, Swept Branching Antler-Horns & Flowing Oriental Whiskers (Hige)!
    for (const s of [-1, 1]) {
      const brow = new THREE.Mesh(this.boxGeo, goldDragonMat);
      brow.scale.set(0.32, 0.12, 0.58);
      brow.position.set(s * 0.42, 0.40, 0.58);
      brow.rotation.set(0.18, s * 0.22, -s * 0.26);

      const eye = new THREE.Mesh(this.lowSphereGeo, eyeMat);
      eye.position.set(s * 0.42, 0.25, 0.64);
      eye.scale.set(0.16, 0.11, 0.28);

      // Swept-back main antler horn + secondary golden branch tine
      const horn = new THREE.Mesh(this.fangSpireGeo, goldDragonMat);
      horn.position.set(s * 0.48, 0.38, -0.22);
      horn.rotation.set(-1.12, s * 0.34, -s * 0.36);
      horn.scale.set(0.56, 2.45, 0.56);

      const hornTine = new THREE.Mesh(this.sunBladeTipGeo, goldDragonMat);
      hornTine.position.set(s * 0.88, 0.96, -0.82);
      hornTine.rotation.set(-0.55, s * 0.25, -s * 0.48);
      hornTine.scale.set(0.35, 1.15, 0.35);

      // Upper & lower gleaming dragon fangs
      const fangU = new THREE.Mesh(this.coneGeo, goldDragonMat);
      fangU.rotation.x = Math.PI;
      fangU.scale.set(0.09, 0.36, 0.09);
      fangU.position.set(s * 0.26, -0.06, 1.48);

      // Sweeping Twin Flowing Golden Oriental Dragon Whiskers (Hige)
      const whiskerA = new THREE.Mesh(this.sunBladeTipGeo, goldDragonMat);
      whiskerA.position.set(s * 0.72, -0.04, 1.32);
      whiskerA.rotation.set(0.32, s * 0.55, -s * 1.18);
      whiskerA.scale.set(0.18, 2.15, 0.14);

      const whiskerB = new THREE.Mesh(this.sunBladeTipGeo, goldDragonMat);
      whiskerB.position.set(s * 1.48, 0.12, 0.46);
      whiskerB.rotation.set(-0.62, s * 0.35, -s * 1.42);
      whiskerB.scale.set(0.14, 1.75, 0.12);

      headGroup.add(brow, eye, horn, hornTine, fangU, whiskerA, whiskerB);
    }

    // Fiery mane shock-cone collar + Golden Sun-Crown Collar
    const mane = new THREE.Mesh(this.machConeGeo, bodyMat);
    mane.rotation.x = Math.PI / 2;
    mane.position.z = -0.85;
    mane.scale.set(1.32, 2.2, 1.32);
    const maneHalo = new THREE.Mesh(this.thinRingGeo, goldDragonMat);
    maneHalo.position.z = -0.52;
    maneHalo.scale.setScalar(1.38);

    headGroup.add(skull, snout, snoutRidge, lowerJaw, mane, maneHalo);
    headGroup.scale.setScalar(scaleS);
    dragonRoot.add(headGroup);

    // 10 Undulating Volumetric Inferno-Plasma Serpentine Body Coils + Dorsal Fins!
    const segCount = 10;
    const segments: THREE.Group[] = [];
    for (let i = 0; i < segCount; i++) {
      const sg = new THREE.Group();
      const frac = i / (segCount - 1);
      const r = (0.85 - frac * 0.56) * scaleS;
      const bodyOrb = new THREE.Mesh(this.lowSphereGeo, bodyMat);
      bodyOrb.scale.set(r, r * 0.92, r * 1.45);
      const fin = new THREE.Mesh(this.fangSpireGeo, obsidianMat);
      fin.position.set(0, r * 0.65, 0);
      fin.rotation.x = -0.55;
      fin.scale.set(r * 0.35, r * 1.65, r * 0.35);
      sg.add(bodyOrb, fin);
      dragonRoot.add(sg);
      segments.push(sg);
    }

    this.scene.add(dragonRoot);
    const samplePathPos = (sFrac: number, timeSec: number, out: THREE.Vector3) => {
      const clamped = Math.max(-0.08, Math.min(1.08, sFrac));
      out.lerpVectors(start, end, clamped);
      const wave = Math.sin(clamped * Math.PI * 3.4 - timeSec * 12.0) * (1.25 * scaleS);
      const arch = 1.65 + Math.abs(Math.sin(clamped * Math.PI * 2.2 - timeSec * 7.0)) * (2.35 * scaleS);
      out.addScaledVector(right, wave);
      out.y = arch;
    };

    const tmpHead = new THREE.Vector3();
    const tmpAhead = new THREE.Vector3();
    const tmpSeg = new THREE.Vector3();
    this.effects.push({
      mesh: dragonRoot,
      age: 0,
      duration: dur,
      disposeOnEnd: true,
      update: (t) => {
        const elapsed = t * dur;
        bodyMat.uniforms.uTime.value = elapsed;
        const headFrac = Math.min(1.06, t * 1.32);
        samplePathPos(headFrac, elapsed, tmpHead);
        samplePathPos(headFrac + 0.04, elapsed, tmpAhead);
        headGroup.position.copy(tmpHead);
        headGroup.lookAt(tmpAhead);

        for (let i = 0; i < segCount; i++) {
          const sf = headFrac - (i + 1) * 0.068;
          if (sf < -0.05) {
            segments[i].visible = false;
            continue;
          }
          segments[i].visible = true;
          samplePathPos(sf, elapsed, tmpSeg);
          samplePathPos(sf + 0.04, elapsed, tmpAhead);
          segments[i].position.copy(tmpSeg);
          segments[i].lookAt(tmpAhead);
        }

        const fade = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1.0;
        bodyMat.uniforms.uDissolve.value = t > 0.65 ? ((t - 0.65) / 0.35) * 0.78 : 0.0;
        bodyMat.uniforms.uOpacity.value = fade;
        obsidianMat.uniforms.uTime.value = elapsed;
        obsidianMat.uniforms.uOpacity.value = fade;
        goldDragonMat.uniforms.uTime.value = elapsed;
        goldDragonMat.uniforms.uOpacity.value = fade;
      },
    });
  }

  /**
   * FINE-ART SETPIECE 1: Fluttering Japanese Shrine "Ofuda" Paper Talisman Swarm!
   * Organic cloth-rippling washi paper calligraphy seals with sumi-e kanji & vermilion hanko stamp
   * spiraling upward on thermal currents and gracefully burning away along molten-gold rims.
   */
  private spawnOfudaTalismanSwarm(
    center: THREE.Vector3,
    count: number,
    radius: number,
    duration: number,
    style: VfxStyle,
    riseSpeed = 3.2,
    forwardDir?: THREE.Vector3,
  ): void {
    const group = new THREE.Group();
    group.position.copy(center);

    const emberCol =
      style === 'pyro'
        ? this.hdrCol(4.8, 2.6, 0.45)
        : style === 'red'
          ? this.hdrCol(5.2, 0.85, 0.55)
          : this.hdrCol(1.8, 3.6, 5.2);
    const sealCol =
      style === 'pyro'
        ? new THREE.Color(0.95, 0.16, 0.08)
        : style === 'red'
          ? new THREE.Color(1.0, 0.08, 0.22)
          : new THREE.Color(0.32, 0.18, 0.92);

    const cards: {
      mesh: THREE.Mesh;
      mat: THREE.ShaderMaterial;
      ang: number;
      angVel: number;
      rad: number;
      baseY: number;
      rise: number;
      drift: THREE.Vector3;
      rotSpeed: THREE.Vector3;
      delay: number;
    }[] = [];

    const actualCount = this.isSoftwareGl ? Math.max(4, Math.ceil(count * 0.65)) : count;
    for (let i = 0; i < actualCount; i++) {
      const mat = createOfudaTalismanMaterial(emberCol, sealCol, i * 1.37);
      const mesh = new THREE.Mesh(this.ofudaGeo, mat);
      const ang = (i / actualCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const rad = radius * (0.28 + Math.random() * 0.72);
      const baseY = 0.45 + Math.random() * 1.8;
      const s = 0.75 + Math.random() * 0.68;
      mesh.scale.setScalar(s);
      mesh.rotation.set(
        (Math.random() - 0.5) * 0.9,
        ang + Math.PI * 0.5,
        (Math.random() - 0.5) * 0.7,
      );
      group.add(mesh);

      const drift = forwardDir
        ? forwardDir.clone().multiplyScalar(2.2 + Math.random() * 4.5)
        : new THREE.Vector3(Math.cos(ang) * (0.8 + Math.random() * 1.6), 0, Math.sin(ang) * (0.8 + Math.random() * 1.6));

      cards.push({
        mesh,
        mat,
        ang,
        angVel: (i % 2 === 0 ? 1 : -1) * (0.9 + Math.random() * 1.6),
        rad,
        baseY,
        rise: riseSpeed * (0.72 + Math.random() * 0.75),
        drift,
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 2.4,
          (Math.random() - 0.5) * 3.1,
          (Math.random() - 0.5) * 2.2,
        ),
        delay: (i / actualCount) * 0.18,
      });
    }

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        const elapsed = t * duration;
        for (const c of cards) {
          const lt = Math.max(0, (t - c.delay) / Math.max(0.01, 1 - c.delay));
          c.mesh.visible = lt > 0;
          if (!c.mesh.visible) continue;
          const a = c.ang + elapsed * c.angVel;
          const spread = c.rad * (0.65 + lt * 0.72);
          c.mesh.position.set(
            Math.cos(a) * spread + c.drift.x * lt,
            c.baseY + elapsed * c.rise + Math.sin(elapsed * 4.2 + c.ang) * 0.25,
            Math.sin(a) * spread + c.drift.z * lt,
          );
          c.mesh.rotation.x += c.rotSpeed.x * 0.016;
          c.mesh.rotation.y += c.rotSpeed.y * 0.016;
          c.mesh.rotation.z += c.rotSpeed.z * 0.016;
          c.mat.uniforms.uTime.value = elapsed;
          c.mat.uniforms.uBurn.value = lt > 0.58 ? ((lt - 0.58) / 0.42) * 1.15 : 0.0;
          c.mat.uniforms.uOpacity.value = Math.min(1, lt * 6.0) * (lt > 0.78 ? 1 - (lt - 0.78) / 0.22 : 1.0);
        }
      },
    });
  }

  /**
   * FINE-ART SETPIECE 2: Sculpted 3D Blooming Crimson Spider-Lily ("Higanbana" / Lycoris)!
   * Six gracefully recurved Kintsugi lacquer-gold petals & 8 sweeping golden stamen filaments
   * rising organically from scorched shrine stone like a living ukiyo-e woodblock blossom.
   */
  private spawnSpiderLilyBloom(
    pos: THREE.Vector3,
    scale: number,
    duration: number,
    style: VfxStyle = 'pyro',
  ): void {
    const group = new THREE.Group();
    group.position.set(pos.x, 0.05, pos.z);

    const baseCol =
      style === 'pyro'
        ? this.hdrCol(1.25, 0.09, 0.06)
        : style === 'red'
          ? this.hdrCol(1.45, 0.05, 0.14)
          : this.hdrCol(0.14, 0.28, 1.35);
    const tipCol =
      style === 'pyro'
        ? this.hdrCol(4.2, 0.65, 0.14)
        : style === 'red'
          ? this.hdrCol(4.8, 0.22, 0.38)
          : this.hdrCol(0.85, 2.9, 4.8);
    const goldCol =
      style === 'void' ? this.hdrCol(1.9, 3.8, 5.2) : this.hdrCol(4.8, 3.3, 0.75);

    const petalMat = createKintsugiPetalMaterial(baseCol, tipCol, goldCol);
    const petals: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.2;
      const p = new THREE.Mesh(this.lotusPetalGeo, petalMat);
      p.rotation.order = 'YXZ';
      p.rotation.y = ang;
      p.rotation.x = 0.25; // starts closed, blooms wide open!
      p.scale.set(0.65, 1.65, 0.92);
      group.add(p);
      petals.push(p);
    }

    // 8 Sweeping golden Higanbana stamen filaments with glowing pollen anthers!
    const stamenMat = new THREE.MeshBasicMaterial({
      color: goldCol,
      transparent: true,
      opacity: 0.94,
    });
    const stamens: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.4;
      const st = new THREE.Mesh(this.stamenGeo, stamenMat);
      st.position.set(Math.cos(ang) * 0.18, 0.85, Math.sin(ang) * 0.18);
      st.rotation.order = 'YXZ';
      st.rotation.y = ang;
      st.rotation.x = 0.52 + (i % 2) * 0.22;
      st.scale.set(1.0, 2.05 + (i % 3) * 0.35, 1.0);
      group.add(st);
      stamens.push(st);
    }

    // Crisp gilded flowing energy halo on stone
    const haloMat = createPremiumEnergyRingMaterial(goldCol, tipCol, 2.6);
    const halo = new THREE.Mesh(this.thinRingGeo, haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.05;
    halo.scale.setScalar(1.15);
    group.add(halo);

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        const elapsed = t * duration;
        petalMat.uniforms.uTime.value = elapsed;
        haloMat.uniforms.uTime.value = elapsed;
        const bloom = 1 - Math.pow(1 - Math.min(1, t * 3.4), 3);
        const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;

        group.scale.setScalar(scale * (0.15 + bloom * 0.85));
        group.rotation.y = elapsed * 0.26;
        for (let i = 0; i < petals.length; i++) {
          // Petals unfurl from upright bud (0.18 rad) into recurved Higanbana crown (1.18 rad)!
          petals[i].rotation.x = 0.18 + bloom * (0.98 + (i % 2) * 0.14);
        }
        for (let i = 0; i < stamens.length; i++) {
          stamens[i].rotation.x = 0.15 + bloom * (0.52 + (i % 2) * 0.22);
        }

        petalMat.uniforms.uOpacity.value = fade;
        stamenMat.opacity = 0.94 * fade;
        haloMat.uniforms.uOpacity.value = 0.88 * fade;
        halo.scale.setScalar(0.6 + bloom * 1.05);
      },
    });
  }

  /**
   * FINE-ART SETPIECE 3: Colossal Floating Ethereal Golden-Crimson "Sky Torii Gate"!
   * Sacred vermilion-lacquer & molten-gold 3D Shinto Torii gate suspended in midair with
   * curved kasagi lintel, nuki crossbeam, hanging fluttering Ofuda charms, and celestial halo.
   */
  private spawnSkyToriiPortal(
    pos: THREE.Vector3,
    scale: number,
    yaw: number,
    duration: number,
    style: VfxStyle = 'pyro',
  ): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;

    const lacquerCol =
      style === 'pyro'
        ? this.hdrCol(3.4, 0.28, 0.12)
        : style === 'red'
          ? this.hdrCol(3.8, 0.12, 0.26)
          : this.hdrCol(0.45, 1.35, 3.8);
    const goldCol =
      style === 'void' ? this.hdrCol(2.2, 4.0, 5.2) : this.hdrCol(4.8, 3.25, 0.72);
    const obsidianCol = new THREE.Color(0.03, 0.02, 0.04);

    const lacquerMat = createForgedRelicShaderMaterial(
      style === 'void' ? new THREE.Color(0.12, 0.2, 0.48) : new THREE.Color(0.55, 0.06, 0.06),
      goldCol,
      lacquerCol,
      0,
    );
    const goldMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.58, 0.38, 0.12),
      goldCol,
      this.hdrCol(4.8, 3.6, 1.4),
      2,
    );
    const obsidianMat = new THREE.MeshBasicMaterial({
      color: obsidianCol,
      transparent: true,
      opacity: 0.96,
    });

    // Twin tapered shrine pillars (Hashira) with obsidian bases & gold collars
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(this.boxGeo, lacquerMat);
      pillar.scale.set(0.42, 4.6, 0.42);
      pillar.position.set(side * 2.15, 0, 0);
      pillar.rotation.z = side * 0.045;
      group.add(pillar);

      const collar = new THREE.Mesh(this.boxGeo, goldMat);
      collar.scale.set(0.54, 0.22, 0.54);
      collar.position.set(side * 2.1, 1.65, 0);
      group.add(collar);

      const foot = new THREE.Mesh(this.boxGeo, obsidianMat);
      foot.scale.set(0.56, 0.55, 0.56);
      foot.position.set(side * 2.24, -2.1, 0);
      group.add(foot);
    }

    // Lower crossbeam (Nuki) extending past pillars with gold end-caps
    const nuki = new THREE.Mesh(this.boxGeo, lacquerMat);
    nuki.scale.set(5.9, 0.34, 0.34);
    nuki.position.set(0, 1.38, 0);
    group.add(nuki);

    // Upper Kasagi lintel (curved winged shrine roof + obsidian top cap + gold trim)
    const kasagiCenter = new THREE.Mesh(this.boxGeo, lacquerMat);
    kasagiCenter.scale.set(5.4, 0.44, 0.54);
    kasagiCenter.position.set(0, 2.22, 0);
    group.add(kasagiCenter);

    const kasagiCap = new THREE.Mesh(this.boxGeo, obsidianMat);
    kasagiCap.scale.set(5.6, 0.22, 0.62);
    kasagiCap.position.set(0, 2.52, 0);
    group.add(kasagiCap);

    // Swept upturned wing tips on Kasagi roof
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(this.boxGeo, lacquerMat);
      wing.scale.set(1.45, 0.36, 0.52);
      wing.position.set(side * 3.25, 2.42, 0);
      wing.rotation.z = side * 0.24;
      group.add(wing);

      const wingGold = new THREE.Mesh(this.boxGeo, goldMat);
      wingGold.scale.set(1.52, 0.14, 0.58);
      wingGold.position.set(side * 3.28, 2.62, 0);
      wingGold.rotation.z = side * 0.24;
      group.add(wingGold);
    }

    // Central tablet plaque (Gakuzuka) in gold & obsidian
    const plaque = new THREE.Mesh(this.boxGeo, obsidianMat);
    plaque.scale.set(0.68, 0.88, 0.44);
    plaque.position.set(0, 1.82, 0);
    group.add(plaque);
    const plaqueRim = new THREE.Mesh(this.boxGeo, goldMat);
    plaqueRim.scale.set(0.76, 0.96, 0.36);
    plaqueRim.position.set(0, 1.82, 0);
    group.add(plaqueRim);

    // 4 Hanging fluttering Ofuda calligraphy seals suspended from the Nuki crossbeam!
    const ofudaMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < 4; i++) {
      const om = createOfudaTalismanMaterial(goldCol, new THREE.Color(0.95, 0.14, 0.08), i * 1.9);
      ofudaMats.push(om);
      const charm = new THREE.Mesh(this.ofudaGeo, om);
      const xPos = -1.5 + i * 1.0;
      charm.position.set(xPos, 0.68, 0.22);
      charm.scale.setScalar(0.85);
      group.add(charm);
    }

    // Illuminated Flowing Golden Celestial Halo Ring framed behind the Torii Gate!
    const haloMat = createPremiumEnergyRingMaterial(goldCol, lacquerCol, 1.9);
    const haloRing = new THREE.Mesh(this.thinRingGeo, haloMat);
    haloRing.position.set(0, 0.65, -0.35);
    haloRing.scale.setScalar(3.35);
    group.add(haloRing);

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        const elapsed = t * duration;
        const emerge = 1 - Math.pow(1 - Math.min(1, t * 4.5), 3);
        const fade = t > 0.76 ? 1 - (t - 0.76) / 0.24 : 1.0;

        group.scale.set(scale * (0.55 + emerge * 0.45), scale * emerge, scale * (0.55 + emerge * 0.45));
        group.position.y = pos.y + Math.sin(elapsed * 2.2) * 0.22;
        haloRing.rotation.z = elapsed * 0.65;

        lacquerMat.uniforms.uTime.value = elapsed;
        lacquerMat.uniforms.uOpacity.value = 0.96 * fade;
        goldMat.uniforms.uTime.value = elapsed;
        goldMat.uniforms.uOpacity.value = 0.98 * fade;
        obsidianMat.opacity = 0.96 * fade;
        haloMat.uniforms.uTime.value = elapsed;
        haloMat.uniforms.uOpacity.value = 0.88 * fade;
        for (const om of ofudaMats) {
          om.uniforms.uTime.value = elapsed;
          om.uniforms.uOpacity.value = fade;
          om.uniforms.uBurn.value = t > 0.72 ? ((t - 0.72) / 0.28) * 1.1 : 0.0;
        }
      },
    });
  }

  /**
   * FINE-ART SETPIECE 4: Giant Sculpted Blazing Shrine Katana / "Impaled Sun-Blade"!
   * Plummets from the Sky Torii Gate at a dramatic heroic angle and impales deep into
   * the courtyard basalt stone — obsidian wrapped hilt, gilded tsuba guard, incandescent
   * diamond-bevel crimson-gold blade, and twin fluttering washi seal ribbons!
   */
  private spawnImpaledSunBlade(
    targetPos: THREE.Vector3,
    impactDelay: number,
    scale: number,
    duration: number,
    tiltYaw: number,
    style: VfxStyle = 'pyro',
  ): void {
    const group = new THREE.Group();
    const tiltPitch = 0.24 + (Math.abs(Math.sin(tiltYaw * 2.7)) * 0.14);

    // Direction vector pointing UP along the sword hilt from the buried tip
    const upDir = new THREE.Vector3(
      Math.sin(tiltPitch) * Math.sin(tiltYaw),
      Math.cos(tiltPitch),
      Math.sin(tiltPitch) * Math.cos(tiltYaw),
    ).normalize();

    const startPos = targetPos.clone().addScaledVector(upDir, 15.5);
    group.position.copy(startPos);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), upDir);

    const bladeCol =
      style === 'pyro'
        ? this.hdrCol(4.8, 1.95, 0.35)
        : style === 'red'
          ? this.hdrCol(5.2, 0.32, 0.45)
          : this.hdrCol(1.2, 3.2, 5.2);
    const goldCol =
      style === 'void' ? this.hdrCol(2.2, 4.0, 5.2) : this.hdrCol(5.0, 3.45, 0.72);

    const bladeMat = createForgedRelicShaderMaterial(
      style === 'void' ? new THREE.Color(0.14, 0.24, 0.52) : new THREE.Color(0.24, 0.14, 0.12),
      bladeCol,
      goldCol,
      1,
    );
    const inkEdgeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.025, 0.014, 0.03),
      transparent: true,
      opacity: 0.96,
    });
    const goldMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.55, 0.36, 0.12),
      goldCol,
      this.hdrCol(4.8, 3.6, 1.4),
      2,
    );
    const pommelMat = createChiseledCrystalShaderMaterial(
      style === 'void' ? new THREE.Color(0.08, 0.24, 0.65) : new THREE.Color(0.45, 0.14, 0.04),
      bladeCol,
      goldCol,
    );

    // Tapered 4-faceted glowing Sun-Blade pointing DOWN into the stone (y = 0..3.6)
    const blade = new THREE.Mesh(this.sunBladeTipGeo, bladeMat);
    blade.rotation.x = Math.PI;
    blade.scale.set(0.95, 3.85, 0.42);
    blade.position.y = 1.85;
    group.add(blade);

    // Sumi-e black central fuller spine for crisp anime blade readability
    const fuller = new THREE.Mesh(this.boxGeo, inkEdgeMat);
    fuller.scale.set(0.08, 3.25, 0.16);
    fuller.position.y = 2.15;
    group.add(fuller);

    // Ornate Gilded Tsuba Cross-Guard Disc + Wing Quillons
    const tsuba = new THREE.Mesh(this.thinRingGeo, goldMat);
    tsuba.rotation.x = Math.PI / 2;
    tsuba.scale.setScalar(0.56);
    tsuba.position.y = 3.78;
    group.add(tsuba);
    const guardBar = new THREE.Mesh(this.boxGeo, goldMat);
    guardBar.scale.set(1.25, 0.14, 0.22);
    guardBar.position.y = 3.78;
    group.add(guardBar);

    // Obsidian Katana Hilt (Tsuka) + Golden Pommel Jewel (Kashira)
    const hilt = new THREE.Mesh(this.boxGeo, inkEdgeMat);
    hilt.scale.set(0.18, 1.38, 0.22);
    hilt.position.y = 4.48;
    group.add(hilt);
    const pommel = new THREE.Mesh(this.voidShardGeo, pommelMat);
    pommel.scale.setScalar(0.68);
    pommel.position.y = 5.25;
    group.add(pommel);

    // Fluttering sacred Ofuda banner ribbon tied to the sword pommel!
    const ribbonMat = createOfudaTalismanMaterial(goldCol, new THREE.Color(0.95, 0.14, 0.08), tiltYaw * 3.1);
    const ribbon = new THREE.Mesh(this.ofudaGeo, ribbonMat);
    ribbon.position.set(0.32, 4.65, 0.0);
    ribbon.rotation.z = -0.38;
    ribbon.scale.set(0.82, 1.45, 1.0);
    group.add(ribbon);

    // Ground impale flowing golden rune halo ring
    const groundHaloMat = createPremiumEnergyRingMaterial(goldCol, bladeCol, 2.8);
    groundHaloMat.uniforms.uOpacity.value = 0.0;
    const groundHalo = new THREE.Mesh(this.thinRingGeo, groundHaloMat);
    groundHalo.rotation.x = -Math.PI / 2;
    groundHalo.position.set(targetPos.x, 0.08, targetPos.z);
    groundHalo.scale.setScalar(0.2);

    group.scale.setScalar(scale);
    group.visible = false;
    this.scene.add(group);
    this.scene.add(groundHalo);

    let impacted = false;
    const totalDur = impactDelay + duration;
    this.effects.push({
      mesh: group,
      age: 0,
      duration: totalDur,
      disposeOnEnd: true,
      update: (t) => {
        const elapsed = t * totalDur;
        if (elapsed < impactDelay) {
          group.visible = false;
          groundHalo.visible = false;
          return;
        }
        group.visible = true;
        groundHalo.visible = true;
        const localAge = elapsed - impactDelay;
        const lt = Math.min(1, localAge / duration);
        const dropDur = 0.14;

        if (localAge < dropDur) {
          const dtFrac = Math.pow(localAge / dropDur, 2.2);
          group.position.lerpVectors(startPos, targetPos, dtFrac);
        } else {
          if (!impacted) {
            impacted = true;
            this.spawnShockwaveRing(targetPos, 3.2 * scale, 0.34, goldCol, bladeCol);
            this.spawnYutaponDebris(targetPos, 5, 6.5);
          }
          // Subtle post-impact sword quiver vibration!
          const vibe = Math.exp(-(localAge - dropDur) * 14.0) * Math.sin((localAge - dropDur) * 75.0) * 0.04;
          group.position.set(targetPos.x + vibe, targetPos.y - 0.15, targetPos.z - vibe);
          const ringGrow = Math.min(1, (localAge - dropDur) * 3.8);
          groundHalo.scale.setScalar(scale * (0.45 + ringGrow * 1.45));
        }

        const fade = lt > 0.74 ? 1 - (lt - 0.74) / 0.26 : 1.0;
        bladeMat.uniforms.uTime.value = elapsed;
        bladeMat.uniforms.uOpacity.value = 0.98 * fade;
        inkEdgeMat.opacity = 0.96 * fade;
        goldMat.uniforms.uTime.value = elapsed;
        goldMat.uniforms.uOpacity.value = 0.98 * fade;
        pommelMat.uniforms.uTime.value = elapsed;
        pommelMat.uniforms.uOpacity.value = 0.98 * fade;
        groundHaloMat.uniforms.uTime.value = elapsed;
        groundHaloMat.uniforms.uOpacity.value = (impacted ? 0.88 : 0.0) * fade;
        ribbonMat.uniforms.uTime.value = elapsed;
        ribbonMat.uniforms.uOpacity.value = fade;
        ribbonMat.uniforms.uBurn.value = lt > 0.7 ? ((lt - 0.7) / 0.3) * 1.15 : 0.0;

        if (t >= 0.995) {
          this.scene.remove(groundHalo);
          groundHaloMat.dispose();
        }
      },
    });
  }

  /**
   * FINE-ART SETPIECE 5: Colossal Unfurling 12-Petal "Sacred Flame Lotus" × Hokusai Wave Crests!
   * Sculpted double-tier Kintsugi lacquer-gold botanical lotus (6 wide outer petals + 6 soaring
   * inner petals) cradled by 4 curling Ukiyo-e Hokusai woodblock ink-gold flame waves!
   * Replaces generic cylinders/tornados with breathtaking Japanese fine-art spectacle.
   */
  private spawnSacredFlameLotus(
    pos: THREE.Vector3,
    radius: number,
    duration: number,
    style: VfxStyle = 'pyro',
  ): void {
    const group = new THREE.Group();
    group.position.set(pos.x, 0.06, pos.z);

    const baseCol =
      style === 'pyro'
        ? this.hdrCol(1.35, 0.14, 0.06)
        : style === 'red'
          ? this.hdrCol(1.65, 0.06, 0.16)
          : this.hdrCol(0.14, 0.24, 1.35);
    const tipCol =
      style === 'pyro'
        ? this.hdrCol(4.6, 1.35, 0.24)
        : style === 'red'
          ? this.hdrCol(4.9, 0.24, 0.42)
          : this.hdrCol(0.75, 2.85, 4.9);
    const goldCol =
      style === 'void' ? this.hdrCol(1.9, 3.9, 5.2) : this.hdrCol(5.0, 3.4, 0.78);

    const outerMat = createKintsugiPetalMaterial(baseCol, tipCol, goldCol);
    const innerMat = createKintsugiPetalMaterial(tipCol.clone().multiplyScalar(0.55), goldCol, this.hdrCol(5.4, 4.2, 1.6));
    const waveMat = createKintsugiPetalMaterial(
      new THREE.Color(0.05, 0.02, 0.06),
      tipCol,
      goldCol,
    );

    const outerPetals: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const p = new THREE.Mesh(this.lotusPetalGeo, outerMat);
      p.rotation.order = 'YXZ';
      p.rotation.y = ang;
      p.rotation.x = 0.25;
      p.scale.set(radius * 0.92, radius * 1.12, radius * 0.92);
      group.add(p);
      outerPetals.push(p);
    }

    const innerPetals: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const p = new THREE.Mesh(this.lotusPetalGeo, innerMat);
      p.rotation.order = 'YXZ';
      p.rotation.y = ang;
      p.rotation.x = 0.12;
      p.scale.set(radius * 0.62, radius * 0.88, radius * 0.65);
      p.position.y = 0.18;
      group.add(p);
      innerPetals.push(p);
    }

    // 4 Sweeping Curling Hokusai Woodblock Ink-Gold Wave Crests orbiting the Lotus perimeter!
    const wavesGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const w = new THREE.Mesh(this.hokusaiWaveGeo, waveMat);
      w.rotation.y = (i / 4) * Math.PI * 2 + 0.4;
      w.scale.set(radius * 0.78, radius * 0.62, radius * 0.78);
      wavesGroup.add(w);
    }
    group.add(wavesGroup);

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        const elapsed = t * duration;
        outerMat.uniforms.uTime.value = elapsed;
        innerMat.uniforms.uTime.value = elapsed + 1.2;
        waveMat.uniforms.uTime.value = elapsed * 1.4;

        const unfold = 1 - Math.pow(1 - Math.min(1, t * 2.8), 3);
        const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;

        // Graceful sacred lotus unfurling choreography
        group.rotation.y = elapsed * 0.18;
        wavesGroup.rotation.y = -elapsed * 0.72;
        const wScale = 0.45 + unfold * 0.72;
        wavesGroup.scale.set(wScale, 0.35 + unfold * 0.82, wScale);

        for (let i = 0; i < outerPetals.length; i++) {
          outerPetals[i].rotation.x = 0.18 + unfold * 0.92;
          outerPetals[i].scale.set(
            radius * (0.45 + unfold * 0.55),
            radius * (0.35 + unfold * 0.85),
            radius * (0.45 + unfold * 0.55),
          );
        }
        for (let i = 0; i < innerPetals.length; i++) {
          innerPetals[i].rotation.x = 0.08 + unfold * 0.48;
          innerPetals[i].scale.set(
            radius * (0.32 + unfold * 0.36),
            radius * (0.28 + unfold * 0.68),
            radius * (0.32 + unfold * 0.36),
          );
        }

        outerMat.uniforms.uOpacity.value = 0.94 * fade;
        innerMat.uniforms.uOpacity.value = 0.92 * fade;
        waveMat.uniforms.uOpacity.value = 0.88 * fade;
      },
    });
  }

  /**
   * FINE-ART SETPIECE 6: Sculpted 3D "Celestial Armillary Sphere" Orrery!
   * Three nested tilted gilded-cyan / imperial-violet gyroscopic gimbal rings studded with
   * luminous orbital star-nodes spinning smoothly around a jet-black relativistic Event Horizon!
   */
  private spawnCelestialArmillary(
    pos: THREE.Vector3,
    radius: number,
    duration: number,
    style: VfxStyle = 'void',
    travelTo?: THREE.Vector3,
  ): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const primaryCol =
      style === 'void'
        ? this.hdrCol(1.35, 3.6, 5.4)
        : style === 'red'
          ? this.hdrCol(5.2, 0.42, 0.55)
          : this.hdrCol(5.0, 2.8, 0.65);
    const goldCol =
      style === 'void'
        ? this.hdrCol(3.8, 2.1, 5.6)
        : style === 'red'
          ? this.hdrCol(5.2, 3.1, 0.85)
          : this.hdrCol(5.2, 3.6, 0.95);

    // AAA Engraved Celestial Gold Armillary Metalwork + Flowing Plasma Energy Bands + Chiseled Crystal Star-Nodes!
    const ringMatA = createForgedRelicShaderMaterial(
      style === 'red' ? new THREE.Color(0.55, 0.16, 0.22) : new THREE.Color(0.46, 0.34, 0.18),
      primaryCol,
      goldCol,
      2,
    );
    const ringMatB = createPremiumEnergyRingMaterial(goldCol, primaryCol, 2.2);
    const nodeCrystalMat = createChiseledCrystalShaderMaterial(
      style === 'red' ? new THREE.Color(0.38, 0.04, 0.12) : new THREE.Color(0.08, 0.18, 0.55),
      primaryCol,
      goldCol,
    );
    const coreBhMat = createBlackHoleLensMaterial(
      primaryCol,
      goldCol,
      this.hdrCol(3.2, 4.4, 5.6),
    );
    const inkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.015, 0.008, 0.028),
      transparent: true,
      opacity: 0.92,
    });

    // Relativistic Gargantua miniature singularity core at the heart of the Orrery!
    const core = new THREE.Mesh(this.lowSphereGeo, coreBhMat);
    core.scale.setScalar(radius * 0.34);
    group.add(core);

    // 3 Nested Tilted Gyroscopic Gimbal Rings with orbiting chiseled crystal star-nodes!
    const gimbals: THREE.Group[] = [];
    const ringRadii = [1.0, 0.82, 0.62];
    const tilts = [
      [0.45, 0.0, 0.25],
      [-0.65, 0.8, 0.55],
      [1.15, -0.5, -0.35],
    ];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.rotation.set(tilts[i][0], tilts[i][1], tilts[i][2]);
      const rScale = radius * ringRadii[i];

      // Sculpted engraved celestial brass gimbal band
      const ring = new THREE.Mesh(this.thinRingGeo, i === 1 ? ringMatB : ringMatA);
      ring.scale.setScalar(rScale);
      g.add(ring);

      // Luminous inner plasma meridian halo paired with the outer forged ring
      const energyHalo = new THREE.Mesh(this.thinRingGeo, ringMatB);
      energyHalo.scale.set(rScale * 0.94, rScale * 0.94, rScale * 0.94);
      g.add(energyHalo);

      // Sumi-e dark backing meridian ring for ultra-sharp depth silhouette
      const inkRing = new THREE.Mesh(this.thinRingGeo, inkMat);
      inkRing.scale.set(rScale * 1.03, rScale * 1.03, rScale * 1.4);
      g.add(inkRing);

      // 4 Chiseled Crystal orbital celestial star-nodes studded around the gimbal equator
      for (let n = 0; n < 4; n++) {
        const na = (n / 4) * Math.PI * 2;
        const node = new THREE.Mesh(this.voidShardGeo, nodeCrystalMat);
        node.position.set(Math.cos(na) * rScale, Math.sin(na) * rScale, 0);
        node.scale.setScalar(radius * 0.18);
        g.add(node);
      }

      group.add(g);
      gimbals.push(g);
    }

    const startPos = pos.clone();
    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        const elapsed = t * duration;
        if (travelTo) {
          group.position.lerpVectors(startPos, travelTo, Math.min(1, t * 1.12));
        }
        const pop = 1 - Math.pow(1 - Math.min(1, t * 4.2), 3);
        const fade = t > 0.76 ? 1 - (t - 0.76) / 0.24 : 1.0;

        group.scale.setScalar(0.25 + pop * 0.75);
        gimbals[0].rotation.y += dt * 1.85;
        gimbals[0].rotation.x += dt * 0.65;
        gimbals[1].rotation.z -= dt * 2.45;
        gimbals[1].rotation.y += dt * 1.15;
        gimbals[2].rotation.x += dt * 3.15;
        gimbals[2].rotation.z += dt * 1.4;

        ringMatA.uniforms.uTime.value = elapsed;
        ringMatA.uniforms.uOpacity.value = 0.96 * fade;
        ringMatB.uniforms.uTime.value = elapsed;
        ringMatB.uniforms.uOpacity.value = 0.9 * fade;
        nodeCrystalMat.uniforms.uTime.value = elapsed;
        nodeCrystalMat.uniforms.uOpacity.value = 0.96 * fade;
        coreBhMat.uniforms.uTime.value = elapsed;
        coreBhMat.uniforms.uOpacity.value = 0.95 * fade;
        inkMat.opacity = 0.92 * fade;
      },
    });
  }

  /**
   * FINE-ART SETPIECE 7: Shattering Floating Hexagonal Gothic "Stained-Glass Mirror Portal"!
   * Suspended leaded-glass Voronoi prism window that gleams along a Void trajectory, lights up
   * with glowing stress fractures (`uShatter`), then physically explodes into tumbling glass shards!
   */
  private spawnShatteringMirrorGate(
    pos: THREE.Vector3,
    yaw: number,
    radius: number,
    shatterDelay: number,
    duration: number,
    style: VfxStyle = 'void',
  ): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;

    const pri =
      style === 'red'
        ? this.hdrCol(2.4, 0.12, 0.24)
        : style === 'pyro'
          ? this.hdrCol(2.6, 0.85, 0.14)
          : this.hdrCol(0.32, 1.55, 3.2);
    const sec =
      style === 'red'
        ? this.hdrCol(3.1, 0.95, 0.28)
        : style === 'pyro'
          ? this.hdrCol(3.2, 2.0, 0.42)
          : this.hdrCol(1.65, 0.38, 3.2);
    const acc =
      style === 'red'
        ? this.hdrCol(3.6, 2.1, 0.78)
        : this.hdrCol(1.4, 2.9, 3.8);

    const glassMat = createStainedGlassPrismMaterial(pri, sec, acc);
    const pane = new THREE.Mesh(this.hexPortalGeo, glassMat);
    pane.scale.setScalar(radius);
    group.add(pane);

    // Ornate leaded gothic forged cathedral gold border frame
    const frameMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.52, 0.38, 0.16),
      acc,
      pri,
      2,
    );
    const outerFrame = new THREE.Mesh(this.thinRingGeo, frameMat);
    outerFrame.scale.setScalar(radius * 1.02);
    group.add(outerFrame);

    // 14 Tumbling Chiseled Crystal Stained-Glass Shards hidden until the moment of shatter!
    const shardMatA = createChiseledCrystalShaderMaterial(
      style === 'red' ? new THREE.Color(0.35, 0.03, 0.1) : new THREE.Color(0.06, 0.16, 0.45),
      pri,
      acc,
    );
    shardMatA.uniforms.uOpacity.value = 0.0;
    const shardMatB = createChiseledCrystalShaderMaterial(
      style === 'red' ? new THREE.Color(0.42, 0.12, 0.04) : new THREE.Color(0.22, 0.06, 0.45),
      sec,
      acc,
    );
    shardMatB.uniforms.uOpacity.value = 0.0;
    const shards: { mesh: THREE.Mesh; vel: THREE.Vector3; rotVel: THREE.Vector3 }[] = [];
    const shardCount = this.isSoftwareGl ? 9 : 14;
    for (let i = 0; i < shardCount; i++) {
      const sMesh = new THREE.Mesh(this.hexGlassGeo, i % 2 === 0 ? shardMatA : shardMatB);
      const a = (i / shardCount) * Math.PI * 2;
      const r = radius * (0.2 + (i % 3) * 0.28);
      sMesh.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
      sMesh.scale.setScalar(radius * (0.22 + (i % 3) * 0.1));
      sMesh.visible = false;
      group.add(sMesh);
      shards.push({
        mesh: sMesh,
        vel: new THREE.Vector3(Math.cos(a) * (3.2 + (i % 4) * 1.4), Math.sin(a) * (2.6 + (i % 3) * 1.2) + 1.2, 4.5 + (i % 3) * 2.2),
        rotVel: new THREE.Vector3((i % 2 ? 1 : -1) * 5.2, 4.4, -3.8),
      });
    }

    let shattered = false;
    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        const elapsed = t * duration;
        glassMat.uniforms.uTime.value = elapsed;
        frameMat.uniforms.uTime.value = elapsed;
        shardMatA.uniforms.uTime.value = elapsed;
        shardMatB.uniforms.uTime.value = elapsed;

        if (elapsed < shatterDelay) {
          const emerge = Math.min(1, elapsed / Math.max(0.08, shatterDelay * 0.45));
          const stress = Math.max(0, (elapsed - shatterDelay * 0.45) / Math.max(0.05, shatterDelay * 0.55));
          group.scale.setScalar(0.35 + emerge * 0.65);
          glassMat.uniforms.uShatter.value = stress;
          glassMat.uniforms.uOpacity.value = 0.94;
          frameMat.uniforms.uOpacity.value = 0.96;
        } else {
          if (!shattered) {
            shattered = true;
            pane.visible = false;
            outerFrame.visible = false;
            this.spawnShockwaveRing(pos, radius * 2.2, 0.28, acc, pri);
            for (const s of shards) s.mesh.visible = true;
          }
          const postT = (elapsed - shatterDelay) / Math.max(0.05, duration - shatterDelay);
          const fade = Math.max(0, 1 - postT);
          shardMatA.uniforms.uOpacity.value = 0.96 * fade;
          shardMatB.uniforms.uOpacity.value = 0.96 * fade;
          for (const s of shards) {
            s.mesh.position.addScaledVector(s.vel, dt);
            s.vel.y -= 5.8 * dt;
            s.mesh.rotation.x += s.rotVel.x * dt;
            s.mesh.rotation.y += s.rotVel.y * dt;
            s.mesh.rotation.z += s.rotVel.z * dt;
          }
        }
      },
    });
  }

  /**
   * FINE-ART SETPIECE 8: Blooming 16-Blade Gothic "Kaleidoscope Star-Rose Window"!
   * Sculpted stained-glass cathedral rose window / crystalline lotus with 8 sweeping outer prism
   * petals, 8 inner gilded star-lancets, and a concentric leaded glass rosette — unfolds dramatically
   * vertically or radially at Reversal Red & Hollow Purple climaxes instead of a plain blast ball!
   */
  private spawnKaleidoscopeStarRose(
    pos: THREE.Vector3,
    radius: number,
    yaw: number,
    duration: number,
    style: VfxStyle = 'red',
    vertical = true,
  ): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;
    if (!vertical) {
      group.rotation.x = -Math.PI / 2;
    }

    const pri =
      style === 'red'
        ? this.hdrCol(2.8, 0.12, 0.24)
        : style === 'pyro'
          ? this.hdrCol(3.1, 0.95, 0.16)
          : this.hdrCol(1.5, 0.42, 3.4);
    const sec =
      style === 'red'
        ? this.hdrCol(3.5, 1.35, 0.32)
        : style === 'pyro'
          ? this.hdrCol(3.5, 2.35, 0.48)
          : this.hdrCol(0.45, 2.15, 3.6);
    const acc =
      style === 'red'
        ? this.hdrCol(3.8, 2.45, 0.85)
        : this.hdrCol(2.1, 3.1, 4.0);

    const glassMat = createStainedGlassPrismMaterial(pri, sec, acc);
    const petalMat = createKintsugiPetalMaterial(pri.clone().multiplyScalar(0.45), sec, acc);

    // Central Gothic Rose Window disc
    const roseDisc = new THREE.Mesh(this.hexPortalGeo, glassMat);
    roseDisc.scale.setScalar(radius * 0.68);
    group.add(roseDisc);

    // 8 Outer Stained-Glass Star-Rose Petals radiating like cathedral tracery!
    const outerWheel = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const p = new THREE.Mesh(this.lotusPetalGeo, petalMat);
      p.rotation.z = a;
      p.scale.set(radius * 0.42, radius * 1.15, radius * 0.35);
      outerWheel.add(p);
    }
    group.add(outerWheel);

    // 8 Inner Counter-Rotating Forged Cathedral-Gold Star Lancets!
    const innerWheel = new THREE.Group();
    const lancetMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.55, 0.38, 0.14),
      acc,
      sec,
      2,
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const l = new THREE.Mesh(this.sunBladeTipGeo, lancetMat);
      l.rotation.z = a;
      l.position.set(-Math.sin(a) * radius * 0.48, Math.cos(a) * radius * 0.48, 0.08);
      l.scale.set(radius * 0.18, radius * 0.72, radius * 0.12);
      innerWheel.add(l);
    }
    group.add(innerWheel);

    // Crisp outer flowing celestial plasma halo
    const rimMat = createPremiumEnergyRingMaterial(acc, pri, 2.0);
    const rim = new THREE.Mesh(this.thinRingGeo, rimMat);
    rim.scale.setScalar(radius * 0.96);
    group.add(rim);

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        const elapsed = t * duration;
        glassMat.uniforms.uTime.value = elapsed;
        petalMat.uniforms.uTime.value = elapsed;
        lancetMat.uniforms.uTime.value = elapsed;
        rimMat.uniforms.uTime.value = elapsed;

        const unfold = 1 - Math.pow(1 - Math.min(1, t * 3.4), 3);
        const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;

        group.scale.setScalar(0.18 + unfold * 0.88);
        outerWheel.rotation.z += dt * 0.42;
        innerWheel.rotation.z -= dt * 0.85;
        roseDisc.rotation.z += dt * 0.22;

        glassMat.uniforms.uShatter.value = t > 0.65 ? ((t - 0.65) / 0.35) * 0.9 : 0.0;
        glassMat.uniforms.uOpacity.value = 0.88 * fade;
        petalMat.uniforms.uOpacity.value = 0.92 * fade;
        lancetMat.uniforms.uOpacity.value = 0.96 * fade;
        rimMat.uniforms.uOpacity.value = 0.92 * fade;
      },
    });
  }

  /**
   * BESPOKE SETPIECE 1 (EXCLUSIVE TO PYRO LMB TAP):
   * 7-Blade Sumi-e Ink & Crimson-Gold Katana War-Fan ("Ogi" Folding Fan Silhouette).
   * Seven long sculpted katanas fan wide across -58°..+58° with gilded tsuba handguards and glowing crimson hamon edges.
   */

  /**
   * POETIC FINE-ART HELPER A (ZERO-BUZZ):
   * Releases 10–28 luminous Shrine Sky-Lanterns (Pyro: warm lacquer-gold Toro; Void: faceted sapphire-amethyst
   * Star-Lanterns; Red: imperial ruby Sanctuary Lanterns) ascending serenely in a slow celestial spiral!
   */
  private spawnLanternAscension(
    center: THREE.Vector3,
    count: number,
    radius: number,
    duration: number,
    style: 'pyro' | 'void' | 'red',
  ): void {
    const group = new THREE.Group();
    group.position.set(center.x, 0, center.z);
    this.scene.add(group);

    const bodyMat =
      style === 'void'
        ? createChiseledCrystalShaderMaterial(
            new THREE.Color(0.04, 0.14, 0.56),
            new THREE.Color(0.26, 0.62, 2.2),
            this.hdrCol(2.4, 4.4, 5.8),
          )
        : style === 'red'
          ? createChiseledCrystalShaderMaterial(
              new THREE.Color(0.42, 0.02, 0.12),
              new THREE.Color(1.85, 0.16, 0.42),
              this.hdrCol(5.4, 1.8, 2.4),
            )
          : createForgedRelicShaderMaterial(
              new THREE.Color(0.92, 0.46, 0.08),
              this.hdrCol(5.4, 3.6, 0.85),
              this.hdrCol(5.6, 2.4, 0.45),
              2,
            );

    const frameMat = new THREE.MeshStandardMaterial({
      color: style === 'void' ? 0x090b24 : 0x16070a,
      emissive: style === 'void' ? 0x3a64ff : style === 'red' ? 0xc41242 : 0xd46a10,
      emissiveIntensity: 0.65,
      metalness: 0.72,
      roughness: 0.28,
      transparent: true,
      opacity: 0.96,
    });

    const haloMat = createPremiumEnergyRingMaterial(
      style === 'void'
        ? this.hdrCol(2.4, 4.6, 5.8)
        : style === 'red'
          ? this.hdrCol(5.4, 1.4, 2.4)
          : this.hdrCol(5.6, 3.8, 0.95),
      style === 'void'
        ? this.hdrCol(3.4, 1.2, 5.6)
        : style === 'red'
          ? this.hdrCol(4.2, 0.2, 0.9)
          : this.hdrCol(4.6, 0.72, 0.12),
      1.6,
    );

    const lanterns: {
      node: THREE.Group;
      angle: number;
      dist: number;
      baseY: number;
      riseSpeed: number;
      swayPhase: number;
      scale: number;
    }[] = [];

    for (let i = 0; i < count; i++) {
      const f = i / Math.max(1, count);
      const angle = f * Math.PI * 2 + (i % 3) * 0.35;
      const dist = radius * (0.28 + ((i * 0.37) % 0.72));
      const baseY = 0.65 + (i % 5) * 0.55;
      const scale = 0.72 + (i % 4) * 0.18;

      const node = new THREE.Group();
      const body = new THREE.Mesh(
        style === 'pyro' ? this.boxGeo : this.voidShardGeo,
        bodyMat,
      );
      if (style === 'pyro') {
        body.scale.set(0.42 * scale, 0.68 * scale, 0.42 * scale);
      } else {
        body.scale.set(0.95 * scale, 1.55 * scale, 0.95 * scale);
      }
      const cap = new THREE.Mesh(this.boxGeo, frameMat);
      cap.scale.set(0.54 * scale, 0.09 * scale, 0.54 * scale);
      cap.position.y = 0.38 * scale;
      const base = new THREE.Mesh(this.boxGeo, frameMat);
      base.scale.set(0.46 * scale, 0.08 * scale, 0.46 * scale);
      base.position.y = -0.36 * scale;
      const halo = new THREE.Mesh(this.thinRingGeo, haloMat);
      halo.rotation.x = Math.PI / 2;
      halo.scale.setScalar(0.56 * scale);

      node.add(body, cap, base, halo);
      node.position.set(Math.cos(angle) * dist, baseY, Math.sin(angle) * dist);
      group.add(node);

      lanterns.push({
        node,
        angle,
        dist,
        baseY,
        riseSpeed: 2.8 + (i % 5) * 0.85,
        swayPhase: i * 1.17,
        scale,
      });
    }

    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        const el = t * duration;
        const fadeIn = Math.min(1, t / 0.14);
        const fadeOut = t > 0.68 ? 1 - Math.pow((t - 0.68) / 0.32, 1.5) : 1.0;
        const alpha = fadeIn * fadeOut;

        bodyMat.uniforms.uTime.value = el;
        bodyMat.uniforms.uOpacity.value = 0.95 * alpha;
        haloMat.uniforms.uTime.value = el;
        haloMat.uniforms.uOpacity.value = 0.82 * alpha;
        frameMat.opacity = 0.95 * alpha;

        for (let i = 0; i < lanterns.length; i++) {
          const l = lanterns[i];
          const a = l.angle + el * 0.36;
          const r = l.dist * (0.88 + t * 0.24) + Math.sin(el * 1.6 + l.swayPhase) * 0.35;
          const y = l.baseY + el * l.riseSpeed + Math.cos(el * 1.8 + l.swayPhase) * 0.22;
          l.node.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
          l.node.rotation.y = a + el * 0.8;
          l.node.rotation.z = Math.sin(el * 1.9 + l.swayPhase) * 0.1;
          const s = l.scale * (0.4 + fadeIn * 0.6);
          l.node.scale.setScalar(s);
        }
      },
    });
  }

  /**
   * POETIC FINE-ART HELPER B (ZERO-BUZZ):
   * Releases 14–32 sculpted curved 3D Kintsugi jewel petals gliding gracefully on silk wind currents!
   */
  private spawnPetalDriftCloud(
    center: THREE.Vector3,
    count: number,
    radius: number,
    duration: number,
    style: 'pyro' | 'void' | 'red',
  ): void {
    const group = new THREE.Group();
    group.position.set(center.x, 0, center.z);
    this.scene.add(group);

    const petalMat =
      style === 'void'
        ? createKintsugiPetalMaterial(
            new THREE.Color(0.06, 0.14, 0.62),
            this.hdrCol(1.8, 3.8, 5.8),
            this.hdrCol(4.8, 3.6, 1.2),
          )
        : style === 'red'
          ? createKintsugiPetalMaterial(
              new THREE.Color(0.48, 0.02, 0.14),
              this.hdrCol(5.4, 0.65, 1.8),
              this.hdrCol(5.4, 3.4, 1.2),
            )
          : createKintsugiPetalMaterial(
              new THREE.Color(0.54, 0.04, 0.04),
              this.hdrCol(5.4, 1.25, 0.18),
              this.hdrCol(5.6, 3.8, 0.85),
            );

    const petals: {
      mesh: THREE.Mesh;
      angle: number;
      startR: number;
      endR: number;
      baseY: number;
      riseY: number;
      phase: number;
      spinRate: number;
      scale: number;
    }[] = [];

    for (let i = 0; i < count; i++) {
      const f = i / Math.max(1, count);
      const angle = f * Math.PI * 2 + (i % 5) * 0.24;
      const scale = 0.52 + (i % 4) * 0.18;
      const mesh = new THREE.Mesh(this.lotusPetalGeo, petalMat);
      mesh.scale.set(0.42 * scale, 0.92 * scale, 0.26 * scale);
      group.add(mesh);

      petals.push({
        mesh,
        angle,
        startR: radius * (0.14 + (i % 4) * 0.12),
        endR: radius * (0.72 + ((i * 0.29) % 0.55)),
        baseY: 0.75 + (i % 6) * 0.52,
        riseY: 2.6 + (i % 5) * 1.15,
        phase: i * 0.93,
        spinRate: (i % 2 === 0 ? 1 : -1) * (1.2 + (i % 3) * 0.55),
        scale,
      });
    }

    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        const el = t * duration;
        const ease = 1 - Math.pow(1 - t, 2.2);
        const fadeIn = Math.min(1, t / 0.12);
        const fadeOut = t > 0.62 ? 1 - Math.pow((t - 0.62) / 0.38, 1.5) : 1.0;

        petalMat.uniforms.uTime.value = el;
        petalMat.uniforms.uOpacity.value = 0.94 * fadeIn * fadeOut;

        for (let i = 0; i < petals.length; i++) {
          const p = petals[i];
          const a = p.angle + el * 0.75;
          const r = THREE.MathUtils.lerp(p.startR, p.endR, ease);
          const y = p.baseY + p.riseY * ease + Math.sin(el * 2.6 + p.phase) * 0.38;
          p.mesh.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
          p.mesh.rotation.set(
            0.5 + Math.sin(el * 2.2 + p.phase) * 0.55,
            a + el * p.spinRate,
            Math.cos(el * 1.9 + p.phase) * 0.65,
          );
        }
      },
    });
  }

  /**
   * HERO SCULPTURE: Monumental Hovering 3D Mythological Deity Mask Visage!
   * Built purely from shared geometries + AAA Forged Relic & Chiseled Crystal shaders (ZERO leaks, ZERO buzz!):
   * - 'pyro': Kagutsuchi — Crowned Vermilion-Gold Hannya/Oni Deity Mask (curved golden horns, fangs, third eye, Sun-Wheel Halo)
   * - 'void': Metatron — Six-Eyed Celestial Seraph Archon Mask (6 luminous sapphire eyes, 5-spire diadem, twin crystal Seraph Wings, Constellation Halo)
   * - 'red': Crimson Cathedral Seraph Mask (imperial ruby & cathedral gold angelic mask + stained-glass wing crests)
   */
  private spawnDeityMaskVisage(
    center: THREE.Vector3,
    yaw: number,
    scale: number,
    duration: number,
    style: 'pyro' | 'void' | 'red',
  ): void {
    const root = new THREE.Group();
    root.position.copy(center);
    root.rotation.set(0.16, yaw, 0);
    this.scene.add(root);

    const isPyro = style === 'pyro';
    const isRed = style === 'red';

    const faceMat = createForgedRelicShaderMaterial(
      isPyro
        ? new THREE.Color(0.055, 0.018, 0.032)
        : isRed
          ? new THREE.Color(0.11, 0.015, 0.04)
          : new THREE.Color(0.038, 0.052, 0.135),
      isPyro
        ? this.hdrCol(1.85, 0.36, 0.08)
        : isRed
          ? this.hdrCol(2.05, 0.22, 0.42)
          : this.hdrCol(0.45, 1.35, 2.35),
      isPyro
        ? this.hdrCol(2.25, 1.25, 0.30)
        : isRed
          ? this.hdrCol(2.25, 1.25, 0.48)
          : this.hdrCol(2.15, 1.55, 0.48),
      isPyro ? 0 : 1,
    );
    const goldMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.52, 0.34, 0.09),
      this.hdrCol(2.15, 1.38, 0.32),
      this.hdrCol(2.35, 1.72, 0.52),
      2,
    );
    const crystalMat = createChiseledCrystalShaderMaterial(
      isPyro
        ? new THREE.Color(0.28, 0.03, 0.02)
        : isRed
          ? new THREE.Color(0.32, 0.02, 0.10)
          : new THREE.Color(0.03, 0.10, 0.42),
      isPyro
        ? this.hdrCol(2.05, 0.58, 0.10)
        : isRed
          ? this.hdrCol(2.25, 0.28, 0.56)
          : this.hdrCol(0.48, 1.55, 2.55),
      isPyro
        ? this.hdrCol(2.35, 1.48, 0.38)
        : isRed
          ? this.hdrCol(2.35, 1.05, 0.85)
          : this.hdrCol(1.45, 1.85, 2.65),
    );
    const haloMat = createPremiumEnergyRingMaterial(
      isPyro
        ? this.hdrCol(2.35, 1.48, 0.38)
        : isRed
          ? this.hdrCol(2.35, 0.48, 0.72)
          : this.hdrCol(0.85, 1.85, 2.65),
      isPyro
        ? this.hdrCol(1.95, 0.38, 0.08)
        : isRed
          ? this.hdrCol(1.95, 0.18, 0.38)
          : this.hdrCol(1.45, 0.48, 2.45),
      2.0,
    );
    const eyeMat = new THREE.MeshBasicMaterial({
      color: isPyro
        ? this.hdrCol(2.65, 1.65, 0.38)
        : isRed
          ? this.hdrCol(2.65, 0.52, 0.78)
          : this.hdrCol(0.85, 2.15, 2.85),
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      fog: false,
    });

    // 1. Multi-Planed Sculpted Mythological Mask Faceplate
    const faceCore = new THREE.Mesh(this.lowSphereGeo, faceMat);
    faceCore.scale.set(1.22, 1.65, 0.72);
    root.add(faceCore);

    const browRidge = new THREE.Mesh(this.boxGeo, faceMat);
    browRidge.scale.set(1.88, 0.34, 0.56);
    browRidge.position.set(0, 0.48, 0.58);
    const browGold = new THREE.Mesh(this.boxGeo, goldMat);
    browGold.scale.set(1.98, 0.095, 0.62);
    browGold.position.set(0, 0.66, 0.62);
    const noseBridge = new THREE.Mesh(this.coneGeo, faceMat);
    noseBridge.scale.set(0.24, 0.88, 0.24);
    noseBridge.rotation.x = 0.26;
    noseBridge.position.set(0, 0.04, 0.86);
    const noseGold = new THREE.Mesh(this.boxGeo, goldMat);
    noseGold.scale.set(0.085, 0.72, 0.16);
    noseGold.position.set(0, 0.18, 0.88);
    const chinPlate = new THREE.Mesh(this.coneGeo, faceMat);
    chinPlate.rotation.x = Math.PI;
    chinPlate.scale.set(0.72, 0.96, 0.52);
    chinPlate.position.set(0, -1.28, 0.34);
    root.add(browRidge, browGold, noseBridge, noseGold, chinPlate);

    for (const s of [-1, 1]) {
      // Sculpted Cheekbone Planes & Golden Temple Filigree
      const cheek = new THREE.Mesh(this.voidShardGeo, faceMat);
      cheek.scale.set(0.88, 0.72, 0.48);
      cheek.position.set(s * 0.82, -0.18, 0.48);
      cheek.rotation.set(0.16, s * 0.36, -s * 0.24);
      const cheekTrim = new THREE.Mesh(this.boxGeo, goldMat);
      cheekTrim.scale.set(0.74, 0.09, 0.14);
      cheekTrim.position.set(s * 0.78, -0.14, 0.80);
      cheekTrim.rotation.set(0.12, s * 0.32, -s * 0.30);

      // Main Fierce Slanted Glowing Deity Eyes + Gilded Eyelid Frames
      const eye = new THREE.Mesh(this.voidShardGeo, eyeMat);
      eye.scale.set(0.56, 0.20, 0.18);
      eye.position.set(s * 0.56, 0.26, 0.84);
      eye.rotation.set(0, s * 0.22, s * (isPyro ? 0.28 : 0.16));
      const lid = new THREE.Mesh(this.boxGeo, goldMat);
      lid.scale.set(0.78, 0.075, 0.16);
      lid.position.set(s * 0.58, 0.42, 0.84);
      lid.rotation.set(0, s * 0.22, s * (isPyro ? 0.30 : 0.18));

      root.add(cheek, cheekTrim, eye, lid);
    }

    if (isPyro) {
      // KAGUTSUCHI ONI MASK: Forehead Third-Eye Sun Seal, Glowing Fanged Maw & Twin Curved Golden Demon Horns!
      const thirdEye = new THREE.Mesh(this.voidShardGeo, eyeMat);
      thirdEye.scale.set(0.28, 0.62, 0.20);
      thirdEye.position.set(0, 1.04, 0.82);
      const thirdRim = new THREE.Mesh(this.thinRingGeo, goldMat);
      thirdRim.scale.set(0.32, 0.56, 0.32);
      thirdRim.position.set(0, 1.04, 0.80);
      const mawGlow = new THREE.Mesh(this.boxGeo, eyeMat);
      mawGlow.scale.set(1.26, 0.46, 0.26);
      mawGlow.position.set(0, -0.74, 0.64);
      root.add(thirdEye, thirdRim, mawGlow);

      for (const fx of [-0.46, -0.18, 0.18, 0.46]) {
        const fang = new THREE.Mesh(this.coneGeo, goldMat);
        fang.rotation.x = Math.PI;
        fang.scale.set(0.11, 0.42, 0.11);
        fang.position.set(fx, -0.60, 0.80);
        root.add(fang);
      }
      for (const s of [-1, 1]) {
        const lowerFang = new THREE.Mesh(this.coneGeo, goldMat);
        lowerFang.scale.set(0.13, 0.48, 0.13);
        lowerFang.position.set(s * 0.36, -0.86, 0.82);
        const hornBase = new THREE.Mesh(this.fangSpireGeo, goldMat);
        hornBase.position.set(s * 0.92, 1.56, 0.32);
        hornBase.rotation.set(0.15, 0, -s * 0.42);
        hornBase.scale.set(0.46, 2.35, 0.46);
        const hornTip = new THREE.Mesh(this.sunBladeTipGeo, crystalMat);
        hornTip.position.set(s * 1.48, 2.68, 0.14);
        hornTip.rotation.set(-0.18, 0, s * 0.18);
        hornTip.scale.set(0.44, 1.85, 0.44);
        root.add(lowerFang, hornBase, hornTip);
      }
    } else {
      // SERAPH ARCHON / RUBY CATHEDRAL MASK: 6 Luminous Eyes (Void) or Forehead Star (Red) + 5-Spire Crown + Twin Chiseled Crystal Wing-Crests!
      if (style === 'void') {
        for (const s of [-1, 1]) {
          const upperEye = new THREE.Mesh(this.voidShardGeo, eyeMat);
          upperEye.scale.set(0.44, 0.16, 0.16);
          upperEye.position.set(s * 0.62, 0.78, 0.74);
          upperEye.rotation.set(0, s * 0.22, s * 0.22);
          const lowerEye = new THREE.Mesh(this.voidShardGeo, eyeMat);
          lowerEye.scale.set(0.40, 0.15, 0.16);
          lowerEye.position.set(s * 0.50, -0.24, 0.78);
          lowerEye.rotation.set(0, s * 0.22, -s * 0.18);
          root.add(upperEye, lowerEye);
        }
      } else {
        const crownRuby = new THREE.Mesh(this.voidShardGeo, eyeMat);
        crownRuby.scale.set(0.32, 0.66, 0.22);
        crownRuby.position.set(0, 1.02, 0.82);
        root.add(crownRuby);
      }
      // 5-Spire Regal Cathedral Diadem
      for (let k = -2; k <= 2; k++) {
        const spireH = 1.65 - Math.abs(k) * 0.28;
        const spire = new THREE.Mesh(this.sunBladeTipGeo, k % 2 === 0 ? goldMat : crystalMat);
        spire.position.set(k * 0.42, 1.48 + spireH * 0.35, 0.34 - Math.abs(k) * 0.08);
        spire.rotation.z = -k * 0.16;
        spire.scale.set(0.28, spireH, 0.24);
        root.add(spire);
      }
      // Twin Chiseled Crystal Seraph Wing-Crests fanning off the temples!
      for (const s of [-1, 1]) {
        for (let f = 0; f < 4; f++) {
          const t = f / 3;
          const fLen = 3.2 - t * 0.85;
          const feather = new THREE.Mesh(this.sunBladeTipGeo, f % 2 === 0 ? crystalMat : goldMat);
          const ang = 0.52 - t * 1.15;
          feather.position.set(
            s * (1.75 + Math.cos(ang) * fLen * 0.44),
            0.35 + Math.sin(ang) * fLen * 0.52 - t * 0.35,
            -0.38 - t * 0.18,
          );
          feather.rotation.z = -s * (Math.PI / 2 - ang);
          feather.scale.set(0.46 - t * 0.07, fLen, 0.26);
          root.add(feather);
        }
      }
    }

    // 2. Counter-Rotating 8-Spoked Sacred Golden Sun-Wheel / Constellation Halo behind the Deity Mask!
    const haloGroup = new THREE.Group();
    haloGroup.position.set(0, 0.25, -0.78);
    const haloOuter = new THREE.Mesh(this.thinRingGeo, goldMat);
    haloOuter.scale.setScalar(3.25);
    const haloInner = new THREE.Mesh(this.thinRingGeo, haloMat);
    haloInner.scale.setScalar(2.45);
    haloGroup.add(haloOuter, haloInner);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(this.sunBladeTipGeo, i % 2 === 0 ? goldMat : crystalMat);
      spoke.position.set(Math.cos(a) * 3.45, Math.sin(a) * 3.45, 0);
      spoke.rotation.z = a - Math.PI / 2;
      spoke.scale.set(0.26, 1.05, 0.20);
      haloGroup.add(spoke);
    }
    root.add(haloGroup);

    this.effects.push({
      mesh: root,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        const el = t * duration;
        const rise = Math.min(1, t / 0.18);
        const easeRise = 1 - Math.pow(1 - rise, 3);
        const fade = t > 0.72 ? 1 - Math.pow((t - 0.72) / 0.28, 1.4) : 1.0;

        root.scale.setScalar(scale * (0.28 + easeRise * 0.72) * (0.85 + fade * 0.15));
        root.position.y = center.y - (1 - easeRise) * 2.2 * scale + Math.sin(el * 1.4) * 0.28;
        haloGroup.rotation.z += dt * (isPyro ? 0.65 : -0.58);

        faceMat.uniforms.uTime.value = el;
        faceMat.uniforms.uOpacity.value = 0.96 * fade;
        goldMat.uniforms.uTime.value = el;
        goldMat.uniforms.uOpacity.value = 0.98 * fade;
        crystalMat.uniforms.uTime.value = el;
        crystalMat.uniforms.uOpacity.value = 0.95 * fade;
        haloMat.uniforms.uTime.value = el;
        haloMat.uniforms.uOpacity.value = 0.92 * fade;
        eyeMat.opacity = 0.98 * fade;
      },
    });
  }

  private spawnOgiBladeFan(origin: THREE.Vector3, dir: THREE.Vector3, tier: ChargeTier): void {
    const yaw = Math.atan2(dir.x, dir.z);
    const scale = 1.0 + (tier - 1) * 0.22;
    const fanRoot = new THREE.Group();
    fanRoot.position.set(origin.x + dir.x * 1.1, 1.48, origin.z + dir.z * 1.1);
    fanRoot.rotation.set(0.14, yaw, 0.08);
    this.scene.add(fanRoot);

    // AAA Forged Black Damascus Steel Katana Blade with animated glowing molten-gold Hamon cutting wave!
    const damascusBladeMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.14, 0.11, 0.16),
      this.hdrCol(4.8, 1.85, 0.32),
      this.hdrCol(5.0, 2.85, 0.72),
      1,
    );
    const goldGuardMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.62, 0.42, 0.14),
      this.hdrCol(4.8, 3.2, 0.72),
      this.hdrCol(5.2, 3.8, 1.2),
      2,
    );
    const arcEnergyMat = createPremiumEnergyRingMaterial(
      this.hdrCol(5.0, 3.4, 0.95),
      this.hdrCol(4.2, 0.95, 0.16),
      3.4,
    );
    const waveSlashMat = createVolumetricSlashWaveMaterial(
      this.hdrCol(5.4, 4.0, 1.5),
      this.hdrCol(4.5, 1.05, 0.18),
      new THREE.Color(0.16, 0.02, 0.04),
    );

    const bladeCount = 7;
    const blades: { pivot: THREE.Group; targetAngle: number; length: number }[] = [];
    for (let i = 0; i < bladeCount; i++) {
      const f = i / (bladeCount - 1) - 0.5; // -0.5 .. +0.5
      const targetAngle = f * 2.02; // -58° .. +58°
      const len = (4.15 - Math.abs(f) * 0.85) * scale;

      const pivot = new THREE.Group();
      pivot.rotation.y = -0.95; // starts folded tightly to one side!

      // Sculpted Curved Nihonto Katana Blade with animated glowing Hamon wave & sharp Kissaki tip!
      const blade = new THREE.Mesh(this.katanaBladeGeo, damascusBladeMat);
      blade.scale.set(2.45 * scale, 2.15 * scale, len);
      blade.position.z = 0.24 * scale;

      // Gilded circular tsuba handguard + short sculpted tsuka hilt
      const tsuba = new THREE.Mesh(this.thinRingGeo, goldGuardMat);
      tsuba.scale.setScalar(0.24 * scale);
      tsuba.position.z = 0.22 * scale;

      const hilt = new THREE.Mesh(this.boxGeo, goldGuardMat);
      hilt.scale.set(0.08 * scale, 0.12 * scale, 0.46 * scale);
      hilt.position.z = -0.04 * scale;

      pivot.add(blade, tsuba, hilt);
      fanRoot.add(pivot);
      blades.push({ pivot, targetAngle, length: len });
    }

    // Sculpted Spectral Golden-Crimson Kitsune/Oni Spirit Crest flashing right at the Katana Fan Hub!
    const crestHub = new THREE.Group();
    crestHub.position.set(0, 0.22 * scale, 0.26 * scale);
    const crestFace = new THREE.Mesh(this.voidShardGeo, damascusBladeMat);
    crestFace.scale.set(0.56 * scale, 0.74 * scale, 0.34 * scale);
    const crestRim = new THREE.Mesh(this.thinRingGeo, goldGuardMat);
    crestRim.scale.setScalar(0.68 * scale);
    crestHub.add(crestFace, crestRim);
    for (const s of [-1, 1]) {
      const earHorn = new THREE.Mesh(this.sunBladeTipGeo, goldGuardMat);
      earHorn.position.set(s * 0.32 * scale, 0.66 * scale, 0.04 * scale);
      earHorn.rotation.z = -s * 0.34;
      earHorn.scale.set(0.18 * scale, 0.64 * scale, 0.18 * scale);
      const slitEye = new THREE.Mesh(this.boxGeo, arcEnergyMat);
      slitEye.position.set(s * 0.18 * scale, 0.12 * scale, 0.24 * scale);
      slitEye.rotation.z = s * 0.28;
      slitEye.scale.set(0.22 * scale, 0.07 * scale, 0.08 * scale);
      crestHub.add(earHorn, slitEye);
    }
    fanRoot.add(crestHub);

    // Flowing molten-gold calligraphic binding arc linking the 7 katanas
    const arcBind = new THREE.Mesh(this.thinRingGeo, arcEnergyMat);
    arcBind.rotation.x = Math.PI / 2;
    arcBind.scale.setScalar(1.45 * scale);
    arcBind.position.z = 1.15 * scale;
    fanRoot.add(arcBind);

    // Sweeping Volumetric Anime Watercolor/Ink Crescent Wave fanning across all 7 katana tips!
    const fanWave = new THREE.Mesh(this.arcRibbonGeo, waveSlashMat);
    fanWave.rotation.set(0.06, -Math.PI / 2, 0.0);
    fanWave.position.set(0, 0.12 * scale, 0.35 * scale);
    fanWave.scale.setScalar(1.48 * scale);
    fanRoot.add(fanWave);

    const dur = 0.66;
    this.effects.push({
      mesh: fanRoot,
      age: 0,
      duration: dur,
      disposeOnEnd: true,
      update: (t, dt) => {
        const el = t * dur;
        const snap = Math.min(1, t / 0.24);
        const easeSnap = 1 - Math.pow(1 - snap, 3);
        const fade = t > 0.56 ? 1 - Math.pow((t - 0.56) / 0.44, 1.5) : 1.0;

        fanRoot.position.x += dir.x * dt * (4.2 * (1 - t * 0.6));
        fanRoot.position.z += dir.z * dt * (4.2 * (1 - t * 0.6));

        for (let i = 0; i < blades.length; i++) {
          const b = blades[i];
          b.pivot.rotation.y = THREE.MathUtils.lerp(-0.98, b.targetAngle, easeSnap);
          b.pivot.rotation.z = (i - 3) * 0.045 * easeSnap;
        }
        arcBind.scale.setScalar((0.55 + easeSnap * 1.2) * scale);

        damascusBladeMat.uniforms.uTime.value = el;
        damascusBladeMat.uniforms.uOpacity.value = 0.98 * fade;
        goldGuardMat.uniforms.uTime.value = el;
        goldGuardMat.uniforms.uOpacity.value = 0.98 * fade;
        arcEnergyMat.uniforms.uTime.value = el;
        arcEnergyMat.uniforms.uOpacity.value = 0.92 * fade;
        waveSlashMat.uniforms.uTime.value = el;
        waveSlashMat.uniforms.uHead.value = Math.min(1.0, easeSnap * 1.15);
        waveSlashMat.uniforms.uTail.value = Math.max(0.0, (t - 0.32) * 1.35);
        waveSlashMat.uniforms.uOpacity.value = 0.94 * fade;
      },
    });
  }

  /**
   * BESPOKE SETPIECE 2 (EXCLUSIVE TO PYRO RMB):
   * Colossal 6.5m Ornate Molten-Bronze Japanese Temple Bell (Bonsho) descending from the Sky Torii!
   * Slams onto the courtyard stone, shudders with harmonic resonance, and rings out 3 golden sound-wave domes!
   */
  private spawnHeavenlyTempleBell(target: THREE.Vector3, scale: number, duration: number): void {
    const bellGroup = new THREE.Group();
    bellGroup.position.set(target.x, 8.2, target.z);
    this.scene.add(bellGroup);

    // AAA Carved Japanese Temple Bell (Bonsho) Deep Hammered Antique Bronze with Razor Molten-Gold Sutra Bands!
    const bronzeMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.085, 0.055, 0.048),
      this.hdrCol(3.1, 1.32, 0.24),
      this.hdrCol(3.8, 2.15, 0.55),
      0,
    );
    bronzeMat.uniforms.uHeat.value = 0.42;
    const goldReliefMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.68, 0.46, 0.14),
      this.hdrCol(5.2, 3.6, 0.95),
      this.hdrCol(5.4, 4.1, 1.5),
      2,
    );
    const crimsonCordMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.45, 0.04, 0.06),
      this.hdrCol(4.2, 1.1, 0.22),
      this.hdrCol(4.8, 2.2, 0.55),
      1,
    );
    const innerGlowMat = createPremiumEnergyRingMaterial(
      this.hdrCol(5.2, 3.6, 1.05),
      this.hdrCol(4.2, 1.05, 0.16),
      3.0,
    );

    const bellH = 5.4 * scale;
    const bellR = 3.9 * scale;

    const body = new THREE.Mesh(this.bellDomeGeo, bronzeMat);
    body.scale.set(bellR, bellH, bellR);
    bellGroup.add(body);

    // Inner molten golden flowing acoustic halo at bell mouth
    const lipDisc = new THREE.Mesh(this.thinRingGeo, innerGlowMat);
    lipDisc.rotation.x = -Math.PI / 2;
    lipDisc.position.y = 0.08;
    lipDisc.scale.setScalar(bellR * 0.59);
    bellGroup.add(lipDisc);

    // 3 Gilded Horizontal Casting Bands (Kesa-dasuki)
    const bandHeights = [0.14, 0.52, 0.8];
    const bandRadii = [0.51, 0.44, 0.4];
    for (let i = 0; i < bandHeights.length; i++) {
      const band = new THREE.Mesh(this.thinRingGeo, goldReliefMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = bellH * bandHeights[i];
      band.scale.setScalar(bellR * bandRadii[i]);
      bellGroup.add(band);
    }

    // 12 Embossed Temple Boss Studs (Chichi) ringing the upper bell shoulder
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const stud = new THREE.Mesh(this.lowSphereGeo, goldReliefMat);
      stud.scale.setScalar(0.16 * scale);
      stud.position.set(
        Math.cos(a) * bellR * 0.425,
        bellH * 0.67,
        Math.sin(a) * bellR * 0.425,
      );
      bellGroup.add(stud);
    }

    // Dragon-loop crown (Ryuzu) + twin golden horns at apex
    const crownLoop = new THREE.Mesh(this.thinRingGeo, goldReliefMat);
    crownLoop.position.y = bellH * 1.07;
    crownLoop.scale.set(0.62 * scale, 0.58 * scale, 0.62 * scale);
    bellGroup.add(crownLoop);

    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(this.sunBladeTipGeo, goldReliefMat);
      horn.position.set(side * 0.42 * scale, bellH * 1.14, 0);
      horn.rotation.z = -side * 0.52;
      horn.scale.set(0.45 * scale, 1.05 * scale, 0.45 * scale);
      bellGroup.add(horn);
    }

    // Thick Crimson Shrine Suspension Rope rising into the Sky Torii
    const rope = new THREE.Mesh(this.stamenGeo, crimsonCordMat);
    rope.scale.set(3.4 * scale, 6.2 * scale, 3.4 * scale);
    rope.position.y = bellH * 1.12 + 3.1 * scale;
    bellGroup.add(rope);

    // 3 Concentric Expanding Sculpted Golden Harmonic Energy Rings pulsing out when the bell tolls!
    const soundRings: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; triggerAt: number; baseY: number }[] = [];
    for (let i = 0; i < 3; i++) {
      const sMat = createPremiumEnergyRingMaterial(
        i === 1 ? this.hdrCol(5.0, 2.2, 0.45) : this.hdrCol(5.2, 3.5, 0.95),
        this.hdrCol(3.8, 0.85, 0.16),
        2.6 + i * 0.8,
      );
      sMat.uniforms.uOpacity.value = 0;
      const ring = new THREE.Mesh(this.thinRingGeo, sMat);
      ring.rotation.x = Math.PI / 2;
      const baseY = 0.28 + i * 1.25 * scale;
      ring.position.set(target.x, baseY, target.z);
      ring.scale.setScalar(0.1);
      this.scene.add(ring);
      soundRings.push({ mesh: ring, mat: sMat, triggerAt: 0.22 + i * 0.14, baseY });
    }

    let rangOnce = false;
    let rangTwice = false;
    this.effects.push({
      mesh: bellGroup,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t) => {
        const el = t * duration;
        const impactT = 0.22;
        if (t < impactT) {
          const drop = Math.pow(t / impactT, 2.1);
          bellGroup.position.y = THREE.MathUtils.lerp(8.2, 0.08, drop);
          bellGroup.rotation.z = Math.sin(t * 28) * 0.04;
        } else {
          if (!rangOnce) {
            rangOnce = true;
            this.spawnShockwaveRing(
              new THREE.Vector3(target.x, 0.16, target.z),
              9.5 * scale,
              0.78,
              this.hdrCol(4.8, 3.1, 0.8),
              this.hdrCol(3.8, 0.85, 0.14),
            );
            this.spawnShockwaveRing(
              new THREE.Vector3(target.x, 2.2 * scale, target.z),
              7.8 * scale,
              0.68,
              this.hdrCol(4.4, 2.4, 0.55),
              this.hdrCol(3.2, 0.65, 0.12),
            );
          }
          if (!rangTwice && t > 0.42) {
            rangTwice = true;
            this.spawnShockwaveRing(
              new THREE.Vector3(target.x, 0.2, target.z),
              11.2 * scale,
              0.74,
              this.hdrCol(4.5, 2.7, 0.65),
              this.hdrCol(3.4, 0.72, 0.12),
            );
            // Astral Kagutsuchi Oni Guardian Mask rising majestically above the tolling Bonsho Temple Bell!
            this.spawnDeityMaskVisage(
              new THREE.Vector3(target.x, bellH + 2.8 * scale, target.z - 0.8 * scale),
              0,
              1.18 * scale,
              Math.max(1.55, duration * 0.78),
              'pyro',
            );
          }
          const post = (t - impactT) / (1 - impactT);
          // Smooth stately bronze temple bell toll sway (zero high-frequency buzzing jitter!)
          const shudder = Math.sin(post * 18) * Math.exp(-post * 4.2) * 0.085;
          bellGroup.position.y = 0.08 + Math.abs(Math.sin(post * 10)) * Math.exp(-post * 4.8) * 0.26;
          bellGroup.rotation.z = shudder;
          bellGroup.rotation.x = shudder * 0.42;
          // Graceful resonant bell breath
          const ringSquash = 1 + Math.sin(post * 16) * Math.exp(-post * 3.8) * 0.065;
          bellGroup.scale.set(ringSquash, 2 - ringSquash, ringSquash);
        }

        // Update 3 expanding calligraphic golden harmonic sound-wave rings
        for (let i = 0; i < soundRings.length; i++) {
          const sr = soundRings[i];
          sr.mat.uniforms.uTime.value = el;
          if (t >= sr.triggerAt) {
            const st = Math.min(1, (t - sr.triggerAt) / 0.52);
            const easeR = 1 - Math.pow(1 - st, 2.4);
            const r = (2.1 + easeR * 9.8) * scale;
            sr.mesh.scale.set(r, r, r * (1.2 + st * 0.8));
            sr.mesh.position.y = sr.baseY + st * 0.95 * scale;
            sr.mat.uniforms.uOpacity.value = Math.sin(st * Math.PI) * 0.92;
          }
        }

        const fade = t > 0.76 ? 1 - (t - 0.76) / 0.24 : 1.0;
        bronzeMat.uniforms.uTime.value = el;
        bronzeMat.uniforms.uOpacity.value = 0.98 * fade;
        goldReliefMat.uniforms.uTime.value = el;
        goldReliefMat.uniforms.uOpacity.value = 0.98 * fade;
        crimsonCordMat.uniforms.uTime.value = el;
        crimsonCordMat.uniforms.uOpacity.value = 0.96 * fade;
        innerGlowMat.uniforms.uTime.value = el;
        innerGlowMat.uniforms.uOpacity.value = 0.92 * fade;

        if (t >= 0.99) {
          for (const sr of soundRings) {
            this.scene.remove(sr.mesh);
            sr.mat.dispose();
          }
        }
      },
    });
  }

  /**
   * BESPOKE SETPIECE 3 (EXCLUSIVE TO PYRO Q ULTIMATE ACT 1):
   * Massive 14–16m Actively-Flapping Sculpted Blazing Sun-Phoenix ("Suzaku")!
   * Features crested avian head & golden beak, twin articulated 7-feather flapping wings,
   * and 5 sweeping incandescent tail plumes!
   */
  private spawnSuzakuFirePhoenix(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    flightDur: number,
    tier: ChargeTier,
    overdrive: boolean,
    onImpact: () => void,
  ): void {
    const scale = (overdrive ? 1.38 : 1.08 + tier * 0.12);
    const birdGroup = new THREE.Group();
    const startPos = new THREE.Vector3(origin.x, 3.6, origin.z);
    const endPos = new THREE.Vector3(target.x, 1.35, target.z);
    birdGroup.position.copy(startPos);
    birdGroup.lookAt(endPos);
    this.scene.add(birdGroup);

    const obsidianGoldMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.24, 0.08, 0.08),
      this.hdrCol(4.8, 1.95, 0.35),
      this.hdrCol(5.2, 3.2, 0.78),
      1,
    );
    const goldBeakMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.68, 0.45, 0.14),
      this.hdrCol(5.2, 3.6, 1.05),
      this.hdrCol(5.4, 4.2, 1.6),
      2,
    );
    const featherMat = createKintsugiPetalMaterial(
      this.hdrCol(4.4, 2.8, 0.65),
      this.hdrCol(3.8, 0.58, 0.14),
      this.hdrCol(0.55, 0.08, 0.05),
    );
    const wingWaveMat = createVolumetricSlashWaveMaterial(
      this.hdrCol(5.4, 4.0, 1.45),
      this.hdrCol(4.4, 1.05, 0.18),
      new THREE.Color(0.18, 0.02, 0.04),
    );
    const plumeMat = createInkRibbonMaterial(
      this.hdrCol(4.6, 2.9, 0.72),
      this.hdrCol(3.6, 0.52, 0.14),
      5.8,
      false,
    );

    // Sculpted Phoenix Torso, Arched Neck, Crested Head & Razor Golden Beak
    const torso = new THREE.Mesh(this.lowSphereGeo, obsidianGoldMat);
    torso.scale.set(0.95 * scale, 0.75 * scale, 2.35 * scale);

    const neck = new THREE.Mesh(this.coneGeo, obsidianGoldMat);
    neck.rotation.x = Math.PI * 0.36;
    neck.position.set(0, 0.62 * scale, 2.25 * scale);
    neck.scale.set(0.82 * scale, 1.15 * scale, 0.82 * scale);

    const head = new THREE.Mesh(this.lowSphereGeo, goldBeakMat);
    head.position.set(0, 1.12 * scale, 3.05 * scale);
    head.scale.set(0.52 * scale, 0.44 * scale, 0.72 * scale);

    const beak = new THREE.Mesh(this.sunBladeTipGeo, goldBeakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 1.05 * scale, 3.85 * scale);
    beak.scale.set(0.55 * scale, 1.05 * scale, 0.42 * scale);

    // 3 Swept Crown Plume Feathers behind head
    for (let c = -1; c <= 1; c++) {
      const crest = new THREE.Mesh(this.sunBladeTipGeo, goldBeakMat);
      crest.position.set(c * 0.24 * scale, 1.48 * scale, 2.45 * scale);
      crest.rotation.set(-1.05, c * 0.22, c * 0.25);
      crest.scale.set(0.32 * scale, 1.45 * scale, 0.22 * scale);
      birdGroup.add(crest);
    }

    birdGroup.add(torso, neck, head, beak);

    // Twin Articulated 7-Feather Flapping Molten-Gold Wings (span ~14-16m!)
    const buildWing = (side: -1 | 1): THREE.Group => {
      const wg = new THREE.Group();
      wg.position.set(side * 0.75 * scale, 0.28 * scale, 0.35 * scale);

      // Wing spar bone
      const spar = new THREE.Mesh(this.boxGeo, goldBeakMat);
      spar.scale.set(5.4 * scale, 0.16 * scale, 0.28 * scale);
      spar.position.set(side * 2.7 * scale, 0.06 * scale, -0.35 * scale);
      spar.rotation.y = side * 0.24;
      wg.add(spar);

      // 7 Layered Sculpted Molten Flame Feathers fanning backwards & outwards
      for (let i = 0; i < 7; i++) {
        const f = i / 6;
        const feather = new THREE.Mesh(this.lotusPetalGeo, featherMat);
        const fLen = (2.6 + (1 - Math.abs(f - 0.55)) * 2.55) * scale;
        const fW = (0.78 + (1 - f) * 0.28) * scale;
        feather.scale.set(fW, fLen, fW * 0.42);
        feather.position.set(
          side * (0.95 + f * 4.95) * scale,
          0.02 * scale,
          (0.3 - f * 1.45) * scale,
        );
        feather.rotation.set(-Math.PI / 2 - 0.15, side * (0.35 + f * 0.42), side * (0.28 + f * 0.36));
        wg.add(feather);
      }
      // Sweeping Volumetric Flaming Wingtip Slash Trail behind each articulated wing!
      const wingWave = new THREE.Mesh(this.arcRibbonGeo, wingWaveMat);
      wingWave.position.set(side * 2.4 * scale, 0.04 * scale, -1.35 * scale);
      wingWave.rotation.set(0.08, side * 0.55, side * 0.12);
      wingWave.scale.set(1.55 * scale, 1.25 * scale, 1.55 * scale);
      wg.add(wingWave);
      return wg;
    };

    const wingL = buildWing(-1);
    const wingR = buildWing(1);
    birdGroup.add(wingL, wingR);

    // 5 Sweeping Incandescent Tail-Plumes trailing behind Suzaku!
    const tailPlumes: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const spread = (i - 2) * 0.26;
      const tail = new THREE.Mesh(this.lotusPetalGeo, plumeMat);
      const tLen = (5.6 - Math.abs(i - 2) * 0.85) * scale;
      tail.scale.set(0.55 * scale, tLen, 0.35 * scale);
      tail.position.set(spread * 1.6 * scale, 0.15 * scale, -2.2 * scale);
      tail.rotation.set(-Math.PI / 2 + 0.12, spread * 0.55, 0);
      birdGroup.add(tail);
      tailPlumes.push(tail);
    }

    // Twin trailing spiral fire ribbons
    const hMeshA = new THREE.Mesh(this.helixRibbonGeoA, plumeMat);
    hMeshA.rotation.x = Math.PI / 2;
    hMeshA.position.z = -3.6 * scale;
    hMeshA.scale.set(1.45 * scale, 7.2 * scale, 1.45 * scale);
    birdGroup.add(hMeshA);

    let impacted = false;
    this.effects.push({
      mesh: birdGroup,
      age: 0,
      duration: flightDur,
      disposeOnEnd: true,
      critical: true,
      update: (t, dt) => {
        const el = t * flightDur;
        obsidianGoldMat.uniforms.uTime.value = el;
        goldBeakMat.uniforms.uTime.value = el;
        featherMat.uniforms.uTime.value = el;
        wingWaveMat.uniforms.uTime.value = el;
        wingWaveMat.uniforms.uHead.value = 1.0;
        wingWaveMat.uniforms.uTail.value = 0.0;
        plumeMat.uniforms.uTime.value = el;
        plumeMat.uniforms.uHead.value = 1.0;
        plumeMat.uniforms.uTail.value = 0.0;

        // Smooth heroic swooping dive arc from high sky down onto target!
        birdGroup.position.lerpVectors(startPos, endPos, Math.pow(t, 1.15));
        birdGroup.position.y += Math.sin(t * Math.PI) * 3.2 * scale;
        birdGroup.lookAt(endPos);

        // Vigorous majestic wing-flap cycle!
        const flap = Math.sin(t * 25.0) * 0.62 - 0.12;
        wingL.rotation.z = -flap;
        wingR.rotation.z = flap;

        for (let i = 0; i < tailPlumes.length; i++) {
          tailPlumes[i].rotation.x = -Math.PI / 2 + 0.12 + Math.sin(t * 22 + i * 0.9) * 0.18;
        }
        hMeshA.rotation.y += dt * 14;

        if (t >= 0.95 && !impacted) {
          impacted = true;
          onImpact();
        }
      },
    });
  }

  /**
   * BESPOKE SETPIECE 4 (EXCLUSIVE TO VOID LMB TAP):
   * 5.2m Golden-Sapphire Celestial Zodiac Astrolabe Clockface whose Twin Gilded Sword-Hands
   * SCISSOR VIOLENTLY SHUT at 12:00, shearing reality open with a crisp sapphire tear!
   */
  private spawnZodiacScissorClock(center: THREE.Vector3, yaw: number, radius: number, duration: number): void {
    const clockGroup = new THREE.Group();
    clockGroup.position.set(center.x, 2.0, center.z);
    // Tilt face directly toward our isometric anime camera so the golden dial & scissoring sword-hands read 100% clearly!
    clockGroup.rotation.set(-0.96, 0, 0);
    this.scene.add(clockGroup);

    // AAA Engraved 160-Tick Astronomical Gold Clockwork + Flowing Sapphire Astrolabe + Chiseled Crystal Markers!
    const goldBezelMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.62, 0.44, 0.16),
      this.hdrCol(2.4, 4.4, 5.6),
      this.hdrCol(5.0, 3.8, 1.4),
      2,
    );
    const obsidianDialMat = new THREE.MeshBasicMaterial({
      color: 0x060a1c,
      transparent: true,
      opacity: 0.72,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const innerRingMat = createPremiumEnergyRingMaterial(
      this.hdrCol(2.2, 4.4, 5.6),
      this.hdrCol(1.2, 2.2, 5.0),
      2.8,
    );
    const crystalMarkerMat = createChiseledCrystalShaderMaterial(
      new THREE.Color(0.06, 0.22, 0.62),
      this.hdrCol(1.4, 3.6, 5.2),
      this.hdrCol(2.8, 4.8, 5.8),
    );
    const swordMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.55, 0.42, 0.18),
      this.hdrCol(2.4, 4.6, 5.8),
      this.hdrCol(5.2, 4.0, 1.5),
      1,
    );

    // Translucent dark-sapphire zodiac disc backing for crisp contrast
    const dialBack = new THREE.Mesh(this.hexPortalGeo, obsidianDialMat);
    dialBack.scale.setScalar(radius * 0.96);
    clockGroup.add(dialBack);

    // Outer engraved celestial gold bezel & inner flowing sapphire astrolabe ring
    const outerRim = new THREE.Mesh(this.thinRingGeo, goldBezelMat);
    outerRim.scale.setScalar(radius);
    const midRim = new THREE.Mesh(this.thinRingGeo, innerRingMat);
    midRim.scale.setScalar(radius * 0.78);

    // Sculpted All-Seeing Celestial Eye of Infinity opening right at the Astrolabe Clock Hub!
    const eyeGroup = new THREE.Group();
    eyeGroup.position.z = 0.09;
    const eyeRimOuter = new THREE.Mesh(this.thinRingGeo, goldBezelMat);
    eyeRimOuter.scale.set(radius * 0.42, radius * 0.22, radius * 0.22);
    const eyeIris = new THREE.Mesh(this.thinRingGeo, innerRingMat);
    eyeIris.scale.setScalar(radius * 0.21);
    const eyePupil = new THREE.Mesh(this.voidShardGeo, crystalMarkerMat);
    eyePupil.scale.set(radius * 0.11, radius * 0.24, radius * 0.12);
    eyeGroup.add(eyeRimOuter, eyeIris, eyePupil);
    clockGroup.add(outerRim, midRim, eyeGroup);

    // 12 Glowing Zodiac Hour Markers (alternating chiseled sapphire diamonds & cardinal engraved gold needles)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const isCardinal = i % 3 === 0;
      const marker = new THREE.Mesh(
        isCardinal ? this.sunBladeTipGeo : this.voidShardGeo,
        isCardinal ? goldBezelMat : crystalMarkerMat,
      );
      marker.position.set(Math.sin(a) * radius * 0.88, Math.cos(a) * radius * 0.88, 0.04);
      marker.rotation.z = -a + Math.PI;
      marker.scale.setScalar(isCardinal ? radius * 0.15 : radius * 0.18);
      clockGroup.add(marker);
    }

    // Twin Ornate Forged Damascus-Gold Sword Clock-Hands pivoting from center!
    const buildClockSword = (len: number): THREE.Group => {
      const hg = new THREE.Group();
      const blade = new THREE.Mesh(this.boxGeo, swordMat);
      blade.scale.set(radius * 0.06, len * 0.78, 0.055);
      blade.position.y = len * 0.42;
      const tip = new THREE.Mesh(this.sunBladeTipGeo, crystalMarkerMat);
      tip.scale.set(radius * 0.15, len * 0.28, 0.085);
      tip.position.y = len * 0.92;
      const cross = new THREE.Mesh(this.boxGeo, goldBezelMat);
      cross.scale.set(radius * 0.24, radius * 0.045, 0.075);
      cross.position.y = len * 0.12;
      hg.add(blade, tip, cross);
      return hg;
    };

    const handLeft = buildClockSword(radius * 0.94);
    const handRight = buildClockSword(radius * 0.76);
    handLeft.position.z = 0.08;
    handRight.position.z = 0.12;
    clockGroup.add(handLeft, handRight);

    let scissored = false;
    this.effects.push({
      mesh: clockGroup,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        const el = t * duration;
        const pop = Math.min(1, t / 0.14);
        const s = 0.3 + (1 - Math.pow(1 - pop, 3)) * 0.78;
        clockGroup.scale.setScalar(s);

        // Open wide at ±52° -> SNAP VIOLENTLY SHUT TOGETHER at t = 0.36!
        const snapT = Math.min(1, Math.max(0, (t - 0.1) / 0.26));
        const scissorEase = Math.pow(snapT, 3.2);
        handLeft.rotation.z = THREE.MathUtils.lerp(0.95, 0.0, scissorEase);
        handRight.rotation.z = THREE.MathUtils.lerp(-0.95, 0.0, scissorEase);
        midRim.rotation.z += dt * 1.8;
        eyeIris.rotation.z -= dt * 2.4;
        const eyeOpen = 0.45 + scissorEase * 0.75;
        eyeGroup.scale.set(1.0, eyeOpen, 1.0);

        if (!scissored && t >= 0.36) {
          scissored = true;
          this.spawnRealityTear(
            center,
            radius * 2.55,
            1.45,
            new THREE.Euler(0.1, yaw, 0.08),
            0.55,
            'void',
          );
          this.spawnShockwaveRing(
            new THREE.Vector3(center.x, 0.2, center.z),
            radius * 1.9,
            0.38,
            this.hdrCol(2.2, 4.4, 5.4),
            this.hdrCol(1.2, 2.2, 4.8),
          );
        }

        const fade = t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1.0;
        goldBezelMat.uniforms.uTime.value = el;
        goldBezelMat.uniforms.uOpacity.value = 0.98 * fade;
        obsidianDialMat.opacity = 0.72 * fade;
        innerRingMat.uniforms.uTime.value = el;
        innerRingMat.uniforms.uOpacity.value = 0.94 * fade;
        crystalMarkerMat.uniforms.uTime.value = el;
        crystalMarkerMat.uniforms.uOpacity.value = 0.98 * fade;
        swordMat.uniforms.uTime.value = el;
        swordMat.uniforms.uOpacity.value = 0.98 * fade;
      },
    });
  }

  /**
   * BESPOKE SETPIECE 5 (EXCLUSIVE TO VOID LMB HOLD):
   * Living Miniature 3D Orbiting Solar System!
   * Jet-black Singularity Sun orbited by 6 distinct glowing crystal planets (including a Ringed Saturn!)
   * along tilted golden-cyan ecliptic rings -> snaps inward on arrival into a Crystalline Star-Cathedral!
   */
  private spawnOrbitingSolarSystem(
    start: THREE.Vector3,
    end: THREE.Vector3,
    duration: number,
    tier: ChargeTier,
    onArrive: () => void,
  ): void {
    const scale = 1.0 + (tier - 1) * 0.22;
    const sysGroup = new THREE.Group();
    const startVec = new THREE.Vector3(start.x, 2.35, start.z);
    const endVec = new THREE.Vector3(end.x, 2.2, end.z);
    sysGroup.position.copy(startVec);
    this.scene.add(sysGroup);

    // Central Miniature Relativistic Black-Hole Sun
    const sunMat = createBlackHoleLensMaterial(
      this.hdrCol(2.4, 4.6, 5.8),
      this.hdrCol(1.0, 2.8, 5.2),
      this.hdrCol(4.2, 2.6, 5.6),
    );
    const sunCore = new THREE.Mesh(this.sphereGeo, sunMat);
    sunCore.scale.setScalar(1.15 * scale);
    sysGroup.add(sunCore);

    // 3 Tilted Flowing Starlight Golden-Cyan Ecliptic Orbit Rings
    const orbitRadii = [2.15, 3.25, 4.35];
    const orbitTilts = [
      new THREE.Euler(0.36, 0.15, 0.22),
      new THREE.Euler(-0.28, 0.42, -0.34),
      new THREE.Euler(0.18, -0.38, 0.44),
    ];
    const eclipticMats: THREE.ShaderMaterial[] = [];
    const orbitPivots: THREE.Group[] = [];

    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group();
      pivot.rotation.copy(orbitTilts[i]);
      const eMat = createPremiumEnergyRingMaterial(
        i === 1 ? this.hdrCol(4.6, 3.4, 1.0) : this.hdrCol(2.0, 4.4, 5.6),
        i === 1 ? this.hdrCol(3.2, 1.5, 4.6) : this.hdrCol(1.1, 2.2, 4.8),
        (i % 2 === 0 ? 1 : -1) * (2.2 + i * 0.5),
      );
      eclipticMats.push(eMat);
      const track = new THREE.Mesh(this.thinRingGeo, eMat);
      track.rotation.x = Math.PI / 2;
      track.scale.setScalar(orbitRadii[i] * scale);
      pivot.add(track);
      sysGroup.add(pivot);
      orbitPivots.push(pivot);
    }

    // 6 Distinct Chiseled Crystal Refraction Planets (including a Flowing-Ringed Saturn!)
    const planetSpecs: {
      pivotIdx: number;
      radius: number;
      size: number;
      angle: number;
      speed: number;
      deep: THREE.Color;
      mid: THREE.Color;
      facet: THREE.Color;
      ringed?: boolean;
    }[] = [
      { pivotIdx: 0, radius: 2.15, size: 0.38, angle: 0.4, speed: 6.2, deep: new THREE.Color(0.36, 0.08, 0.02), mid: new THREE.Color(1.45, 0.52, 0.12), facet: this.hdrCol(4.8, 3.0, 0.85) }, // Amber Exoplanet
      { pivotIdx: 0, radius: 2.15, size: 0.3, angle: 3.5, speed: 6.2, deep: new THREE.Color(0.06, 0.25, 0.55), mid: new THREE.Color(0.28, 1.15, 1.95), facet: this.hdrCol(2.6, 4.8, 5.8) }, // Diamond Ice Moon
      { pivotIdx: 1, radius: 3.25, size: 0.56, angle: 1.1, speed: -4.4, deep: new THREE.Color(0.24, 0.12, 0.45), mid: new THREE.Color(1.15, 0.78, 0.42), facet: this.hdrCol(4.6, 3.4, 1.6), ringed: true }, // RINGED SATURN!
      { pivotIdx: 1, radius: 3.25, size: 0.36, angle: 4.3, speed: -4.4, deep: new THREE.Color(0.04, 0.32, 0.24), mid: new THREE.Color(0.16, 1.25, 0.82), facet: this.hdrCol(1.6, 4.8, 3.4) }, // Jade Comet World
      { pivotIdx: 2, radius: 4.35, size: 0.48, angle: 2.2, speed: 3.4, deep: new THREE.Color(0.05, 0.14, 0.58), mid: new THREE.Color(0.24, 0.68, 2.05), facet: this.hdrCol(2.2, 4.2, 5.8) }, // Sapphire Neptune
      { pivotIdx: 2, radius: 4.35, size: 0.44, angle: 5.3, speed: 3.4, deep: new THREE.Color(0.42, 0.04, 0.18), mid: new THREE.Color(1.55, 0.18, 0.55), facet: this.hdrCol(4.8, 1.4, 2.8) }, // Crimson-Violet Giant
    ];

    const planetEntries: {
      node: THREE.Group;
      radius: number;
      angle: number;
      speed: number;
      mat: THREE.ShaderMaterial;
      satRingMat?: THREE.ShaderMaterial;
    }[] = [];

    for (const ps of planetSpecs) {
      const node = new THREE.Group();
      const pMat = createChiseledCrystalShaderMaterial(ps.deep, ps.mid, ps.facet);
      const body = new THREE.Mesh(this.lowSphereGeo, pMat);
      body.scale.setScalar(ps.size * scale);
      node.add(body);

      let satRingMat: THREE.ShaderMaterial | undefined;
      if (ps.ringed) {
        satRingMat = createPremiumEnergyRingMaterial(
          this.hdrCol(4.8, 3.5, 1.25),
          this.hdrCol(2.4, 1.2, 4.4),
          3.2,
        );
        const satRing = new THREE.Mesh(this.thinRingGeo, satRingMat);
        satRing.rotation.set(Math.PI * 0.42, 0.2, 0.15);
        satRing.scale.setScalar(ps.size * 2.15 * scale);
        node.add(satRing);
      }

      orbitPivots[ps.pivotIdx].add(node);
      planetEntries.push({
        node,
        radius: ps.radius * scale,
        angle: ps.angle,
        speed: ps.speed,
        mat: pMat,
        satRingMat,
      });
    }

    let arrived = false;
    this.effects.push({
      mesh: sysGroup,
      age: 0,
      duration,
      disposeOnEnd: true,
      critical: true,
      update: (t, dt) => {
        const el = t * duration;
        sunMat.uniforms.uTime.value = el;
        sysGroup.position.lerpVectors(startVec, endVec, t);

        for (const eMat of eclipticMats) {
          eMat.uniforms.uTime.value = el;
        }
        // Tighten planets smoothly inward just before arrival collapse!
        const collapsePull = t > 0.74 ? 1 - Math.pow((t - 0.74) / 0.26, 2) * 0.72 : 1.0;
        for (const pe of planetEntries) {
          pe.mat.uniforms.uTime.value = el;
          if (pe.satRingMat) pe.satRingMat.uniforms.uTime.value = el;
          pe.angle += pe.speed * dt;
          const r = pe.radius * collapsePull;
          pe.node.position.set(Math.cos(pe.angle) * r, 0, Math.sin(pe.angle) * r);
          pe.node.rotation.y += dt * 4.5;
        }
        orbitPivots[0].rotation.y += dt * 1.1;
        orbitPivots[1].rotation.y -= dt * 0.85;
        orbitPivots[2].rotation.y += dt * 0.65;

        if (t >= 0.95 && !arrived) {
          arrived = true;
          onArrive();
        }
      },
    });
  }

  /**
   * Pyro Primary Tier I: "SEVEN-BLADE OGI WAR-FAN CLEAVE" (100% Exclusive Hero Silhouette)
   * Fans open 7 Sculpted Sumi-e Ink & Crimson-Gold Katana Blades + blazing calligraphy slash ribbons +
   * jagged crimson Reality Tear + fluttering Ofuda talismans!
   */
  public spawnFireSlash(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    tier: ChargeTier = 1,
    domainInverted = false,
  ): void {
    if (domainInverted) {
      spawnInvertedAbyssalCleave(this.getInvertedHost(), origin, dir, tier);
      return;
    }
    const yaw = Math.atan2(dir.x, dir.z);
    const s = 1.35 + (tier - 1) * 0.38;

    // EXCLUSIVE HERO SCULPTURE: 7-Blade Sumi-e & Crimson Katana Ogi War-Fan!
    this.spawnOgiBladeFan(origin, dir, tier);

    // Ribbon 1: Volumetric Anime Watercolor/Ink Flame Slash Wave with razor leading edge & sumi-e wake!
    const mat1 = createVolumetricSlashWaveMaterial(
      this.hdrCol(5.4, 3.8, 1.4),
      this.hdrCol(4.2, 0.95, 0.14),
      new THREE.Color(0.22, 0.03, 0.04),
    );
    const arc1 = new THREE.Mesh(this.arcRibbonGeo, mat1);
    arc1.position.set(origin.x + dir.x * 1.45, 1.52, origin.z + dir.z * 1.45);
    arc1.rotation.set(0.22, yaw - Math.PI / 2, 0.28);
    arc1.scale.setScalar(s);
    this.scene.add(arc1);

    // Ribbon 2: Crossed pitch-black calligraphy ink follow-through arc!
    const mat2 = createInkRibbonMaterial(
      this.hdrCol(5.0, 2.8, 0.8),
      this.hdrCol(3.4, 0.55, 0.08),
      5.5,
      true,
    );
    const arc2 = new THREE.Mesh(this.arcRibbonGeo, mat2);
    arc2.position.set(origin.x + dir.x * 1.75, 1.38, origin.z + dir.z * 1.75);
    arc2.rotation.set(-0.32, yaw - Math.PI / 2 - 0.18, -0.34);
    arc2.scale.setScalar(s * 1.18);
    this.scene.add(arc2);

    // Poetic Twin Crossed Crimson-Gold Crescent Reality Rifts + Ground Lotus Seal + Drifting Petals & Lanterns!
    const strikePt = new THREE.Vector3(origin.x + dir.x * 3.8, 1.75, origin.z + dir.z * 3.8);
    this.spawnRealityTear(
      strikePt,
      6.8 * (0.9 + tier * 0.2),
      1.65 * (0.9 + tier * 0.15),
      new THREE.Euler(0.15, yaw, 0.32),
      0.66,
      'pyro',
    );
    this.spawnRealityTear(
      new THREE.Vector3(strikePt.x, 2.25, strikePt.z),
      5.6 * (0.9 + tier * 0.2),
      1.35 * (0.9 + tier * 0.15),
      new THREE.Euler(-0.18, yaw, -0.44),
      0.62,
      'pyro',
    );
    this.spawnRunicMandala(
      new THREE.Vector3(strikePt.x, 0.12, strikePt.z),
      3.8 * s,
      0.85,
      this.hdrCol(4.8, 3.0, 0.85),
      this.hdrCol(4.2, 0.72, 0.12),
      undefined,
      1.4,
      0,
      false,
    );
    this.spawnPetalDriftCloud(strikePt, 16 + tier * 3, 4.4 * s, 1.45, 'pyro');
    this.spawnLanternAscension(strikePt, 6 + tier * 2, 3.6 * s, 1.55, 'pyro');

    // Fluttering Japanese Washi Ofuda Talismans scattering cleanly along the fan wake!
    this.spawnOfudaTalismanSwarm(strikePt, 12 + tier * 2, 2.8, 1.32, 'pyro', 2.4, dir);

    this.spawnShockwaveRing(
      new THREE.Vector3(strikePt.x, 0.2, strikePt.z),
      3.8 * s,
      0.34,
      this.hdrCol(5.2, 3.6, 1.2),
      this.hdrCol(4.2, 0.95, 0.14),
    );
    this.pulseLight(strikePt, 0xff5a18, 12 + tier * 3);
    this.gpuStorm.triggerBurst(strikePt, 0.58 + tier * 0.12, 'pyro', 1.35, false, 0.24);

    this.effects.push({
      mesh: arc1,
      age: 0,
      duration: 0.38,
      disposeOnEnd: true,
      update: (t) => {
        mat1.uniforms.uTime.value = t * 0.38;
        arc1.rotation.y += 0.13;
        arc1.scale.setScalar(s * (0.96 + t * 0.62));
        mat1.uniforms.uHead.value = Math.min(1.0, t * 5.6);
        mat1.uniforms.uTail.value = Math.max(0.0, (t - 0.28) * 1.4);
        mat1.uniforms.uOpacity.value = 1 - Math.pow(t, 1.7);
      },
    });
    this.effects.push({
      mesh: arc2,
      age: 0,
      duration: 0.42,
      disposeOnEnd: true,
      update: (t) => {
        mat2.uniforms.uTime.value = t * 0.42;
        arc2.rotation.y += 0.15;
        arc2.scale.setScalar(s * (1.06 + t * 0.68));
        mat2.uniforms.uHead.value = Math.min(1.0, t * 5.0);
        mat2.uniforms.uTail.value = Math.max(0.0, (t - 0.24) * 1.38);
        mat2.uniforms.uOpacity.value = 1 - Math.pow(t, 1.6);
      },
    });
  }

  /**
   * Pyro Primary Tier II-III (Hold): "RYUJIN IMPERIAL FIRE DRAGON & HIGANBANA GARDEN" (100% Exclusive)
   * Unleashes a 24m sculpted 3D Oriental Imperial Fire Dragon weaving down the arena +
   * blooming trail of Crimson Higanbana Spider-Lilies & obsidian volcanic fang ridges!
   */
  public spawnBlazingFissurePath(
    start: THREE.Vector3,
    end: THREE.Vector3,
    tier: ChargeTier,
    domainInverted = false,
  ): void {
    if (domainInverted) {
      spawnInvertedBoneHydraCorridor(this.getInvertedHost(), start, end, tier);
      return;
    }
    const speed = 26 + tier * 4.5;
    const width = 1.85 + tier * 0.65;
    this.registerGroundTrench(start, end, speed, width, 'pyro');

    const dist = Math.max(4, start.distanceTo(end));
    const yaw = Math.atan2(end.x - start.x, end.z - start.z);

    // EXCLUSIVE HERO SCULPTURE: 24m Sculpted 3D Oriental Fire Dragon weaving through 3 Sequential Floating Sky Torii Gates!
    this.spawnFireDragonLeviathan(start, end, tier);
    for (let g = 0; g < 3; g++) {
      const gf = 0.20 + g * 0.32;
      const gatePt = new THREE.Vector3().lerpVectors(start, end, gf);
      gatePt.y = 2.6 + (g % 2) * 0.55;
      this.spawnSkyToriiPortal(gatePt, 0.88 + tier * 0.12, yaw, 1.45 + g * 0.22, 'pyro');
    }
    const forwardDir = new THREE.Vector3().subVectors(end, start).normalize();
    this.spawnOfudaTalismanSwarm(
      new THREE.Vector3(start.x + forwardDir.x * 2.5, 1.4, start.z + forwardDir.z * 2.5),
      16 + tier * 3,
      3.0,
      1.65,
      'pyro',
      2.6,
      forwardDir,
    );

    // Twin serpentine corkscrew Fire-Dragon ribbons coiling around the Leviathan!
    const serpentGroup = new THREE.Group();
    const startElev = new THREE.Vector3(start.x, 1.65, start.z);
    const endElev = new THREE.Vector3(end.x, 1.65, end.z);
    serpentGroup.position.copy(startElev);
    serpentGroup.lookAt(endElev);
    serpentGroup.rotateX(Math.PI / 2);

    const dMatA = createInkRibbonMaterial(
      this.hdrCol(5.4, 3.6, 1.2),
      this.hdrCol(4.2, 0.9, 0.14),
      6.4,
      false,
    );
    const dRibbonA = new THREE.Mesh(this.helixRibbonGeoA, dMatA);
    dRibbonA.scale.set(1.35 + tier * 0.32, dist, 1.35 + tier * 0.32);

    const dMatB = createInkRibbonMaterial(
      this.hdrCol(4.8, 2.2, 0.65),
      this.hdrCol(3.4, 0.45, 0.1),
      5.8,
      true,
    );
    const dRibbonB = new THREE.Mesh(this.helixRibbonGeoB, dMatB);
    dRibbonB.scale.set(1.75 + tier * 0.38, dist, 1.75 + tier * 0.38);

    serpentGroup.add(dRibbonA, dRibbonB);
    this.scene.add(serpentGroup);
    const serpentDur = Math.max(0.85, dist / speed + 0.5);
    this.effects.push({
      mesh: serpentGroup,
      age: 0,
      duration: serpentDur,
      disposeOnEnd: true,
      update: (t, dt) => {
        dMatA.uniforms.uTime.value = t * serpentDur;
        dMatB.uniforms.uTime.value = t * serpentDur;
        dRibbonA.rotation.y += dt * 11;
        dRibbonB.rotation.y -= dt * 9.5;
        dMatA.uniforms.uHead.value = Math.min(1.0, t * 2.5);
        dMatA.uniforms.uTail.value = Math.max(0.0, (t - 0.42) * 1.65);
        dMatB.uniforms.uHead.value = Math.min(1.0, t * 2.3);
        dMatB.uniforms.uTail.value = Math.max(0.0, (t - 0.38) * 1.6);
        const fade = 1 - Math.pow(t, 1.65);
        dMatA.uniforms.uOpacity.value = fade;
        dMatB.uniforms.uOpacity.value = fade;
      },
    });

    const geyserCount = tier === 3 ? 6 : 5;
    for (let i = 1; i <= geyserCount; i++) {
      const f = i / geyserCount;
      const gPos = new THREE.Vector3().lerpVectors(start, end, f);
      const delay = (dist * f) / speed;
      const dummy = new THREE.Object3D();
      let fired = false;
      this.effects.push({
        mesh: dummy,
        age: 0,
        duration: delay + 0.04,
        update: (t) => {
          if (!fired && t >= 0.92) {
            fired = true;
            this.spawnFlameGeyser(gPos, 1.95 + tier * 0.65, 8.8 + tier * 2.8, yaw, 1.15 + f * 0.68, i === geyserCount);
          }
        },
      });
    }
  }

  private spawnFlameGeyser(
    pos: THREE.Vector3,
    radius: number,
    _height: number,
    yaw = 0,
    fangScale = 1.0,
    isFinalBloom = false,
  ): void {
    // 100% EXCLUSIVE TO PYRO LMB HOLD: Ceremonial Garden of Velvet-Crimson Higanbana Spider-Lilies & Rising Sky-Lanterns (ZERO buzz!)
    this.spawnSpiderLilyBloom(pos, 2.25 * fangScale, 2.15, 'pyro');
    this.spawnFangBackboneCluster(pos, yaw, fangScale * 1.28, 3, 1.35);
    this.spawnPetalDriftCloud(pos, 10, radius * 1.45, 1.55, 'pyro');
    if (isFinalBloom) {
      this.spawnLanternAscension(pos, 10, radius * 1.65, 2.35, 'pyro');
    }
    this.spawnOfudaTalismanSwarm(pos, 6, radius * 1.05, 1.45, 'pyro', 2.6);
    this.spawnGroundFracture(pos, radius * 1.4, 'pyro', 5.2);
    this.spawnCraterSlabs(pos, radius * 1.15, 6, 'pyro', 1.12);
    this.spawnStarFlash(new THREE.Vector3(pos.x, 1.4, pos.z), radius * 1.45, 0.16, 'pyro');
    this.spawnYutaponDebris(pos, 8, 11);
    this.gpuStorm.triggerBurst(pos, 0.48, 'pyro', 1.25, false, 0.2);
    this.pulseLight(pos, 0xff4810, 18);
  }

  /**
   * Pyro Secondary: "HEAVENLY BONSHO TEMPLE BELL & SEVEN IMPALED SHRINE SUN-SPEARS" (100% Exclusive)
   * Opens a Floating Sky Torii Gate -> Drops a Colossal 6.5m Molten-Bronze Japanese Temple Bell (Bonsho)
   * ringing out 3 golden harmonic sound-wave domes while 7 giant glowing Shrine Sun-Spears impale the stone!
   */
  public spawnCinderNova(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    radius: number,
    tier: ChargeTier,
    onDetonate: () => void,
    domainInverted = false,
  ): void {
    if (domainInverted) {
      spawnInvertedHangingShrine(this.getInvertedHost(), origin, target, radius, tier, onDetonate);
      return;
    }
    const travelDur = 0.26;
    this.registerGroundTrench(origin, target, origin.distanceTo(target) / travelDur, 1.5 + tier * 0.45, 'pyro');

    const skyGateY = 8.4 + tier * 0.4;
    const faceYaw = Math.atan2(origin.x - target.x, origin.z - target.z);

    // EXCLUSIVE HERO SETPIECE 1: Floating Ethereal Vermilion-Gold 3D Sky Torii Gate opening overhead!
    this.spawnSkyToriiPortal(
      new THREE.Vector3(target.x, skyGateY, target.z),
      1.35 + tier * 0.2,
      faceYaw,
      2.45 + tier * 0.22,
      'pyro',
    );
    // EXCLUSIVE HERO SETPIECE 2: Colossal 6.5m Molten-Bronze Japanese Temple Bell (Bonsho) + Blooming Higanbana Ring & Rising Lanterns!
    this.spawnHeavenlyTempleBell(target, 1.05 + tier * 0.16, 2.35 + tier * 0.22);
    this.spawnSpiderLilyBloom(target, 3.2 + tier * 0.45, 2.25, 'pyro');
    this.spawnLanternAscension(target, 12 + tier * 3, 6.4, 2.45, 'pyro');

    this.spawnOfudaTalismanSwarm(
      new THREE.Vector3(target.x, skyGateY - 2.4, target.z),
      16 + tier * 3,
      4.6,
      2.15,
      'pyro',
      -1.4,
    );

    const spearGroup = new THREE.Group();
    const spearMat = createInfernoPlasmaMaterial(
      this.hdrCol(5.8, 3.8, 1.4),
      this.hdrCol(4.8, 1.1, 0.16),
      this.hdrCol(1.0, 0.1, 0.05),
      5.8,
    );
    const shaft = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.2, 10), spearMat);
    shaft.rotation.x = Math.PI / 2;
    spearGroup.add(shaft);
    spearGroup.position.set(origin.x, 1.8, origin.z);
    spearGroup.lookAt(target.x, 1.0, target.z);
    this.scene.add(spearGroup);

    const startVec = new THREE.Vector3(origin.x, 1.8, origin.z);
    const endVec = new THREE.Vector3(target.x, 0.6, target.z);
    let detonated = false;
    this.effects.push({
      mesh: spearGroup,
      age: 0,
      duration: travelDur,
      disposeOnEnd: true,
      critical: true,
      update: (t) => {
        spearMat.uniforms.uTime.value = t * travelDur;
        spearGroup.position.lerpVectors(startVec, endVec, t);
        spearGroup.position.y += Math.sin(t * Math.PI) * 1.9;
        if (t >= 0.96 && !detonated) {
          detonated = true;
          if (tier >= 2) {
            this.spawnImplosionBeat(
              target,
              radius * 0.95,
              'pyro',
              () => {
                onDetonate();
                this.detonateIgnisCluster(target, radius, tier);
              },
              0.105,
            );
          } else {
            onDetonate();
            this.detonateIgnisCluster(target, radius, tier);
          }
        }
      },
    });
  }

  private detonateIgnisCluster(target: THREE.Vector3, radius: number, tier: ChargeTier): void {
    this.pulseLight(target, 0xff400c, 28 + tier * 7);
    this.spawnStarFlash(new THREE.Vector3(target.x, 2.2, target.z), radius * 1.45, 0.22, 'pyro');
    this.spawnGroundFracture(target, radius * 1.35, 'pyro', 6.4);
    this.spawnCraterSlabs(target, radius * 1.05, 8 + tier * 2, 'pyro', 1.38);
    this.spawnCalligraphyArcs(target, radius * 1.18, 4 + tier, 'pyro', 0.85);
    // Serene Ascending Ring of Golden Shrine Sky-Lanterns & Drifting Crimson-Gold Petals (ZERO chaotic lightning buzz!)
    this.spawnLanternAscension(target, 14 + tier * 2, radius * 1.28, 2.55, 'pyro');
    this.spawnPetalDriftCloud(target, 18 + tier * 3, radius * 1.32, 2.05, 'pyro');
    this.spawnYutaponDebris(target, 22 + tier * 8, 14 + tier * 3);
    this.gpuStorm.triggerBurst(target, 0.78 + tier * 0.1, 'pyro', 1.9, false, 0.36);

    // EXCLUSIVE HERO SETPIECE 3: Golden Heptagram Seal Cage + 7 Giant Sculpted Impaled Shrine Sun-Spears!
    const bladeCount = tier === 1 ? 5 : 7;
    const cageRadius = Math.max(5.4, radius * 1.02);
    const nodes: THREE.Vector3[] = [];
    const baseAngle = 0.28;
    for (let i = 0; i < bladeCount; i++) {
      const a = baseAngle + (i / bladeCount) * Math.PI * 2;
      nodes.push(
        new THREE.Vector3(
          target.x + Math.cos(a) * cageRadius,
          0.12,
          target.z + Math.sin(a) * cageRadius,
        ),
      );
    }

    const sigilGroup = new THREE.Group();
    const beamCoreMat = new THREE.MeshBasicMaterial({
      color: this.hdrCol(4.8, 2.8, 0.65),
      transparent: true,
      opacity: 0.94,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamInkMat = new THREE.MeshBasicMaterial({
      color: 0x07030a,
      transparent: true,
      opacity: 0.92,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const stepLink = bladeCount >= 5 ? 2 : 1;
    const addSigilEdge = (p0: THREE.Vector3, p1: THREE.Vector3) => {
      const len = p0.distanceTo(p1);
      const mid = new THREE.Vector3().lerpVectors(p0, p1, 0.5);
      const edgeYaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);

      const inkBar = new THREE.Mesh(this.planeGeo, beamInkMat);
      inkBar.rotation.set(-Math.PI / 2, 0, -edgeYaw + Math.PI / 2);
      inkBar.position.set(mid.x, 0.1, mid.z);
      inkBar.scale.set(len, 0.42, 1);

      const glowBar = new THREE.Mesh(this.planeGeo, beamCoreMat);
      glowBar.rotation.set(-Math.PI / 2, 0, -edgeYaw + Math.PI / 2);
      glowBar.position.set(mid.x, 0.13, mid.z);
      glowBar.scale.set(len, 0.18, 1);

      sigilGroup.add(inkBar, glowBar);
    };
    for (let i = 0; i < bladeCount; i++) {
      addSigilEdge(nodes[i], nodes[(i + 1) % bladeCount]);
      if (stepLink > 1) {
        addSigilEdge(nodes[i], nodes[(i + stepLink) % bladeCount]);
      }
    }
    this.scene.add(sigilGroup);
    this.effects.push({
      mesh: sigilGroup,
      age: 0,
      duration: 2.15,
      disposeOnEnd: true,
      update: (t) => {
        const fade = t > 0.62 ? 1 - Math.pow((t - 0.62) / 0.38, 1.5) : 1.0;
        beamCoreMat.opacity = 0.94 * fade;
        beamInkMat.opacity = 0.92 * fade;
      },
    });

    // 7 Giant Glowing Shrine Sun-Spears plummeting around the Temple Bell and impaling deep into the courtyard!
    for (let i = 0; i < bladeCount; i++) {
      const landPt = nodes[i];
      const outYaw = Math.atan2(landPt.x - target.x, landPt.z - target.z);
      const impactDelay = 0.04 + i * 0.065;
      this.spawnImpaledSunBlade(landPt, impactDelay, 1.32 + tier * 0.18, 2.15, outYaw, 'pyro');
    }
  }

  /**
   * Pyro Ultimate Act 1: "SUZAKU — BLAZING SUN-PHOENIX DIVINE FLIGHT" (100% Exclusive)
   * Launches a 16m Actively-Flapping Sculpted Molten-Gold Sun-Phoenix (Suzaku) soaring through
   * 3 vertical solar flight halos straight into the target!
   */
  public spawnFugaArrowFlight(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    tier: ChargeTier,
    overdrive: boolean,
    onImpact: () => void,
    domainInverted = false,
  ): void {
    if (domainInverted) {
      spawnInvertedBlackSunFlight(this.getInvertedHost(), origin, target, tier, onImpact);
      return;
    }
    const flightDur = 0.56;
    const dist = Math.max(5, origin.distanceTo(target));
    const speed = dist / flightDur;
    const yaw = Math.atan2(target.x - origin.x, target.z - origin.z);

    this.registerGroundTrench(
      origin,
      target,
      speed,
      overdrive ? 4.4 : 2.8 + tier * 0.55,
      'pyro',
    );

    const arrowDir = new THREE.Vector3().subVectors(target, origin).normalize();
    this.spawnOfudaTalismanSwarm(origin, 18, 3.4, 1.75, 'pyro', 2.8, arrowDir);

    // 3 Vertical Liquid-Gold Solar Flight Halos that Suzaku glides majestically through!
    for (let i = 0; i < 3; i++) {
      const f = 0.2 + i * 0.3;
      const gPos = new THREE.Vector3().lerpVectors(origin, target, f);
      gPos.y = 3.8 - f * 1.4;
      const ringMat = createPremiumEnergyRingMaterial(
        this.hdrCol(5.6, 3.8, 0.95),
        this.hdrCol(4.6, 0.75, 0.14),
        2.4,
      );
      const ring = new THREE.Mesh(this.thinRingGeo, ringMat);
      ring.position.copy(gPos);
      ring.rotation.y = yaw;
      ring.scale.setScalar(2.8 + i * 0.78);
      this.scene.add(ring);
      this.effects.push({
        mesh: ring,
        age: 0,
        duration: 0.95,
        disposeOnEnd: true,
        update: (t) => {
          ringMat.uniforms.uTime.value = t * 0.95;
          ring.scale.setScalar((2.8 + i * 0.78) * (0.72 + t * 0.82));
          ringMat.uniforms.uOpacity.value = 0.94 * (1 - Math.pow(t, 1.6));
        },
      });
    }

    // EXCLUSIVE HERO SCULPTURE: 16m Actively-Flapping Sculpted Blazing Sun-Phoenix (Suzaku)!
    this.spawnSuzakuFirePhoenix(origin, target, flightDur, tier, overdrive, onImpact);
  }

  /**
   * Pyro Ultimate Act 2: "SOLAR LOTUS CATHEDRAL — UNFURLING 16m SACRED FLAME LOTUS & TORII ECLIPSE"
   * 100% Exclusive Finale: Colossal 16m Molten-Gold Sacred Flame Lotus + Hokusai Flame Waves +
   * 3 Crimson Torii Cathedral Arches + Blazing Solar Eclipse Ring + 32 ascending Ofuda!
   */
  public spawnFugaDetonation(
    target: THREE.Vector3,
    radius: number,
    overdrive: boolean,
    domainInverted = false,
  ): void {
    if (domainInverted) {
      spawnInvertedBlackSunDetonation(this.getInvertedHost(), target, radius);
      return;
    }
    const scaleBoost = overdrive ? 1.42 : 1.18;
    const pillarHeight = 28.5 * scaleBoost;
    const clampedR = Math.min(Math.max(radius, 7.2), 10.2);
    const pillarDur = overdrive ? 2.85 : 2.55;

    this.pulseLight(target, 0xff5a12, overdrive ? 46 : 34);

    // Layer 1: Crisp 4-Point Star Flash
    this.spawnStarFlash(
      new THREE.Vector3(target.x, 3.2, target.z),
      clampedR * 1.38 * scaleBoost,
      0.32,
      'pyro',
    );

    // Layer 2: Colossal 26m Ground Apocalypse Runic Mandala + Elevated Solar Eclipse Halo!
    this.spawnRunicMandala(
      new THREE.Vector3(target.x, 0.1, target.z),
      12.8 * scaleBoost,
      pillarDur * 1.05,
      this.hdrCol(5.4, 3.4, 1.1),
      this.hdrCol(4.6, 0.95, 0.16),
      undefined,
      0.85,
      0,
      true,
    );

    // Layer 2B: Blazing Pitch-Black Solar Eclipse Crown hovering high above the Lotus!
    const eclipseGroup = new THREE.Group();
    eclipseGroup.position.set(target.x, 12.6 * scaleBoost, target.z);
    const eclipseMat = createBlackHoleLensMaterial(
      this.hdrCol(5.2, 3.2, 0.9),
      this.hdrCol(4.4, 0.95, 0.14),
      this.hdrCol(4.8, 2.2, 0.45),
    );
    const eclipseOrb = new THREE.Mesh(this.sphereGeo, eclipseMat);
    eclipseOrb.scale.setScalar(3.2 * scaleBoost);
    const coronaRingMat = createPremiumEnergyRingMaterial(
      this.hdrCol(5.4, 3.6, 1.1),
      this.hdrCol(4.2, 0.95, 0.16),
      2.4,
    );
    const coronaRing = new THREE.Mesh(this.thinRingGeo, coronaRingMat);
    coronaRing.scale.setScalar(5.2 * scaleBoost);
    coronaRing.rotation.set(0.35, 0, 0.18);
    eclipseGroup.add(eclipseOrb, coronaRing);
    this.scene.add(eclipseGroup);
    this.effects.push({
      mesh: eclipseGroup,
      age: 0,
      duration: pillarDur * 0.96,
      disposeOnEnd: true,
      update: (t, dt) => {
        const el = t * pillarDur;
        eclipseMat.uniforms.uTime.value = el;
        coronaRingMat.uniforms.uTime.value = el;
        coronaRing.rotation.z += dt * 1.8;
        const fade = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1.0;
        eclipseMat.uniforms.uOpacity.value = fade;
        coronaRingMat.uniforms.uOpacity.value = 0.96 * fade;
      },
    });

    // Layer 3: Sleek Sky-Splitting Golden-Crimson Shrine Core Beam linking Lotus to Eclipse
    this.spawnAuroraPillar(target, 2.1 * scaleBoost, pillarHeight * 1.02, pillarDur * 0.9, 'pyro');

    // Layer 3B (EXCLUSIVE HERO SCULPTURE): Colossal 16m Unfurling 12-Petal Molten-Gold Sacred Flame Lotus + Curling Hokusai Waves!
    this.spawnSacredFlameLotus(target, 11.4 * scaleBoost, pillarDur * 1.08, 'pyro');

    // Layer 3B2 (MYTHOLOGICAL DEITY VISAGE): Monumental Hovering Kagutsuchi Hannya/Oni Deity Mask + 6 Orbiting Golden Phoenix Feather-Blades + Crossing Katana Light-Cuts!
    this.spawnDeityMaskVisage(
      new THREE.Vector3(target.x, 8.2 * scaleBoost, target.z - 3.6 * scaleBoost),
      0,
      2.05 * scaleBoost,
      pillarDur * 1.04,
      'pyro',
    );
    this.spawnRealityTear(
      new THREE.Vector3(target.x, 5.2 * scaleBoost, target.z),
      14.5 * scaleBoost,
      2.2,
      new THREE.Euler(0.14, 0.32, 0.42),
      1.65,
      'pyro',
    );
    this.spawnRealityTear(
      new THREE.Vector3(target.x, 5.8 * scaleBoost, target.z),
      14.0 * scaleBoost,
      2.1,
      new THREE.Euler(-0.16, -0.36, -0.44),
      1.6,
      'pyro',
    );

    // Layer 3B3: 6 Orbiting Sculpted Molten-Gold Phoenix Feather-Blades spiraling around the Sacred Flame Lotus!
    const featherWheel = new THREE.Group();
    featherWheel.position.set(target.x, 5.8 * scaleBoost, target.z);
    const featherGoldMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.62, 0.40, 0.10),
      this.hdrCol(4.2, 2.4, 0.55),
      this.hdrCol(4.8, 3.2, 0.95),
      2,
    );
    const fOrbitR = 8.4 * scaleBoost;
    for (let f = 0; f < 6; f++) {
      const fa = (f / 6) * Math.PI * 2;
      const blade = new THREE.Mesh(this.sunBladeTipGeo, featherGoldMat);
      blade.position.set(Math.cos(fa) * fOrbitR, Math.sin(fa * 2) * 1.4, Math.sin(fa) * fOrbitR);
      blade.rotation.set(0.35, -fa, 0.55);
      blade.scale.set(0.75 * scaleBoost, 3.8 * scaleBoost, 0.42 * scaleBoost);
      featherWheel.add(blade);
    }
    this.scene.add(featherWheel);
    this.effects.push({
      mesh: featherWheel,
      age: 0,
      duration: pillarDur * 1.02,
      disposeOnEnd: true,
      update: (t, dt) => {
        const el = t * pillarDur * 1.02;
        const fade = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1.0;
        featherWheel.rotation.y += dt * 1.35;
        featherWheel.position.y = (5.8 + t * 2.2) * scaleBoost;
        featherGoldMat.uniforms.uTime.value = el;
        featherGoldMat.uniforms.uOpacity.value = 0.95 * fade;
      },
    });

    // Layer 3C (EXCLUSIVE CATHEDRAL RING): 3 Towering Crimson-Gold Torii Cathedral Arches encircling the Sacred Flame Lotus!
    for (let i = 0; i < 3; i++) {
      const ta = (i / 3) * Math.PI * 2 + 0.52;
      const tr = 9.8 * scaleBoost;
      this.spawnSkyToriiPortal(
        new THREE.Vector3(target.x + Math.cos(ta) * tr, 4.6 * scaleBoost, target.z + Math.sin(ta) * tr),
        1.52 * scaleBoost,
        -ta + Math.PI / 2,
        pillarDur * 1.04,
        'pyro',
      );
    }

    // Layer 3D: 32 Ascending Washi Ofuda Talismans swirling up around the Sacred Lotus!
    this.spawnOfudaTalismanSwarm(
      new THREE.Vector3(target.x, 1.2, target.z),
      overdrive ? 36 : 30,
      10.2 * scaleBoost,
      pillarDur * 1.06,
      'pyro',
      4.4,
    );

    // Layer 4: Radial Voronoi Ground Magma Caldera Fracture + 14 Jagged Basalt Crater Slabs
    this.spawnGroundFracture(target, clampedR * 1.55 * scaleBoost, 'pyro', 7.2);
    this.spawnCraterSlabs(target, clampedR * 1.12 * scaleBoost, overdrive ? 14 : 12, 'pyro', 2.05);

    // Layer 5: Air-Refraction Dome + Polar Shockwave Rings
    this.spawnShockwaveDome(target, clampedR * 1.75 * scaleBoost, 0.92, 'pyro');
    this.spawnShockwaveRing(
      target,
      clampedR * 3.2 * scaleBoost,
      1.15,
      this.hdrCol(5.4, 3.6, 1.2),
      this.hdrCol(4.4, 1.0, 0.16),
    );
    this.spawnShockwaveRing(
      new THREE.Vector3(target.x, 3.2, target.z),
      clampedR * 2.45 * scaleBoost,
      0.95,
      this.hdrCol(4.8, 2.8, 0.72),
      this.hdrCol(3.6, 0.65, 0.12),
      0.26,
      -0.2,
    );

    // Layer 6: Opaque Pitch-Black Cel Smoke Base Rim for ukiyo-e sumi-e ink depth!
    this.spawnDarkSmokeCluster(
      target,
      overdrive ? 8 : 6,
      clampedR * 1.15 * scaleBoost,
      'pyro',
      2.4,
      1.85 * scaleBoost,
    );

    // Layer 7: Celestial Shrine Sky-Lantern Ascension + Drifting Crimson-Gold Sacred Lotus Petals + Calligraphy Brush Arcs (ZERO lightning buzz!)
    this.spawnLanternAscension(
      target,
      overdrive ? 28 : 22,
      12.4 * scaleBoost,
      pillarDur * 1.12,
      'pyro',
    );
    this.spawnPetalDriftCloud(
      target,
      overdrive ? 32 : 26,
      13.0 * scaleBoost,
      pillarDur * 1.08,
      'pyro',
    );
    this.spawnCalligraphyArcs(
      new THREE.Vector3(target.x, 3.2, target.z),
      clampedR * 1.25 * scaleBoost,
      overdrive ? 6 : 5,
      'pyro',
      1.05,
    );

    // Layer 8: Sculpted Volcanic Shards + Smooth Jewel-Tone Floating Ember Storm
    this.spawnYutaponDebris(target, overdrive ? 110 : 85, overdrive ? 22 : 18);
    this.gpuStorm.triggerBurst(
      new THREE.Vector3(target.x, 1.5, target.z),
      overdrive ? 1.35 : 1.15,
      'pyro',
      overdrive ? 3.8 : 3.2,
      false,
      0.52,
    );

    // Layer 13 (SHIBUYA SIGNATURE): Colossal 28m Expanding Equatorial Supersonic Mach Plasma Disc!
    this.spawnEquatorialShockDisc(
      new THREE.Vector3(target.x, 5.2 * scaleBoost, target.z),
      14.2 * scaleBoost,
      pillarDur * 0.82,
      'pyro',
    );

    // Layer 14 (SHIBUYA SIGNATURE): 8-Pillar Towering 12m Curved Volcanic Obsidian-Magma Fang Cathedral!
    const cathedralGroup = new THREE.Group();
    cathedralGroup.position.set(target.x, 0.02, target.z);
    const cathMat = new THREE.MeshStandardMaterial({
      color: 0x0e0610,
      roughness: 0.68,
      metalness: 0.26,
      emissive: 0xe63c0c,
      emissiveIntensity: 0.95,
      transparent: true,
      opacity: 0.98,
    });
    const fangCount = 8;
    const cathR = clampedR * 1.18 * scaleBoost;
    const cathFangs: THREE.Mesh[] = [];
    for (let i = 0; i < fangCount; i++) {
      const a = (i / fangCount) * Math.PI * 2 + 0.22;
      const fang = new THREE.Mesh(this.fangSpireGeo, cathMat);
      fang.position.set(Math.cos(a) * cathR, -0.2, Math.sin(a) * cathR);
      fang.lookAt(target.x, 0.02, target.z);
      fang.rotation.x += 0.24;
      fang.scale.set(2.05 * scaleBoost, 0.1, 2.05 * scaleBoost);
      cathedralGroup.add(fang);
      cathFangs.push(fang);
    }
    this.scene.add(cathedralGroup);
    const cathDur = pillarDur * 0.96;
    this.effects.push({
      mesh: cathedralGroup,
      age: 0,
      duration: cathDur,
      disposeOnEnd: true,
      update: (t) => {
        const up = Math.min(1, t / 0.14);
        const ease = 1 - Math.pow(1 - up, 3);
        const drop = t > 0.7 ? (t - 0.7) / 0.3 : 0;
        const h = (11.8 * scaleBoost) * ease * (1 - drop * drop * 0.62);
        for (let i = 0; i < cathFangs.length; i++) {
          cathFangs[i].scale.set(2.05 * scaleBoost, Math.max(0.1, h * (0.86 + (i % 2) * 0.26)), 2.05 * scaleBoost);
        }
        cathMat.opacity = Math.max(0, 1 - Math.pow(drop, 1.5));
      },
    });
  }

  // =========================================================================
  // ARCHITECT OF INFINITY (VOID) SPELL VFX (BESPOKE 3D SAKUGA CONSTRUCTS)
  // =========================================================================

  /**
   * Shattered 3D Hexagonal Reality-Glass Mirror Shard Burst!
   * Launches beveled dark-mirror hex shards with crisp crimson or cyan-violet fractured rims.
   */
  private spawnHexGlassBurst(
    origin: THREE.Vector3,
    count: number,
    style: 'red' | 'void',
    speed: number,
    spreadRadius: number,
    backDir?: THREE.Vector3,
    duration = 0.72,
  ): void {
    const group = new THREE.Group();
    group.position.copy(origin);

    const shardMat = createChiseledCrystalShaderMaterial(
      style === 'red' ? new THREE.Color(0.38, 0.03, 0.12) : new THREE.Color(0.05, 0.16, 0.48),
      style === 'red' ? this.hdrCol(4.2, 0.45, 0.75) : this.hdrCol(0.75, 2.8, 4.8),
      style === 'red' ? this.hdrCol(5.2, 1.8, 2.2) : this.hdrCol(2.6, 4.8, 5.8),
    );

    interface ShardRec {
      mesh: THREE.Mesh;
      vel: THREE.Vector3;
      rotVel: THREE.Vector3;
    }
    const shards: ShardRec[] = [];
    const actualCount = this.isSoftwareGl ? Math.max(4, Math.floor(count * 0.65)) : count;
    for (let i = 0; i < actualCount; i++) {
      const body = new THREE.Mesh(this.hexGlassGeo, shardMat);

      const a = (i / actualCount) * Math.PI * 2 + Math.random() * 0.35;
      body.position.set(
        Math.cos(a) * spreadRadius * (0.3 + Math.random() * 0.7),
        (Math.random() - 0.2) * 1.4,
        Math.sin(a) * spreadRadius * (0.3 + Math.random() * 0.7),
      );
      body.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      body.scale.setScalar(0.62 + Math.random() * 0.78);
      group.add(body);

      const vel = new THREE.Vector3(
        Math.cos(a) * (0.65 + Math.random() * 0.75) * speed,
        (0.3 + Math.random() * 0.75) * speed * 0.55,
        Math.sin(a) * (0.65 + Math.random() * 0.75) * speed,
      );
      if (backDir) {
        vel.addScaledVector(backDir, speed * (0.85 + Math.random() * 0.65));
      }
      shards.push({
        mesh: body,
        vel,
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 11,
          (Math.random() - 0.5) * 11,
          (Math.random() - 0.5) * 11,
        ),
      });
    }

    this.scene.add(group);
    this.effects.push({
      mesh: group,
      age: 0,
      duration,
      disposeOnEnd: true,
      update: (t, dt) => {
        const drag = 1 - t * 0.45;
        for (let i = 0; i < shards.length; i++) {
          const s = shards[i];
          s.mesh.position.addScaledVector(s.vel, dt * drag);
          s.mesh.position.y -= dt * t * 4.2;
          s.mesh.rotation.x += s.rotVel.x * dt;
          s.mesh.rotation.y += s.rotVel.y * dt;
          s.mesh.rotation.z += s.rotVel.z * dt;
        }
        const fade = 1 - Math.pow(t, 1.5);
        shardMat.uniforms.uTime.value = t * duration;
        shardMat.uniforms.uOpacity.value = 0.96 * fade;
      },
    });
  }

  /**
   * Void Primary Tier I: "CELESTIAL ZODIAC SCISSOR-CLOCK" (100% Exclusive Hero Silhouette)
   * Summons a 5.2m Golden-Sapphire Celestial Zodiac Astrolabe Clockface whose twin gilded sword-hands
   * scissor violently shut, slicing space open with a crisp azure Reality Tear!
   */
  public spawnAzureSlash(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    tier: ChargeTier = 1,
    domainInverted = false,
  ): void {
    if (domainInverted) {
      spawnInvertedPrismAstrolabe(this.getInvertedHost(), origin, dir, tier);
      return;
    }
    const yaw = Math.atan2(dir.x, dir.z);
    const s = 1.38 + (tier - 1) * 0.38;

    const mat1 = createVolumetricSlashWaveMaterial(
      this.hdrCol(2.4, 4.6, 5.8),
      this.hdrCol(1.0, 2.8, 5.4),
      new THREE.Color(0.05, 0.04, 0.24),
    );
    const arc1 = new THREE.Mesh(this.arcRibbonGeo, mat1);
    arc1.position.set(origin.x + dir.x * 1.45, 1.5, origin.z + dir.z * 1.45);
    arc1.rotation.set(0.18, yaw - Math.PI / 2, 0.26);
    arc1.scale.setScalar(s);
    this.scene.add(arc1);

    const mat2 = createInkRibbonMaterial(
      this.hdrCol(2.0, 3.8, 5.4),
      this.hdrCol(1.2, 2.2, 5.2),
      5.6,
      true,
    );
    const arc2 = new THREE.Mesh(this.arcRibbonGeo, mat2);
    arc2.position.set(origin.x + dir.x * 1.75, 1.34, origin.z + dir.z * 1.75);
    arc2.rotation.set(-0.28, yaw - Math.PI / 2 - 0.18, -0.3);
    arc2.scale.setScalar(s * 1.18);
    this.scene.add(arc2);

    // EXCLUSIVE HERO SCULPTURE: 5.8m Celestial Zodiac Scissor-Clock Guillotine + Stained-Glass Shatter + Sapphire Astrolabe Ground Seal!
    const riftCenter = new THREE.Vector3(origin.x + dir.x * 3.8, 2.15, origin.z + dir.z * 3.8);
    this.spawnZodiacScissorClock(riftCenter, yaw, 3.15 + tier * 0.45, 1.28);
    this.spawnRunicMandala(
      new THREE.Vector3(riftCenter.x, 0.12, riftCenter.z),
      3.9 * s,
      0.95,
      this.hdrCol(1.8, 4.2, 5.6),
      this.hdrCol(2.6, 1.1, 5.2),
      undefined,
      -1.35,
      0,
      false,
    );
    this.spawnHexGlassBurst(riftCenter, 12 + tier * 2, 'void', 11, 1.35);
    this.spawnPetalDriftCloud(riftCenter, 16 + tier * 2, 4.2 * s, 1.45, 'void');

    this.pulseLight(riftCenter, 0x26b8ff, 16 + tier * 4);
    this.gpuStorm.triggerBurst(riftCenter, 0.52 + tier * 0.1, 'void', 0.34, true, 0.22);

    this.effects.push({
      mesh: arc1,
      age: 0,
      duration: 0.38,
      disposeOnEnd: true,
      update: (t) => {
        mat1.uniforms.uTime.value = t * 0.38;
        arc1.rotation.y += 0.15;
        arc1.scale.setScalar(s * (0.96 + t * 0.62));
        mat1.uniforms.uHead.value = Math.min(1.0, t * 5.6);
        mat1.uniforms.uTail.value = Math.max(0.0, (t - 0.28) * 1.4);
        mat1.uniforms.uOpacity.value = 1 - Math.pow(t, 1.7);
      },
    });
    this.effects.push({
      mesh: arc2,
      age: 0,
      duration: 0.42,
      disposeOnEnd: true,
      update: (t) => {
        mat2.uniforms.uTime.value = t * 0.42;
        arc2.rotation.y += 0.16;
        arc2.scale.setScalar(s * (1.06 + t * 0.68));
        mat2.uniforms.uHead.value = Math.min(1.0, t * 5.0);
        mat2.uniforms.uTail.value = Math.max(0.0, (t - 0.24) * 1.38);
        mat2.uniforms.uOpacity.value = 1 - Math.pow(t, 1.6);
      },
    });
  }

  /**
   * Void Primary Tier II-III (Hold): "LIVING ORBITING SOLAR SYSTEM -> FROST-BLUE STAR-CATHEDRAL" (100% Exclusive)
   * Glides a living miniature 3D Solar System (Black Hole + 6 glowing crystal planets & ringed Saturn)
   * across the arena -> snaps inward into a faceted Crystalline Frost-Blue Star-Cathedral!
   */
  public spawnAzurePath(
    start: THREE.Vector3,
    end: THREE.Vector3,
    tier: ChargeTier,
    onArrive: () => void,
    domainInverted = false,
  ): void {
    if (domainInverted) {
      spawnInvertedWhiteHoleOrrery(this.getInvertedHost(), start, end, tier, onArrive);
      return;
    }
    const dur = 0.72;
    const dist = Math.max(5, start.distanceTo(end));
    this.registerGroundTrench(start, end, dist / dur, 2.0 + tier * 0.6, 'void');

    // EXCLUSIVE HERO SCULPTURE: Living 3D Orbiting Solar System!
    this.spawnOrbitingSolarSystem(start, end, dur, tier, () => {
      this.spawnImplosionBeat(
        end,
        4.6 + tier * 1.2,
        'void',
        () => {
          onArrive();

          // EXCLUSIVE COLLAPSE SCULPTURE: 11-Spire Royal Sapphire & Amethyst Star-Cathedral Crowned with Golden Constellation Halo!
          const cathedral = new THREE.Group();
          cathedral.position.set(end.x, 0.02, end.z);
          const crystalMat = createChiseledCrystalShaderMaterial(
            new THREE.Color(0.03, 0.10, 0.54),
            new THREE.Color(0.18, 0.72, 2.2),
            this.hdrCol(2.0, 4.6, 5.8),
          );
          const goldTipMat = createChiseledCrystalShaderMaterial(
            new THREE.Color(0.26, 0.06, 0.62),
            new THREE.Color(1.25, 0.45, 2.35),
            this.hdrCol(5.0, 3.6, 5.8),
          );
          const crownGoldMat = createForgedRelicShaderMaterial(
            new THREE.Color(0.72, 0.48, 0.12),
            this.hdrCol(5.4, 3.8, 1.05),
            this.hdrCol(2.4, 4.6, 5.8),
            2,
          );
          const crownHaloMat = createPremiumEnergyRingMaterial(
            this.hdrCol(5.4, 3.8, 1.1),
            this.hdrCol(2.0, 4.2, 5.8),
            1.8,
          );

          const spireCount = 11;
          const spires: { mesh: THREE.Mesh; targetH: number }[] = [];
          for (let i = 0; i < spireCount; i++) {
            const isCenter = i === 0;
            const a = ((i - 1) / (spireCount - 1)) * Math.PI * 2;
            const r = isCenter ? 0 : 2.6 + (i % 2) * 1.55;
            const h = isCenter ? 9.2 + tier * 1.5 : 4.5 + (i % 3) * 1.55 + tier * 0.58;
            const w = isCenter ? 1.12 : 0.60 + (i % 2) * 0.24;
            const sp = new THREE.Mesh(this.sunBladeTipGeo, i % 3 === 0 ? goldTipMat : crystalMat);
            sp.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
            if (!isCenter) {
              sp.rotation.set(Math.sin(a) * 0.24, -a, -Math.cos(a) * 0.24);
            }
            sp.scale.set(w * 2.2, 0.1, w * 2.2);
            cathedral.add(sp);
            spires.push({ mesh: sp, targetH: h });
          }

          // Floating Golden Constellation Halo Crown + 4 Orbiting Faceted Sapphire Seraph-Masks!
          const crownGroup = new THREE.Group();
          crownGroup.position.y = 8.4 + tier * 1.3;
          const crownRingOuter = new THREE.Mesh(this.thinRingGeo, crownGoldMat);
          crownRingOuter.rotation.x = Math.PI / 2;
          crownRingOuter.scale.setScalar(3.4 + tier * 0.4);
          const crownRingInner = new THREE.Mesh(this.thinRingGeo, crownHaloMat);
          crownRingInner.rotation.x = Math.PI / 2;
          crownRingInner.scale.setScalar(2.45 + tier * 0.3);
          crownGroup.add(crownRingOuter, crownRingInner);

          // 4 Levitating Sculpted Seraph-Masks facing outward around the Star-Cathedral crown!
          const maskOrbitR = 3.85 + tier * 0.45;
          for (let m = 0; m < 4; m++) {
            const ma = (m / 4) * Math.PI * 2;
            const mg = new THREE.Group();
            mg.position.set(Math.cos(ma) * maskOrbitR, -1.65, Math.sin(ma) * maskOrbitR);
            mg.rotation.y = -ma + Math.PI / 2;
            const mFace = new THREE.Mesh(this.voidShardGeo, crystalMat);
            mFace.scale.set(0.62, 0.92, 0.36);
            const mHalo = new THREE.Mesh(this.thinRingGeo, crownGoldMat);
            mHalo.position.z = -0.22;
            mHalo.scale.setScalar(0.95);
            const mCrown = new THREE.Mesh(this.sunBladeTipGeo, crownGoldMat);
            mCrown.position.y = 0.88;
            mCrown.scale.set(0.24, 0.68, 0.22);
            mg.add(mFace, mHalo, mCrown);
            for (const ms of [-1, 1]) {
              const mEye = new THREE.Mesh(this.boxGeo, crownHaloMat);
              mEye.position.set(ms * 0.20, 0.14, 0.26);
              mEye.scale.set(0.22, 0.075, 0.08);
              const mWing = new THREE.Mesh(this.sunBladeTipGeo, goldTipMat);
              mWing.position.set(ms * 0.72, 0.12, -0.14);
              mWing.rotation.z = -ms * 1.15;
              mWing.scale.set(0.18, 0.96, 0.16);
              mg.add(mEye, mWing);
            }
            crownGroup.add(mg);
          }
          cathedral.add(crownGroup);

          this.scene.add(cathedral);
          this.effects.push({
            mesh: cathedral,
            age: 0,
            duration: 2.15,
            disposeOnEnd: true,
            update: (t, dt) => {
              const el = t * 2.15;
              const rise = Math.min(1, t / 0.18);
              const easeRise = 1 - Math.pow(1 - rise, 3);
              const fade = t > 0.68 ? 1 - (t - 0.68) / 0.32 : 1.0;
              for (const s of spires) {
                const curH = s.targetH * easeRise * (0.4 + fade * 0.6);
                s.mesh.scale.y = Math.max(0.08, curH);
                s.mesh.position.y = curH * 0.45;
              }
              crownGroup.rotation.y += dt * 1.15;
              crownGroup.rotation.z = Math.sin(el * 1.5) * 0.14;
              crownGroup.scale.setScalar(0.25 + easeRise * 0.75);
              crystalMat.uniforms.uTime.value = el;
              crystalMat.uniforms.uOpacity.value = 0.96 * fade;
              goldTipMat.uniforms.uTime.value = el;
              goldTipMat.uniforms.uOpacity.value = 0.96 * fade;
              crownGoldMat.uniforms.uTime.value = el;
              crownGoldMat.uniforms.uOpacity.value = 0.96 * fade;
              crownHaloMat.uniforms.uTime.value = el;
              crownHaloMat.uniforms.uOpacity.value = 0.92 * fade;
            },
          });

          // Sky-Piercing Royal Sapphire Starlight Steeple Beam + Surrounding Celestial Armillary Ring!
          this.spawnAuroraPillar(end, 1.45 + tier * 0.28, 22.0 + tier * 2.5, 1.85, 'void');
          this.spawnCelestialArmillary(new THREE.Vector3(end.x, 5.2, end.z), 6.2 + tier * 0.9, 2.05, 'void');

          this.spawnRealityTear(
            new THREE.Vector3(end.x, 3.8, end.z),
            8.4 + tier * 1.2,
            1.85,
            new THREE.Euler(0.15, 0.35, 0.42),
            1.32,
            'void',
          );
          this.spawnRealityTear(
            new THREE.Vector3(end.x, 4.6, end.z),
            7.6 + tier * 1.2,
            1.65,
            new THREE.Euler(-0.18, -0.5, -0.48),
            1.25,
            'void',
          );
          // Ascending Sapphire Star-Lanterns & Drifting Celestial Petals crowning the Star-Cathedral (ZERO lightning buzz!)
          this.spawnLanternAscension(end, 12 + tier * 2, 6.2, 2.35, 'void');
          this.spawnPetalDriftCloud(end, 18 + tier * 3, 5.8, 1.95, 'void');
          this.spawnStarFlash(new THREE.Vector3(end.x, 1.8, end.z), 4.6 + tier * 1.1, 0.22, 'void');
          this.spawnGroundFracture(end, 4.8 + tier * 1.0, 'void', 5.8);
          this.spawnCraterSlabs(end, 3.6 + tier * 0.8, 8 + tier, 'void', 1.25);
          this.spawnCalligraphyArcs(end, 4.2 + tier * 0.9, 4, 'void', 0.68);
          this.spawnHexGlassBurst(new THREE.Vector3(end.x, 1.8, end.z), 14 + tier * 2, 'void', 12, 1.8);
          this.gpuStorm.triggerBurst(end, 0.78 + tier * 0.1, 'void', 1.85, false, 0.36);
          this.pulseLight(end, 0x24b4ff, 26 + tier * 5);
        },
        0.1,
      );
    });
  }

  /**
   * Void Secondary: "SHATTERING GOTHIC STAINED-GLASS CATHEDRAL & RUBY ROSE WINDOW" (100% Exclusive)
   * Punches through 4 towering polygonal Gothic Stained-Glass Cathedral Windows that shatter in sequence
   * -> erupts into a Colossal Vertical 16-Blade Ruby-Gold Gothic Rose Window + crimson glass storm!
   */
  public spawnReversalRedCorridor(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    radius: number,
    tier: ChargeTier,
    onDetonate: () => void,
    domainInverted = false,
  ): void {
    if (domainInverted) {
      spawnInvertedZeroPrismCorridor(this.getInvertedHost(), origin, target, radius, tier, onDetonate);
      return;
    }
    const travelDur = 0.34;
    this.registerGroundTrench(origin, target, origin.distanceTo(target) / travelDur, 2.2 + tier * 0.5, 'red');

    const startVec = new THREE.Vector3(origin.x, 2.0, origin.z);
    const endVec = new THREE.Vector3(target.x, 1.4, target.z);
    const dirVec = new THREE.Vector3().subVectors(endVec, startVec).normalize();
    const yaw = Math.atan2(target.x - origin.x, target.z - origin.z);

    // EXCLUSIVE HERO SCULPTURE 1: 4 Towering Polygonal Gothic Stained-Glass Cathedral Windows shattering in sequence!
    const mirrorCount = 4;
    for (let i = 0; i < mirrorCount; i++) {
      const f = 0.18 + (i / (mirrorCount - 1)) * 0.68;
      const gatePos = new THREE.Vector3().lerpVectors(startVec, endVec, f);
      gatePos.y = 2.4 + (i % 2) * 0.45;
      const shatterTime = Math.max(0.08, f * travelDur * 0.92);
      this.spawnShatteringMirrorGate(
        gatePos,
        yaw,
        2.15 + i * 0.28 + tier * 0.22,
        shatterTime,
        shatterTime + 1.15,
        'red',
      );
    }

    // Compact Ruby Singularity Projectile punching cleanly through the glass windows
    const redGroup = new THREE.Group();
    const redBhMat = createBlackHoleLensMaterial(
      this.hdrCol(5.4, 2.6, 2.2),
      this.hdrCol(4.8, 0.45, 0.85),
      this.hdrCol(5.2, 1.6, 2.4),
    );
    const redOrb = new THREE.Mesh(this.sphereGeo, redBhMat);
    redOrb.scale.setScalar(1.15);

    const machConeMat = createInkRibbonMaterial(
      this.hdrCol(5.2, 2.4, 2.0),
      this.hdrCol(4.4, 0.35, 0.55),
      6.4,
      false,
    );
    const helix = new THREE.Mesh(this.helixRibbonGeoA, machConeMat);
    helix.rotation.x = Math.PI / 2;
    helix.position.z = -1.8;
    helix.scale.set(1.2 + tier * 0.22, 4.0, 1.2 + tier * 0.22);
    redGroup.add(redOrb, helix);
    redGroup.scale.setScalar(0.88 + tier * 0.22);
    redGroup.position.copy(startVec);
    redGroup.lookAt(endVec);
    this.scene.add(redGroup);

    this.spawnStarFlash(startVec, 4.0 + tier, 0.18, 'pyro', true);

    let detonated = false;
    this.effects.push({
      mesh: redGroup,
      age: 0,
      duration: travelDur,
      disposeOnEnd: true,
      critical: true,
      update: (t, dt) => {
        redBhMat.uniforms.uTime.value = t * travelDur;
        machConeMat.uniforms.uTime.value = t * travelDur;
        helix.rotation.y += dt * 16;
        redGroup.position.lerpVectors(startVec, endVec, t);
        if (t >= 0.95 && !detonated) {
          detonated = true;
          this.spawnImplosionBeat(
            target,
            radius * 0.95,
            'red',
            () => {
              onDetonate();
              this.pulseLight(target, 0xff2244, 32 + tier * 7);

              // EXCLUSIVE HERO SCULPTURE 2: Colossal Vertical 16-Blade Ruby-Gold Gothic Stained-Glass Rose Window + Emerging Crimson Seraph Visage!
              const roseYaw = Math.atan2(origin.x - target.x, origin.z - target.z);
              this.spawnKaleidoscopeStarRose(
                new THREE.Vector3(target.x, 4.8, target.z),
                Math.max(6.8, radius * 1.25 + tier * 0.85),
                roseYaw,
                2.15 + tier * 0.18,
                'red',
                true,
              );
              this.spawnDeityMaskVisage(
                new THREE.Vector3(target.x, 5.2, target.z),
                roseYaw,
                1.55 + tier * 0.22,
                2.15 + tier * 0.18,
                'red',
              );
              this.spawnRealityTear(
                new THREE.Vector3(target.x, 3.8, target.z),
                10.2 + tier * 1.6,
                2.25,
                new THREE.Euler(0.14, yaw + 0.25, 0.45),
                1.42,
                'red',
              );
              this.spawnRealityTear(
                new THREE.Vector3(target.x, 4.8, target.z),
                9.2 + tier * 1.4,
                2.0,
                new THREE.Euler(-0.18, yaw - 0.35, -0.52),
                1.35,
                'red',
              );

              this.spawnStarFlash(new THREE.Vector3(target.x, 2.2, target.z), radius * 1.65, 0.22, 'pyro', true);
              this.spawnRunicMandala(
                new THREE.Vector3(target.x, 0.12, target.z),
                radius * 1.55,
                2.05,
                this.hdrCol(5.0, 1.4, 1.8),
                this.hdrCol(4.6, 0.35, 0.72),
                undefined,
                1.1,
                0,
                true,
              );
              this.spawnLanternAscension(target, 14 + tier * 2, radius * 1.45, 2.25, 'red');
              this.spawnPetalDriftCloud(target, 20 + tier * 3, radius * 1.4, 2.0, 'red');
              this.spawnGroundFracture(target, radius * 1.35, 'red', 6.0);
              // 22 Spinning 3D Polygonal Ruby Stained-Glass Shards blasting outward!
              this.spawnHexGlassBurst(
                new THREE.Vector3(target.x, 2.2, target.z),
                20 + tier * 3,
                'red',
                16 + tier * 3,
                2.2,
                dirVec,
                1.22,
              );
              this.spawnCraterSlabs(target, radius * 1.08, 10 + tier * 2, 'red', 1.48);
              this.spawnCalligraphyArcs(target, radius * 1.2, 4 + tier, 'red', 0.68);
              this.spawnShockwaveRing(
                target,
                radius * 2.75,
                0.78,
                this.hdrCol(5.6, 2.2, 2.4),
                this.hdrCol(5.0, 0.22, 0.62),
              );
              // Serene Ascending Imperial Ruby Sanctuary Lanterns & Rose-Gold Petals (ZERO lightning buzz!)
              this.spawnLanternAscension(target, 14 + tier * 2, radius * 1.24, 2.45, 'red');
              this.spawnPetalDriftCloud(target, 22 + tier * 3, radius * 1.38, 2.1, 'red');
              this.spawnYutaponDebris(target, 24 + tier * 8, 16 + tier * 3);
              this.gpuStorm.triggerBurst(target, 0.82 + tier * 0.1, 'red', 2.0, false, 0.38);
            },
            0.095,
          );
        }
      },
    });
  }

  /**
   * Void Ultimate Act 1 & 2: "HOLLOW PURPLE — COSMIC BLUE + RED FUSION -> WORLD-ERASING BLACK HOLE"
   */
  public spawnHollowPurpleBeam(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    tier: ChargeTier,
    overdrive: boolean,
    onImpact: () => void,
    domainInverted = false,
  ): void {
    if (domainInverted) {
      spawnInvertedHollowWhiteBeam(this.getInvertedHost(), origin, target, tier, onImpact);
      return;
    }
    const travelDur = 0.52;
    const dist = Math.max(6, origin.distanceTo(target));
    const speed = dist / travelDur;
    const scaleBoost = overdrive ? 1.48 : 1.08 + tier * 0.16;
    const yaw = Math.atan2(target.x - origin.x, target.z - origin.z);

    this.registerGroundTrench(origin, target, speed, 4.4 * scaleBoost, 'void');

    const startPos = new THREE.Vector3(origin.x, 2.6, origin.z);
    const endPos = new THREE.Vector3(target.x, 2.3, target.z);

    // ACT 1 — TRUE GOJO COSMIC FUSION: Giant GLSL Lapse Blue Black-Hole + Giant GLSL Reversal Red Supernova!
    const fusionGroup = new THREE.Group();
    fusionGroup.position.copy(startPos);
    fusionGroup.lookAt(endPos);

    const blueBhMat = createBlackHoleLensMaterial(
      this.hdrCol(2.4, 4.6, 5.8),
      this.hdrCol(1.0, 2.8, 5.4),
      this.hdrCol(3.2, 4.6, 5.8),
    );
    const redBhMat = createBlackHoleLensMaterial(
      this.hdrCol(5.4, 2.8, 2.2),
      this.hdrCol(4.8, 0.45, 0.95),
      this.hdrCol(5.2, 1.8, 2.4),
    );
    const blueOrb = new THREE.Mesh(this.sphereGeo, blueBhMat);
    blueOrb.scale.setScalar(1.45 * scaleBoost);
    const redOrb = new THREE.Mesh(this.sphereGeo, redBhMat);
    redOrb.scale.setScalar(1.45 * scaleBoost);

    const blueMandalaMat = createRunicMandalaMaterial(
      this.hdrCol(2.2, 4.6, 5.8),
      this.hdrCol(0.9, 2.4, 5.2),
      2.8,
    );
    const redMandalaMat = createRunicMandalaMaterial(
      this.hdrCol(5.2, 1.8, 2.4),
      this.hdrCol(4.4, 0.35, 0.95),
      -2.8,
    );
    const blueMandala = new THREE.Mesh(this.planeGeo, blueMandalaMat);
    blueMandala.scale.set(3.6 * scaleBoost, 3.6 * scaleBoost, 1);
    const redMandala = new THREE.Mesh(this.planeGeo, redMandalaMat);
    redMandala.scale.set(3.6 * scaleBoost, 3.6 * scaleBoost, 1);

    fusionGroup.add(blueOrb, redOrb, blueMandala, redMandala);
    this.scene.add(fusionGroup);

    const fusionDur = 0.28;
    this.effects.push({
      mesh: fusionGroup,
      age: 0,
      duration: fusionDur,
      disposeOnEnd: true,
      update: (t) => {
        const el = t * fusionDur;
        blueBhMat.uniforms.uTime.value = el;
        redBhMat.uniforms.uTime.value = el;
        blueMandalaMat.uniforms.uTime.value = el;
        redMandalaMat.uniforms.uTime.value = el;
        const sep = (1 - Math.pow(t, 1.55)) * 3.8 * scaleBoost;
        const spin = t * Math.PI * 2.1;
        const ox = Math.cos(spin) * sep;
        const oy = Math.sin(spin) * sep * 0.52;
        blueOrb.position.set(ox, oy, 0);
        redOrb.position.set(-ox, -oy, 0);
        blueMandala.position.set(ox, oy, -0.1);
        redMandala.position.set(-ox, -oy, 0.1);
        const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1.0;
        blueBhMat.uniforms.uOpacity.value = fade;
        redBhMat.uniforms.uOpacity.value = fade;
        blueMandalaMat.uniforms.uOpacity.value = fade;
        redMandalaMat.uniforms.uOpacity.value = fade;
      },
    });

    // ACT 2 — COLOSSAL 5.4m WORLD-ERASING RELATIVISTIC BLACK HOLE ORB!
    const orbGroup = new THREE.Group();
    const purpleBhMat = createBlackHoleLensMaterial(
      this.hdrCol(3.8, 4.6, 5.8),
      this.hdrCol(3.6, 1.0, 5.8),
      this.hdrCol(2.2, 4.6, 5.8),
    );
    const bhCore = new THREE.Mesh(this.sphereGeo, purpleBhMat);
    bhCore.scale.setScalar(2.45 * scaleBoost);

    const orbMandalaMat = createRunicMandalaMaterial(
      this.hdrCol(4.2, 2.2, 5.8),
      this.hdrCol(2.2, 4.6, 5.8),
      2.4,
    );
    const orbMandala = new THREE.Mesh(this.planeGeo, orbMandalaMat);
    orbMandala.scale.set(8.4 * scaleBoost, 8.4 * scaleBoost, 1);

    const r1Mat = createPremiumEnergyRingMaterial(
      this.hdrCol(4.2, 1.8, 5.8),
      this.hdrCol(2.0, 0.55, 4.8),
      3.4,
    );
    const r1 = new THREE.Mesh(this.thinRingGeo, r1Mat);
    r1.scale.setScalar(3.2 * scaleBoost);
    const r2Mat = createPremiumEnergyRingMaterial(
      this.hdrCol(2.4, 4.6, 5.8),
      this.hdrCol(1.2, 2.2, 5.0),
      -3.8,
    );
    const r2 = new THREE.Mesh(this.thinRingGeo, r2Mat);
    r2.scale.setScalar(3.85 * scaleBoost);
    r2.rotation.x = Math.PI / 2.2;
    const r3Mat = createForgedRelicShaderMaterial(
      new THREE.Color(0.32, 0.22, 0.45),
      this.hdrCol(2.4, 4.4, 5.8),
      this.hdrCol(4.4, 1.8, 5.8),
      2,
    );
    const r3 = new THREE.Mesh(this.thinRingGeo, r3Mat);
    r3.scale.setScalar(4.35 * scaleBoost);
    r3.rotation.y = Math.PI / 2.6;
    orbGroup.add(bhCore, orbMandala, r1, r2, r3);

    orbGroup.position.copy(startPos);
    orbGroup.lookAt(endPos);
    this.scene.add(orbGroup);

    // Volumetric AuroraBeam Vaporization Corridor + Twin Counter-Rotating Cyan & Violet DNA Plasma Helices!
    const beamGroup = new THREE.Group();
    const mid = new THREE.Vector3().lerpVectors(startPos, endPos, 0.5);
    beamGroup.position.copy(mid);
    beamGroup.lookAt(endPos);
    beamGroup.rotateX(Math.PI / 2);

    const beamMat = createAuroraBeamMaterial(
      this.hdrCol(1.65, 2.55, 4.8),
      this.hdrCol(2.4, 0.65, 4.8),
      this.hdrCol(0.55, 0.12, 2.2),
    );
    beamMat.uniforms.uOpacity.value = 0.58;
    const beamMesh = new THREE.Mesh(this.taperedBeamGeo, beamMat);
    beamMesh.scale.set(1.32 * scaleBoost, dist, 1.32 * scaleBoost);

    const beamHelixMatA = createInkRibbonMaterial(
      this.hdrCol(2.4, 4.4, 5.8),
      this.hdrCol(1.0, 2.4, 5.2),
      6.0,
      false,
    );
    const beamHelixA = new THREE.Mesh(this.helixRibbonGeoA, beamHelixMatA);
    beamHelixA.position.y = -dist * 0.5;
    beamHelixA.scale.set(3.2 * scaleBoost, dist, 3.2 * scaleBoost);

    const beamHelixMatB = createInkRibbonMaterial(
      this.hdrCol(4.6, 2.4, 5.8),
      this.hdrCol(2.6, 0.45, 5.0),
      5.4,
      true,
    );
    const beamHelixB = new THREE.Mesh(this.helixRibbonGeoB, beamHelixMatB);
    beamHelixB.position.y = -dist * 0.5;
    beamHelixB.scale.set(3.85 * scaleBoost, dist, 3.85 * scaleBoost);

    beamGroup.add(beamMesh, beamHelixA, beamHelixB);
    this.scene.add(beamGroup);

    this.effects.push({
      mesh: beamGroup,
      age: 0,
      duration: 1.25,
      disposeOnEnd: true,
      update: (t, dt) => {
        const el = t * 1.25;
        beamMat.uniforms.uTime.value = el;
        beamHelixMatA.uniforms.uTime.value = el;
        beamHelixMatB.uniforms.uTime.value = el;
        const w = (2.35 * scaleBoost) * (1 - t * 0.5);
        beamMesh.scale.set(w, dist, w);
        beamHelixA.rotation.y += dt * 8.5;
        beamHelixB.rotation.y -= dt * 7.0;
        const fade = 1 - Math.pow(t, 1.75);
        beamMat.uniforms.uOpacity.value = fade;
        beamHelixMatA.uniforms.uOpacity.value = fade;
        beamHelixMatB.uniforms.uOpacity.value = fade;
      },
    });

    let wakeTick = 0;
    let impacted = false;
    this.effects.push({
      mesh: orbGroup,
      age: 0,
      duration: travelDur,
      disposeOnEnd: true,
      critical: true,
      update: (t, dt) => {
        const el = t * travelDur;
        purpleBhMat.uniforms.uTime.value = el;
        orbMandalaMat.uniforms.uTime.value = el;
        r1Mat.uniforms.uTime.value = el;
        r2Mat.uniforms.uTime.value = el;
        r3Mat.uniforms.uTime.value = el;
        orbGroup.position.lerpVectors(startPos, endPos, t);
        r1.rotation.x += dt * 11;
        r1.rotation.y += dt * 7;
        r2.rotation.z -= dt * 13;
        r3.rotation.x -= dt * 9;
        r3.rotation.y += dt * 12;
        wakeTick += dt;
        if (wakeTick >= 0.11) {
          wakeTick = 0;
          // Graceful shimmering stained-glass prism wake & astral rift tears (ZERO chaotic lightning buzz!)
          this.spawnHexGlassBurst(orbGroup.position, 6, 'void', 9.5, 2.4 * scaleBoost, undefined, 0.76);
          this.spawnRealityTear(
            new THREE.Vector3(orbGroup.position.x, orbGroup.position.y + 0.8, orbGroup.position.z),
            6.5 * scaleBoost,
            1.45,
            new THREE.Euler(0.1, yaw + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.8),
            0.84,
            'void',
          );
          this.spawnYutaponDebris(
            new THREE.Vector3(orbGroup.position.x, 0.3, orbGroup.position.z),
            8,
            14,
          );
        }
        if (t >= 0.95 && !impacted) {
          impacted = true;
          onImpact();
        }
      },
    });
  }

  /**
   * Void Ultimate Act 3: "HOLLOW PURPLE — TWIN INTERSECTING CELESTIAL ARMILLARY & GARGANTUA CATHEDRAL"
   * 100% Exclusive Finale: Twin Intersecting 14m & 10.5m Golden-Violet Celestial Armillary Spheres +
   * 6.5m Pitch-Black Gargantua Event Horizon & 28m Accretion Disc + 15m Vertical Cosmic Rose Window +
   * 8 Orbiting Shattered Cathedral Obelisks!
   */
  public spawnHollowPurpleDetonation(
    target: THREE.Vector3,
    radius: number,
    overdrive: boolean,
    domainInverted = false,
  ): void {
    if (domainInverted) {
      spawnInvertedHollowWhiteDetonation(this.getInvertedHost(), target, radius);
      return;
    }
    const scaleBoost = overdrive ? 1.44 : 1.18;
    const colHeight = 29.5 * scaleBoost;
    const clampedR = Math.min(Math.max(radius, 7.2), 10.2);
    const colDur = overdrive ? 2.95 : 2.65;

    this.pulseLight(target, 0xa84aff, overdrive ? 46 : 34);

    // Layer 1: 4-Point Violet-Cyan Star Flash
    this.spawnStarFlash(
      new THREE.Vector3(target.x, 3.4, target.z),
      clampedR * 1.42 * scaleBoost,
      0.32,
      'void',
    );

    // Layer 2: Colossal 28m Ground Sacred Violet-Cyan Runic Mandala + Elevated Cosmic Mandala!
    this.spawnRunicMandala(
      new THREE.Vector3(target.x, 0.1, target.z),
      13.6 * scaleBoost,
      colDur * 1.06,
      this.hdrCol(2.6, 4.6, 5.8),
      this.hdrCol(4.2, 1.4, 5.8),
      undefined,
      -0.88,
      0,
      true,
    );
    this.spawnRunicMandala(
      new THREE.Vector3(target.x, 12.8 * scaleBoost, target.z),
      9.8 * scaleBoost,
      colDur * 0.98,
      this.hdrCol(4.4, 1.8, 5.8),
      this.hdrCol(2.2, 4.6, 5.8),
      new THREE.Euler(-Math.PI / 2 + 0.36, 0, 0),
      1.2,
      0.72,
      true,
    );

    // Layer 3: Sleek Sky-Splitting Cosmic Singularity Thread
    this.spawnAuroraPillar(target, 2.2 * scaleBoost, colHeight * 1.04, colDur * 0.92, 'void');

    // Layer 3B (EXCLUSIVE HERO SCULPTURE): TWIN INTERSECTING 14m & 10.5m Golden-Violet Celestial Armillary Spheres!
    this.spawnCelestialArmillary(
      new THREE.Vector3(target.x, 5.4 * scaleBoost, target.z),
      11.2 * scaleBoost,
      colDur * 1.06,
      'void',
    );
    this.spawnCelestialArmillary(
      new THREE.Vector3(target.x, 5.4 * scaleBoost, target.z),
      7.8 * scaleBoost,
      colDur * 1.04,
      'red',
    );

    // Layer 3C (EXCLUSIVE CATHEDRAL BACKDROP): Towering 15m Vertical Gothic Cosmic Rose Window behind Gargantua!
    this.spawnKaleidoscopeStarRose(
      new THREE.Vector3(target.x, 6.4 * scaleBoost, target.z),
      11.6 * scaleBoost,
      0.0,
      colDur * 1.04,
      'void',
      true,
    );

    // Layer 3D (MYTHOLOGICAL DEITY VISAGE): Towering Six-Eyed Celestial Seraph Archon Mask rising serenely above Gargantua & the Twin Armillaries!
    this.spawnDeityMaskVisage(
      new THREE.Vector3(target.x, 10.2 * scaleBoost, target.z - 3.2 * scaleBoost),
      0,
      2.18 * scaleBoost,
      colDur * 1.06,
      'void',
    );

    // Layer 4: Colossal 6.4m Hovering Pitch-Black Relativistic Event Horizon Singularity inside the Armillary heart!
    const singGroup = new THREE.Group();
    singGroup.position.set(target.x, 5.2 * scaleBoost, target.z);
    const singMat = createBlackHoleLensMaterial(
      this.hdrCol(7.8, 9.4, 10.0),
      this.hdrCol(6.2, 1.6, 10.0),
      this.hdrCol(4.4, 8.8, 10.0),
    );
    const singSphere = new THREE.Mesh(this.sphereGeo, singMat);
    singSphere.scale.setScalar(3.3 * scaleBoost);
    const singRingAMat = createPremiumEnergyRingMaterial(
      this.hdrCol(2.8, 4.8, 5.8),
      this.hdrCol(1.2, 2.4, 5.2),
      3.0,
    );
    const singRingA = new THREE.Mesh(this.thinRingGeo, singRingAMat);
    singRingA.scale.setScalar(5.4 * scaleBoost);
    singRingA.rotation.set(0.35, 0, 0.22);
    const singRingBMat = createPremiumEnergyRingMaterial(
      this.hdrCol(4.6, 2.2, 5.8),
      this.hdrCol(2.6, 0.55, 5.0),
      -2.6,
    );
    const singRingB = new THREE.Mesh(this.thinRingGeo, singRingBMat);
    singRingB.scale.setScalar(6.6 * scaleBoost);
    singRingB.rotation.set(-0.42, 0.5, -0.35);

    // Twin Counter-Orbiting Binary Lapse-Azure & Reversal-Ruby Singularity Satellites spiraling around Gargantua!
    const satBlueMat = createChiseledCrystalShaderMaterial(
      new THREE.Color(0.03, 0.18, 0.65),
      this.hdrCol(1.2, 3.8, 5.8),
      this.hdrCol(2.8, 5.0, 6.0),
    );
    const satRedMat = createChiseledCrystalShaderMaterial(
      new THREE.Color(0.52, 0.03, 0.14),
      this.hdrCol(5.4, 0.45, 0.95),
      this.hdrCol(5.8, 2.4, 2.2),
    );
    const satOrbit = new THREE.Group();
    const satBlue = new THREE.Mesh(this.lowSphereGeo, satBlueMat);
    satBlue.scale.setScalar(1.35 * scaleBoost);
    satBlue.position.set(6.2 * scaleBoost, 0.6 * scaleBoost, 0);
    const satRed = new THREE.Mesh(this.lowSphereGeo, satRedMat);
    satRed.scale.setScalar(1.35 * scaleBoost);
    satRed.position.set(-6.2 * scaleBoost, -0.6 * scaleBoost, 0);
    satOrbit.add(satBlue, satRed);

    singGroup.add(singSphere, singRingA, singRingB, satOrbit);
    this.scene.add(singGroup);
    this.effects.push({
      mesh: singGroup,
      age: 0,
      duration: colDur * 0.96,
      disposeOnEnd: true,
      update: (t, dt) => {
        const el = t * colDur * 0.96;
        singMat.uniforms.uTime.value = el;
        singRingAMat.uniforms.uTime.value = el;
        singRingBMat.uniforms.uTime.value = el;
        satBlueMat.uniforms.uTime.value = el;
        satRedMat.uniforms.uTime.value = el;
        const pop = Math.min(1, t / 0.14);
        const s = (0.35 + (1 - Math.pow(1 - pop, 3)) * 0.85) * (t > 0.72 ? 1 - ((t - 0.72) / 0.28) * 0.65 : 1);
        singSphere.scale.setScalar(Math.max(0.1, 3.3 * scaleBoost * s));
        singRingA.rotation.z += dt * 4.2;
        singRingB.rotation.z -= dt * 3.5;
        satOrbit.rotation.y += dt * 2.6;
        satOrbit.rotation.z = Math.sin(el * 1.4) * 0.38;
        satOrbit.scale.setScalar(Math.max(0.18, 1.05 - t * 0.45));
        const fade = t > 0.68 ? 1 - (t - 0.68) / 0.32 : 1.0;
        singMat.uniforms.uOpacity.value = fade;
        singRingAMat.uniforms.uOpacity.value = 0.95 * fade;
        singRingBMat.uniforms.uOpacity.value = 0.94 * fade;
        satBlueMat.uniforms.uOpacity.value = 0.96 * fade;
        satRedMat.uniforms.uOpacity.value = 0.96 * fade;
      },
    });

    // Layer 5: 4 Colossal 11.5m Floating Midair Spatial Reality-Tear Rifts slicing open the cosmos!
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.35;
      const distR = 8.2 * scaleBoost;
      this.spawnRealityTear(
        new THREE.Vector3(
          target.x + Math.cos(a) * distR,
          6.2 + (i % 2) * 4.0,
          target.z + Math.sin(a) * distR,
        ),
        11.2 * scaleBoost,
        2.45 * scaleBoost,
        new THREE.Euler(0.16, -a + Math.PI / 2, (i % 2 === 0 ? 1 : -1) * 0.62),
        colDur * 0.88,
        'void',
      );
    }

    // Layer 6: Radial Spatial-Fault Ground Fracture + 14 Jagged Violet-Lit Crater Slabs
    this.spawnGroundFracture(target, clampedR * 1.58 * scaleBoost, 'void', 7.4);
    this.spawnCraterSlabs(target, clampedR * 1.12 * scaleBoost, overdrive ? 14 : 12, 'void', 2.05);

    // Layer 7: Air-Refraction Dome + Tilted Polar Fracture Rings (clear unobstructed view of Black Hole, Armillary & Rose Window!)
    this.spawnShockwaveDome(target, clampedR * 1.78 * scaleBoost, 0.95, 'void');
    this.spawnShockwaveRing(
      target,
      clampedR * 3.25 * scaleBoost,
      1.15,
      this.hdrCol(8.8, 8.6, 10.0),
      this.hdrCol(5.2, 1.0, 9.8),
    );
    this.spawnShockwaveRing(
      new THREE.Vector3(target.x, 3.0, target.z),
      clampedR * 2.55 * scaleBoost,
      0.95,
      this.hdrCol(5.6, 8.8, 10.0),
      this.hdrCol(3.8, 0.65, 9.0),
      0.32,
      -0.24,
    );
    this.spawnShockwaveRing(
      new THREE.Vector3(target.x, 5.8, target.z),
      clampedR * 2.05 * scaleBoost,
      0.88,
      this.hdrCol(10.0, 5.8, 8.6),
      this.hdrCol(4.6, 0.55, 9.2),
      -0.28,
      0.26,
    );

    // Layer 8: Ground Pitch-Black Sumi-e Cel Smoke Rim for cosmic depth
    this.spawnDarkSmokeCluster(
      target,
      overdrive ? 8 : 6,
      clampedR * 1.15 * scaleBoost,
      'void',
      2.4,
      1.85 * scaleBoost,
    );

    // Layer 10: Celestial Constellation Star-Lantern Ascension + Drifting Cosmic Petals + Calligraphy Arcs (ZERO lightning buzz!)
    this.spawnLanternAscension(
      target,
      overdrive ? 28 : 22,
      13.2 * scaleBoost,
      colDur * 1.12,
      'void',
    );
    this.spawnPetalDriftCloud(
      target,
      overdrive ? 32 : 26,
      13.6 * scaleBoost,
      colDur * 1.08,
      'void',
    );
    this.spawnCalligraphyArcs(
      new THREE.Vector3(target.x, 3.2, target.z),
      clampedR * 1.28 * scaleBoost,
      overdrive ? 6 : 5,
      'void',
      1.05,
    );

    // Layer 11: Shattered Reality-Glass + Sculpted Debris + Smooth Jewel Starlight Storm
    this.spawnHexGlassBurst(
      new THREE.Vector3(target.x, 3.4, target.z),
      overdrive ? 20 : 16,
      'void',
      16 * scaleBoost,
      2.8 * scaleBoost,
      undefined,
      1.25,
    );
    this.spawnYutaponDebris(target, overdrive ? 115 : 88, overdrive ? 22 : 18);
    this.gpuStorm.triggerBurst(
      new THREE.Vector3(target.x, 1.6, target.z),
      overdrive ? 1.38 : 1.18,
      'void',
      overdrive ? 3.8 : 3.4,
      false,
      0.52,
    );

    // Layer 12 (GARGANTUA SIGNATURE): Colossal 28m Spinning Equatorial Event-Horizon Accretion Disc!
    this.spawnEquatorialShockDisc(
      new THREE.Vector3(target.x, 4.9 * scaleBoost, target.z),
      14.5 * scaleBoost,
      colDur * 0.85,
      'void',
    );

    // Layer 13 (COSMIC SIGNATURE): 8 Towering 11m Forged Obsidian & Astronomical-Gold Rune Monoliths in Serene Zero-G Orbit!
    const monolithGroup = new THREE.Group();
    monolithGroup.position.set(target.x, 0, target.z);
    const monoMat = createForgedRelicShaderMaterial(
      new THREE.Color(0.05, 0.03, 0.16),
      this.hdrCol(4.8, 2.2, 5.8),
      this.hdrCol(2.2, 4.6, 5.8),
      2,
    );
    const monoCount = 8;
    const monoRadius = clampedR * 1.18 * scaleBoost;
    const monoliths: { mesh: THREE.Mesh; baseY: number }[] = [];
    for (let i = 0; i < monoCount; i++) {
      const a = (i / monoCount) * Math.PI * 2;
      const m = new THREE.Mesh(this.obsidianMonolithGeo, monoMat);
      const baseY = 3.8 + (i % 2) * 2.5;
      m.position.set(Math.cos(a) * monoRadius, baseY, Math.sin(a) * monoRadius);
      const tilt = (i % 2 === 0 ? 1 : -1) * 0.24;
      m.rotation.set(tilt, -a, tilt * 0.85);
      m.scale.set(1.65 * scaleBoost, 0.1, 1.65 * scaleBoost);
      monolithGroup.add(m);
      monoliths.push({ mesh: m, baseY });
    }
    this.scene.add(monolithGroup);
    const monoDur = colDur * 0.98;
    this.effects.push({
      mesh: monolithGroup,
      age: 0,
      duration: monoDur,
      disposeOnEnd: true,
      update: (t, dt) => {
        const el = t * monoDur;
        monolithGroup.rotation.y += dt * 0.56;
        const emerge = Math.min(1, t / 0.18);
        const ease = 1 - Math.pow(1 - emerge, 3);
        const fade = t > 0.68 ? 1 - Math.pow((t - 0.68) / 0.32, 1.5) : 1.0;
        for (let i = 0; i < monoliths.length; i++) {
          const item = monoliths[i];
          const h = (8.8 + (i % 2) * 2.4) * scaleBoost * ease;
          item.mesh.scale.set(1.65 * scaleBoost, Math.max(0.1, h), 1.65 * scaleBoost);
          item.mesh.position.y = item.baseY * scaleBoost + Math.sin(el * 2.2 + i) * 0.45 + t * 2.2;
          item.mesh.rotation.y += dt * (i % 2 === 0 ? 0.85 : -0.85);
        }
        monoMat.uniforms.uTime.value = el;
        monoMat.uniforms.uOpacity.value = 0.98 * fade;
      },
    });
  }

  // =========================================================================
  // DUAL DOMAIN EXPANSION & UTILITY VFX
  // =========================================================================

  /**
   * Exorbitant Domain Expansion Opening Sequence:
   * - 34m Arena-Spanning Ultra-HD GLSL Runic Domain Mandala unfurling across the entire floor
   * - 22m Rising Tilted Celestial Runic Sky-Dome Mandala
   * - 4 Giant Perimeter Reality-Tear Barrier Cracks
   * - 5 Nested Expanding 3D Sacred Polygon Portal Rings + Shattering Spatial Barrier Shards!
   */
  public spawnDomainBarrierDome(center: THREE.Vector3, style: SorcererClass): void {
    const core = style === 'void'
      ? this.hdrCol(5.5, 9.2, 10.0)
      : this.hdrCol(9.8, 3.2, 0.85);
    const mid = style === 'void'
      ? this.hdrCol(6.4, 2.2, 9.8)
      : this.hdrCol(7.2, 0.65, 0.25);

    // 0. Crisp Opening Activation Seal Pulse (clears fast so the intricate Domain Floor Shader & Inverted Skills own the arena!)
    this.spawnRunicMandala(
      new THREE.Vector3(center.x, 0.11, center.z),
      10.8,
      0.85,
      core,
      mid,
      undefined,
      style === 'void' ? -0.85 : 0.85,
      0,
      true,
    );
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.55;
      this.spawnRealityTear(
        new THREE.Vector3(center.x + Math.cos(a) * 16.5, 5.2, center.z + Math.sin(a) * 16.5),
        10.5,
        2.1,
        new THREE.Euler(0.12, -a + Math.PI / 2, (i % 2 === 0 ? 1 : -1) * 0.5),
        1.05,
        style,
      );
      if (style === 'pyro') {
        this.spawnSkyToriiPortal(
          new THREE.Vector3(center.x + Math.cos(a) * 18.0, 5.4, center.z + Math.sin(a) * 18.0),
          1.25,
          -a + Math.PI / 2,
          1.15,
          'pyro',
        );
      } else {
        this.spawnShatteringMirrorGate(
          new THREE.Vector3(center.x + Math.cos(a) * 17.2, 5.2, center.z + Math.sin(a) * 17.2),
          -a + Math.PI / 2,
          3.8,
          0.45 + i * 0.08,
          1.1,
          'void',
        );
      }
    }
    if (style === 'pyro') {
      this.spawnOfudaTalismanSwarm(center, 20, 14.5, 1.35, 'pyro', 4.2);
    }

    // 1. 5 Nested Expanding 3D Sacred Polygon Portal Rings (6, 8, 12, 8, 6 sides)
    const sidesList = [6, 8, 12, 8, 6];
    for (let i = 0; i < sidesList.length; i++) {
      const ringGeo = new THREE.RingGeometry(0.92, 1.0, sidesList[i]);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? core : mid,
        transparent: true,
        opacity: 0.9,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.set(center.x, 0.45 + i * 0.85, center.z);
      ringMesh.rotation.set((i - 2) * 0.11, i * 0.52, (2 - i) * 0.08);
      this.scene.add(ringMesh);

      const spinSign = i % 2 === 0 ? 1 : -1;
      const targetR = 16 + i * 4.5;
      const dur = 1.05 + i * 0.06;
      this.effects.push({
        mesh: ringMesh,
        age: 0,
        duration: dur,
        disposeOnEnd: true,
        update: (t, dt) => {
          const ease = 1 - Math.pow(1 - t, 3);
          ringMesh.scale.setScalar(1.2 + ease * targetR);
          ringMesh.rotation.y += dt * (2.6 + i * 0.5) * spinSign;
          ringMesh.position.y += dt * (1.4 + i * 0.35);
          ringMat.opacity = Math.max(0, (1 - Math.pow(t, 1.45)) * 0.88);
        },
      });
    }

    // 2. 16 Shattered Spatial-Barrier Crystal Shards bursting radially outward
    const shardMatColor = style === 'void' ? 0x38d8ff : 0xff2820;
    const shardCount = this.isSoftwareGl ? 10 : 16;
    for (let i = 0; i < shardCount; i++) {
      const a = (i / shardCount) * Math.PI * 2 + Math.random() * 0.25;
      const shardMat = new THREE.MeshStandardMaterial({
        color: 0x090710,
        emissive: shardMatColor,
        emissiveIntensity: 1.55,
        metalness: 0.8,
        roughness: 0.18,
        transparent: true,
        opacity: 0.92,
      });
      const shard = new THREE.Mesh(this.voidShardGeo, shardMat);
      shard.position.set(center.x + Math.cos(a) * 2.2, 1.4 + Math.random() * 2.8, center.z + Math.sin(a) * 2.2);
      shard.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      shard.scale.setScalar(0.9 + Math.random() * 1.15);
      this.scene.add(shard);

      const vx = Math.cos(a) * (14 + Math.random() * 10);
      const vy = 4.5 + Math.random() * 6.5;
      const vz = Math.sin(a) * (14 + Math.random() * 10);
      const rx = (Math.random() - 0.5) * 9;
      const ry = (Math.random() - 0.5) * 9;
      this.effects.push({
        mesh: shard,
        age: 0,
        duration: 0.92,
        disposeOnEnd: true,
        update: (t, dt) => {
          shard.position.x += vx * dt * (1 - t * 0.45);
          shard.position.y += (vy - t * 9.5) * dt;
          shard.position.z += vz * dt * (1 - t * 0.45);
          shard.rotation.x += rx * dt;
          shard.rotation.y += ry * dt;
          shardMat.opacity = Math.max(0, 1 - Math.pow(t, 1.5));
        },
      });
    }

    // 3. Silky Fresnel barrier wave + ink calligraphy arcs + ascending lanterns & petals (ZERO jagged lightning buzz!)
    this.spawnShockwaveDome(center, 15.5, 0.72, style);
    this.spawnGroundFracture(center, 12.2, style, 6.4);
    this.spawnShockwaveRing(center, 32, 0.95, core, mid);
    this.spawnCalligraphyArcs(new THREE.Vector3(center.x, 2.2, center.z), 11.0, 5, style, 0.85);
    this.spawnLanternAscension(center, 22, 12.5, 2.8, style);
    this.spawnPetalDriftCloud(center, 28, 13.0, 2.6, style);
    this.gpuStorm.triggerBurst(
      new THREE.Vector3(center.x, 1.5, center.z),
      1.3,
      style,
      2.6,
    );
  }

  /**
   * Iconic JJK Black Flash ("黒閃") Spatial Distortion Impact Burst:
   * Pitch-black rupture core + crimson-and-black jagged 12 Hz spatial lightning + crimson shockwave rings!
   */
  public spawnBlackFlash(pos: THREE.Vector3, scale = 1.15): void {
    const origin = new THREE.Vector3(pos.x, Math.max(1.4, pos.y + 1.2), pos.z);
    const core = this.hdrCol(10.0, 2.6, 2.2);
    const mid = this.hdrCol(6.8, 0.14, 0.22);

    // 1. Pitch-black contracting spatial void core framed by a razor crimson halo
    const voidSphere = new THREE.Mesh(
      this.lowSphereGeo,
      new THREE.MeshBasicMaterial({ color: 0x020106, transparent: true, opacity: 0.96 }),
    );
    voidSphere.position.copy(origin);
    voidSphere.scale.setScalar(0.45 * scale);
    this.scene.add(voidSphere);
    const voidMat = voidSphere.material as THREE.MeshBasicMaterial;
    this.effects.push({
      mesh: voidSphere,
      age: 0,
      duration: 0.34,
      disposeOnEnd: true,
      update: (t) => {
        const s = (0.45 + Math.sin(t * Math.PI) * 1.45) * scale;
        voidSphere.scale.setScalar(Math.max(0.02, s));
        voidMat.opacity = Math.max(0, 1 - Math.pow(t, 1.8));
      },
    });

    // 2. Crimson-rimmed Black Flash star pop + dual tilted shockwave rings + black calligraphy arcs
    this.spawnStarFlash(origin, 6.8 * scale, 0.22, 'pyro', true);
    this.spawnShockwaveRing(pos, 10.5 * scale, 0.44, core, mid, 0.14, -0.1);
    this.spawnShockwaveRing(origin, 8.2 * scale, 0.38, core, mid, -0.35, 0.28);
    this.spawnCalligraphyArcs(origin, 4.6 * scale, 4, 'red', 0.48);

    // 3. Intense dual-layer Black-Core Crimson 12 Hz Jagged Lightning Bolts
    this.spawnJaggedLightning(pos, 5.2 * scale, 7.5 * scale, 12, 'red', 0.56);
    this.gpuStorm.triggerBurst(origin, 1.05 * scale, 'red', 1.8, false, 0.72);
  }

  /**
   * EXORBITANT DOMAIN SURE-HIT ATTACKS:
   * - Malevolent Shrine ('pyro'): 6-Plane 3D Sukuna Dismantle Guillotine Cage + Jagged 5.2m Crimson Reality Tear + Crimson Aurora Cleave Pillar!
   * - Infinite Void ('void'): Nested Counter-Rotating HD Cyan/Gold Runic Target Reticle + 24m Sky-to-Ground Cosmic Aurora Judgement Lance + Reality Tear + Hex Glass!
   */
  public spawnDomainSlash(pos: THREE.Vector3, style: SorcererClass): void {
    const strikeCenter = new THREE.Vector3(
      pos.x + (Math.random() - 0.5) * 0.8,
      1.65 + Math.random() * 0.85,
      pos.z + (Math.random() - 0.5) * 0.8,
    );

    if (style === 'pyro') {
      // MALEVOLENT SHRINE: 6-Plane 3D Sukuna Guillotine Cage + Jagged Crimson Reality Tear + 14m Crimson Cleave Pillar!
      this.spawnDismantleGrid(strikeCenter, 1.75 + Math.random() * 0.55, 6, 0.42, Math.random() * Math.PI);
      this.spawnRealityTear(
        strikeCenter,
        5.4 + Math.random() * 1.4,
        1.25,
        new THREE.Euler((Math.random() - 0.5) * 0.6, Math.random() * Math.PI, (Math.random() - 0.5) * 1.2),
        0.48,
        'red',
      );
      if (Math.random() < 0.45) {
        this.spawnAuroraPillar(pos, 0.65, 13.5, 0.45, 'red');
      }

      const core = this.hdrCol(10.0, 2.6, 1.2);
      const mid = this.hdrCol(5.8, 0.22, 0.16);
      const group = new THREE.Group();
      group.position.copy(strikeCenter);
      const matA = createInkRibbonMaterial(core, mid, 6.4, true);
      const arcA = new THREE.Mesh(this.calligraphyArcGeo, matA);
      arcA.rotation.set((Math.random() - 0.5) * 1.4, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 1.2);
      arcA.scale.setScalar(2.45 + Math.random() * 0.9);
      group.add(arcA);
      this.scene.add(group);
      this.effects.push({
        mesh: group,
        age: 0,
        duration: 0.28,
        disposeOnEnd: true,
        update: (t) => {
          matA.uniforms.uTime.value = t * 0.28;
          matA.uniforms.uHead.value = Math.min(1.0, t * 6.8);
          matA.uniforms.uTail.value = Math.max(0.0, (t - 0.22) * 1.4);
          matA.uniforms.uOpacity.value = 1 - Math.pow(t, 1.5);
          group.scale.setScalar(0.9 + t * 0.45);
        },
      });
      return;
    }

    // INFINITE VOID: Nested HD Cyan/Gold Runic Target Reticle + 24m Sky-to-Ground Cosmic Aurora Judgement Lance + Reality Tear!
    this.spawnRunicMandala(
      new THREE.Vector3(pos.x, 0.12, pos.z),
      3.4,
      0.62,
      this.hdrCol(5.4, 9.4, 10.0),
      this.hdrCol(8.8, 6.4, 10.0),
      undefined,
      3.4,
      0,
      true,
    );
    this.spawnAuroraPillar(pos, 0.85, 24.0, 0.55, 'void');
    this.spawnRealityTear(
      strikeCenter,
      5.2,
      1.2,
      new THREE.Euler(0.15, Math.random() * Math.PI, (Math.random() - 0.5) * 0.9),
      0.52,
      'void',
    );
    this.spawnHexGlassBurst(strikeCenter, 6, 'void', 9.0, 1.3, undefined, 0.54);
  }

  /**
   * Unlimited Void Ambient Detail: Vertical Falling Cosmic Light-Rain Threads
   * + Slowly Tumbling Fractured Spatial-Glass Mirror Shards!
   */
  public spawnVoidRainThread(center: THREE.Vector3): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 4 + Math.random() * 26;
    const x = center.x + Math.cos(angle) * dist;
    const z = center.z + Math.sin(angle) * dist;

    // 1. Vertical cosmic light-rain streak
    const streakMat = new THREE.MeshBasicMaterial({
      color: Math.random() > 0.35 ? this.hdrCol(4.6, 8.2, 10.0) : this.hdrCol(6.8, 3.2, 9.6),
      transparent: true,
      opacity: 0.72,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const streak = new THREE.Mesh(this.planeGeo, streakMat);
    streak.position.set(x, 14 + Math.random() * 6, z);
    streak.scale.set(0.055, 4.2 + Math.random() * 3.8, 1);
    this.scene.add(streak);

    this.effects.push({
      mesh: streak,
      age: 0,
      duration: 1.05,
      disposeOnEnd: true,
      update: (t, dt) => {
        streak.position.y -= 13.5 * dt;
        streak.rotation.y = Math.atan2(
          this.camera.position.x - streak.position.x,
          this.camera.position.z - streak.position.z,
        );
        streakMat.opacity = Math.sin(t * Math.PI) * 0.78;
      },
    });

    // 2. Occasional drifting fractured spatial-glass mirror shard
    if (Math.random() < 0.42) {
      const shardMat = new THREE.MeshStandardMaterial({
        color: 0x0a0d1c,
        emissive: 0x4ca8ff,
        emissiveIntensity: 0.95,
        metalness: 0.85,
        roughness: 0.15,
        transparent: true,
        opacity: 0.88,
      });
      const shard = new THREE.Mesh(this.voidShardGeo, shardMat);
      shard.position.set(x + (Math.random() - 0.5) * 3, 1.5 + Math.random() * 5.5, z + (Math.random() - 0.5) * 3);
      shard.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      shard.scale.setScalar(0.65 + Math.random() * 0.95);
      this.scene.add(shard);
      const rotX = (Math.random() - 0.5) * 1.4;
      const rotY = (Math.random() - 0.5) * 1.8;

      this.effects.push({
        mesh: shard,
        age: 0,
        duration: 2.2,
        disposeOnEnd: true,
        update: (t, dt) => {
          shard.position.y += 0.35 * dt;
          shard.rotation.x += rotX * dt;
          shard.rotation.y += rotY * dt;
          shardMat.opacity = Math.sin(t * Math.PI) * 0.88;
        },
      });
    }
  }

  public spawnHitSpark(pos: THREE.Vector3, heavy: boolean, style: SorcererClass = 'pyro'): void {
    const pal = this.getPalette(style);
    this.spawnStarFlash(
      new THREE.Vector3(pos.x, pos.y + 1.0, pos.z),
      heavy ? 3.5 : 1.9,
      0.15,
      style,
    );
    // Razor directional ink impact slash + expanding mini shock-ring
    const slashMat = createInkRibbonMaterial(pal.core, pal.mid, 6.4, heavy);
    const slash = new THREE.Mesh(this.calligraphyArcGeo, slashMat);
    slash.position.set(pos.x, pos.y + 1.05, pos.z);
    slash.rotation.set(
      (Math.random() - 0.5) * 1.4,
      Math.random() * Math.PI * 2,
      (Math.random() - 0.5) * 1.2,
    );
    const s = heavy ? 1.95 : 1.15;
    slash.scale.setScalar(s);
    this.scene.add(slash);
    this.effects.push({
      mesh: slash,
      age: 0,
      duration: 0.19,
      disposeOnEnd: true,
      update: (t) => {
        slashMat.uniforms.uTime.value = t * 0.19;
        slash.scale.setScalar(s * (0.85 + t * 0.55));
        slashMat.uniforms.uHead.value = Math.min(1.0, t * 7.0);
        slashMat.uniforms.uTail.value = Math.max(0.0, (t - 0.2) * 1.4);
        slashMat.uniforms.uOpacity.value = 1 - Math.pow(t, 1.6);
      },
    });

    if (heavy) {
      this.spawnShockwaveRing(
        new THREE.Vector3(pos.x, 0.25, pos.z),
        3.2,
        0.26,
        pal.core,
        pal.mid,
      );
    }
  }

  /**
   * 3 Staggered Ink-Outlined Flash-Step Phantom Silhouettes + Ground Skid Shockwave + Whipping Ink Streak!
   */
  public spawnDashAfterimage(pos: THREE.Vector3, yaw: number, style: SorcererClass): void {
    const pal = this.getPalette(style);
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);

    // Ground flash-step skid ring
    this.spawnShockwaveRing(pos, 3.2, 0.28, pal.core, pal.mid);
    // Whipping black-core calligraphy air-wake ribbon
    this.spawnCalligraphyArcs(new THREE.Vector3(pos.x, 1.15, pos.z), 1.85, 2, style, 0.3);

    // 3 staggered sculpted ink-outlined phantom silhouettes
    for (let i = 0; i < 3; i++) {
      const ghostMat = createSorcererAuraMaterial(pal.core, pal.mid);
      ghostMat.uniforms.uIntensity.value = 0.85 - i * 0.2;
      const ghost = new THREE.Mesh(this.sorcererAuraGeo, ghostMat);
      ghost.position.set(pos.x - fwdX * (i * 0.68), 0.04, pos.z - fwdZ * (i * 0.68));
      ghost.rotation.y = yaw;
      const baseS = 0.96 - i * 0.08;
      ghost.scale.set(baseS, baseS, baseS);
      this.scene.add(ghost);

      const dur = 0.32 - i * 0.04;
      this.effects.push({
        mesh: ghost,
        age: 0,
        duration: dur,
        disposeOnEnd: true,
        update: (t) => {
          ghostMat.uniforms.uTime.value = t * dur + i * 0.15;
          ghostMat.uniforms.uIntensity.value = Math.max(0.02, (0.85 - i * 0.2) * (1 - t));
          ghost.scale.set(baseS * (1 + t * 0.22), baseS * (1 - t * 0.18), baseS * (1 + t * 0.22));
        },
      });
    }
  }

  public spawnEnemyDeathBurst(pos: THREE.Vector3, isBoss: boolean, style: SorcererClass): void {
    const pal = this.getPalette(style);
    this.spawnStarFlash(
      new THREE.Vector3(pos.x, isBoss ? 2.4 : 1.3, pos.z),
      isBoss ? 8.4 : 3.4,
      0.24,
      style,
    );
    this.spawnShockwaveRing(pos, isBoss ? 11.5 : 3.6, isBoss ? 0.65 : 0.34, pal.core, pal.mid);
    this.spawnDarkSmokeCluster(pos, isBoss ? 9 : 4, isBoss ? 3.4 : 1.1, style, 2.8, isBoss ? 1.85 : 0.9);
    this.spawnYutaponDebris(pos, isBoss ? 52 : 12, isBoss ? 18 : 10);
    this.gpuStorm.triggerBurst(pos, isBoss ? 1.15 : 0.58, style, isBoss ? 2.4 : 1.1, false, isBoss ? 0.78 : 0.22);
    if (isBoss) {
      this.spawnGroundFracture(pos, 6.2, style, 5.6);
      this.spawnImpactCrown(pos, 5.4, 5.8, 0.72, style);
      this.spawnBillowingFireball(pos, 5.2, 0.9, style);
      this.spawnCraterSlabs(pos, 4.6, 8, style, 1.25);
      this.spawnShockwaveDome(pos, 9.5, 0.65, style);
      this.spawnJaggedLightning(pos, 5.5, 9, 8, style, 0.7);
    }
  }

  public update(dt: number): void {
    // 1. Update GPU Velocity-Stretched Diamond-Needle Storm
    this.gpuStorm.update(dt);

    // 2. Update timed mesh VFX
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.duration);
      fx.update(t, dt);
      if (fx.age >= fx.duration) {
        this.disposeEffect(fx);
        this.effects.splice(i, 1);
      }
    }

    // Enforce hard active VFX ceiling so dense spell chains never tank GPU fill-rate
    while (this.effects.length > this.maxActiveEffects) {
      const evictIdx = selectVfxEvictionIndex(this.effects);
      if (evictIdx < 0) break;
      const [evicted] = this.effects.splice(evictIdx, 1);
      this.disposeEffect(evicted);
    }

    // 3. Update Dual-Layer Black-Core 12 Hz Ink-Lightning Bolts
    for (let i = this.lightningPool.length - 1; i >= 0; i--) {
      const l = this.lightningPool[i];
      l.age += dt;
      l.stepAccum += dt;
      if (l.stepAccum >= 1 / 12) {
        l.stepAccum = 0;
        this.rebuildLightningVertices(l);
      }
      const fade = Math.max(0, 1 - Math.pow(l.age / l.duration, 1.5));
      l.coreMat.opacity = fade * 0.95;
      l.inkMat.opacity = fade * 0.94;
      if (l.age >= l.duration) {
        this.scene.remove(l.inkMesh);
        this.scene.remove(l.coreMesh);
        l.inkMesh.geometry.dispose();
        l.inkMat.dispose();
        l.coreMesh.geometry.dispose();
        l.coreMat.dispose();
        this.lightningPool.splice(i, 1);
      }
    }

    // 4. Update tumbling Yutapon basalt debris cubes
    let debrisDirty = false;
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      debrisDirty = true;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.active = false;
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      d.vel.y -= 28 * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y < 0.25) {
        d.pos.y = 0.25;
        d.vel.y = Math.abs(d.vel.y) * 0.42;
        d.vel.x *= 0.72;
        d.vel.z *= 0.72;
      }
      d.rot.x += d.rotVel.x * dt;
      d.rot.y += d.rotVel.y * dt;
      d.rot.z += d.rotVel.z * dt;
      const shrink = 1 - Math.pow(d.age / d.maxAge, 2.2);
      this.dummy.position.copy(d.pos);
      this.dummy.rotation.copy(d.rot);
      this.dummy.scale.setScalar(Math.max(0.01, d.scale * shrink));
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (debrisDirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }

    // 5. Decay spell illumination flash light
    if (this.flashLightIntensity > 0.05) {
      this.flashLightIntensity *= Math.pow(0.02, dt);
      this.flashLight.intensity = this.flashLightIntensity;
    } else if (this.flashLight.intensity > 0) {
      this.flashLightIntensity = 0;
      this.flashLight.intensity = 0;
    }
  }

  /**
   * Immediately clears all transient spell meshes, ink lightning, debris cubes,
   * GPU spark needles, and flash lighting (called on game restart / class switch / return to title).
   */
  private disposeEffect(fx: TimedVfx): void {
    if (fx.mesh.parent) this.scene.remove(fx.mesh);
    if (fx.disposeOnEnd) {
      fx.mesh.traverse((obj) => {
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
        else if (m) m.dispose();
      });
    }
  }

  public clearActiveVfx(): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      this.disposeEffect(this.effects[i]);
    }
    this.effects.length = 0;

    for (let i = this.lightningPool.length - 1; i >= 0; i--) {
      const l = this.lightningPool[i];
      this.scene.remove(l.inkMesh);
      this.scene.remove(l.coreMesh);
      l.inkMesh.geometry.dispose();
      l.inkMat.dispose();
      l.coreMesh.geometry.dispose();
      l.coreMat.dispose();
    }
    this.lightningPool.length = 0;

    for (let i = 0; i < DEBRIS_COUNT; i++) {
      this.debris[i].active = false;
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    this.gpuStorm.reset();
    this.flashLightIntensity = 0;
    this.flashLight.intensity = 0;
  }

  public dispose(): void {
    this.clearActiveVfx();
    this.gpuStorm.dispose();
    this.sphereGeo.dispose();
    this.lowSphereGeo.dispose();
    this.cylinderGeo.dispose();
    this.furnacePlumeGeo.dispose();
    this.flameCrownGeo.dispose();
    this.taperedBeamGeo.dispose();
    this.sorcererAuraGeo.dispose();
    this.ringGeo.dispose();
    this.planeGeo.dispose();
    this.coneGeo.dispose();
    this.torusVortexGeo.dispose();
    this.craterSlabGeo.dispose();
    this.arcRibbonGeo.dispose();
    this.calligraphyArcGeo.dispose();
    this.helixRibbonGeoA.dispose();
    this.helixRibbonGeoB.dispose();
    this.voidShardGeo.dispose();
    this.machConeGeo.dispose();
    this.fangSpireGeo.dispose();
    this.guillotineBladeGeo.dispose();
    this.hexGlassGeo.dispose();
    this.equatorialDiscGeo.dispose();
    this.sacredAstrolabeGeo.dispose();
    this.obsidianMonolithGeo.dispose();
    this.thinRingGeo.dispose();
    this.razorRingGeo.dispose();
    this.ofudaGeo.dispose();
    this.lotusPetalGeo.dispose();
    this.hokusaiWaveGeo.dispose();
    this.hexPortalGeo.dispose();
    this.sunBladeTipGeo.dispose();
    this.boxGeo.dispose();
    this.stamenGeo.dispose();
    this.bellDomeGeo.dispose();
    this.katanaBladeGeo.dispose();
    this.sorcererAuraMat.dispose();
    this.debrisMesh.geometry.dispose();
    (this.debrisMesh.material as THREE.Material).dispose();
    this.pathRibbon.geometry.dispose();
    this.pathRibbonMat.dispose();
    this.aimSeal.geometry.dispose();
    this.aimSealMat.dispose();
    this.aimInnerMat.dispose();
    this.castHandSealMat.dispose();
    (this.lmbPyroBlade.material as THREE.Material).dispose();
    this.lmbVoidRing.geometry.dispose();
    (this.lmbVoidRing.material as THREE.Material).dispose();
    (this.bowHelixA.material as THREE.Material).dispose();
    (this.bowHelixB.material as THREE.Material).dispose();
    (this.bowNockRing.material as THREE.Material).dispose();
    (this.purpleEventCore.material as THREE.Material).dispose();
    (this.purpleSacredRing1.material as THREE.Material).dispose();
    (this.purpleSacredRing2.material as THREE.Material).dispose();
    (this.purpleSacredRing3.material as THREE.Material).dispose();
    for (const o of this.pyroNovaOrbs) {
      (o.material as THREE.Material).dispose();
    }
    (this.redChargeCore.material as THREE.Material).dispose();
    this.redChargeRing1.geometry.dispose();
    (this.redChargeRing1.material as THREE.Material).dispose();
    this.redChargeRing2.geometry.dispose();
    (this.redChargeRing2.material as THREE.Material).dispose();
  }
}
