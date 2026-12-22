import * as THREE from 'three';
import type { SorcererClass } from './types';
import { MAX_PERSISTENT_CRATERS } from './rules';
import {
  createBlackFlashLightningMaterial,
  createPersistentCraterMaterial,
} from './vfxShaders';

interface PersistentCrater {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  age: number;
  active: boolean;
}

interface DebrisChunk {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  life: number;
  bounces: number;
}

interface TransientFx {
  obj: THREE.Object3D;
  age: number;
  life: number;
  update: (t: number, dt: number) => void;
}

const MAX_DEBRIS_CHUNKS = 72;
const _outDir = new THREE.Vector3();
const _craterCore = new THREE.Color();
const _craterFissure = new THREE.Color();
const _craterScorch = new THREE.Color();

/**
 * Dedicated 3D Sakuga Spectacle VFX Controller:
 * - Pre-pooled ring-buffered persistent glowing ground craters & fissures (zero runtime shader compile!)
 * - Physics-bouncing shattered pillar/lantern rubble chunks
 * - Black Flash (黒閃) pitch-black & scarlet spatial lightning bursts
 * - Resonance Clash dual-polarity linking arcs & chain lightning
 * - Sorcerer dash afterimage silhouettes & speed ribbons
 * - Enemy soul-ash vaporization bursts & Cataclysm sky lightning strikes
 */
export class SpectacleVfxController {
  private readonly scene: THREE.Scene;
  private readonly craterPool: PersistentCrater[] = [];
  private craterCursor = 0;
  private readonly debris: DebrisChunk[] = [];
  private readonly effects: TransientFx[] = [];

  private readonly craterGeo: THREE.PlaneGeometry;
  private readonly chunkGeoA: THREE.DodecahedronGeometry;
  private readonly chunkGeoB: THREE.OctahedronGeometry;
  private readonly chunkStoneMat: THREE.MeshStandardMaterial;
  private readonly chunkBronzeMat: THREE.MeshStandardMaterial;
  private readonly chunkEmberMat: THREE.MeshBasicMaterial;
  private readonly afterimageCoatGeo: THREE.LatheGeometry;
  private readonly afterimageHeadGeo: THREE.DodecahedronGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly boltGeo: THREE.CylinderGeometry;
  private readonly bfOctaGeo: THREE.OctahedronGeometry;
  private readonly bfSpireGeo: THREE.CylinderGeometry;

  private simTime = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.craterGeo = new THREE.PlaneGeometry(2, 2);
    this.craterGeo.rotateX(-Math.PI / 2);

