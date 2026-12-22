import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type {
  CalloutEvent,
  ChargeTier,
  CinemaMode,
  CutInEvent,
  EnemyArchetype,
  GameMode,
  GamePhase,
  GraphicsMode,
  HudSnapshot,
  RunSummary,
  SorcererClass,
  SpellCooldownState,
  SpellId,
} from './types';
import {
  ARENA_RADIUS,
  BLACK_FLASH_ZONE_DURATION,
  CLASS_PROFILES,
  DASH_COOLDOWN,
  DOMAIN_DURATION,
  ENEMY_STATS,
  MAX_RESONANCE_ZONES,
  PLAYER_MAX_ENERGY,
  PLAYER_MAX_HP,
  SPELL_INPUT_BUFFER_SEC,
  type AimCandidate,
  type ResonanceZoneRecord,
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
  findResonanceMatch,
  getEnemyDomainTimeScale,
  getSpellSpec,
  isBlackFlashProgress,
  loadBestScore,
  resolveAutoAimTarget,
  saveBestScore,
} from './rules';
import { SorceryAudio } from './audio';
import {
  SatsueiMasterShader,
  createMagicCircleTexture,
  createPackedNoiseTexture,
  createWorldShaderUniforms,
} from './vfxShaders';
import {
  type ArenaWorldAssets,
  type EnemyRig,
  type SorcererRig,
  buildArenaEnvironment,
  createEnemyModel,
  createSorcererModel,
  disposeEnemyRig,
} from './models';
import { VfxManager } from './vfxManager';
import { SpectacleVfxController } from './spectacleVfx';

interface EnemyEntity {
  id: number;
  archetype: EnemyArchetype;
  rig: EnemyRig;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  radius: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  state: 'approach' | 'telegraph' | 'attack' | 'recover' | 'dying';
  stateTimer: number;
  attackCooldown: number;
  hitFlashTimer: number;
  hasAttackToken: boolean;
  chargeDir: THREE.Vector3;
  strafeSign: number;
  bobPhase: number;
}

interface EnemyProjectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  damage: number;
  age: number;
  maxAge: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGameOver: (summary: RunSummary) => void;
}

// Module-scope scratch math helpers (zero GC inside render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _fogNormal = new THREE.Color(0x05040d);
const _fogPyroDomain = new THREE.Color(0x0b0204);
const _fogVoidDomain = new THREE.Color(0x040724);
const _fogSurgePyro = new THREE.Color(0x120204);
const _fogSurgeVoid = new THREE.Color(0x020316);
const _fogSurgeRed = new THREE.Color(0x160208);
const _keyNormal = new THREE.Color(0xffc87a);
const _keyPyroDomain = new THREE.Color(0xd84626);
const _keyVoidDomain = new THREE.Color(0x64b8ff);
const _keySurgePyro = new THREE.Color(0xff6214);
const _keySurgeVoid = new THREE.Color(0x526aff);
const _keySurgeRed = new THREE.Color(0xff1448);
const _hemiSkyNormal = new THREE.Color(0x5678ff);
const _hemiPyroDomain = new THREE.Color(0x280910);
const _hemiVoidDomain = new THREE.Color(0x2840d8);
const _hemiSurgePyro = new THREE.Color(0x460604);
const _hemiSurgeVoid = new THREE.Color(0x101058);
const _hemiSurgeRed = new THREE.Color(0x4a0414);
const _rimPyro = new THREE.Color(0xff3610);
const _rimVoid = new THREE.Color(0x3a82ff);
const _rimSurgeRed = new THREE.Color(0xff124e);
const _tmpColorA = new THREE.Color();
const _hitEmissive = new THREE.Color(0xffffff);
const _blackColor = new THREE.Color(0x000000);

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function pointToSegmentDistSq2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 0.0001) return wx * wx + wz * wz;
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return dx * dx + dz * dz;
}