    this.chunkGeoA = new THREE.DodecahedronGeometry(0.32, 0);
    this.chunkGeoB = new THREE.OctahedronGeometry(0.24, 0);
    this.chunkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x2a2434,
      roughness: 0.78,
      metalness: 0.18,
    });
    this.chunkBronzeMat = new THREE.MeshStandardMaterial({
      color: 0xc2933f,
      roughness: 0.3,
      metalness: 0.88,
    });
    this.chunkEmberMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 0.55, 0.18),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const coatPts = [
      new THREE.Vector2(0.56, 0.06),
      new THREE.Vector2(0.46, 0.52),
      new THREE.Vector2(0.32, 1.02),
      new THREE.Vector2(0.38, 1.48),
      new THREE.Vector2(0.24, 1.62),
    ];
    this.afterimageCoatGeo = new THREE.LatheGeometry(coatPts, 10);
    this.afterimageHeadGeo = new THREE.DodecahedronGeometry(0.23, 0);
    this.ringGeo = new THREE.RingGeometry(0.75, 1.0, 40);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.boltGeo = new THREE.CylinderGeometry(0.11, 0.05, 1.0, 5, 1, true);
    this.bfOctaGeo = new THREE.OctahedronGeometry(1.0, 1);
    this.bfSpireGeo = new THREE.CylinderGeometry(0.18, 0.85, 14, 8, 1, true);

    // Pre-allocate ring-buffer crater pool so spell impacts NEVER compile shaders or allocate materials!
    for (let i = 0; i < MAX_PERSISTENT_CRATERS; i++) {
      const mat = createPersistentCraterMaterial(
        new THREE.Color(2.8, 1.55, 0.42),
        new THREE.Color(2.3, 0.32, 0.08),
        new THREE.Color(0.05, 0.03, 0.06),
      );
      const mesh = new THREE.Mesh(this.craterGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      this.craterPool.push({ mesh, mat, age: 0, active: false });
    }
  }

  /**
   * Carves a persistent glowing crater & branching fissure network into the courtyard floor.
   */
  public spawnPersistentCrater(
    x: number,
    z: number,
    radius: number,
    cls: SorcererClass,
    inverted: boolean,
    blackFlash = false,
  ): void {
    if (blackFlash) {
      _craterCore.setRGB(2.9, 0.12, 0.28);
      _craterFissure.setRGB(1.85, 0.04, 0.18);
    } else if (inverted) {
      if (cls === 'void') {
        _craterCore.setRGB(2.6, 2.35, 1.55);
        _craterFissure.setRGB(0.55, 1.65, 2.35);
      } else {
        _craterCore.setRGB(2.7, 2.45, 2.55);
        _craterFissure.setRGB(2.2, 0.14, 0.34);
      }
    } else if (cls === 'void') {
      _craterCore.setRGB(0.75, 1.95, 2.8);
      _craterFissure.setRGB(0.65, 0.28, 2.2);
    } else {
      _craterCore.setRGB(2.8, 1.55, 0.42);
      _craterFissure.setRGB(2.3, 0.32, 0.08);
    }

    if (inverted && cls === 'void') {
      _craterScorch.setRGB(0.08, 0.09, 0.16);
    } else {
      _craterScorch.setRGB(0.05, 0.03, 0.06);
    }

    const slot = this.craterPool[this.craterCursor];
    this.craterCursor = (this.craterCursor + 1) % this.craterPool.length;
    slot.mat.uniforms.uCoreColor.value.copy(_craterCore);
    slot.mat.uniforms.uFissureColor.value.copy(_craterFissure);
    slot.mat.uniforms.uScorchColor.value.copy(_craterScorch);
    slot.mat.uniforms.uHeat.value = 1.0;
    slot.mat.uniforms.uTime.value = this.simTime;

    const r = Math.max(2.6, Math.min(13.5, radius));
    slot.mesh.scale.set(r, 1, r);
    slot.mesh.position.set(x, 0.035 + (this.craterCursor % 5) * 0.002, z);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    slot.mesh.visible = true;
    slot.age = 0;
    slot.active = true;
  }

  /**
   * Shatters a courtyard stone lantern or basalt shrine pillar into bouncing 3D debris chunks!
   */
  public spawnDebrisShatter(
    x: number,
    z: number,
    kind: 'lantern' | 'pillar',
    blastOrigin?: THREE.Vector3,
  ): void {
    const count = kind === 'pillar' ? 18 : 12;
    const baseHeight = kind === 'pillar' ? 2.4 : 1.8;

    for (let i = 0; i < count; i++) {
      const mat =
        i % 5 === 0
          ? this.chunkBronzeMat
          : i % 4 === 0
            ? this.chunkEmberMat
            : this.chunkStoneMat;
      const mesh = new THREE.Mesh(i % 2 === 0 ? this.chunkGeoA : this.chunkGeoB, mat);
      const sc = (kind === 'pillar' ? 0.72 : 0.55) + Math.random() * 0.95;
      mesh.scale.set(sc, sc * (0.7 + Math.random() * 0.8), sc * (0.7 + Math.random() * 0.7));
      mesh.position.set(
        x + (Math.random() - 0.5) * 1.1,
        0.5 + Math.random() * baseHeight,
        z + (Math.random() - 0.5) * 1.1,
      );
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.scene.add(mesh);

      _outDir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
      if (blastOrigin) {
        _outDir.set(x - blastOrigin.x, 0, z - blastOrigin.z);
        if (_outDir.lengthSq() < 0.01) _outDir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
        _outDir.normalize();
        _outDir.x += (Math.random() - 0.5) * 0.85;
        _outDir.z += (Math.random() - 0.5) * 0.85;
      }
      _outDir.normalize();
      const speed = 5.5 + Math.random() * 10.5;
      const vel = new THREE.Vector3(
        _outDir.x * speed,
        5.5 + Math.random() * 8.5,
        _outDir.z * speed,
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
      );
      this.debris.push({
        mesh,
        vel,
        rotVel,
        age: 0,
        life: 2.2 + Math.random() * 1.4,
        bounces: 0,
      });
    }
    while (this.debris.length > MAX_DEBRIS_CHUNKS) {
      const oldest = this.debris.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }

    // Dust & ember shock ring at shattered base
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffa042,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.set(x, 0.14, z);
    this.scene.add(ring);
    this.effects.push({
      obj: ring,
      age: 0,
      life: 0.52,
      update: (t) => {
        const s = 1.0 + t * (kind === 'pillar' ? 5.2 : 3.6);
        ring.scale.set(s, 1, s);
        ringMat.opacity = (1 - t) * 0.75;
      },
    });
  }

  /**
   * Iconic Black Flash (黒閃) 3D Spatial Distortion Spire & Jagged Crimson-Black Lightning!
   */
  public spawnBlackFlashBurst(pos: THREE.Vector3, streak = 1): void {
    const group = new THREE.Group();
    group.position.set(pos.x, Math.max(1.2, pos.y), pos.z);
    const scaleBoost = 1 + (Math.min(4, streak) - 1) * 0.18;

    const bfMat = createBlackFlashLightningMaterial();
    const scarletMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.9, 0.08, 0.24),
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const inkCoreMat = new THREE.MeshBasicMaterial({
      color: 0x030106,
      transparent: true,
      opacity: 0.96,
    });

    // 1. Pitch-black spatial implosion core + blazing scarlet corona shell (shared geometry)
    const core = new THREE.Mesh(this.bfOctaGeo, inkCoreMat);
    const shell = new THREE.Mesh(this.bfOctaGeo, bfMat);
    group.add(core, shell);

    // 2. 14 Jagged Crimson-Black Spatial Lightning Forks tearing outward in 3D
    const bolts: THREE.Mesh[] = [];
    for (let i = 0; i < 14; i++) {
      const boltGroup = new THREE.Group();
      const yaw = (i / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const pitch = (Math.random() - 0.35) * 1.35;
      const len = (3.4 + Math.random() * 4.2) * scaleBoost;
      const seg = new THREE.Mesh(this.boltGeo, i % 3 === 0 ? inkCoreMat : bfMat);
      seg.scale.set(1.4 + Math.random() * 0.8, len, 1.4);
      seg.position.y = len * 0.5;
      seg.rotation.z = (Math.random() - 0.5) * 0.35;
      boltGroup.rotation.set(pitch, yaw, (Math.random() - 0.5) * 0.6);
      boltGroup.add(seg);
      group.add(boltGroup);
      bolts.push(seg);
    }

    // 3. Twin Orthogonal Scarlet & Ink Shock Rings
    const ringH = new THREE.Mesh(this.ringGeo, scarletMat);
    ringH.position.y = -pos.y + 0.16;
    const ringDiag = new THREE.Mesh(this.ringGeo, bfMat);
    ringDiag.rotation.set(Math.PI * 0.32, Math.random() * Math.PI, Math.PI * 0.24);
    group.add(ringH, ringDiag);

    // 4. Skyward Black-Crimson Spatial Rift Pillar (shared geometry)
    const spire = new THREE.Mesh(this.bfSpireGeo, bfMat);
    spire.position.y = 6.2 * scaleBoost;
    group.add(spire);

    this.scene.add(group);
    this.effects.push({
      obj: group,
      age: 0,
      life: 0.78,
      update: (t, dt) => {
        bfMat.uniforms.uTime.value = this.simTime;
        const burst = Math.sin(Math.min(1, t * 2.6) * Math.PI * 0.5);
        const fade = Math.max(0, 1 - Math.pow(t, 1.55));
        bfMat.uniforms.uOpacity.value = fade;
        scarletMat.opacity = fade * 0.95;
        inkCoreMat.opacity = fade * 0.95;

        const cScale = (0.6 + burst * 1.45 * (1 - t * 0.45)) * scaleBoost;
        core.scale.setScalar(cScale * 0.95);
        shell.scale.setScalar(cScale * 1.38);
        core.rotation.y += dt * 9.0;
        shell.rotation.x -= dt * 7.5;

        const rScale = (1.6 + t * 9.8) * scaleBoost;
        ringH.scale.set(rScale, 1, rScale);
        ringDiag.scale.set(rScale * 0.72, 1, rScale * 0.72);
        spire.scale.set((1.2 - t * 0.75) * scaleBoost, (0.4 + burst * 1.25) * scaleBoost, (1.2 - t * 0.75) * scaleBoost);
        for (let i = 0; i < bolts.length; i++) {
          bolts[i].scale.x = (1.5 - t * 1.1) * scaleBoost;
        }
      },
    });
  }

  /**
   * Dual-Polarity Resonance Clash: crackling energy bridge linking two overlapping spells + burst crown!
   */
  public spawnResonanceClash(
    posA: THREE.Vector3,
    posB: THREE.Vector3,
    cls: SorcererClass,
    inverted: boolean,
  ): void {
    const group = new THREE.Group();
    const mid = posA.clone().add(posB).multiplyScalar(0.5);
    mid.y = 1.1;

    const primaryHex = inverted
      ? cls === 'void'
        ? 0xf6e6a8
        : 0xf4e8ec
      : cls === 'void'
        ? 0x42d4ff
        : 0xff922b;
    const secondaryHex = inverted
      ? cls === 'void'
        ? 0x38b8ff
        : 0xff2848
      : cls === 'void'
        ? 0xb85cff
        : 0xff2a38;

    const arcMatA = new THREE.MeshBasicMaterial({
      color: primaryHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const arcMatB = new THREE.MeshBasicMaterial({
      color: secondaryHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Twin intertwined helical resonance ribbons bridging posA -> posB
    const dist = Math.max(1.5, posA.distanceTo(posB));
    const dir = posB.clone().sub(posA).normalize();
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    for (let strand = 0; strand < 2; strand++) {
      const pts: THREE.Vector3[] = [];
      const phase = strand * Math.PI;
      for (let i = 0; i <= 14; i++) {
        const u = i / 14;
        const p = posA.clone().lerp(posB, u);
        const arcLift = Math.sin(u * Math.PI) * Math.min(4.8, 1.8 + dist * 0.22);
        const helix = Math.sin(u * Math.PI * 5 + phase) * 0.55 * Math.sin(u * Math.PI);
        p.y = 0.8 + arcLift + Math.cos(u * Math.PI * 5 + phase) * 0.45 * Math.sin(u * Math.PI);
        p.addScaledVector(perp, helix);
        pts.push(p);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.14, 6, false),
        strand === 0 ? arcMatA : arcMatB,
      );
      group.add(tube);
    }

    // Center Resonance Clash Crown & Dual Shockwaves
    const ring1 = new THREE.Mesh(this.ringGeo, arcMatA);
    ring1.position.set(mid.x, 0.18, mid.z);
    const ring2 = new THREE.Mesh(this.ringGeo, arcMatB);
    ring2.position.set(mid.x, 0.24, mid.z);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), arcMatA);
    star.position.copy(mid);
    group.add(ring1, ring2, star);

    this.scene.add(group);
    this.effects.push({
      obj: group,
      age: 0,
      life: 0.88,
      update: (t, dt) => {
        const fade = Math.max(0, 1 - Math.pow(t, 1.4));
        arcMatA.opacity = fade * 0.95;
        arcMatB.opacity = fade * 0.92;
        const r1 = 1.4 + t * 9.5;
        const r2 = 1.0 + t * 12.2;
        ring1.scale.set(r1, 1, r1);
        ring2.scale.set(r2, 1, r2);
        star.scale.setScalar(1.35 * (1 - t * 0.65));
        star.rotation.y += dt * 8.0;
        star.rotation.x += dt * 5.0;
      },
    });
  }

  /**
   * Translucent Sakuga Dash Afterimage Silhouette + Speed Smear!
   */
  public spawnDashAfterimage(
    pos: THREE.Vector3,
    rotY: number,
    cls: SorcererClass,
    inverted: boolean,
    inZone = false,
  ): void {
    const ghost = new THREE.Group();
    ghost.position.copy(pos);
    ghost.rotation.y = rotY;

    const colorHex = inZone
      ? 0xff1638
      : inverted
        ? cls === 'void'
          ? 0xf6e6a8
          : 0xf4e4ea
        : cls === 'void'
          ? 0x42c8ff
          : 0xff6224;

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.64,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coat = new THREE.Mesh(this.afterimageCoatGeo, mat);
    const head = new THREE.Mesh(this.afterimageHeadGeo, mat);
    head.position.set(0, 1.84, 0);
    ghost.add(coat, head);

    this.scene.add(ghost);
    this.effects.push({
      obj: ghost,
      age: 0,
      life: 0.34,
      update: (t) => {
        mat.opacity = (1 - t) * 0.62;
        ghost.scale.set(1 + t * 0.14, 1 + t * 0.08, 1 + t * 0.24);
      },
    });
  }

  /**
   * Enemy Soul-Ash Vaporization Disintegration Burst!
   */
  public spawnEnemyVaporize(
    pos: THREE.Vector3,
    cls: SorcererClass,
    inverted: boolean,
    scale = 1.0,
  ): void {
    const group = new THREE.Group();
    group.position.set(pos.x, 0.2, pos.z);

    const colHex = inverted
      ? cls === 'void'
        ? 0xf6e8b2
        : 0xff3658
      : cls === 'void'
        ? 0x8652ff
        : 0xff6a24;

    const mat = new THREE.MeshBasicMaterial({
      color: colHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 * scale, 0.72 * scale, 5.2 * scale, 8, 1, true),
      mat,
    );
    beam.position.y = 2.6 * scale;
    const ring = new THREE.Mesh(this.ringGeo, mat);
    ring.position.y = 0.08;
    group.add(beam, ring);

    // Rising soul-ash shards
    const shards: { mesh: THREE.Mesh; vx: number; vy: number; vz: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const sh = new THREE.Mesh(this.chunkGeoB, mat);
      sh.scale.setScalar((0.35 + Math.random() * 0.4) * scale);
      sh.position.set(Math.cos(a) * 0.4, 0.6 + Math.random() * 1.1, Math.sin(a) * 0.4);
      group.add(sh);
      shards.push({
        mesh: sh,
        vx: Math.cos(a) * (1.8 + Math.random() * 2.4),
        vy: 3.4 + Math.random() * 3.8,
        vz: Math.sin(a) * (1.8 + Math.random() * 2.4),
      });
    }

    this.scene.add(group);
    this.effects.push({
      obj: group,
      age: 0,
      life: 0.64,
      update: (t, dt) => {
        mat.opacity = (1 - t) * 0.88;
        beam.scale.set(1 - t * 0.65, 0.6 + t * 1.3, 1 - t * 0.65);
        const rs = (0.8 + t * 3.6) * scale;
        ring.scale.set(rs, 1, rs);
        for (const s of shards) {
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y += s.vy * dt;
          s.mesh.position.z += s.vz * dt;
          s.mesh.rotation.x += dt * 7;
          s.mesh.rotation.y += dt * 9;
        }
      },
    });
  }

  /**
   * Towering 38m Cataclysm Sky-to-Courtyard Forked Lightning Strike!
   */
  public spawnSkyLightning(x: number, z: number, cls: SorcererClass): void {
    const group = new THREE.Group();
    const colorHex = cls === 'void' ? 0x62d8ff : 0xff3b48;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const pts: THREE.Vector3[] = [];
    const segs = 10;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const jitter = i === 0 || i === segs ? 0 : 1.9 * Math.sin(u * Math.PI);
      pts.push(
        new THREE.Vector3(
          x + (Math.random() - 0.5) * jitter * 2.2,
          u * 38.0,
          z + (Math.random() - 0.5) * jitter * 2.2,
        ),
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const mainBolt = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.22, 5, false), mat);
    const impactRing = new THREE.Mesh(this.ringGeo, mat);
    impactRing.position.set(x, 0.14, z);
    group.add(mainBolt, impactRing);

    this.scene.add(group);
    this.effects.push({
      obj: group,
      age: 0,
      life: 0.42,
      update: (t) => {
        const flicker = t < 0.25 ? 1.0 : Math.max(0, 1 - (t - 0.25) / 0.75);
        mat.opacity = flicker * 0.95;
        const rs = 1.2 + t * 5.8;
        impactRing.scale.set(rs, 1, rs);
      },
    });
  }

  public update(dt: number): void {
    this.simTime += dt;

    // 1. Update persistent glowing craters (smooth cooling from 1.0 -> permanent 0.28 smolder)
    for (let i = 0; i < this.craterPool.length; i++) {
      const c = this.craterPool[i];
      if (!c.active) continue;
      c.age += dt;
      c.mat.uniforms.uTime.value = this.simTime;
      c.mat.uniforms.uHeat.value = Math.max(0.28, 1.0 - c.age * 0.085);
    }

    // 2. Simulate bouncing 3D debris chunks with gravity & floor friction
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      if (d.age >= d.life) {
        this.scene.remove(d.mesh);
        this.debris.splice(i, 1);
        continue;
      }
      d.vel.y -= 24.5 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.rotVel.x * dt;
      d.mesh.rotation.y += d.rotVel.y * dt;
      d.mesh.rotation.z += d.rotVel.z * dt;

      if (d.mesh.position.y < 0.18) {
        d.mesh.position.y = 0.18;
        if (Math.abs(d.vel.y) > 1.8 && d.bounces < 3) {
          d.vel.y = -d.vel.y * 0.42;
          d.vel.x *= 0.68;
          d.vel.z *= 0.68;
          d.rotVel.multiplyScalar(0.72);
          d.bounces++;
        } else {
          d.vel.y = 0;
          d.vel.x *= Math.max(0, 1 - dt * 5.5);
          d.vel.z *= Math.max(0, 1 - dt * 5.5);
          d.rotVel.multiplyScalar(Math.max(0, 1 - dt * 5.5));
        }
      }

      if (d.age > d.life - 0.55) {
        const shrink = Math.max(0.01, (d.life - d.age) / 0.55);
        d.mesh.scale.multiplyScalar(0.95 + shrink * 0.05);
      }
    }

    // 3. Update transient spectacle effects
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.life);
      fx.update(t, dt);
      if (fx.age >= fx.life) {
        this.scene.remove(fx.obj);
        fx.obj.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            if (
              child.geometry !== this.ringGeo &&
              child.geometry !== this.boltGeo &&
              child.geometry !== this.chunkGeoA &&
              child.geometry !== this.chunkGeoB &&
              child.geometry !== this.afterimageCoatGeo &&
              child.geometry !== this.afterimageHeadGeo &&
              child.geometry !== this.bfOctaGeo &&
              child.geometry !== this.bfSpireGeo
            ) {
              child.geometry.dispose();
            }
            if (
              child.material instanceof THREE.Material &&
              child.material !== this.chunkStoneMat &&
              child.material !== this.chunkBronzeMat &&
              child.material !== this.chunkEmberMat
            ) {
              child.material.dispose();
            }
          }
        });
        this.effects.splice(i, 1);
      }
    }
  }

  public clearAll(): void {
    for (const c of this.craterPool) {
      c.active = false;
      c.age = 0;
      c.mesh.visible = false;
    }
    this.craterCursor = 0;

    for (const d of this.debris) {
      this.scene.remove(d.mesh);
    }
    this.debris.length = 0;

    for (const fx of this.effects) {
      this.scene.remove(fx.obj);
      fx.obj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          if (
            child.geometry !== this.ringGeo &&
            child.geometry !== this.boltGeo &&
            child.geometry !== this.chunkGeoA &&
            child.geometry !== this.chunkGeoB &&
            child.geometry !== this.afterimageCoatGeo &&
            child.geometry !== this.afterimageHeadGeo &&
            child.geometry !== this.bfOctaGeo &&
            child.geometry !== this.bfSpireGeo
          ) {
            child.geometry.dispose();
          }
          if (
            child.material instanceof THREE.Material &&
            child.material !== this.chunkStoneMat &&
            child.material !== this.chunkBronzeMat &&
            child.material !== this.chunkEmberMat
          ) {
            child.material.dispose();
          }
        }
      });
    }
    this.effects.length = 0;
  }

  public dispose(): void {
    this.clearAll();
    for (const c of this.craterPool) {
      this.scene.remove(c.mesh);
      c.mat.dispose();
    }
    this.craterPool.length = 0;
    this.craterGeo.dispose();
    this.chunkGeoA.dispose();
    this.chunkGeoB.dispose();
    this.chunkStoneMat.dispose();
    this.chunkBronzeMat.dispose();
    this.chunkEmberMat.dispose();
    this.afterimageCoatGeo.dispose();
    this.afterimageHeadGeo.dispose();
    this.ringGeo.dispose();
    this.boltGeo.dispose();
    this.bfOctaGeo.dispose();
    this.bfSpireGeo.dispose();
  }
}