export class ArenaEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private useHdrPipeline: boolean;
  private graphicsMode: GraphicsMode = 'fast';

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private satsueiPass: ShaderPass | null = null;
  private hdrTarget: THREE.WebGLRenderTarget | null = null;

  private readonly fog: THREE.FogExp2;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;

  private readonly worldUniforms = createWorldShaderUniforms();
  private readonly noiseTex: THREE.DataTexture;
  private readonly magicCircleTex: THREE.CanvasTexture;
  private readonly world: ArenaWorldAssets;
  private readonly sorcerer: SorcererRig;
  private readonly vfx: VfxManager;
  private readonly spectacle: SpectacleVfxController;
  private readonly audio = new SorceryAudio();

  private readonly raycaster = new THREE.Raycaster();
  private readonly aimMarker: THREE.Mesh;
  private readonly resizeObserver: ResizeObserver;
  private containerRect: DOMRect;

  // Game State
  private phase: GamePhase = 'title';
  private mode: GameMode = 'arena';
  private sorcererClass: SorcererClass = 'pyro';
  private cinemaMode: CinemaMode = 'steady';
  private hp = PLAYER_MAX_HP;
  private energy = 60;
  private score = 0;
  private bestScore = loadBestScore();
  private wave = 1;
  private kills = 0;
  private combo = 0;
  private comboTimer = 0;
  private elapsedRunTime = 0;
  private defeatDelayTimer = 0;

  // Black Flash, Resonance Clashes & Escalating Cataclysm State
  private blackFlashStreak = 0;
  private zoneRemaining = 0;
  private blackFlashImpactTimer = 0;
  private resonanceZones: ResonanceZoneRecord[] = [];
  private nextResonanceId = 1;
  private cataclysmLevel = 0;
  private skyLightningFlash = 0;
  private skyStormTimer = 3.2;

  // Player Kinematics
  private playerPos = new THREE.Vector3(0, 0, 4);
  private playerVel = new THREE.Vector3();
  private playerYaw = Math.PI;
  private walkDistance = 0;
  private dashTimer = 0;
  private dashGhostTimer = 0;
  private dashDir = new THREE.Vector3(0, 0, -1);
  private invulnTimer = 0;
  private castAnimTimer = 0;
  private aimWorld = new THREE.Vector3(0, 0, -6);

  // Hold-to-Charge State
  private chargingSpell: SpellId | null = null;
  private chargeElapsed = 0;
  private chargeTier: ChargeTier = 1;
  private ultimateBusyTimer = 0;

  // Cooldowns
  private cooldowns: SpellCooldownState = {
    slash: 0,
    nova: 0,
    fuga: 0,
    domain: 0,
    dash: 0,
  };

  // Dual Domain Expansion State
  private domainActive = false;
  private domainType: SorcererClass = 'pyro';
  private domainRemaining = 0;
  private domainRadius = 0;
  private domainBlend = 0;
  private domainSlashTimer = 0;
  private domainRainTimer = 0;
  private shrineAshTimer = 0;
  private shrineHeight = -28;
  private voidMonumentHeight = -34;

  // Dynamic Camera Director, Hitstop, Slow-Mo & Satsuei Post-Processing State
  private cinemaShot: 'follow' | 'domainCloseUp' | 'ultimatePanorama' | 'blackFlashPunch' | 'clashFocus' = 'follow';
  private cinemaShotTimer = 0;
  private cinemaShotDuration = 0.7;
  private cinemaFocusPos = new THREE.Vector3(0, 2, -6);
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private timeScalePreset = 1.0;
  private trauma = 0;
  private targetFov = 50;
  private camZoomOffset = 0;
  private camImpactKick = 0;
  private camDutchRoll = 0;
  private chromaticKick = 0;
  private impactFrameTimer = 0;
  private impactInvert = false;
  private inkFlashPhase = 0;
  private impactFlashSeq = 0;
  private shockwaveProgress = 0;
  private shockwaveStrength = 0;
  private godRayStrength = 0;
  private darkenWorld = 0;
  private heatHaze = 0;
  private lensStrength = 0;
  private speedLines = 0;
  private lensWorldPos = new THREE.Vector3(0, 2, -6);
  private blastWorldPos = new THREE.Vector3(0, 2, -6);

  // Exorbitant World Atmosphere Surge (Eclipse / Ultraviolet Cosmos / Blood Supernova Lighting & Camera Pitch)
  private atmoSurgeStyle: 'pyro' | 'void' | 'red' = 'pyro';
  private atmoSurgeTimer = 0;
  private atmoSurgeDuration = 1;
  private atmoSurgePeak = 0;
  private atmoBlend = 0;
  private atmoCamDrama = 0;

  private calloutSeq = 0;
  private currentCallout: CalloutEvent | null = null;
  private calloutTimer = 0;
  private cutInSeq = 0;
  private currentCutIn: CutInEvent | null = null;
  private cutInTimer = 0;
  private titleOrbitAngle = 0.55;

  // Waves & Entities
  private enemies: EnemyEntity[] = [];
  private projectiles: EnemyProjectile[] = [];
  private nextEnemyId = 1;
  private pendingSpawns: EnemyArchetype[] = [];
  private spawnTimer = 1.4;
  private currentWaveHpScale = 1;
  private currentWaveSpeedScale = 1;
  private currentWaveInterval = 1.4;
  private waveClearDelay = 0;

  // Input State
  private keysHeld = new Set<string>();
  private bufferedDashTimer = 0;
  private bufferedSpell: SpellId | null = null;
  private bufferedSpellTimer = 0;
  private pointerClientX = 0;
  private pointerClientY = 0;
  private pointerDirty = false;
  private lastPointerMoveTime = -10;
  private readonly aimCandidatesScratch: AimCandidate[] = [];

  // Loop & Adaptive Smoothness State
  private disposed = false;
  private pausedByVisibility = false;
  private frameId = 0;
  private lastNow = performance.now();
  private totalTime = 0;
  private simTime = 0;
  private hudEmitAccum = 0;
  private basePixelRatio = 1;
  private currentPixelRatio = 1;
  private frameTimeEma = 16.6;
  private dprAdjustCooldown = 2.0;

  private readonly enemyBoltGeo = new THREE.OctahedronGeometry(0.32, 0);
  private readonly enemyBoltMat = new THREE.MeshBasicMaterial({ color: 0xdf44ff });

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    const forceHdr =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('forcehdr') === '1';
    // Default to ultra-light single-pass Direct ACES rendering for instant 60 FPS playability;
    // GPU users can toggle multi-pass HDR Bloom + Satsuei post-FX anytime via G / HUD toggle.
    this.graphicsMode = forceHdr ? 'high' : 'fast';
    this.useHdrPipeline = this.graphicsMode === 'high' && (!this.isSoftwareGl || forceHdr);
    this.containerRect = container.getBoundingClientRect();

    const width = Math.max(1, this.containerRect.width || window.innerWidth);
    const height = Math.max(1, this.containerRect.height || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = this.useHdrPipeline
      ? THREE.NoToneMapping
      : THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.basePixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.25);
    this.currentPixelRatio = this.basePixelRatio;
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = _fogNormal.clone();
    // Ultra-clean obsidian twilight depth — zero milky fog haze washing out bold jewel colors!
    this.fog = new THREE.FogExp2(0x05040d, 0.0108);
    this.scene.fog = this.fog;

    // Studio environment map on every device — boosted intensity for rich metallic & crystal specular reflections!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 1.75;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 260);
    this.camera.position.set(12, 9.5, 18);
    this.camera.lookAt(0, 2, -2);

    this.hemiLight = new THREE.HemisphereLight(0x5678ff, 0x240b18, 1.08);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffc87a, 2.45);
    this.keyLight.position.set(22, 34, 20);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 92;
    const d = 30;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.018;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xff3814, 1.95);
    this.rimLight.position.set(-18, 16, -28);
    this.scene.add(this.rimLight);

    // Electric royal cobalt twilight counter-rim light to sculpt obsidian armor, gold filigree & crystal silhouettes
    const coolRimLight = new THREE.DirectionalLight(0x4478ff, 1.45);
    coolRimLight.position.set(24, 14, -22);
    this.scene.add(coolRimLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.noiseTex = createPackedNoiseTexture();
    this.magicCircleTex = createMagicCircleTexture(maxAniso);

    this.world = buildArenaEnvironment(this.scene, this.worldUniforms, maxAniso);
    this.sorcerer = createSorcererModel(this.magicCircleTex);
    this.sorcerer.root.position.copy(this.playerPos);
    this.scene.add(this.sorcerer.root);

    this.vfx = new VfxManager(
      this.scene,
      this.camera,
      this.noiseTex,
      this.magicCircleTex,
      this.worldUniforms,
      this.isSoftwareGl,
      this.useHdrPipeline,
    );
    this.spectacle = new SpectacleVfxController(this.scene);
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.cinemaMode = 'steady';
    }

    const aimGeo = new THREE.RingGeometry(0.55, 0.78, 24);
    aimGeo.rotateX(-Math.PI / 2);
    const aimMat = new THREE.MeshBasicMaterial({
      color: 0xff6b2b,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.aimMarker = new THREE.Mesh(aimGeo, aimMat);
    this.aimMarker.position.set(0, 0.06, -4);
    this.aimMarker.visible = false;
    this.scene.add(this.aimMarker);

    // Lazily initialize multi-pass HDR composer only if High FX mode is active at boot
    if (this.useHdrPipeline) {
      this.ensureHdrComposer(width, height);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.emitHudSnapshot();
    this.lastNow = performance.now();
    this.scheduleNextFrame();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onWindowBlur = (): void => {
    this.keysHeld.clear();
    if (this.chargingSpell) this.releaseCharge(this.chargingSpell);
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysHeld.clear();
      if (this.chargingSpell) this.releaseCharge(this.chargingSpell);
      this.pausedByVisibility = true;
      cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
    } else if (this.pausedByVisibility && !this.disposed) {
      this.pausedByVisibility = false;
      this.lastNow = performance.now();
      this.scheduleNextFrame();
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    const isRepeat = e.repeat;

    if (this.phase === 'title') {
      if (!isRepeat && (code === 'Enter' || code === 'Space')) {
        e.preventDefault();
        this.startGame('arena');
      }
      return;
    }

    if (!isRepeat && code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (!isRepeat && code === 'KeyC') {
      this.toggleCinemaMode();
      return;
    }

    if (!isRepeat && code === 'KeyG') {
      this.toggleGraphicsMode();
      return;
    }

    if (!isRepeat && (code === 'Escape' || code === 'KeyP')) {
      if (this.phase === 'playing') {
        this.setPaused(true);
      } else if (this.phase === 'paused') {
        this.setPaused(false);
      }
      return;
    }

    if (!isRepeat && code === 'KeyR' && (this.phase === 'playing' || this.phase === 'paused')) {
      this.startGame(this.mode);
      return;
    }

    if (this.phase !== 'playing') return;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    this.keysHeld.add(code);

    if (!isRepeat) {
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        this.bufferedDashTimer = 0.14;
      } else if (code === 'Digit1' || code === 'KeyJ') {
        this.startCharge('slash');
      } else if (code === 'Digit2' || code === 'KeyK') {
        this.startCharge('nova');
      } else if (code === 'KeyQ' || code === 'Digit3' || code === 'KeyL') {
        this.startCharge('fuga');
      } else if (code === 'KeyE' || code === 'Digit4' || code === 'KeyU') {
        this.castDomainExpansion();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keysHeld.delete(code);
    if (this.phase !== 'playing') return;

    if (code === 'Digit1' || code === 'KeyJ') {
      this.releaseCharge('slash');
    } else if (code === 'Digit2' || code === 'KeyK') {
      this.releaseCharge('nova');
    } else if (code === 'KeyQ' || code === 'Digit3' || code === 'KeyL') {
      this.releaseCharge('fuga');
    }
  };

  private screenToWorld(clientX: number, clientY: number, out: THREE.Vector3): boolean {
    const rect = this.containerRect;
    if (rect.width <= 0 || rect.height <= 0) return false;
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(_groundPlane, out);
    if (!hit) return false;
    const clamped = clampToArena(out.x, out.z, 0.8);
    out.set(clamped.x, 0, clamped.z);
    return true;
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    this.pointerClientX = e.clientX;
    this.pointerClientY = e.clientY;
    this.pointerDirty = true;
    this.lastPointerMoveTime = this.totalTime;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.pointerClientX = e.clientX;
    this.pointerClientY = e.clientY;
    this.pointerDirty = false;
    this.lastPointerMoveTime = this.totalTime;
    this.screenToWorld(e.clientX, e.clientY, this.aimWorld);

    if (e.button === 0) {
      this.startCharge('slash');
    } else if (e.button === 2) {
      this.startCharge('nova');
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    if (e.button === 0) {
      this.releaseCharge('slash');
    } else if (e.button === 2) {
      this.releaseCharge('nova');
    }
  };

  private ensureHdrComposer(width: number, height: number): void {
    if (this.composer) return;
    const hdrTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      samples: 0,
    });
    const composer = new EffectComposer(this.renderer, hdrTarget);
    composer.setPixelRatio(this.currentPixelRatio);
    composer.addPass(new RenderPass(this.scene, this.camera));

    // Quarter-res velvet HDR bloom (8x lighter fill-rate than full-res, silky smooth halo!)
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width * 0.35)), Math.max(1, Math.floor(height * 0.35))),
      0.28,
      0.22,
      1.52,
    );
    composer.addPass(bloomPass);

    const satsueiPass = new ShaderPass(SatsueiMasterShader);
    composer.addPass(satsueiPass);

    this.hdrTarget = hdrTarget;
    this.composer = composer;
    this.bloomPass = bloomPass;
    this.satsueiPass = satsueiPass;
  }

  private handleResize(): void {
    if (this.disposed) return;
    this.containerRect = this.container.getBoundingClientRect();
    const width = Math.max(1, this.containerRect.width || window.innerWidth);
    const height = Math.max(1, this.containerRect.height || window.innerHeight);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(width * 0.35)),
        Math.max(1, Math.floor(height * 0.35)),
      );
    }
  }

  // =========================================================================
  // PUBLIC CONTROLS FOR REACT UI
  // =========================================================================

  public setSorcererClass(cls: SorcererClass): void {
    this.sorcererClass = cls;
    this.sorcerer.setClass(cls);
    const aimMat = this.aimMarker.material as THREE.MeshBasicMaterial;
    aimMat.color.setHex(cls === 'void' ? 0x62a8ff : 0xff6b2b);
    this.rimLight.color.setHex(cls === 'void' ? 0x5588ff : 0xff4228);
    this.emitHudSnapshot();
  }

  public setTimeScalePreset(scale: number): void {
    this.timeScalePreset = Math.max(0.1, Math.min(1.0, scale));
    this.emitHudSnapshot();
  }

  public startGame(mode: GameMode, overrideClass?: SorcererClass): void {
    if (overrideClass) {
      this.setSorcererClass(overrideClass);
    }
    this.audio.unlock();
    this.keysHeld.clear();
    this.chargingSpell = null;
    this.chargeElapsed = 0;
    this.chargeTier = 1;
    this.ultimateBusyTimer = 0;
    this.bufferedDashTimer = 0;
    this.bufferedSpell = null;
    this.bufferedSpellTimer = 0;

    this.mode = mode;
    this.phase = 'playing';
    this.timeScalePreset = 1.0;
    this.hp = PLAYER_MAX_HP;
    this.energy = mode === 'sandbox' ? PLAYER_MAX_ENERGY : 60;
    this.score = 0;
    this.wave = 1;
    this.kills = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.elapsedRunTime = 0;
    this.defeatDelayTimer = 0;

    this.playerPos.set(0, 0, 5);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = Math.PI;
    this.aimWorld.set(0, 0, -7);
    this.dashTimer = 0;
    this.invulnTimer = 0.6;
    this.castAnimTimer = 0;

    this.cooldowns = { slash: 0, nova: 0, fuga: 0, domain: 0, dash: 0 };

    this.domainActive = false;
    this.domainType = this.sorcererClass;
    this.domainRemaining = 0;
    this.domainRadius = 0;
    this.domainBlend = 0;
    this.shrineHeight = -32;
    this.voidMonumentHeight = -34;
    this.world.shrineMonument.visible = false;
    this.world.shrineMonument.position.y = -32;
    this.world.voidMonument.visible = false;
    this.world.voidMonument.position.y = -34;
    this.world.rocks.position.y = 0;
    for (const gate of this.world.toriiGates) gate.position.y = 0;
    this.worldUniforms.uDomainRadius.value = 0;
    this.worldUniforms.uDomainIntensity.value = 0;
    this.worldUniforms.uDomainStyle.value = this.sorcererClass === 'void' ? 1 : 0;
    this.vfx.clearActiveVfx();
    this.vfx.clearGroundTrenches();
    this.spectacle.clearAll();
    this.world.resetDestructibles();
    this.vfx.updateChargePreview(false, this.playerPos, this.aimWorld, 1, 0, this.sorcererClass, null, 0);

    this.blackFlashStreak = 0;
    this.zoneRemaining = 0;
    this.blackFlashImpactTimer = 0;
    this.resonanceZones = [];
    this.cataclysmLevel = 0;
    this.skyLightningFlash = 0;
    this.skyStormTimer = 3.2;
    this.world.skyMaterial.uniforms.uCataclysm.value = 0;
    this.world.skyMaterial.uniforms.uLightningFlash.value = 0;
    this.cinemaShot = 'follow';
    this.cinemaShotTimer = 0;
    this.currentCutIn = null;
    this.cutInTimer = 0;

    this.hitstopTimer = 0;
    this.slowMoTimer = 0;
    this.trauma = 0;
    this.chromaticKick = 0;
    this.impactFrameTimer = 0;
    this.inkFlashPhase = 0;
    this.shockwaveProgress = 0;
    this.shockwaveStrength = 0;
    this.godRayStrength = 0;
    this.darkenWorld = 0;
    this.heatHaze = 0;
    this.lensStrength = 0;
    this.speedLines = 0;
    this.shrineAshTimer = 0;
    this.camZoomOffset = 0;
    this.camDutchRoll = 0;
    this.targetFov = 50;
    this.atmoSurgeTimer = 0;
    this.atmoSurgePeak = 0;
    this.atmoBlend = 0;
    this.atmoCamDrama = 0;

    this.clearEntities();
    this.aimMarker.visible = true;

    this.camera.position.set(this.playerPos.x, 14.4, this.playerPos.z + 20.2);
    this.camera.lookAt(this.playerPos.x, 2.35, this.playerPos.z - 3.6);

    const profile = CLASS_PROFILES[this.sorcererClass];
    if (mode === 'sandbox') {
      this.triggerCallout(
        `${profile.name.toUpperCase()} · SANDBOX`,
        'Hold LMB / RMB / Q to Charge · Press E for Domain · 0.1x Inspector Ready',
        this.sorcererClass === 'void' ? 'void' : 'wave',
      );
      this.spawnSandboxCluster();
    } else {
      this.beginWave(1);
    }

    this.emitHudSnapshot();
  }

  public setPaused(paused: boolean): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.phase = paused ? 'paused' : 'playing';
    this.keysHeld.clear();
    if (paused) {
      this.chargingSpell = null;
      this.chargeElapsed = 0;
      this.vfx.updateChargePreview(false, this.playerPos, this.aimWorld, 1, 0, this.sorcererClass, null, 0);
    }
    this.emitHudSnapshot();
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.keysHeld.clear();
    this.chargingSpell = null;
    this.chargeElapsed = 0;
    this.timeScalePreset = 1.0;
    this.aimMarker.visible = false;
    this.clearEntities();
    this.vfx.clearActiveVfx();
    this.vfx.clearGroundTrenches();
    this.spectacle.clearAll();
    this.world.resetDestructibles();
    this.vfx.updateChargePreview(false, this.playerPos, this.aimWorld, 1, 0, this.sorcererClass, null, 0);
    this.domainActive = false;
    this.domainRadius = 0;
    this.domainBlend = 0;
    this.cataclysmLevel = 0;
    this.skyLightningFlash = 0;
    this.blackFlashStreak = 0;
    this.zoneRemaining = 0;
    this.resonanceZones = [];
    this.currentCutIn = null;
    this.cutInTimer = 0;
    this.cinemaShot = 'follow';
    this.cinemaShotTimer = 0;
    this.world.skyMaterial.uniforms.uCataclysm.value = 0;
    this.world.skyMaterial.uniforms.uLightningFlash.value = 0;
    this.worldUniforms.uDomainRadius.value = 0;
    this.worldUniforms.uDomainIntensity.value = 0;
    this.world.shrineMonument.visible = false;
    this.world.voidMonument.visible = false;
    this.world.rocks.position.y = 0;
    for (const gate of this.world.toriiGates) gate.position.y = 0;
    this.playerPos.set(0, 0, 2);
    this.sorcerer.root.position.copy(this.playerPos);
    this.sorcerer.root.rotation.set(0, 0, 0);
    this.emitHudSnapshot();
  }

  public toggleMute(): boolean {
    const m = this.audio.toggleMute();
    this.emitHudSnapshot();
    return m;
  }

  public toggleCinemaMode(): CinemaMode {
    this.cinemaMode = this.cinemaMode === 'full' ? 'steady' : 'full';
    if (this.cinemaMode === 'steady') {
      this.cinemaShot = 'follow';
      this.cinemaShotTimer = 0;
    }
    this.emitHudSnapshot();
    return this.cinemaMode;
  }

  public toggleGraphicsMode(): GraphicsMode {
    const next: GraphicsMode = this.graphicsMode === 'fast' ? 'high' : 'fast';
    this.graphicsMode = next;
    // Keep software WebGL on direct ACES so CPU rendering stays responsive
    this.useHdrPipeline = next === 'high' && !this.isSoftwareGl;
    this.renderer.toneMapping = this.useHdrPipeline
      ? THREE.NoToneMapping
      : THREE.ACESFilmicToneMapping;
    if (this.useHdrPipeline) {
      const width = Math.max(1, this.containerRect.width || window.innerWidth);
      const height = Math.max(1, this.containerRect.height || window.innerHeight);
      this.ensureHdrComposer(width, height);
    }
    this.vfx.setHdrPipeline(this.useHdrPipeline);
    this.emitHudSnapshot();
    return this.graphicsMode;
  }

  /**
   * Hold-to-Charge Entry Point (called from keyboard, mouse, or HUD spell slot pointerDown).
   * Buffers slightly early clicks so rapid combat combos never drop inputs.
   */
  public startCharge(spell: SpellId): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();

    if (spell === 'domain') {
      this.castDomainExpansion();
      return;
    }

    if (this.chargingSpell === spell) return;

    const ok = canCastSpell({
      spell,
      sorcererClass: this.sorcererClass,
      energy: this.energy,
      cooldownRemaining: this.cooldowns[spell],
      mode: this.mode,
      domainActive: this.domainActive,
      fugaBusy: this.ultimateBusyTimer > 0,
    });
    if (!ok) {
      // Buffer slightly early spell inputs so rapid combos feel razor responsive
      this.bufferedSpell = spell;
      this.bufferedSpellTimer = SPELL_INPUT_BUFFER_SEC;
      return;
    }

    this.bufferedSpell = null;
    this.bufferedSpellTimer = 0;
    this.chargingSpell = spell;
    this.chargeElapsed = 0;
    this.chargeTier = 1;

    if (spell === 'fuga') {
      if (this.sorcererClass === 'void') {
        this.audio.playHollowPurpleCharge();
      } else {
        this.audio.playFugaForge();
      }
    } else if (spell === 'nova') {
      this.audio.playNovaCharge();
    }
    this.emitHudSnapshot();
  }

  /**
   * Releases the currently charging spell at its reached Charge Tier (I / II / III).
   */
  public releaseCharge(spell: SpellId): void {
    if (this.phase !== 'playing') return;
    if (this.chargingSpell !== spell) return;

    const spec = getSpellSpec(this.sorcererClass, spell);
    const { progress, tier } = computeChargeTier(this.chargeElapsed, spec.maxChargeTime);
    const bfResult = computeBlackFlashResult(progress, this.blackFlashStreak);
    this.chargingSpell = null;
    this.chargeElapsed = 0;
    this.chargeTier = 1;
    this.vfx.updateChargePreview(false, this.playerPos, this.aimWorld, 1, 0, this.sorcererClass, null, 0);

    this.executeSpell(spell, tier, bfResult.triggered, bfResult);
  }

  private clearEntities(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.rig.root);
      disposeEnemyRig(e.rig);
    }
    this.enemies = [];
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];
    this.pendingSpawns = [];
  }

  private beginWave(waveNum: number): void {
    this.wave = waveNum;
    const plan = buildWavePlan(waveNum);
    this.pendingSpawns = [...plan.spawns];
    this.currentWaveHpScale = plan.hpScale;
    this.currentWaveSpeedScale = plan.speedScale;
    this.currentWaveInterval = plan.spawnInterval;
    this.spawnTimer = waveNum === 1 ? 1.5 : 0.85;
    this.waveClearDelay = 0;

    const isBoss = waveNum % 3 === 0;
    this.triggerCallout(
      isBoss ? `WAVE ${waveNum} · OVERLORD` : `WAVE ${waveNum}`,
      isBoss ? 'Abyssal Titan Approaches' : 'Cursed Constructs Emerging',
      'wave',
    );
  }

  private spawnSandboxCluster(): void {
    const layout: { type: EnemyArchetype; x: number; z: number }[] = [
      { type: 'golem', x: 0, z: -10 },
      { type: 'hound', x: -5.5, z: -7 },
      { type: 'hound', x: 5.5, z: -7 },
      { type: 'sentinel', x: -8.5, z: -14 },
      { type: 'sentinel', x: 8.5, z: -14 },
    ];
    for (const item of layout) {
      this.spawnEnemyAt(item.type, item.x, item.z, 1.0, 0.72);
    }
  }

  private spawnEnemy(archetype: EnemyArchetype): void {
    const angle = Math.random() * Math.PI * 2;
    const spawnDist = ARENA_RADIUS - 3.2;
    this.spawnEnemyAt(
      archetype,
      Math.cos(angle) * spawnDist,
      Math.sin(angle) * spawnDist,
      this.currentWaveHpScale,
      this.currentWaveSpeedScale,
    );
  }

  private spawnEnemyAt(
    archetype: EnemyArchetype,
    x: number,
    z: number,
    hpScale: number,
    speedScale: number,
  ): void {
    const stats = ENEMY_STATS[archetype];
    const rig = createEnemyModel(archetype);
    rig.root.position.set(x, 0, z);
    this.scene.add(rig.root);

    const maxHp = Math.round(stats.hp * hpScale);
    this.enemies.push({
      id: this.nextEnemyId++,
      archetype,
      rig,
      hp: maxHp,
      maxHp,
      speed: stats.speed * speedScale,
      damage: stats.damage,
      radius: stats.radius,
      pos: new THREE.Vector3(x, 0, z),
      vel: new THREE.Vector3(),
      yaw: Math.atan2(this.playerPos.x - x, this.playerPos.z - z),
      state: 'approach',
      stateTimer: 0,
      attackCooldown: 0.7 + Math.random() * 0.8,
      hitFlashTimer: 0,
      hasAttackToken: false,
      chargeDir: new THREE.Vector3(0, 0, 1),
      strafeSign: Math.random() < 0.5 ? -1 : 1,
      bobPhase: Math.random() * Math.PI * 2,
    });

    this.vfx.spawnHitSpark(new THREE.Vector3(x, 0.2, z), false, this.sorcererClass);
  }

  private triggerCallout(
    title: string,
    subtitle: string,
    accent: CalloutEvent['accent'],
  ): void {
    this.calloutSeq++;
    this.currentCallout = { id: this.calloutSeq, title, subtitle, accent };
    this.calloutTimer = 2.35;
    this.emitHudSnapshot();
  }

  private triggerCutIn(
    kind: CutInEvent['kind'],
    kanji: string,
    title: string,
    subtitle: string,
    accent: CutInEvent['accent'],
    duration = 0.92,
  ): void {
    this.cutInSeq++;
    this.currentCutIn = { id: this.cutInSeq, kind, kanji, title, subtitle, accent };
    this.cutInTimer = duration;
    this.emitHudSnapshot();
  }

  private triggerCinemaShot(
    shot: 'domainCloseUp' | 'ultimatePanorama' | 'blackFlashPunch' | 'clashFocus',
    focus: THREE.Vector3,
    duration: number,
  ): void {
    if (this.cinemaMode !== 'full') return;
    this.cinemaShot = shot;
    this.cinemaShotDuration = Math.max(0.25, duration);
    this.cinemaShotTimer = duration;
    this.cinemaFocusPos.copy(focus);
  }

  private triggerScreenBlastFx(worldPos: THREE.Vector3, godRay: number, shockwave: number): void {
    this.blastWorldPos.copy(worldPos);
    this.godRayStrength = Math.max(this.godRayStrength, Math.min(0.55, godRay * 0.4));
    this.shockwaveStrength = Math.max(this.shockwaveStrength, Math.min(0.85, shockwave * 0.78));
    this.shockwaveProgress = 0.01;
  }

  /**
   * Unified Spectacle Impact Hook:
   * - Carves persistent glowing ground craters & fissures
   * - Damages & shatters nearby courtyard pillars & lanterns into bouncing 3D debris
   * - Checks & triggers complementary Spell Resonance Clashes
   * - Checks & triggers Overlord Telegraph Counter-Clashes
   * - Escalates Cataclysm storm intensity
   */
  private registerSpellImpact(
    spell: SpellId,
    pos: THREE.Vector3,
    radius: number,
    damage: number,
    tier: ChargeTier,
    blackFlash: boolean,
  ): void {
    // 1. Escalate Cataclysm Intensity
    const catGain =
      spell === 'fuga' ? 0.14 : spell === 'nova' ? 0.08 : tier >= 2 ? 0.05 : 0.02;
    this.cataclysmLevel = advanceCataclysmLevel(
      this.cataclysmLevel,
      catGain + (blackFlash ? 0.12 : 0),
    );

    // 2. Carve persistent glowing ground crater for Tier II+, Nova, Fuga, or Black Flash
    if (spell !== 'slash' || tier >= 2 || blackFlash) {
      this.spectacle.spawnPersistentCrater(
        pos.x,
        pos.z,
        Math.max(3.2, radius * (spell === 'fuga' ? 0.78 : 0.65)),
        this.sorcererClass,
        this.domainActive,
        blackFlash,
      );
    }

    // 3. Damage & Shatter nearby Destructible Courtyard Pillars / Stone Lanterns
    let shatteredAny = false;
    for (const prop of this.world.destructibleProps) {
      if (prop.destroyed) continue;
      const dist = Math.hypot(prop.x - pos.x, prop.z - pos.z);
      if (dist <= radius + prop.radius + 1.4) {
        const propDmg = damage * (blackFlash ? 1.5 : 1.0);
        const res = applyPropDamage(prop.hp, propDmg);
        prop.hp = res.hp;
        if (res.shattered) {
          prop.destroyed = true;
          prop.intactGroup.visible = false;
          prop.stumpGroup.visible = true;
          this.spectacle.spawnDebrisShatter(prop.x, prop.z, prop.kind, pos);
          this.audio.playDebrisShatter(prop.kind === 'pillar');
          this.cataclysmLevel = advanceCataclysmLevel(this.cataclysmLevel, 0.07);
          this.trauma = Math.min(1, this.trauma + 0.16);
          shatteredAny = true;
        }
      }
    }
    if (shatteredAny) {
      this.emitHudSnapshot();
    }

    // 4. Overlord Telegraph Counter-Clash
    if (tier >= 2 || blackFlash || spell === 'fuga') {
      for (const e of this.enemies) {
        if (e.state === 'telegraph' && e.archetype === 'overlord') {
          if (e.pos.distanceTo(pos) <= radius + e.radius + 2.0) {
            e.state = 'recover';
            e.stateTimer = 1.65;
            e.hasAttackToken = false;
            (e.rig.telegraphRing.material as THREE.MeshBasicMaterial).opacity = 0;
            this.damageEnemy(e, Math.round(damage * 0.65), e.pos.clone().sub(this.playerPos).setY(0).normalize().multiplyScalar(22), true);
            this.spectacle.spawnResonanceClash(this.playerPos, e.pos, this.sorcererClass, this.domainActive);
            this.audio.playResonanceClash();
            this.hitstopTimer = Math.max(this.hitstopTimer, 0.11);
            this.triggerCinemaShot('clashFocus', e.pos, 0.55);
            this.triggerCutIn(
              'clash',
              '衝突',
              'TECHNIQUE CLASH',
              'OVERLORD STANCE SHATTERED',
              'clash',
              0.88,
            );
            break;
          }
        }
      }
    }

    // 5. Complementary Spell Resonance Clash detection
    const match = findResonanceMatch(this.resonanceZones, pos.x, pos.z, radius, spell);
    if (match) {
      this.resonanceZones = this.resonanceZones.filter((z) => z.id !== match.id);
      const originA = new THREE.Vector3(match.x, 1.0, match.z);
      const mid = originA.clone().add(pos).multiplyScalar(0.5);
      this.spectacle.spawnResonanceClash(originA, pos, this.sorcererClass, this.domainActive);
      this.spectacle.spawnPersistentCrater(mid.x, mid.z, 5.2, this.sorcererClass, this.domainActive, false);
      this.audio.playResonanceClash();
      this.triggerScreenBlastFx(mid, 0.85, 0.9);
      this.trauma = Math.min(1, this.trauma + 0.42);
      this.cataclysmLevel = advanceCataclysmLevel(this.cataclysmLevel, 0.11);
      this.score += 240;
      this.triggerCinemaShot('clashFocus', mid, 0.52);
      this.triggerCutIn(
        'resonance',
        '共鳴',
        'RESONANCE CLASH',
        this.domainActive ? 'INVERTED POLARITY DETONATION' : 'DUAL-TECHNIQUE CHAIN SURGE',
        this.domainActive
          ? this.sorcererClass === 'void'
            ? 'invertedVoid'
            : 'invertedPyro'
          : this.sorcererClass === 'void'
            ? 'void'
            : 'pyro',
        0.84,
      );
      const chainDmg = Math.round(damage * 0.55);
      for (const e of this.enemies) {
        if (e.state === 'dying') continue;
        if (e.pos.distanceTo(mid) <= radius + 4.0) {
          const kb = e.pos.clone().sub(mid).setY(0).normalize().multiplyScalar(14);
          this.damageEnemy(e, chainDmg, kb, true);
        }
      }
    }

    // 6. Leave a new lingering Resonance Zone for future spell chains
    this.resonanceZones.push({
      id: this.nextResonanceId++,
      spell,
      sorcererClass: this.sorcererClass,
      inverted: this.domainActive,
      x: pos.x,
      z: pos.z,
      radius: Math.max(4.5, radius * 0.72),
      remaining: 5.0,
    });
    while (this.resonanceZones.length > MAX_RESONANCE_ZONES) {
      this.resonanceZones.shift();
    }
  }

  private triggerAtmosphereSurge(
    style: 'pyro' | 'void' | 'red',
    intensity: number,
    duration: number,
    camDrama = 0.45,
  ): void {
    this.atmoSurgeStyle = style;
    this.atmoSurgePeak = Math.max(this.atmoSurgePeak * 0.65, Math.min(1.0, intensity));
    this.atmoSurgeDuration = Math.max(0.25, duration);
    this.atmoSurgeTimer = Math.max(this.atmoSurgeTimer, duration);
    this.atmoCamDrama = Math.max(this.atmoCamDrama, Math.min(1.0, camDrama));
  }

  private getResolvedAimTarget(minForwardDist = 11): THREE.Vector3 {
    const candidates = this.aimCandidatesScratch;
    candidates.length = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state !== 'dying') {
        candidates.push({ x: e.pos.x, z: e.pos.z });
      }
    }
    const pointerRecentlyMoved = this.totalTime - this.lastPointerMoveTime <= 1.25;
    const resolved = resolveAutoAimTarget({
      playerX: this.playerPos.x,
      playerZ: this.playerPos.z,
      playerYaw: this.playerYaw,
      aimX: this.aimWorld.x,
      aimZ: this.aimWorld.z,
      pointerRecentlyMoved,
      enemies: candidates,
      minForwardDist,
      autoAimRange: 26,
    });
    return new THREE.Vector3(resolved.x, 0, resolved.z);
  }

  // =========================================================================
  // SPELL EXECUTION (DUAL-CLASS + 3-TIER CONTINUOUS PATHS)
  // =========================================================================

  private executeSpell(
    spell: SpellId,
    tier: ChargeTier,
    blackFlash = false,
    bfResult?: ReturnType<typeof computeBlackFlashResult>,
  ): void {
    const ok = canCastSpell({
      spell,
      sorcererClass: this.sorcererClass,
      energy: this.energy,
      cooldownRemaining: this.cooldowns[spell],
      mode: this.mode,
      domainActive: this.domainActive,
      fugaBusy: this.ultimateBusyTimer > 0,
    });
    if (!ok) return;

    const spec = getSpellSpec(this.sorcererClass, spell);
    const cdRefund = blackFlash && bfResult ? bfResult.cooldownRefundRatio : 0;
    this.cooldowns[spell] = spec.cooldown * (1 - cdRefund);
    this.energy = computeEnergyAfterCast(this.energy, spell, this.mode, this.sorcererClass);
    if (blackFlash && bfResult) {
      this.blackFlashStreak = bfResult.nextStreak;
      this.zoneRemaining = BLACK_FLASH_ZONE_DURATION;
      this.energy = Math.min(PLAYER_MAX_ENERGY, this.energy + bfResult.energyBonus);
    }
    this.castAnimTimer = 0.34;

    const target = this.getResolvedAimTarget(spell === 'fuga' ? 14 : 11);
    const dir = _vecA.subVectors(target, this.playerPos);
    dir.y = 0;
    if (dir.lengthSq() < 0.001) {
      dir.set(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
    } else {
      dir.normalize();
      this.playerYaw = Math.atan2(dir.x, dir.z);
    }

    const { damage, radius, overdrive } = computeSpellDamage(
      spell,
      this.domainActive,
      this.combo,
      tier,
      this.sorcererClass,
      blackFlash,
      this.zoneRemaining > 0 ? this.blackFlashStreak : 0,
    );

    if (blackFlash) {
      const bfPoint = spell === 'slash' && tier === 1
        ? this.playerPos.clone().addScaledVector(dir, 3.2)
        : target;
      this.spectacle.spawnBlackFlashBurst(bfPoint, this.blackFlashStreak);
      this.audio.playBlackFlash(this.blackFlashStreak);
      this.blackFlashImpactTimer = 0.08;
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
      this.trauma = Math.min(1, this.trauma + 0.52);
      this.speedLines = Math.max(this.speedLines, 0.84);
      this.triggerImpactFrame(0.055);
      this.triggerScreenBlastFx(bfPoint, 0.92, 0.92);
      this.triggerCinemaShot('blackFlashPunch', bfPoint, 0.52);
      this.triggerCutIn(
        'blackFlash',
        '黒閃',
        `BLACK FLASH ×${this.blackFlashStreak}`,
        'SPATIAL DISTORTION · IN THE ZONE',
        'blackFlash',
        0.65,
      );
    }

    if (this.sorcererClass === 'pyro') {
      this.executePyroSpell(spell, tier, target, dir, damage, radius, overdrive, blackFlash);
    } else {
      this.executeVoidSpell(spell, tier, target, dir, damage, radius, overdrive, blackFlash);
    }

    this.emitHudSnapshot();
  }

  private executePyroSpell(
    spell: SpellId,
    tier: ChargeTier,
    target: THREE.Vector3,
    dir: THREE.Vector3,
    damage: number,
    radius: number,
    overdrive: boolean,
    blackFlash = false,
  ): void {
    if (spell === 'slash') {
      this.audio.playSlash();
      if (tier === 1) {
        this.vfx.spawnFireSlash(this.playerPos, dir, 1, this.domainActive);
        const center = this.playerPos.clone().addScaledVector(dir, 2.8);
        let hits = 0;
        for (const e of this.enemies) {
          if (e.state === 'dying') continue;
          if (e.pos.distanceTo(center) <= radius + e.radius) {
            this.damageEnemy(e, damage, dir.clone().multiplyScalar(9), blackFlash);
            hits++;
          }
        }
        this.registerSpellImpact('slash', center, radius, damage, tier, blackFlash);
        if (hits > 0) {
          this.energy = Math.min(PLAYER_MAX_ENERGY, this.energy + hits * 6.5);
          this.trauma = Math.min(1, this.trauma + 0.14);
        }
      } else {
        // Tier II / III: Continuous Blazing Fissure Path!
        const endPt = clampToArena(
          this.playerPos.x + dir.x * (11 + tier * 3.5),
          this.playerPos.z + dir.z * (11 + tier * 3.5),
          1.5,
        );
        const endVec = new THREE.Vector3(endPt.x, 0, endPt.z);
        this.vfx.spawnFireSlash(this.playerPos, dir, tier, this.domainActive);
        this.vfx.spawnBlazingFissurePath(this.playerPos, endVec, tier, this.domainActive);
        this.audio.playNovaBlast();
        this.trauma = Math.min(1, this.trauma + 0.35 + tier * 0.1);
        this.triggerAtmosphereSurge('pyro', 0.55 + tier * 0.1, 1.25, 0.35);
        this.triggerScreenBlastFx(endVec, 0.55, 0.65);

        const corridorHalfW = 2.0 + tier * 0.6;
        let hits = 0;
        for (const e of this.enemies) {
          if (e.state === 'dying') continue;
          const dSq = pointToSegmentDistSq2D(
            e.pos.x,
            e.pos.z,
            this.playerPos.x,
            this.playerPos.z,
            endVec.x,
            endVec.z,
          );
          const hitR = corridorHalfW + e.radius;
          if (dSq <= hitR * hitR) {
            this.damageEnemy(e, damage, dir.clone().multiplyScalar(13), true);
            hits++;
          }
        }
        this.registerSpellImpact('slash', endVec, radius + 1.8, damage, tier, blackFlash);
        if (hits > 0) this.energy = Math.min(PLAYER_MAX_ENERGY, this.energy + hits * 7);
      }
    } else if (spell === 'nova') {
      const domainInv = this.domainActive;
      this.triggerAtmosphereSurge(domainInv ? 'red' : 'pyro', 0.72, 2.0, 0.55);
      this.vfx.spawnCinderNova(this.playerPos, target, radius, tier, () => {
        this.audio.playNovaBlast();
        if (tier >= 2) this.audio.playLightningCrackle();
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.032 + tier * 0.005);
        this.trauma = Math.min(1, this.trauma + 0.42 + tier * 0.09);
        this.chromaticKick = Math.max(this.chromaticKick, 0.0022 + tier * 0.0005);
        this.triggerImpactFrame(0.042 + tier * 0.008);
        this.triggerAtmosphereSurge(domainInv ? 'red' : 'pyro', 0.85, 1.65, 0.52);
        this.triggerScreenBlastFx(target, 0.75 + tier * 0.12, 0.78);
        this.registerSpellImpact('nova', target, radius, damage, tier, blackFlash);

        let hits = 0;
        for (const e of this.enemies) {
          if (e.state === 'dying') continue;
          if (e.pos.distanceTo(target) <= radius + e.radius) {
            const kb = e.pos.clone().sub(target).setY(0).normalize().multiplyScalar(14 + tier * 3);
            this.damageEnemy(e, damage, kb, true);
            hits++;
          }
        }
        if (hits > 0) this.energy = Math.min(PLAYER_MAX_ENERGY, this.energy + hits * 4.5);
      }, domainInv);
    } else if (spell === 'fuga') {
      // Snappy ultimate cast pacing (dramatic without feeling sluggish!)
      this.ultimateBusyTimer = 0.48;
      this.slowMoTimer = 0.09;
      this.invulnTimer = Math.max(this.invulnTimer, 0.55);
      this.audio.playFugaLaunch();
      this.targetFov = 55;
      this.trauma = Math.min(1, this.trauma + 0.28);
      this.speedLines = Math.max(this.speedLines, 0.85);
      this.triggerAtmosphereSurge('pyro', 0.84, 2.1, 0.58);

      const profile = CLASS_PROFILES.pyro;
      const domainInv = this.domainActive || overdrive;
      this.triggerCallout(
        overdrive ? profile.overdriveTitle : `FUGA · TIER ${tier}`,
        overdrive ? profile.overdriveSubtitle : 'Divine Flame Arrow · Cooling Magma Canyon',
        overdrive ? 'overdrive' : 'fuga',
      );
      if (!blackFlash) {
        this.triggerCutIn(
          'overdrive',
          domainInv ? '黒太陽' : '竈・開',
          domainInv ? 'BLACK-SUN FURNACE' : 'FUGA · OPEN',
          domainInv ? 'INVERTED LOTUS CATHEDRAL' : 'THERMAL FURNACE DETONATION',
          domainInv ? 'invertedPyro' : 'pyro',
          0.68,
        );
      }
      this.triggerCinemaShot('ultimatePanorama', target, 1.1);

      // Damage enemies caught directly in the arrow's scorching magma corridor
      for (const e of this.enemies) {
        if (e.state === 'dying') continue;
        const dSq = pointToSegmentDistSq2D(
          e.pos.x,
          e.pos.z,
          this.playerPos.x,
          this.playerPos.z,
          target.x,
          target.z,
        );
        const r = 2.6 + e.radius;
        if (dSq <= r * r) {
          this.damageEnemy(e, Math.round(damage * 0.35), dir.clone().multiplyScalar(10), false);
        }
      }

      this.vfx.spawnFugaArrowFlight(this.playerPos, target, tier, overdrive, () => {
        // 135ms Sakuga Vacuum-Silence Anticipation Beat!
        this.audio.triggerVacuumHush(0.115);
        this.darkenWorld = 0.48;
        this.blastWorldPos.copy(target);
        this.vfx.spawnImplosionBeat(
          target,
          radius * 0.85,
          domainInv ? 'red' : 'pyro',
          () => {
            this.darkenWorld = 0;
            this.heatHaze = overdrive ? 0.65 : 0.45;
            this.speedLines = 0.82;
            this.vfx.spawnFugaDetonation(target, radius, overdrive, domainInv);
            if (tier >= 3 || overdrive) {
              this.vfx.spawnBlackFlash(target, overdrive ? 1.35 : 1.05);
            }
            this.audio.playFugaDetonate(overdrive);
            this.audio.playLightningCrackle();
            this.hitstopTimer = overdrive ? 0.055 : 0.044;
            this.trauma = 0.88;
            this.chromaticKick = overdrive ? 0.0038 : 0.003;
            this.targetFov = 50;
            this.camImpactKick = overdrive ? -4.2 : -3.2;
            this.triggerImpactFrame(overdrive ? 0.065 : 0.05);
            this.triggerAtmosphereSurge(domainInv ? 'red' : 'pyro', 1.0, 2.8, 0.95);
            this.triggerScreenBlastFx(target, overdrive ? 1.15 : 0.92, overdrive ? 1.08 : 0.88);
            this.registerSpellImpact('fuga', target, radius, damage, tier, blackFlash);

            for (const e of this.enemies) {
              if (e.state === 'dying') continue;
              if (e.pos.distanceTo(target) <= radius + e.radius) {
                const kb = e.pos
                  .clone()
                  .sub(target)
                  .setY(0)
                  .normalize()
                  .multiplyScalar(overdrive ? 26 : 20);
                this.damageEnemy(e, damage, kb, true);
              }
            }
          },
          0.135,
        );
      }, domainInv);
    }
  }

  private executeVoidSpell(
    spell: SpellId,
    tier: ChargeTier,
    target: THREE.Vector3,
    dir: THREE.Vector3,
    damage: number,
    radius: number,
    overdrive: boolean,
    blackFlash = false,
  ): void {
    if (spell === 'slash') {
      this.audio.playSlash();
      if (tier === 1) {
        this.vfx.spawnAzureSlash(this.playerPos, dir, 1, this.domainActive);
        const center = this.playerPos.clone().addScaledVector(dir, 3.0);
        let hits = 0;
        for (const e of this.enemies) {
          if (e.state === 'dying') continue;
          if (e.pos.distanceTo(center) <= radius + e.radius) {
            const pull = center.clone().sub(e.pos).setY(0).normalize().multiplyScalar(7);
            this.damageEnemy(e, damage, pull, blackFlash);
            hits++;
          }
        }
        this.registerSpellImpact('slash', center, radius, damage, tier, blackFlash);
        if (hits > 0) {
          this.energy = Math.min(PLAYER_MAX_ENERGY, this.energy + hits * 6.5);
          this.trauma = Math.min(1, this.trauma + 0.12);
        }
      } else {
        const domainInv = this.domainActive;
        this.triggerAtmosphereSurge('void', 0.62, 1.35, 0.38);
        this.vfx.spawnAzurePath(this.playerPos, target, tier, () => {
          this.audio.playLightningCrackle();
          this.trauma = Math.min(1, this.trauma + 0.42);
          this.lensWorldPos.set(target.x, 1.4, target.z);
          this.lensStrength = Math.max(this.lensStrength, 0.78);
          this.triggerAtmosphereSurge('void', 0.82, 1.4, 0.52);
          this.triggerScreenBlastFx(target, 0.72, 0.78);
          this.registerSpellImpact('slash', target, radius + 2.0, damage, tier, blackFlash);

          const pullR = radius + 2.4;
          let hits = 0;
          for (const e of this.enemies) {
            if (e.state === 'dying') continue;
            if (e.pos.distanceTo(target) <= pullR + e.radius) {
              const inward = target.clone().sub(e.pos).setY(0).normalize().multiplyScalar(15 + tier * 3);
              this.damageEnemy(e, damage, inward, true);
              hits++;
            }
          }
          if (hits > 0) this.energy = Math.min(PLAYER_MAX_ENERGY, this.energy + hits * 6.5);
        }, domainInv);
      }
    } else if (spell === 'nova') {
      const domainInv = this.domainActive;
      this.triggerAtmosphereSurge(domainInv ? 'void' : 'red', 0.78, 1.9, 0.58);
      this.vfx.spawnReversalRedCorridor(this.playerPos, target, radius, tier, () => {
        this.audio.playNovaBlast();
        this.audio.playLightningCrackle();
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.034 + tier * 0.005);
        this.trauma = Math.min(1, this.trauma + 0.48 + tier * 0.09);
        this.chromaticKick = Math.max(this.chromaticKick, 0.0024 + tier * 0.0006);
        this.triggerImpactFrame(0.045 + tier * 0.008);
        this.triggerAtmosphereSurge(domainInv ? 'void' : 'red', 0.88, 1.7, 0.56);
        this.triggerScreenBlastFx(target, 0.82 + tier * 0.12, 0.84);
        this.registerSpellImpact('nova', target, radius, damage, tier, blackFlash);

        let hits = 0;
        for (const e of this.enemies) {
          if (e.state === 'dying') continue;
          const dSq = pointToSegmentDistSq2D(
            e.pos.x,
            e.pos.z,
            this.playerPos.x,
            this.playerPos.z,
            target.x,
            target.z,
          );
          const hitCorridor = dSq <= (2.4 + e.radius) * (2.4 + e.radius);
          const hitBlast = e.pos.distanceTo(target) <= radius + e.radius;
          if (hitCorridor || hitBlast) {
            const kb = e.pos.clone().sub(this.playerPos).setY(0).normalize().multiplyScalar(22 + tier * 5);
            this.damageEnemy(e, damage, kb, true);
            hits++;
          }
        }
        if (hits > 0) this.energy = Math.min(PLAYER_MAX_ENERGY, this.energy + hits * 4.5);
      }, domainInv);
    } else if (spell === 'fuga') {
      this.ultimateBusyTimer = 0.52;
      this.slowMoTimer = 0.09;
      this.invulnTimer = Math.max(this.invulnTimer, 0.6);
      this.audio.playHollowPurpleLaunch();
      this.targetFov = 56;
      this.trauma = Math.min(1, this.trauma + 0.32);
      this.speedLines = Math.max(this.speedLines, 0.88);
      this.triggerAtmosphereSurge('void', 0.88, 2.2, 0.62);

      const profile = CLASS_PROFILES.void;
      const domainInv = this.domainActive || overdrive;
      this.triggerCallout(
        overdrive ? profile.overdriveTitle : `HOLLOW PURPLE · TIER ${tier}`,
        overdrive ? profile.overdriveSubtitle : 'Imaginary Mass · Spatial Erasure Corridor',
        overdrive ? 'overdrive' : 'void',
      );
      if (!blackFlash) {
        this.triggerCutIn(
          'overdrive',
          domainInv ? '白洞・零' : '虚式・茈',
          domainInv ? 'HOLLOW WHITE' : 'HOLLOW PURPLE',
          domainInv ? 'NEGATIVE WHITE-HOLE SUPERNOVA' : 'IMAGINARY MASS ERASURE',
          domainInv ? 'invertedVoid' : 'void',
          0.68,
        );
      }
      this.triggerCinemaShot('ultimatePanorama', target, 1.12);

      for (const e of this.enemies) {
        if (e.state === 'dying') continue;
        const dSq = pointToSegmentDistSq2D(
          e.pos.x,
          e.pos.z,
          this.playerPos.x,
          this.playerPos.z,
          target.x,
          target.z,
        );
        const r = 3.4 + e.radius;
        if (dSq <= r * r) {
          this.damageEnemy(e, Math.round(damage * 0.48), dir.clone().multiplyScalar(14), true);
        }
      }

      this.vfx.spawnHollowPurpleBeam(this.playerPos, target, tier, overdrive, () => {
        // 135ms Sakuga Vacuum-Silence Spatial Collapse Anticipation Beat!
        this.audio.triggerVacuumHush(0.115);
        this.darkenWorld = 0.5;
        this.lensWorldPos.set(target.x, 2.2, target.z);
        this.lensStrength = 0.62;
        this.blastWorldPos.copy(target);
        this.vfx.spawnImplosionBeat(
          target,
          radius * 0.88,
          'void',
          () => {
            this.darkenWorld = 0;
            this.lensWorldPos.set(target.x, 2.2, target.z);
            this.lensStrength = 0.65;
            this.speedLines = 0.84;
            this.vfx.spawnHollowPurpleDetonation(target, radius, overdrive, domainInv);
            if (tier >= 3 || overdrive) {
              this.vfx.spawnBlackFlash(target, overdrive ? 1.35 : 1.05);
            }
            this.audio.playHollowPurpleDetonate(overdrive);
            this.audio.playLightningCrackle();
            this.hitstopTimer = overdrive ? 0.056 : 0.045;
            this.trauma = 0.88;
            this.chromaticKick = overdrive ? 0.0038 : 0.003;
            this.targetFov = 50;
            this.camImpactKick = overdrive ? -4.4 : -3.4;
            this.triggerImpactFrame(overdrive ? 0.065 : 0.052);
            this.triggerAtmosphereSurge('void', 1.0, 2.9, 0.98);
            this.triggerScreenBlastFx(target, overdrive ? 1.18 : 0.95, overdrive ? 1.12 : 0.92);
            this.registerSpellImpact('fuga', target, radius, damage, tier, blackFlash);

            for (const e of this.enemies) {
              if (e.state === 'dying') continue;
              if (e.pos.distanceTo(target) <= radius + e.radius) {
                const kb = e.pos
                  .clone()
                  .sub(target)
                  .setY(0)
                  .normalize()
                  .multiplyScalar(overdrive ? 28 : 22);
                this.damageEnemy(e, damage, kb, true);
              }
            }
          },
          0.135,
        );
      }, domainInv);
    }
  }

  private castDomainExpansion(): void {
    if (this.phase !== 'playing') return;
    const ok = canCastSpell({
      spell: 'domain',
      sorcererClass: this.sorcererClass,
      energy: this.energy,
      cooldownRemaining: this.cooldowns.domain,
      mode: this.mode,
      domainActive: this.domainActive,
      fugaBusy: this.ultimateBusyTimer > 0,
    });
    if (!ok) return;

    const spec = getSpellSpec(this.sorcererClass, 'domain');
    const profile = CLASS_PROFILES[this.sorcererClass];
    this.cooldowns.domain = spec.cooldown;
    this.energy = computeEnergyAfterCast(this.energy, 'domain', this.mode, this.sorcererClass);

    this.domainActive = true;
    this.domainType = this.sorcererClass;
    this.domainRemaining = DOMAIN_DURATION;
    this.domainRadius = 32.0;
    this.domainBlend = 0.62;
    this.domainSlashTimer = 0.35;
    this.slowMoTimer = 0.07;
    this.invulnTimer = Math.max(this.invulnTimer, 0.7);
    this.castAnimTimer = 0.52;

    this.worldUniforms.uDomainCenter.value.copy(this.playerPos);
    this.worldUniforms.uDomainStyle.value = this.domainType === 'void' ? 1 : 0;
    this.worldUniforms.uDomainRadius.value = this.domainRadius;
    this.worldUniforms.uDomainIntensity.value = this.domainBlend;
    this.world.skyMaterial.uniforms.uDomainStyle.value = this.domainType === 'void' ? 1 : 0;
    this.world.skyMaterial.uniforms.uDomainBlend.value = this.domainBlend;

    if (this.domainType === 'void') {
      this.world.voidMonument.visible = true;
      this.world.shrineMonument.visible = false;
      this.voidMonumentHeight = -9;
      this.audio.playVoidDomainOpen();
    } else {
      this.world.shrineMonument.visible = true;
      this.world.voidMonument.visible = false;
      this.shrineHeight = -9;
      this.audio.playDomainOpen();
    }

    this.vfx.spawnDomainBarrierDome(this.playerPos, this.domainType);
    this.vfx.spawnYutaponDebris(new THREE.Vector3(0, 0, -22), 24, 15);
    this.audio.triggerVacuumHush(0.085);
    this.cataclysmLevel = advanceCataclysmLevel(this.cataclysmLevel, 0.28);
    this.trauma = Math.min(1, this.trauma + 0.52);
    this.camImpactKick = -3.6;
    this.speedLines = 0.62;
    this.chromaticKick = Math.max(this.chromaticKick, 0.003);
    this.triggerScreenBlastFx(this.playerPos, 0.78, 0.88);
    this.triggerCinemaShot('domainCloseUp', this.playerPos, 0.85);
    this.triggerCutIn(
      'domain',
      '領域展開',
      this.domainType === 'void' ? 'UNLIMITED VOID' : 'MALEVOLENT SHRINE',
      'ALL SKILLS INVERTED · SURE-HIT ACTIVE',
      this.domainType === 'void' ? 'invertedVoid' : 'invertedPyro',
      0.72,
    );
    this.triggerCallout(
      this.domainType === 'void' ? '領域展開 · 無量空処' : '領域展開 · 伏魔御廚子',
      this.domainType === 'void'
        ? `DOMAIN EXPANSION · INFINITE VOID · ${profile.domainSubtitle}`
        : `DOMAIN EXPANSION · MALEVOLENT SHRINE · ${profile.domainSubtitle}`,
      this.domainType === 'void' ? 'void' : 'domain',
    );
    this.emitHudSnapshot();
  }

  private triggerImpactFrame(duration: number): void {
    this.impactFrameTimer = Math.max(this.impactFrameTimer, duration);
    this.impactFlashSeq++;
    this.emitHudSnapshot();
  }

  private damageEnemy(
    e: EnemyEntity,
    amount: number,
    knockback: THREE.Vector3,
    heavy: boolean,
  ): void {
    if (e.state === 'dying') return;
    e.hp = Math.max(0, e.hp - amount);
    e.hitFlashTimer = 0.075;
    e.vel.add(knockback);

    for (const mat of e.rig.hitFlashMaterials) {
      mat.emissive.copy(_hitEmissive);
      mat.emissiveIntensity = 1.12;
    }

    e.rig.hpBarBg.visible = true;
    e.rig.hpBarFill.scale.x = Math.max(0.001, e.hp / e.maxHp);

    this.vfx.spawnHitSpark(e.pos, heavy, this.sorcererClass);
    this.audio.playHit(heavy);

    if (e.hp <= 0) {
      e.state = 'dying';
      e.stateTimer = 0.36;
      e.hasAttackToken = false;
      e.rig.hpBarBg.visible = false;
      (e.rig.telegraphRing.material as THREE.MeshBasicMaterial).opacity = 0;

      this.kills++;
      this.combo++;
      this.comboTimer = 4.2;
      const gainedScore = computeKillScore(e.archetype, this.combo, this.domainActive);
      this.score += gainedScore;
      if (this.score > this.bestScore) {
        this.bestScore = saveBestScore(this.score);
      }
      if (this.mode === 'arena') {
        this.energy = Math.min(
          PLAYER_MAX_ENERGY,
          this.energy + ENEMY_STATS[e.archetype].energyReward,
        );
      }
      this.vfx.spawnEnemyDeathBurst(e.pos, e.archetype === 'overlord', this.sorcererClass);
      this.spectacle.spawnEnemyVaporize(
        e.pos,
        this.sorcererClass,
        this.domainActive,
        e.archetype === 'overlord' ? 1.85 : e.archetype === 'golem' ? 1.3 : 1.0,
      );
      this.cataclysmLevel = advanceCataclysmLevel(
        this.cataclysmLevel,
        e.archetype === 'overlord' ? 0.22 : 0.035,
      );
      if (heavy) {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.036);
      }
    }
  }

  private hurtPlayer(amount: number): void {
    if (this.invulnTimer > 0 || this.phase !== 'playing') return;
    if (this.mode === 'sandbox') {
      this.invulnTimer = 0.55;
      this.trauma = Math.min(1, this.trauma + 0.35);
      this.audio.playPlayerHurt();
      return;
    }

    this.hp = applyPlayerDamage(this.hp, amount);
    this.invulnTimer = 0.65;
    this.combo = 0;
    this.trauma = Math.min(1, this.trauma + 0.58);
    this.chromaticKick = Math.max(this.chromaticKick, 0.024);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
    this.audio.playPlayerHurt();
    this.vfx.spawnHitSpark(this.playerPos, true, this.sorcererClass);

    if (this.hp <= 0 && this.defeatDelayTimer <= 0) {
      this.defeatDelayTimer = 0.55;
      this.audio.playDefeat();
    }
    this.emitHudSnapshot();
  }

  private activeAttackTokenCount(): number {
    let count = 0;
    for (const e of this.enemies) {
      if (e.hasAttackToken && e.state !== 'dying') count++;
    }
    return count;
  }

  // =========================================================================
  // MAIN PACED RENDER LOOP
  // =========================================================================

  private scheduleNextFrame(): void {
    if (this.disposed || this.pausedByVisibility) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed || this.pausedByVisibility) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed || this.pausedByVisibility) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateAdaptiveResolution(rawDt: number): void {
    if (this.isSoftwareGl) return;
    const frameMs = Math.min(80, rawDt * 1000);
    this.frameTimeEma = this.frameTimeEma * 0.92 + frameMs * 0.08;
    if (this.dprAdjustCooldown > 0) {
      this.dprAdjustCooldown -= rawDt;
      return;
    }

    let nextDpr = this.currentPixelRatio;
    if (this.frameTimeEma > 20.5 && this.currentPixelRatio > 0.85) {
      nextDpr = Math.max(0.85, Math.round((this.currentPixelRatio - 0.12) * 100) / 100);
    } else if (this.frameTimeEma < 14.0 && this.currentPixelRatio < this.basePixelRatio) {
      nextDpr = Math.min(this.basePixelRatio, Math.round((this.currentPixelRatio + 0.12) * 100) / 100);
    }

    if (Math.abs(nextDpr - this.currentPixelRatio) > 0.02) {
      this.currentPixelRatio = nextDpr;
      this.dprAdjustCooldown = 1.8;
      const width = Math.max(1, this.containerRect.width || window.innerWidth);
      const height = Math.max(1, this.containerRect.height || window.innerHeight);
      this.renderer.setPixelRatio(this.currentPixelRatio);
      this.renderer.setSize(width, height);
      if (this.composer) {
        this.composer.setPixelRatio(this.currentPixelRatio);
        this.composer.setSize(width, height);
      }
      if (this.bloomPass) {
        this.bloomPass.resolution.set(
          Math.max(1, Math.floor(width * 0.35)),
          Math.max(1, Math.floor(height * 0.35)),
        );
      }
    }
  }

  private tick(): void {
    if (this.disposed || this.pausedByVisibility) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastNow) / 1000);
    this.lastNow = now;
    const dt = Math.min(rawDt, 0.05);
    this.totalTime += dt;

    if (this.phase === 'title') {
      this.updateTitleScene(dt);
    } else if (this.phase === 'playing') {
      this.updateGameplay(dt);
    }

    this.renderFrame();
    this.updateAdaptiveResolution(rawDt);
    this.scheduleNextFrame();
  }

  private updateTitleScene(dt: number): void {
    this.titleOrbitAngle += dt * 0.16;
    const radius = 13.8;
    const camX = Math.sin(this.titleOrbitAngle) * radius;
    const camZ = Math.cos(this.titleOrbitAngle) * radius;
    this.camera.position.set(camX, 5.8 + Math.sin(this.totalTime * 0.5) * 0.35, camZ);
    this.camera.lookAt(-2.2, 2.0, -2.5);

    this.sorcerer.bodyGroup.position.y = Math.sin(this.totalTime * 2.2) * 0.07;
    this.sorcerer.haloRing.rotation.z += dt * 0.9;
    this.sorcerer.haloRing2.rotation.z -= dt * 1.3;
    this.sorcerer.catalystGroup.rotation.y += dt * 1.4;
    this.sorcerer.groundSigil.rotation.y -= dt * 0.55;

    this.vfx.updateSorcererAura(this.playerPos, this.sorcererClass, 0.48, dt);
    this.vfx.update(dt);
    this.worldUniforms.uDomainTime.value = this.totalTime;
    this.world.skyMaterial.uniforms.uTime.value = this.totalTime;
    this.world.skyMaterial.uniforms.uDomainBlend.value = 0;
    this.world.tickAtmosphere(this.totalTime);
  }

  private updateGameplay(dt: number): void {
    if (this.pointerDirty) {
      this.pointerDirty = false;
      this.screenToWorld(this.pointerClientX, this.pointerClientY, this.aimWorld);
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.75);
    this.camImpactKick = THREE.MathUtils.damp(this.camImpactKick, 0, 4.2, dt);
    this.chromaticKick = THREE.MathUtils.damp(this.chromaticKick, 0, 10, dt);
    this.godRayStrength = THREE.MathUtils.damp(this.godRayStrength, 0, 3.8, dt);
    this.darkenWorld = THREE.MathUtils.damp(this.darkenWorld, 0, 4.5, dt);
    this.heatHaze = THREE.MathUtils.damp(this.heatHaze, 0, 1.35, dt);
    this.lensStrength = THREE.MathUtils.damp(this.lensStrength, 0, 2.2, dt);
    this.speedLines = THREE.MathUtils.damp(this.speedLines, 0, 5.2, dt);

    if (this.atmoSurgeTimer > 0) {
      this.atmoSurgeTimer = Math.max(0, this.atmoSurgeTimer - dt);
      const frac = Math.min(1, this.atmoSurgeTimer / Math.max(0.25, this.atmoSurgeDuration));
      const targetAtmo = this.atmoSurgePeak * Math.pow(frac, 0.55);
      this.atmoBlend = THREE.MathUtils.damp(this.atmoBlend, targetAtmo, 12, dt);
    } else {
      this.atmoSurgePeak = 0;
      this.atmoBlend = THREE.MathUtils.damp(this.atmoBlend, 0, 4.5, dt);
    }
    this.atmoCamDrama = THREE.MathUtils.damp(this.atmoCamDrama, 0, 2.6, dt);

    if (this.shockwaveStrength > 0.005) {
      this.shockwaveProgress += dt * 1.75;
      this.shockwaveStrength = Math.max(0, this.shockwaveStrength - dt * 1.55);
      if (this.shockwaveProgress >= 1.15) {
        this.shockwaveProgress = 0;
        this.shockwaveStrength = 0;
      }
    }

    if (this.impactFrameTimer > 0) {
      this.impactFrameTimer = Math.max(0, this.impactFrameTimer - dt);
      // 3-frame Impact Cut alternates Pitch-Ink -> Inverted Negative White -> Crimson/Gold Accent!
      const frameIdx = Math.floor(this.impactFrameTimer * 42);
      this.impactInvert = frameIdx % 2 === 1;
      this.inkFlashPhase = (frameIdx % 3) + 1;
    } else {
      this.impactInvert = false;
      this.inkFlashPhase = 0;
    }

    if (this.blackFlashImpactTimer > 0) {
      this.blackFlashImpactTimer = Math.max(0, this.blackFlashImpactTimer - dt);
    }

    if (this.cinemaShotTimer > 0) {
      this.cinemaShotTimer = Math.max(0, this.cinemaShotTimer - dt);
      if (this.cinemaShotTimer <= 0) {
        this.cinemaShot = 'follow';
      }
    }

    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) {
        this.currentCallout = null;
      }
    }

    if (this.cutInTimer > 0) {
      this.cutInTimer -= dt;
      if (this.cutInTimer <= 0) {
        this.currentCutIn = null;
      }
    }

    if (this.defeatDelayTimer > 0) {
      this.defeatDelayTimer -= dt;
      if (this.defeatDelayTimer <= 0) {
        const prevBest = loadBestScore();
        const best = saveBestScore(this.score);
        this.bestScore = best;
        const summary: RunSummary = {
          score: Math.round(this.score),
          bestScore: Math.round(best),
          wave: this.wave,
          kills: this.kills,
          elapsedTime: this.elapsedRunTime,
          mode: this.mode,
          sorcererClass: this.sorcererClass,
          newRecord: this.score > prevBest && this.score > 0,
        };
        this.phase = 'gameover';
        this.aimMarker.visible = false;
        this.keysHeld.clear();
        this.chargingSpell = null;
        this.vfx.updateChargePreview(false, this.playerPos, this.aimWorld, 1, 0, this.sorcererClass, null, 0);
        this.emitHudSnapshot();
        this.callbacks.onGameOver(summary);
        return;
      }
    }

    // Combined Simulation Time Scale: Hitstop -> Cinematic Slow-Mo Windup -> Sandbox 0.1x Inspector!
    let timeScale = this.mode === 'sandbox' ? this.timeScalePreset : 1.0;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
      timeScale = Math.min(timeScale, 0.22);
    }
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      timeScale = 0.05;
    }

    const simDt = dt * timeScale;
    this.simTime += simDt;
    this.elapsedRunTime += simDt;

    // Cooldowns & timers
    this.cooldowns.slash = Math.max(0, this.cooldowns.slash - simDt);
    this.cooldowns.nova = Math.max(0, this.cooldowns.nova - simDt);
    this.cooldowns.fuga = Math.max(0, this.cooldowns.fuga - simDt);
    this.cooldowns.domain = Math.max(0, this.cooldowns.domain - simDt);
    this.cooldowns.dash = Math.max(0, this.cooldowns.dash - simDt);
    this.invulnTimer = Math.max(0, this.invulnTimer - simDt);
    this.castAnimTimer = Math.max(0, this.castAnimTimer - simDt);
    this.ultimateBusyTimer = Math.max(0, this.ultimateBusyTimer - simDt);

    if (this.comboTimer > 0) {
      this.comboTimer -= simDt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    if (this.mode === 'arena' && !this.domainActive) {
      this.energy = Math.min(PLAYER_MAX_ENERGY, this.energy + simDt * 3.6);
    }

    // Consume buffered spell input on the first ready frame so rapid clicks never drop!
    if (this.bufferedSpell && this.bufferedSpellTimer > 0) {
      this.bufferedSpellTimer -= dt;
      if (this.bufferedSpellTimer <= 0) {
        this.bufferedSpell = null;
      } else if (!this.chargingSpell) {
        const queued = this.bufferedSpell;
        if (
          canCastSpell({
            spell: queued,
            sorcererClass: this.sorcererClass,
            energy: this.energy,
            cooldownRemaining: this.cooldowns[queued],
            mode: this.mode,
            domainActive: this.domainActive,
            fugaBusy: this.ultimateBusyTimer > 0,
          })
        ) {
          this.bufferedSpell = null;
          this.bufferedSpellTimer = 0;
          this.executeSpell(queued, 1, false);
        }
      }
    }

    // Update Hold-to-Charge Progression & Live 3D Aim Path Preview
    if (this.chargingSpell) {
      const spec = getSpellSpec(this.sorcererClass, this.chargingSpell);
      const prevProgress = computeChargeTier(this.chargeElapsed, spec.maxChargeTime).progress;
      const wasInBlackFlash = isBlackFlashProgress(prevProgress);
      // Charge ticks cleanly in real-time (not slowed to a crawl by 0.1x inspector)
      this.chargeElapsed += dt;
      const chargeInfo = computeChargeTier(this.chargeElapsed, spec.maxChargeTime);
      if (chargeInfo.tier > this.chargeTier) {
        this.chargeTier = chargeInfo.tier;
        this.audio.playChargeTick(chargeInfo.tier, this.sorcererClass === 'void');
        this.trauma = Math.min(1, this.trauma + 0.08 * chargeInfo.tier);
      }
      const progress = chargeInfo.progress;
      if (isBlackFlashProgress(progress) !== wasInBlackFlash) {
        this.emitHudSnapshot();
      }
      const previewTarget = this.getResolvedAimTarget(this.chargingSpell === 'fuga' ? 14 : 11);
      this.vfx.updateChargePreview(
        true,
        this.playerPos,
        previewTarget,
        this.chargeTier,
        progress,
        this.sorcererClass,
        this.chargingSpell,
        dt,
        this.domainActive,
      );
      if (this.sorcererClass === 'void' && this.chargingSpell === 'fuga') {
        const fwdX = Math.sin(this.playerYaw);
        const fwdZ = Math.cos(this.playerYaw);
        this.lensWorldPos.set(this.playerPos.x + fwdX * 1.55, 2.05, this.playerPos.z + fwdZ * 1.55);
        this.lensStrength = Math.max(this.lensStrength, 0.36 + progress * 0.52);
      }
      if (this.chargeTier >= 2 || this.chargingSpell === 'fuga') {
        this.speedLines = Math.max(this.speedLines, 0.24 + progress * 0.48);
      }
    } else {
      this.vfx.updateChargePreview(
        false,
        this.playerPos,
        this.aimWorld,
        1,
        0,
        this.sorcererClass,
        null,
        dt,
        this.domainActive,
      );
    }

    this.updatePlayer(simDt);
    this.updateDomain(simDt);
    this.updateSpawning(simDt);
    this.updateEnemies(simDt);
    this.updateProjectiles(simDt);

    // Update Black Flash Zone timer, Resonance Zones & Escalating Cataclysm Storm
    if (this.zoneRemaining > 0) {
      this.zoneRemaining = Math.max(0, this.zoneRemaining - simDt);
      if (this.zoneRemaining <= 0) this.blackFlashStreak = 0;
    }
    for (let i = this.resonanceZones.length - 1; i >= 0; i--) {
      this.resonanceZones[i].remaining -= simDt;
      if (this.resonanceZones[i].remaining <= 0) {
        this.resonanceZones.splice(i, 1);
      }
    }
    this.skyLightningFlash = Math.max(0, this.skyLightningFlash - dt * 3.8);
    if (this.cataclysmLevel >= 0.52) {
      this.skyStormTimer -= simDt;
      if (this.skyStormTimer <= 0) {
        this.skyStormTimer = this.cataclysmLevel >= 0.82 ? 1.85 + Math.random() * 1.4 : 3.4 + Math.random() * 2.2;
        const strikeAng = Math.random() * Math.PI * 2;
        const strikeR = 16.5 + Math.random() * 12.5;
        this.spectacle.spawnSkyLightning(
          Math.cos(strikeAng) * strikeR,
          Math.sin(strikeAng) * strikeR,
          this.sorcererClass,
        );
        this.skyLightningFlash = 1.0;
        this.audio.playSkyThunder();
        this.trauma = Math.min(1, this.trauma + 0.14);
      }
    }

    // Live 12 Hz hand-inked cursed-energy / flame aura cloak around the Sorcerer
    const auraIntensity = this.domainActive
      ? 1.08
      : this.chargingSpell === 'fuga' || this.zoneRemaining > 0
        ? 1.05
        : this.chargingSpell
          ? 0.72
          : 0.38;
    this.vfx.updateSorcererAura(this.playerPos, this.sorcererClass, auraIntensity, simDt);

    // VFX runs at simDt so Sandbox 0.1x inspector slows explosions, GPU embers, debris & lightning!
    this.vfx.update(simDt);
    this.spectacle.update(simDt);
    this.updateGameplayCamera(dt);

    this.aimMarker.position.set(this.aimWorld.x, 0.06, this.aimWorld.z);
    this.aimMarker.rotation.y += dt * 1.6;

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private updatePlayer(dt: number): void {
    let moveX = 0;
    let moveZ = 0;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) moveZ -= 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) moveZ += 1;
    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) moveX -= 1;
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) moveX += 1;

    const hasMove = moveX !== 0 || moveZ !== 0;
    if (hasMove) {
      const len = Math.hypot(moveX, moveZ);
      moveX /= len;
      moveZ /= len;
    }

    if (this.bufferedDashTimer > 0) {
      this.bufferedDashTimer -= dt;
      if (this.cooldowns.dash <= 0 && this.dashTimer <= 0) {
        this.bufferedDashTimer = 0;
        this.cooldowns.dash = DASH_COOLDOWN;
        this.dashTimer = 0.2;
        this.invulnTimer = Math.max(this.invulnTimer, 0.28);
        if (hasMove) {
          this.dashDir.set(moveX, 0, moveZ);
        } else {
          this.dashDir.set(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
        }
        this.audio.playDash();
        this.vfx.spawnDashAfterimage(this.playerPos, this.playerYaw, this.sorcererClass);
        this.speedLines = Math.max(this.speedLines, 0.82);
        this.targetFov = 52;
      }
    }

    const baseSpeed = this.chargingSpell === 'fuga' ? 4.8 : this.chargingSpell ? 7.2 : 10.6;
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.dashGhostTimer -= dt;
      if (this.dashGhostTimer <= 0) {
        this.dashGhostTimer = 0.042;
        this.spectacle.spawnDashAfterimage(
          this.playerPos,
          this.playerYaw,
          this.sorcererClass,
          this.domainActive,
          this.zoneRemaining > 0,
        );
      }
      this.playerVel.copy(this.dashDir).multiplyScalar(25.5);
      if (this.dashTimer <= 0) {
        this.targetFov = 48;
      }
    } else {
      const targetVx = moveX * baseSpeed;
      const targetVz = moveZ * baseSpeed;
      const dampRate = hasMove ? 14 : 12;
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, targetVx, dampRate, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, targetVz, dampRate, dt);
    }

    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;
    const clamped = clampToArena(this.playerPos.x, this.playerPos.z, 1.3);
    this.playerPos.x = clamped.x;
    this.playerPos.z = clamped.z;

    const speedMag = Math.hypot(this.playerVel.x, this.playerVel.z);
    this.walkDistance += speedMag * dt;

    const dx = this.aimWorld.x - this.playerPos.x;
    const dz = this.aimWorld.z - this.playerPos.z;
    if (dx * dx + dz * dz > 0.25) {
      const desiredYaw = Math.atan2(dx, dz);
      let diff = desiredYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * (1 - Math.exp(-16 * dt));
    }

    this.sorcerer.root.position.copy(this.playerPos);
    this.sorcerer.root.rotation.y = this.playerYaw;
    const gaitBob = Math.sin(this.walkDistance * 2.4) * Math.min(0.11, speedMag * 0.012);
    const levitateY =
      this.domainActive
        ? 0.24 + Math.sin(this.totalTime * 3.2) * 0.08
        : this.chargingSpell === 'fuga'
          ? 0.32
          : 0;
    this.sorcerer.bodyGroup.position.y = Math.max(0, gaitBob) + levitateY;

    const stretch = this.dashTimer > 0 ? 1.18 : 1.0;
    const squash = this.dashTimer > 0 ? 0.88 : 1.0;
    this.sorcerer.bodyGroup.scale.x = THREE.MathUtils.damp(this.sorcerer.bodyGroup.scale.x, squash, 14, dt);
    this.sorcerer.bodyGroup.scale.y = THREE.MathUtils.damp(this.sorcerer.bodyGroup.scale.y, stretch, 14, dt);
    this.sorcerer.bodyGroup.scale.z = THREE.MathUtils.damp(this.sorcerer.bodyGroup.scale.z, squash, 14, dt);

    // Expressive dual-arm casting poses & hand-seal mudras
    const isUltimatePose = this.chargingSpell === 'fuga' || this.ultimateBusyTimer > 0;
    const castPose = this.castAnimTimer > 0 || this.chargingSpell !== null ? -1.18 : 0;
    this.sorcerer.rightArm.rotation.x = THREE.MathUtils.damp(
      this.sorcerer.rightArm.rotation.x,
      isUltimatePose ? -1.45 : castPose,
      16,
      dt,
    );
    this.sorcerer.leftArm.rotation.x = THREE.MathUtils.damp(
      this.sorcerer.leftArm.rotation.x,
      isUltimatePose ? -1.35 : castPose * 0.45,
      14,
      dt,
    );

    const spinRate = this.domainActive ? 3.5 : this.chargingSpell ? 2.8 : 1.1;
    this.sorcerer.haloRing.rotation.z += dt * spinRate;
    this.sorcerer.haloRing2.rotation.z -= dt * spinRate * 1.35;
    this.sorcerer.catalystGroup.rotation.y += dt * (spinRate * 1.6);
    this.sorcerer.groundSigil.rotation.y -= dt * (spinRate * 0.75);

    // Billowing Cursed-Energy Cloak Ribbons react to velocity, charging & Domain energy
    const billowBoost = Math.min(1.0, speedMag / 12.0) + (this.chargingSpell ? 0.55 : 0) + (this.domainActive ? 0.45 : 0);
    for (let r = 0; r < this.sorcerer.cloakRibbons.length; r++) {
      const rib = this.sorcerer.cloakRibbons[r];
      const wave = Math.sin(this.totalTime * (5.2 + billowBoost * 3.5) + r * 1.4);
      rib.rotation.x = 0.28 + billowBoost * 0.42 + wave * 0.18;
      rib.rotation.z = (r < 2 ? -1 : 1) * (0.14 + billowBoost * 0.14) + Math.cos(this.totalTime * 4.4 + r) * 0.12;
    }

    // Converging Hand-Seal Mudra Core + 3D Contracting Black Flash Timing Ring
    const chargeProgress = this.chargingSpell
      ? Math.min(1, this.chargeElapsed / Math.max(0.01, getSpellSpec(this.sorcererClass, this.chargingSpell).maxChargeTime))
      : 0;
    const inBf = this.chargingSpell !== null && isBlackFlashProgress(chargeProgress);
    const mudraActive = this.chargingSpell !== null || this.cinemaShot === 'domainCloseUp';
    this.sorcerer.handSealCore.visible = mudraActive;
    if (mudraActive) {
      const sc = this.cinemaShot === 'domainCloseUp' ? 1.45 : 0.45 + chargeProgress * 1.35;
      this.sorcerer.handSealCore.scale.setScalar(sc);
      this.sorcerer.handSealCore.rotation.y += dt * 9.0;
      this.sorcerer.handSealCore.rotation.x += dt * 6.5;
      const mMat = this.sorcerer.handSealCore.material as THREE.MeshBasicMaterial;
      mMat.opacity = inBf ? 0.98 : 0.68;
      mMat.color.setHex(inBf ? 0xff1638 : this.sorcererClass === 'void' ? 0x88e6ff : 0xffc85a);
    }

    this.sorcerer.blackFlashRing.visible = this.chargingSpell !== null;
    if (this.chargingSpell !== null) {
      // Smoothly contracts toward sorcerer palms — snaps bright crimson-gold inside Black Flash sweet spot!
      const ringScale = Math.max(0.75, 2.75 - chargeProgress * 2.0);
      this.sorcerer.blackFlashRing.scale.set(ringScale, 1, ringScale);
      this.sorcerer.blackFlashRing.rotation.z += dt * (inBf ? 11 : 3.2);
      const rMat = this.sorcerer.blackFlashRing.material as THREE.MeshBasicMaterial;
      rMat.opacity = inBf ? 0.96 : 0.34 + chargeProgress * 0.36;
      rMat.color.setHex(inBf ? 0xff1438 : this.sorcererClass === 'void' ? 0x5cd8ff : 0xffb848);
    }

    // "In The Zone" Black Flash Spatial Aura Shards orbiting the Sorcerer
    this.sorcerer.zoneAuraGroup.visible = this.zoneRemaining > 0;
    if (this.zoneRemaining > 0) {
      this.sorcerer.zoneAuraGroup.rotation.y += dt * (3.8 + this.blackFlashStreak * 0.9);
      this.sorcerer.zoneAuraGroup.rotation.z = Math.sin(this.totalTime * 5.0) * 0.14;
      const zScale = 0.95 + Math.sin(this.totalTime * 11.0) * 0.08 + this.blackFlashStreak * 0.06;
      this.sorcerer.zoneAuraGroup.scale.setScalar(zScale);
    }
  }

  private updateDomain(dt: number): void {
    // Advance unified world shader clock with simTime so cooling ground trenches slow cleanly in 0.1x!
    this.worldUniforms.uDomainTime.value = this.simTime;
    this.world.skyMaterial.uniforms.uTime.value = this.simTime;
    this.world.skyMaterial.uniforms.uCataclysm.value = this.cataclysmLevel;
    this.world.skyMaterial.uniforms.uLightningFlash.value = this.skyLightningFlash;
    this.world.voidDiskMaterial.uniforms.uTime.value = this.simTime;
    this.world.tickAtmosphere(this.simTime, this.cataclysmLevel);

    if (this.domainActive) {
      this.domainRemaining -= dt;
      this.domainRadius = THREE.MathUtils.damp(this.domainRadius, 92, 6.2, dt);
      this.domainBlend = THREE.MathUtils.damp(this.domainBlend, 1, 6.8, dt);

      if (this.domainType === 'void') {
        this.voidMonumentHeight = THREE.MathUtils.damp(this.voidMonumentHeight, 0, 6.8, dt);
        this.world.voidMonument.position.y = this.voidMonumentHeight;
        this.world.tickVoidRealm(this.simTime, this.domainBlend);

        // Ambient Unlimited Void cosmic light-rain threads & drifting mirror shards!
        this.domainRainTimer -= dt;
        if (this.domainRainTimer <= 0) {
          this.domainRainTimer = this.isSoftwareGl ? 0.24 : 0.13;
          this.vfx.spawnVoidRainThread(this.playerPos);
        }
        if (this.lensStrength < 0.24) {
          this.lensWorldPos.set(0, 12.6 + this.voidMonumentHeight, -24);
          this.lensStrength = 0.24;
        }
      } else {
        this.shrineHeight = THREE.MathUtils.damp(this.shrineHeight, 0, 6.8, dt);
        this.world.shrineMonument.position.y = this.shrineHeight;
        this.world.tickShrineRealm(this.simTime, this.domainBlend);

        // Ambient Shrine of Ash rising volcanic cinders & mid-air crimson Dismantle glints!
        this.shrineAshTimer -= dt;
        if (this.shrineAshTimer <= 0) {
          this.shrineAshTimer = this.isSoftwareGl ? 0.24 : 0.12;
          this.vfx.spawnShrineAshDrift(this.playerPos);
        }
      }

      // Sure-Hit Domain Barrage (Shrine of Ash crimson slashes OR Unlimited Void crystalline fractures)
      this.domainSlashTimer -= dt;
      if (this.domainSlashTimer <= 0) {
        this.domainSlashTimer = 0.25;
        const alive = this.enemies.filter((e) => e.state !== 'dying');
        const domDmg = getSpellSpec(this.domainType, 'domain').damage;
        if (alive.length > 0) {
          const hitCount = Math.min(3, alive.length);
          if (this.domainType === 'void') this.audio.playVoidFracture();
          else this.audio.playDomainSlash();
          for (let i = 0; i < hitCount; i++) {
            const t = alive[Math.floor(Math.random() * alive.length)];
            this.vfx.spawnDomainSlash(t.pos, this.domainType);
            this.vfx.spawnDomainSlash(t.pos, this.domainType);
            this.damageEnemy(
              t,
              domDmg,
              _vecB.set((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3),
              false,
            );
          }
        } else {
          this.vfx.spawnDomainSlash(
            new THREE.Vector3((Math.random() - 0.5) * 20, 0, (Math.random() - 0.5) * 20),
            this.domainType,
          );
        }
      }

      if (this.domainRemaining <= 0) {
        this.domainActive = false;
        this.domainRemaining = 0;
        this.audio.playDomainShatter();
        this.triggerImpactFrame(0.055);
        this.chromaticKick = Math.max(this.chromaticKick, 0.014);
        this.trauma = Math.min(1, this.trauma + 0.45);
      }
    } else {
      this.domainBlend = THREE.MathUtils.damp(this.domainBlend, 0, 4.2, dt);
      this.domainRadius = THREE.MathUtils.damp(this.domainRadius, 0, 5.5, dt);
      this.shrineHeight = THREE.MathUtils.damp(this.shrineHeight, -32, 3.5, dt);
      this.world.shrineMonument.position.y = this.shrineHeight;
      if (this.world.shrineMonument.visible) {
        this.world.tickShrineRealm(this.simTime, this.domainBlend);
      }
      if (this.shrineHeight < -30) this.world.shrineMonument.visible = false;

      this.voidMonumentHeight = THREE.MathUtils.damp(this.voidMonumentHeight, -34, 3.5, dt);
      this.world.voidMonument.position.y = this.voidMonumentHeight;
      if (this.world.voidMonument.visible) {
        this.world.tickVoidRealm(this.simTime, this.domainBlend);
      }
      if (this.voidMonumentHeight < -32) this.world.voidMonument.visible = false;
    }

    // Smoothly sink normal outer cliffs & north torii gate during Domain Expansion so 3D realms own the horizon cleanly!
    this.world.rocks.position.y = -this.domainBlend * 22;
    if (this.world.toriiGates[0]) {
      this.world.toriiGates[0].position.y = -this.domainBlend * 14;
    }

    this.worldUniforms.uDomainRadius.value = this.domainRadius;
    this.worldUniforms.uDomainIntensity.value = this.domainBlend;
    this.world.skyMaterial.uniforms.uDomainBlend.value = this.domainBlend;

    const targetFog = this.domainType === 'void' ? _fogVoidDomain : _fogPyroDomain;
    const targetKey = this.domainType === 'void' ? _keyVoidDomain : _keyPyroDomain;
    const targetHemi = this.domainType === 'void' ? _hemiVoidDomain : _hemiPyroDomain;

    this.fog.color.copy(_fogNormal).lerp(targetFog, this.domainBlend);
    this.keyLight.color.copy(_keyNormal).lerp(targetKey, this.domainBlend);
    this.hemiLight.color.copy(_hemiSkyNormal).lerp(targetHemi, this.domainBlend);

    // Exorbitant Spell Atmospheric Eclipse / Cosmos Takeover:
    // Smoothly shifts arena fog, rim lighting & skylight so towering sky pillars, GLSL mandalas & black holes dominate the frame!
    if (this.atmoBlend > 0.005) {
      const sFog =
        this.atmoSurgeStyle === 'void'
          ? _fogSurgeVoid
          : this.atmoSurgeStyle === 'red'
            ? _fogSurgeRed
            : _fogSurgePyro;
      const sKey =
        this.atmoSurgeStyle === 'void'
          ? _keySurgeVoid
          : this.atmoSurgeStyle === 'red'
            ? _keySurgeRed
            : _keySurgePyro;
      const sHemi =
        this.atmoSurgeStyle === 'void'
          ? _hemiSurgeVoid
          : this.atmoSurgeStyle === 'red'
            ? _hemiSurgeRed
            : _hemiSurgePyro;
      const sRim =
        this.atmoSurgeStyle === 'void'
          ? _rimVoid
          : this.atmoSurgeStyle === 'red'
            ? _rimSurgeRed
            : _rimPyro;

      const sb = this.atmoBlend * 0.92;
      this.fog.color.lerp(sFog, sb);
      this.keyLight.color.lerp(sKey, sb * 0.85);
      this.hemiLight.color.lerp(sHemi, sb * 0.92);
      _tmpColorA.copy(this.sorcererClass === 'void' ? _rimVoid : _rimPyro).lerp(sRim, sb);
      this.rimLight.color.copy(_tmpColorA);
      this.rimLight.intensity = 1.55 + this.atmoBlend * 1.85;
      this.keyLight.intensity = 2.15 - this.atmoBlend * 0.78;
      this.hemiLight.intensity = 1.05 - this.atmoBlend * 0.44;
    } else {
      this.rimLight.intensity = 1.55;
      this.keyLight.intensity = 2.15;
      this.hemiLight.intensity = 1.05;
    }
    (this.scene.background as THREE.Color).copy(this.fog.color);
  }

  private updateSpawning(dt: number): void {
    const aliveCount = this.enemies.filter((e) => e.state !== 'dying').length;

    if (this.mode === 'sandbox') {
      if (aliveCount < 3) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this.spawnTimer = 1.8;
          this.spawnSandboxCluster();
        }
      }
      return;
    }

    if (this.pendingSpawns.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && aliveCount < 14) {
        const nextType = this.pendingSpawns.shift()!;
        this.spawnEnemy(nextType);
        this.spawnTimer = this.currentWaveInterval;
      }
    } else if (aliveCount === 0) {
      this.waveClearDelay += dt;
      if (this.waveClearDelay >= 1.75) {
        this.hp = Math.min(PLAYER_MAX_HP, this.hp + 15);
        this.beginWave(this.wave + 1);
      }
    }
  }

  private updateEnemies(dt: number): void {
    // Unlimited Void applies 0.22x cosmic time dilation to all enemies!
    const enemyTimeScale = getEnemyDomainTimeScale(this.domainActive, this.domainType);
    const eDt = dt * enemyTimeScale;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer -= dt;
        if (e.hitFlashTimer <= 0) {
          for (const mat of e.rig.hitFlashMaterials) {
            mat.emissive.copy(_blackColor);
            mat.emissiveIntensity = 0;
          }
        }
      }

      if (e.state === 'dying') {
        e.stateTimer -= dt;
        const t = Math.max(0, e.stateTimer / 0.36);
        e.rig.root.scale.setScalar(Math.max(0.01, t));
        e.rig.root.rotation.y += dt * 10;
        if (e.stateTimer <= 0) {
          this.scene.remove(e.rig.root);
          disposeEnemyRig(e.rig);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.rig.hpBarBg.visible) {
        e.rig.hpBarBg.quaternion.copy(this.camera.quaternion);
      }

      const toPlayerX = this.playerPos.x - e.pos.x;
      const toPlayerZ = this.playerPos.z - e.pos.z;
      const dist = Math.hypot(toPlayerX, toPlayerZ);
      const dirX = dist > 0.001 ? toPlayerX / dist : 0;
      const dirZ = dist > 0.001 ? toPlayerZ / dist : 1;

      e.attackCooldown = Math.max(0, e.attackCooldown - eDt);

      // Soft separation between enemies
      let sepX = 0;
      let sepZ = 0;
      for (let j = 0; j < this.enemies.length; j++) {
        if (i === j) continue;
        const other = this.enemies[j];
        if (other.state === 'dying') continue;
        const dx = e.pos.x - other.pos.x;
        const dz = e.pos.z - other.pos.z;
        const dSq = dx * dx + dz * dz;
        const minSep = e.radius + other.radius + 0.55;
        if (dSq > 0.0001 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const push = (minSep - d) / minSep;
          sepX += (dx / d) * push * 5.2;
          sepZ += (dz / d) * push * 5.2;
        }
      }

      const teleMat = e.rig.telegraphRing.material as THREE.MeshBasicMaterial;

      if (e.state === 'approach') {
        teleMat.opacity = 0;
        const preferredRange = e.archetype === 'sentinel' ? 12.5 : e.archetype === 'overlord' ? 5.2 : 3.2;

        if (dist > preferredRange) {
          e.vel.x = THREE.MathUtils.damp(e.vel.x, dirX * e.speed + sepX, 6, eDt);
          e.vel.z = THREE.MathUtils.damp(e.vel.z, dirZ * e.speed + sepZ, 6, eDt);
        } else {
          // Strafe smoothly while waiting for attack token
          e.vel.x = THREE.MathUtils.damp(e.vel.x, -dirZ * e.strafeSign * e.speed * 0.55 + sepX, 6, eDt);
          e.vel.z = THREE.MathUtils.damp(e.vel.z, dirX * e.strafeSign * e.speed * 0.55 + sepZ, 6, eDt);
        }

        const attackRange = e.archetype === 'sentinel' ? 16.5 : e.archetype === 'overlord' ? 7.5 : 4.8;
        if (dist <= attackRange && e.attackCooldown <= 0) {
          if (canAcquireAttackToken(this.activeAttackTokenCount())) {
            e.hasAttackToken = true;
            e.state = 'telegraph';
            e.stateTimer = e.archetype === 'overlord' ? 0.65 : e.archetype === 'golem' ? 0.58 : 0.42;
            e.chargeDir.set(dirX, 0, dirZ);
            this.audio.playTelegraph();
          }
        }
      } else if (e.state === 'telegraph') {
        e.vel.x = THREE.MathUtils.damp(e.vel.x, 0, 12, eDt);
        e.vel.z = THREE.MathUtils.damp(e.vel.z, 0, 12, eDt);
        e.stateTimer -= eDt;
        teleMat.opacity = 0.55 + Math.sin(this.totalTime * 28) * 0.35;
        const baseTeleScale = (e.rig.telegraphRing.userData.baseScale as number) || 1;
        e.rig.telegraphRing.scale.setScalar(baseTeleScale * (1 + (1 - Math.max(0, e.stateTimer)) * 0.25));

        if (e.stateTimer <= 0) {
          e.state = 'attack';
          if (e.archetype === 'sentinel') {
            this.spawnEnemyProjectile(e.pos, e.chargeDir, e.damage);
            e.stateTimer = 0.16;
          } else {
            e.stateTimer = e.archetype === 'hound' ? 0.28 : 0.34;
            const lungeSpeed = e.archetype === 'hound' ? 16.5 : e.archetype === 'overlord' ? 13 : 11.5;
            e.vel.set(e.chargeDir.x * lungeSpeed, 0, e.chargeDir.z * lungeSpeed);
          }
        }
      } else if (e.state === 'attack') {
        e.stateTimer -= eDt;
        teleMat.opacity = 0.25;
        if (e.archetype !== 'sentinel' && dist <= e.radius + 1.25) {
          this.hurtPlayer(e.damage);
        }
        if (e.stateTimer <= 0) {
          e.state = 'recover';
          e.stateTimer = 0.48;
          e.hasAttackToken = false;
          e.attackCooldown = 1.2 + Math.random() * 0.8;
        }
      } else if (e.state === 'recover') {
        teleMat.opacity = 0;
        e.vel.x = THREE.MathUtils.damp(e.vel.x, 0, 8, eDt);
        e.vel.z = THREE.MathUtils.damp(e.vel.z, 0, 8, eDt);
        e.stateTimer -= eDt;
        if (e.stateTimer <= 0) {
          e.state = 'approach';
        }
      }

      // Apply knockback & velocity (knockback still slides cleanly!)
      e.pos.x += e.vel.x * (e.hitFlashTimer > 0 ? dt : eDt);
      e.pos.z += e.vel.z * (e.hitFlashTimer > 0 ? dt : eDt);
      const clamped = clampToArena(e.pos.x, e.pos.z, e.radius + 0.5);
      e.pos.set(clamped.x, 0, clamped.z);

      e.yaw = Math.atan2(dirX, dirZ);
      e.rig.root.position.copy(e.pos);
      e.rig.root.rotation.y = e.yaw;
      e.bobPhase += eDt * (e.archetype === 'sentinel' ? 3.5 : 5.5);
      e.rig.bodyGroup.position.y = Math.abs(Math.sin(e.bobPhase)) * (e.archetype === 'sentinel' ? 0.24 : 0.12);
      const spinWheel = e.rig.bodyGroup.userData.spinWheel as THREE.Object3D | undefined;
      if (spinWheel) {
        spinWheel.rotation.z += eDt * (e.archetype === 'golem' ? 0.95 : 1.85);
      }
    }
  }

  private spawnEnemyProjectile(origin: THREE.Vector3, dir: THREE.Vector3, damage: number): void {
    const mesh = new THREE.Mesh(this.enemyBoltGeo, this.enemyBoltMat);
    const startPos = new THREE.Vector3(origin.x, 1.4, origin.z);
    mesh.position.copy(startPos);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      pos: startPos,
      vel: dir.clone().multiplyScalar(15.5),
      damage,
      age: 0,
      maxAge: 2.6,
    });
  }

  private updateProjectiles(dt: number): void {
    const scale = getEnemyDomainTimeScale(this.domainActive, this.domainType);
    const pDt = dt * scale;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += pDt;
      p.pos.addScaledVector(p.vel, pDt);
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.y += pDt * 9;
      p.mesh.rotation.x += pDt * 6;

      const dPlayer = Math.hypot(p.pos.x - this.playerPos.x, p.pos.z - this.playerPos.z);
      if (dPlayer < 1.15) {
        this.hurtPlayer(p.damage);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.age >= p.maxAge || p.pos.length() > ARENA_RADIUS + 4) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  /**
   * Dynamic Sakuga Cinema Camera Director:
   * - Scripted exponential-damped shots for Domain Hand-Seal Close-Up, Ultimate Panorama,
   *   Black Flash Kinetic Punch, and Resonance/Overlord Clash Focus
   * - Respects Cinema Mode ('full' vs 'steady') so controls stay silky smooth
   */
  private updateGameplayCamera(dt: number): void {
    const fullCinema = this.cinemaMode === 'full';
    const isChargingUlt = this.chargingSpell === 'fuga';
    const shotActive = fullCinema && this.cinemaShotTimer > 0 && this.cinemaShot !== 'follow';
    const shotU = shotActive ? 1 - this.cinemaShotTimer / Math.max(0.01, this.cinemaShotDuration) : 0;

    let desiredZoom = isChargingUlt ? -4.2 : this.slowMoTimer > 0 ? -3.4 : 0;
    let desiredRoll = fullCinema
      ? isChargingUlt
        ? 0.036
        : this.slowMoTimer > 0
          ? -0.042
          : 0
      : 0;

    const leadX = (this.aimWorld.x - this.playerPos.x) * 0.16;
    const leadZ = (this.aimWorld.z - this.playerPos.z) * 0.14;

    const dom = this.domainBlend;
    const drama = fullCinema ? this.atmoCamDrama : this.atmoCamDrama * 0.3;
    let desiredX = this.playerPos.x + leadX;
    let camH = (14.4 - dom * 3.8 - drama * 2.1) + (this.camZoomOffset + this.camImpactKick * 0.55) * 0.72;
    let camDist = (20.2 + dom * 3.4 + drama * 1.8) + this.camZoomOffset + this.camImpactKick;
    let desiredZ = this.playerPos.z + camDist + leadZ;
    let lookX = this.playerPos.x + leadX * 0.55;
    let lookY = 2.35 + dom * 3.8 + drama * 2.15;
    let lookZ = this.playerPos.z - (3.6 + dom * 4.8 + drama * 1.8) + leadZ * 0.55;
    let shotFovBonus = 0;

    if (shotActive) {
      // Smooth bell envelope so scripted shots swoop in and glide effortlessly back to gameplay framing
      const env = Math.sin(Math.min(1, shotU) * Math.PI);
      if (this.cinemaShot === 'domainCloseUp') {
        const orbitAngle = -0.65 + shotU * 1.35;
        const closeR = 6.2 + shotU * 5.2;
        const cx = this.playerPos.x + Math.sin(orbitAngle) * closeR;
        const cy = 3.4 + shotU * 4.2;
        const cz = this.playerPos.z + Math.cos(orbitAngle) * closeR;
        desiredX = THREE.MathUtils.lerp(desiredX, cx, env * 0.92);
        camH = THREE.MathUtils.lerp(camH, cy, env * 0.92);
        desiredZ = THREE.MathUtils.lerp(desiredZ, cz, env * 0.92);
        lookX = THREE.MathUtils.lerp(lookX, this.playerPos.x, env * 0.85);
        lookY = THREE.MathUtils.lerp(lookY, 2.0 + shotU * 3.4, env * 0.85);
        lookZ = THREE.MathUtils.lerp(lookZ, this.playerPos.z - 1.2, env * 0.85);
        desiredRoll = 0.082 * env;
        shotFovBonus = 7.5 * env;
      } else if (this.cinemaShot === 'ultimatePanorama') {
        const panX = THREE.MathUtils.lerp(this.playerPos.x, this.cinemaFocusPos.x, 0.35) + Math.sin(shotU * Math.PI) * 5.8;
        const panY = 8.4 + dom * 0.8;
        const panZ = Math.max(this.playerPos.z, this.cinemaFocusPos.z) + 25.5;
        desiredX = THREE.MathUtils.lerp(desiredX, panX, env * 0.82);
        camH = THREE.MathUtils.lerp(camH, panY, env * 0.82);
        desiredZ = THREE.MathUtils.lerp(desiredZ, panZ, env * 0.82);
        lookX = THREE.MathUtils.lerp(lookX, this.cinemaFocusPos.x, env * 0.65);
        lookY = THREE.MathUtils.lerp(lookY, 5.8, env * 0.78);
        lookZ = THREE.MathUtils.lerp(lookZ, this.cinemaFocusPos.z, env * 0.65);
        desiredRoll = -0.052 * env;
        shotFovBonus = 9.0 * env;
      } else if (this.cinemaShot === 'blackFlashPunch') {
        const midX = (this.playerPos.x + this.cinemaFocusPos.x) * 0.5;
        const midZ = (this.playerPos.z + this.cinemaFocusPos.z) * 0.5;
        desiredX = THREE.MathUtils.lerp(desiredX, midX - 4.8, env * 0.78);
        camH = THREE.MathUtils.lerp(camH, 8.6, env * 0.78);
        desiredZ = THREE.MathUtils.lerp(desiredZ, midZ + 13.8, env * 0.78);
        lookX = THREE.MathUtils.lerp(lookX, this.cinemaFocusPos.x, env * 0.72);
        lookY = THREE.MathUtils.lerp(lookY, 2.4, env * 0.72);
        lookZ = THREE.MathUtils.lerp(lookZ, this.cinemaFocusPos.z, env * 0.72);
        desiredRoll = -0.092 * env;
        shotFovBonus = 6.5 * env;
      } else if (this.cinemaShot === 'clashFocus') {
        desiredX = THREE.MathUtils.lerp(desiredX, this.cinemaFocusPos.x + 3.8, env * 0.62);
        camH = THREE.MathUtils.lerp(camH, 10.6, env * 0.62);
        desiredZ = THREE.MathUtils.lerp(desiredZ, this.cinemaFocusPos.z + 16.4, env * 0.62);
        lookX = THREE.MathUtils.lerp(lookX, this.cinemaFocusPos.x, env * 0.58);
        lookZ = THREE.MathUtils.lerp(lookZ, this.cinemaFocusPos.z, env * 0.58);
        desiredRoll = 0.058 * env;
        shotFovBonus = 4.5 * env;
      }
    }

    if (!fullCinema) {
      desiredZoom *= 0.35;
    }

    this.camZoomOffset = THREE.MathUtils.damp(this.camZoomOffset, desiredZoom, 6.5, dt);
    this.camDutchRoll = THREE.MathUtils.damp(this.camDutchRoll, desiredRoll, 8.5, dt);

    const posDamp = shotActive ? 9.5 : 6.5;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredX, posDamp, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, camH, posDamp, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredZ, posDamp, dt);

    // Smooth low-frequency cinematic harmonic recoil
    const shake = this.trauma * this.trauma * (fullCinema ? 1.0 : 0.45);
    const tCam = this.totalTime;
    const shakeX = (Math.sin(tCam * 11.5) * 0.52 + Math.cos(tCam * 7.1) * 0.28) * shake;
    const shakeY = (Math.cos(tCam * 9.8) * 0.44 + Math.sin(tCam * 6.3) * 0.22) * shake;

    this.camera.lookAt(lookX + shakeX, lookY + shakeY, lookZ);
    this.camera.rotation.z += this.camDutchRoll + Math.sin(tCam * 8.4) * 0.018 * shake;

    const baseFov = this.targetFov + dom * 6.5 + drama * 3.5 + shotFovBonus;
    const chargeFov = isChargingUlt ? baseFov - 4.0 : baseFov;
    const nextFov = THREE.MathUtils.damp(this.camera.fov, chargeFov, 7, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private renderFrame(): void {
    if (this.useHdrPipeline && this.composer && this.satsueiPass) {
      _projVec.copy(this.blastWorldPos).project(this.camera);
      const u = THREE.MathUtils.clamp(_projVec.x * 0.5 + 0.5, 0.05, 0.95);
      const v = THREE.MathUtils.clamp(_projVec.y * 0.5 + 0.5, 0.05, 0.95);

      _projVec.copy(this.lensWorldPos).project(this.camera);
      const lu = THREE.MathUtils.clamp(_projVec.x * 0.5 + 0.5, 0.05, 0.95);
      const lv = THREE.MathUtils.clamp(_projVec.y * 0.5 + 0.5, 0.05, 0.95);

      const uniforms = this.satsueiPass.uniforms;
      uniforms.uTime.value = this.totalTime;
      uniforms.uChromatic.value = this.chromaticKick;
      uniforms.uImpactFrame.value = this.impactFrameTimer > 0 ? 1.0 : 0.0;
      uniforms.uImpactInvert.value = this.impactInvert ? 1.0 : 0.0;
      uniforms.uBlackFlashMode.value = this.blackFlashImpactTimer > 0 ? 1.0 : 0.0;
      uniforms.uLowHp.value = this.hp < 35 && this.mode === 'arena' ? 1 - this.hp / 35 : 0;
      uniforms.uDomainTint.value = this.domainBlend;
      uniforms.uDomainStyle.value = this.domainType === 'void' ? 1.0 : 0.0;
      uniforms.uBlastScreenUv.value.set(u, v);
      uniforms.uShockwaveProgress.value = this.shockwaveProgress;
      uniforms.uShockwaveStrength.value = this.shockwaveStrength;
      uniforms.uGodRayStrength.value = this.godRayStrength;
      uniforms.uDarkenWorld.value = this.darkenWorld;
      uniforms.uLensScreenUv.value.set(lu, lv);
      uniforms.uLensStrength.value = this.lensStrength;
      uniforms.uHeatHaze.value = this.heatHaze;
      uniforms.uSpeedLines.value = this.speedLines;
      // Dynamically drive anamorphic flares only during high-energy surges so idle frames skip 8 taps/px
      uniforms.uAnamorphicStrength.value = Math.min(
        0.62,
        this.godRayStrength * 0.95 + this.shockwaveStrength * 0.65 + this.chromaticKick * 16.0,
      );
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private emitHudSnapshot(): void {
    const aliveCount = this.enemies.filter((e) => e.state !== 'dying').length + this.pendingSpawns.length;
    const chargeProgress = this.chargingSpell
      ? Math.min(
          1,
          this.chargeElapsed / Math.max(0.01, getSpellSpec(this.sorcererClass, this.chargingSpell).maxChargeTime),
        )
      : 0;
    const destroyedProps = this.world.destructibleProps.reduce((acc, p) => acc + (p.destroyed ? 1 : 0), 0);

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      sorcererClass: this.sorcererClass,
      cinemaMode: this.cinemaMode,
      graphicsMode: this.graphicsMode,
      hp: Math.round(this.hp),
      maxHp: PLAYER_MAX_HP,
      energy: Math.round(this.energy),
      maxEnergy: PLAYER_MAX_ENERGY,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      wave: this.wave,
      kills: this.kills,
      combo: this.combo,
      blackFlashStreak: this.blackFlashStreak,
      zoneRemaining: this.zoneRemaining,
      cataclysmLevel: this.cataclysmLevel,
      cataclysmStage: computeCataclysmStage(this.cataclysmLevel),
      destroyedProps,
      totalProps: this.world.destructibleProps.length,
      domainActive: this.domainActive,
      domainType: this.domainType,
      domainRemaining: this.domainRemaining,
      domainDuration: DOMAIN_DURATION,
      ultimateBusy: this.ultimateBusyTimer > 0,
      charge: {
        active: this.chargingSpell !== null,
        spell: this.chargingSpell,
        progress: chargeProgress,
        tier: this.chargeTier,
        inBlackFlashWindow: this.chargingSpell !== null && isBlackFlashProgress(chargeProgress),
      },
      cooldowns: { ...this.cooldowns },
      timeScalePreset: this.timeScalePreset,
      muted: this.audio.isMuted(),
      impactFlashSeq: this.impactFlashSeq,
      impactInvert: this.impactInvert,
      inkFlashPhase: this.inkFlashPhase,
      callout: this.currentCallout,
      cutIn: this.currentCutIn,
      enemiesRemaining: aliveCount,
      elapsedTime: this.elapsedRunTime,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.unbindEvents();
    this.resizeObserver.disconnect();
    this.clearEntities();
    this.vfx.dispose();
    this.spectacle.dispose();
    this.hdrTarget?.dispose();
    this.composer?.dispose();
    this.noiseTex.dispose();
    this.magicCircleTex.dispose();
    this.enemyBoltGeo.dispose();
    this.enemyBoltMat.dispose();
    this.aimMarker.geometry.dispose();
    (this.aimMarker.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
