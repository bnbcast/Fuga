import * as THREE from 'three';

export const MAX_TRENCHES = 8;

/**
 * Shared GLSL procedural noise + cellular Voronoi chunk for 100% math-driven
 * razor-sharp 4K/8K fragment shader VFX (Pillar 2 & Pillar 3).
 */
export const GLSL_PROCEDURAL_NOISE = `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm3(vec2 p) {
    float v = 0.0;
    float amp = 0.55;
    for (int i = 0; i < 3; i++) {
      v += amp * vNoise(p);
      p = p * 2.04 + vec2(17.1, 31.7);
      amp *= 0.48;
    }
    return v;
  }

  float fbm4(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      v += amp * vNoise(p);
      p = p * 2.07 + vec2(19.3, 27.9);
      amp *= 0.48;
    }
    return v;
  }

  float ridged4(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      float n = 1.0 - abs(vNoise(p) * 2.0 - 1.0);
      v += amp * n * n;
      p = p * 2.11 + vec2(13.7, 41.3);
      amp *= 0.48;
    }
    return v;
  }

  float voronoiCell(vec2 p) {
    vec2 n = floor(p);
    vec2 f = fract(p);
    float md = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = vec2(hash21(n + g), hash21(n + g + vec2(13.7, 29.3)));
        vec2 r = g + o - f;
        float d = dot(r, r);
        md = min(md, d);
      }
    }
    return clamp(1.0 - sqrt(md), 0.0, 1.0);
  }
`;

/**
 * Generates a tileable 256x256 procedural noise texture for fast vertex displacement.
 */
export function createPackedNoiseTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const hash = (x: number, y: number, seed: number): number => {
    const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return h - Math.floor(h);
  };
  const valueNoise = (u: number, v: number, freq: number, seed: number): number => {
    const x = u * freq;
    const y = v * freq;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const x0 = ((ix % freq) + freq) % freq;
    const y0 = ((iy % freq) + freq) % freq;
    const x1 = (x0 + 1) % freq;
    const y1 = (y0 + 1) % freq;
    const a = hash(x0, y0, seed);
    const b = hash(x1, y0, seed);
    const c = hash(x0, y1, seed);
    const d = hash(x1, y1, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 =
        valueNoise(u, v, 6, 3) * 0.55 +
        valueNoise(u, v, 12, 7) * 0.3 +
        valueNoise(u, v, 24, 13) * 0.15;
      const streak =
        valueNoise(u, v, 16, 41) * 0.55 + valueNoise(u * 2, v * 0.5, 16, 53) * 0.45;
      const smoke = valueNoise(u, v, 4, 83) * 0.6 + valueNoise(u, v, 10, 97) * 0.4;
      const offset = (y * size + x) * 4;
      data[offset] = Math.round(n1 * 255);
      data[offset + 1] = Math.round(streak * 255);
      data[offset + 2] = Math.round(smoke * 255);
      data[offset + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates ultra-crisp 1024x1024 procedural magic circle texture with double rune rings & fine filigree.
 */
export function createMagicCircleTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'square';

  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(c, c, 468, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c, c, 444, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(c, c, 372, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(c, c, 352, 0, Math.PI * 2);
  ctx.stroke();

  // 72 precision compass ticks + stylized arcane rune glyphs in outer ring
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const major = i % 6 === 0;
    const inner = major ? 378 : i % 2 === 0 ? 410 : 426;
    ctx.lineWidth = major ? 6 : 2.5;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * inner, c + Math.sin(a) * inner);
    ctx.lineTo(c + Math.cos(a) * 442, c + Math.sin(a) * 442);
    ctx.stroke();

    if (i % 3 === 1) {
      ctx.save();
      ctx.translate(c + Math.cos(a) * 408, c + Math.sin(a) * 408);
      ctx.rotate(a + Math.PI / 2);
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-10, -10);
      ctx.lineTo(10, -10);
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 14);
      ctx.moveTo(-8, 6);
      ctx.lineTo(8, 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  const drawPoly = (sides: number, r: number, rot: number, lw: number) => {
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let i = 0; i <= sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      const px = c + Math.cos(a) * r;
      const py = c + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  };

  drawPoly(4, 348, 0, 7);
  drawPoly(4, 348, Math.PI / 4, 7);
  drawPoly(3, 256, -Math.PI / 2, 5.5);
  drawPoly(3, 256, Math.PI / 2, 5.5);

  // 8 orbital satellite seal nodes
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const nx = c + Math.cos(a) * 352;
    const ny = c + Math.sin(a) * 352;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(nx, ny, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(nx, ny, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(c, c, 182, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c, c, 94, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates HD+ 1024x1024 volcanic basalt courtyard PBR texture set:
 * - map (sRGB): Chiseled interlocking obsidian/indigo flagstones, mineral veining, weathered ash, fractures, mossy mortar
 * - bumpMap (Linear): Deep recessed mortar grooves, chiseled bevels, stone grain & jagged hairline cracks
 * - roughnessMap (Linear): Dry rough basalt (0.82) contrasted against rain-slicked reflective puddles (0.20)!
 */
export function createCourtyardTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const hash = (n: number): number => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };

  // Deep recessed mortar bed
  cctx.fillStyle = '#090810';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#1e1e1e';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#e8e8e8';
  rctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const tileH = size / rows;
  const tileW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offsetX = (r % 2) * (tileW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * tileW + offsetX;
      const y = r * tileH;
      const seed = r * 53 + col * 97 + 19;
      const h0 = hash(seed);
      const h1 = hash(seed + 7);
      const h2 = hash(seed + 13);

      // Rich nocturnal volcanic obsidian-indigo basalt mineral tinting (deep velvet shadows!)
      const baseL = 16 + Math.floor(h0 * 14);
      const rCol = baseL + Math.floor(h1 * 6) - 2;
      const gCol = baseL + Math.floor(h2 * 4) - 2;
      const bCol = baseL + 12 + Math.floor(h0 * 12);

      // Subtle directional stone sheen gradient across each chiseled slab
      const grad = cctx.createLinearGradient(x + 4, y + 4, x + tileW - 4, y + tileH - 4);
      grad.addColorStop(0, `rgb(${rCol + 8}, ${gCol + 7}, ${bCol + 14})`);
      grad.addColorStop(0.55, `rgb(${rCol}, ${gCol}, ${bCol})`);
      grad.addColorStop(1, `rgb(${Math.max(8, rCol - 7)}, ${Math.max(8, gCol - 7)}, ${Math.max(12, bCol - 6)})`);
      cctx.fillStyle = grad;
      cctx.fillRect(x + 4, y + 4, tileW - 8, tileH - 8);

      // Raised bevel bump map
      const bBase = 148 + Math.floor(h0 * 48);
      bctx.fillStyle = `rgb(${bBase}, ${bBase}, ${bBase})`;
      bctx.fillRect(x + 6, y + 6, tileW - 12, tileH - 12);
      bctx.strokeStyle = 'rgba(245, 245, 245, 0.45)';
      bctx.lineWidth = 3;
      bctx.strokeRect(x + 6.5, y + 6.5, tileW - 13, tileH - 13);

      // Per-slab roughness variance (polished slate vs rough carved stone)
      const roughVal = 152 + Math.floor(h1 * 68);
      rctx.fillStyle = `rgb(${roughVal}, ${roughVal}, ${roughVal})`;
      rctx.fillRect(x + 5, y + 5, tileW - 10, tileH - 10);

      // Chiseled top/left highlight chamfer & bottom/right shadow lip
      cctx.strokeStyle = 'rgba(185, 200, 245, 0.11)';
      cctx.lineWidth = 2;
      cctx.beginPath();
      cctx.moveTo(x + 5, y + tileH - 6);
      cctx.lineTo(x + 5, y + 5);
      cctx.lineTo(x + tileW - 6, y + 5);
      cctx.stroke();

      cctx.strokeStyle = 'rgba(4, 3, 9, 0.65)';
      cctx.lineWidth = 2.5;
      cctx.beginPath();
      cctx.moveTo(x + tileW - 5, y + 6);
      cctx.lineTo(x + tileW - 5, y + tileH - 5);
      cctx.lineTo(x + 6, y + tileH - 5);
      cctx.stroke();

      // Subtle mineral striations & carved weathered hairline cracks on ~45% of flagstones
      if (h2 > 0.52) {
        let cx = x + 18 + h0 * (tileW - 36);
        let cy = y + 10 + h1 * 28;
        cctx.strokeStyle = 'rgba(6, 5, 12, 0.72)';
        cctx.lineWidth = 1.6;
        bctx.strokeStyle = 'rgba(20, 20, 20, 0.85)';
        bctx.lineWidth = 2.2;
        cctx.beginPath();
        bctx.beginPath();
        cctx.moveTo(cx, cy);
        bctx.moveTo(cx, cy);
        for (let seg = 1; seg <= 5; seg++) {
          cx += (hash(seed + seg * 17) - 0.5) * 34;
          cy += (tileH - 20) / 5;
          cctx.lineTo(cx, cy);
          bctx.lineTo(cx, cy);
        }
        cctx.stroke();
        bctx.stroke();
      }

      // Subtle warm golden-ochre / volcanic iron dust tucked along select mortar corners
      if (h1 > 0.68) {
        const dustG = cctx.createRadialGradient(x + 12, y + 12, 2, x + 12, y + 12, 34);
        dustG.addColorStop(0, 'rgba(115, 76, 54, 0.14)');
        dustG.addColorStop(1, 'rgba(0, 0, 0, 0)');
        cctx.fillStyle = dustG;
        cctx.fillRect(x + 4, y + 4, 48, 48);
      }
    }
  }

  // Subtle rain-slicked specular puddles in roughnessMap (creates gorgeous reflections of spells & lanterns!)
  for (let p = 0; p < 14; p++) {
    const px = hash(p * 37 + 11) * size;
    const py = hash(p * 73 + 29) * size;
    const pr = 42 + hash(p * 19 + 5) * 86;
    const pGrad = rctx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
    pGrad.addColorStop(0, 'rgba(34, 34, 34, 0.85)'); // slick wet stone (~0.14 roughness)
    pGrad.addColorStop(0.55, 'rgba(72, 72, 72, 0.5)');
    pGrad.addColorStop(1, 'rgba(180, 180, 180, 0)');
    rctx.fillStyle = pGrad;
    rctx.beginPath();
    rctx.arc(px, py, pr, 0, Math.PI * 2);
    rctx.fill();

    // Slightly darker wet albedo stain in puddles
    const wetA = cctx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
    wetA.addColorStop(0, 'rgba(6, 7, 16, 0.34)');
    wetA.addColorStop(1, 'rgba(6, 7, 16, 0)');
    cctx.fillStyle = wetA;
    cctx.beginPath();
    cctx.arc(px, py, pr, 0, Math.PI * 2);
    cctx.fill();
  }

  // Fine high-frequency stone mineral grain & micro-pitting (3,600 tactile flecks!)
  for (let i = 0; i < 3600; i++) {
    const gx = hash(i * 1.13 + 3.7) * size;
    const gy = hash(i * 2.71 + 9.1) * size;
    const w = 1 + (i % 3);
    const h = 1 + ((i >> 1) % 3);
    const bright = i % 3 === 0;
    cctx.fillStyle = bright ? 'rgba(185, 195, 235, 0.045)' : 'rgba(4, 3, 9, 0.18)';
    cctx.fillRect(gx, gy, w, h);
    bctx.fillStyle = bright ? 'rgba(235, 235, 235, 0.18)' : 'rgba(25, 25, 25, 0.28)';
    bctx.fillRect(gx, gy, w, h);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(16, 16);
  map.anisotropy = anisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(16, 16);
  bumpMap.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(16, 16);
  roughnessMap.anisotropy = anisotropy;

  return { map, bumpMap, roughnessMap };
}

export interface WorldShaderUniforms {
  uDomainCenter: { value: THREE.Vector3 };
  uDomainRadius: { value: number };
  uDomainTime: { value: number };
  uDomainIntensity: { value: number };
  uDomainStyle: { value: number }; // 0 = Shrine of Ash, 1 = Unlimited Void
  // 8-slot real-time cooling ground trench ring buffer (Pillar 2)
  // uTrenchA[i] = (startX, startZ, spawnTime, speed)
  // uTrenchB[i] = (endX, endZ, width, style) [style: 0=Flame, 1=Void]
  uTrenchA: { value: THREE.Vector4[] };
  uTrenchB: { value: THREE.Vector4[] };
}

export function createWorldShaderUniforms(): WorldShaderUniforms {
  const trenchA: THREE.Vector4[] = [];
  const trenchB: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_TRENCHES; i++) {
    trenchA.push(new THREE.Vector4(0, 0, -999, 30));
    trenchB.push(new THREE.Vector4(0, 0, 1.5, 0));
  }
  return {
    uDomainCenter: { value: new THREE.Vector3(0, 0, 0) },
    uDomainRadius: { value: 0 },
    uDomainTime: { value: 0 },
    uDomainIntensity: { value: 0 },
    uDomainStyle: { value: 0 },
    uTrenchA: { value: trenchA },
    uTrenchB: { value: trenchB },
  };
}

/**
 * Pillar 2 & 3: Unified World-Space Domain Mask + Real-Time Cooling Ground Trench Shader.
 * Every ground pixel analytically computes distance to up to 8 active continuous path
 * trajectories and exact time since the Fuga arrow / Hollow Purple passed that point,
 * mapping thermal/void age to hard-stepped HDR anime color bands with Voronoi rock cracks!
 */
export function patchDomainWorldMaterial(
  material: THREE.MeshStandardMaterial,
  uniforms: WorldShaderUniforms,
  isGround = true,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDomainCenter = uniforms.uDomainCenter;
    shader.uniforms.uDomainRadius = uniforms.uDomainRadius;
    shader.uniforms.uDomainTime = uniforms.uDomainTime;
    shader.uniforms.uDomainIntensity = uniforms.uDomainIntensity;
    shader.uniforms.uDomainStyle = uniforms.uDomainStyle;
    if (isGround) {
      shader.uniforms.uTrenchA = uniforms.uTrenchA;
      shader.uniforms.uTrenchB = uniforms.uTrenchB;
    }

    shader.vertexShader =
      `varying vec3 vDomainWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vDomainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader =
      `uniform vec3 uDomainCenter;
       uniform float uDomainRadius;
       uniform float uDomainTime;
       uniform float uDomainIntensity;
       uniform float uDomainStyle;
       ${
         isGround
           ? `
       uniform vec4 uTrenchA[${MAX_TRENCHES}];
       uniform vec4 uTrenchB[${MAX_TRENCHES}];
       ${GLSL_PROCEDURAL_NOISE}
       `
           : ''
       }
       varying vec3 vDomainWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         if (uDomainIntensity > 0.001 && uDomainRadius > 0.01) {
           float dDist = distance(vDomainWorldPos.xz, uDomainCenter.xz);
           float insideMask = 1.0 - smoothstep(uDomainRadius - 2.2, uDomainRadius + 0.6, dDist);
           float dEdge = (dDist - uDomainRadius) * 0.65;
           float waveEdge = exp(-(dEdge * dEdge)) * step(0.2, uDomainRadius);

           // Malevolent Shrine (pitch-black gothic obsidian mirror-abyss — ZERO pink meat!) vs Infinite Void (velvet cosmic abyss #01020c)
           vec3 domainFloor = mix(vec3(0.004, 0.002, 0.004), vec3(0.003, 0.005, 0.018), uDomainStyle);
           diffuseColor.rgb = mix(diffuseColor.rgb, domainFloor, insideMask * uDomainIntensity * 0.992);

           ${
             isGround
               ? `
           vec2 dPos = vDomainWorldPos.xz;
           vec2 dRel = dPos - uDomainCenter.xz;
           float angleV = atan(dRel.y, dRel.x);
           float dFw = max(fwidth(dDist), 0.025);

           vec3 domainSurfaceGlow;
           if (uDomainStyle < 0.5) {
             // 1) MALEVOLENT SHRINE (DARK GOTHIC HORROR SPECTACLE — ZERO PINK MEAT!):
             float inkWave = fbm3(dPos * 0.095 + vec2(uDomainTime * 0.08, -uDomainTime * 0.06));
             float shrineCell = voronoiCell(dPos * 0.28);
             float shrineMicro = voronoiCell(dPos * 0.85);
             float abyssCrack = smoothstep(0.056, 0.008, abs(shrineCell - 0.5)) * (0.68 + 0.32 * sin(uDomainTime * 1.4 - dDist * 0.24));
             float microCrack = smoothstep(0.040, 0.006, abs(shrineMicro - 0.5)) * 0.48;

             vec2 slashRotA = mat2(0.848, -0.530, 0.530, 0.848) * dPos;
             vec2 slashRotB = mat2(0.422, 0.906, -0.906, 0.422) * dPos;
             float cutLineA = smoothstep(0.048, 0.008, abs(fract(slashRotA.x * 0.21 + 0.5) - 0.5));
             float cutLineB = smoothstep(0.044, 0.008, abs(fract(slashRotB.x * 0.17 + 0.25) - 0.5));
             float slashGlintA = pow(max(0.0001, 0.5 + 0.5 * sin(slashRotA.y * 0.22 - uDomainTime * 2.8 + floor(slashRotA.x * 0.21) * 3.1)), 4.5);
             float slashGlintB = pow(max(0.0001, 0.5 + 0.5 * sin(slashRotB.y * 0.20 + uDomainTime * 2.4 + floor(slashRotB.x * 0.17) * 4.7)), 4.5);
             float cleaveScars = cutLineA * (0.28 + 1.05 * slashGlintA) + cutLineB * (0.24 + 0.95 * slashGlintB);

             float qAng = mod(angleV + 3.14159265 + 0.78539816, 1.5707963) - 0.78539816;
             vec2 eyeLocal = vec2(qAng * 8.4, dDist - 8.4);
             float eyeBlink = 0.90 + 0.10 * sin(uDomainTime * 1.15);
             float eyeArch = abs(eyeLocal.y) + 0.135 * eyeLocal.x * eyeLocal.x;
             float eyeSocket = smoothstep(1.45 * eyeBlink, 1.15 * eyeBlink, eyeArch) * smoothstep(3.15, 2.55, abs(eyeLocal.x));
             float eyeRim = smoothstep(0.18, 0.025, abs(eyeArch - 1.28 * eyeBlink)) * smoothstep(3.25, 2.65, abs(eyeLocal.x));
             float irisR = length(vec2(eyeLocal.x * 0.92, eyeLocal.y * 1.02));
             float eyeIris = smoothstep(1.08, 0.82, irisR) * eyeSocket;
             float eyeIrisRing = smoothstep(0.13, 0.02, abs(irisR - 0.92)) * eyeSocket;
             float eyeSlit = smoothstep(0.28, 0.08, abs(eyeLocal.x) + abs(eyeLocal.y) * 0.20) * eyeSocket;

             float sRing1 = smoothstep(0.18 + dFw, 0.025, abs(dDist - 4.8));
             float sRing2 = smoothstep(0.16 + dFw, 0.025, abs(dDist - 12.6));
             float sRing3 = smoothstep(0.20 + dFw, 0.03, abs(dDist - 19.8));
             float sTicks = smoothstep(0.74, 0.94, cos(angleV * 48.0 - uDomainTime * 0.24)) * smoothstep(11.8, 12.05, dDist) * smoothstep(13.35, 13.1, dDist);
             float sInnerTicks = smoothstep(0.78, 0.95, cos(angleV * 24.0 + uDomainTime * 0.30)) * smoothstep(4.25, 4.4, dDist) * smoothstep(5.35, 5.2, dDist);
             float boneSpokes = pow(max(0.0001, abs(cos(angleV * 6.0))), 34.0) * smoothstep(1.8, 3.6, dDist) * smoothstep(20.6, 18.0, dDist);
             float darkRipple = pow(max(0.0001, 0.5 + 0.5 * sin(dDist * 0.85 - uDomainTime * 1.85)), 6.0) * (1.0 - eyeSocket);

             vec3 obsidianSheen = vec3(0.014, 0.003, 0.006) * smoothstep(0.35, 0.85, inkWave);
             vec3 shrineSea = obsidianSheen
               + vec3(1.65, 0.014, 0.010) * (abyssCrack * 0.95 + microCrack * 0.48 + darkRipple * 0.14)
               + vec3(2.05, 0.032, 0.018) * cleaveScars * 0.72
               + vec3(1.28, 1.12, 0.86) * (sRing1 * 0.92 + sRing2 * 0.95 + sRing3 * 0.82 + sTicks * 0.92 + sInnerTicks * 0.82 + boneSpokes * 0.72 + eyeRim * 1.18) * 0.78
               + vec3(1.95, 0.025, 0.012) * (eyeIris * (1.0 - eyeSlit) * 1.28)
               + vec3(2.05, 1.18, 0.22) * eyeIrisRing * 0.95;
             shrineSea *= (1.0 - eyeSocket * 0.76 * (1.0 - eyeIris) - eyeSlit * 0.98);
             domainSurfaceGlow = shrineSea;
           } else {
             // 2) Infinite Void: Living Deep-Space 3-Arm Spiral Galaxy Mirror, Abyssal Starfield & Counter-Rotating Golden Celestial Astrolabe!
             float spiralPhase = angleV * 3.0 - dDist * 0.24 + uDomainTime * 0.32;
             float nebulaNoise = fbm3(dPos * 0.085 + vec2(cos(uDomainTime * 0.14), sin(uDomainTime * 0.14)) * 0.45);
             float galArm = pow(max(0.0001, 0.5 + 0.5 * sin(spiralPhase + nebulaNoise * 2.2)), 2.8) * exp(-dDist * 0.042);
             float galCore = exp(-dDist * dDist * 0.022);
             vec2 starCell = floor(dPos * 1.15);
             vec2 starUv = fract(dPos * 1.15) - 0.5;
             float starHash = fract(sin(dot(starCell, vec2(127.1, 311.7))) * 43758.5453);
             float starTwinkle = 0.65 + 0.35 * sin(uDomainTime * 2.2 + starHash * 40.0);
             float starDot = smoothstep(0.16, 0.02, length(starUv - (vec2(fract(starHash * 13.7), fract(starHash * 29.3)) - 0.5) * 0.55)) * step(0.68, starHash) * starTwinkle;
             vec2 qMinor = dPos / 5.0;
             vec2 gMinor = abs(fract(qMinor - 0.5) - 0.5) / max(fwidth(qMinor), vec2(0.001));
             float minorLine = 1.0 - min(min(gMinor.x, gMinor.y), 1.0);
             vec2 qMajor = dPos / 20.0;
             vec2 gMajor = abs(fract(qMajor - 0.5) - 0.5) / max(fwidth(qMajor), vec2(0.001));
             float majorLine = 1.0 - min(min(gMajor.x, gMajor.y), 1.0);
             float aRing1 = smoothstep(0.16 + dFw, 0.03, abs(dDist - 7.6));
             float aRing2 = smoothstep(0.18 + dFw, 0.03, abs(dDist - 14.4));
             float aRing3 = smoothstep(0.15 + dFw, 0.03, abs(dDist - 21.6));
             float zTicks = smoothstep(0.78, 0.95, cos(angleV * 48.0 + uDomainTime * 0.25)) * smoothstep(13.6, 13.85, dDist) * smoothstep(15.2, 14.95, dDist);
             float zInnerTicks = smoothstep(0.80, 0.95, cos(angleV * 24.0 - uDomainTime * 0.35)) * smoothstep(7.0, 7.2, dDist) * smoothstep(8.2, 8.0, dDist);
             float vPulseD = fract(dDist * 0.052 - uDomainTime * 0.22) - 0.5;
             float voidPulse = exp(-(vPulseD * vPulseD) * 85.0);
             float spokesV = pow(max(0.0001, abs(sin(angleV * 6.0 + uDomainTime * 0.14))), 30.0) * smoothstep(2.0, 5.0, dDist);
             domainSurfaceGlow = vec3(0.06, 0.36, 1.38) * galArm * 1.15
               + vec3(0.58, 0.18, 1.48) * (galArm * nebulaNoise * 1.05 + galCore * 0.55)
               + mix(vec3(0.65, 0.92, 1.85), vec3(1.95, 1.55, 0.72), fract(starHash * 7.1)) * starDot * 1.35
               + vec3(0.14, 0.68, 1.45) * minorLine * 0.28
               + vec3(0.42, 0.88, 1.85) * majorLine * 0.58
               + vec3(1.85, 1.38, 0.42) * (aRing1 + aRing2 * 0.92 + aRing3 * 0.82 + zTicks * 0.9 + zInnerTicks * 0.85) * 0.82
               + vec3(0.52, 0.78, 1.85) * (voidPulse * 0.38 + spokesV * 0.44);
           }

           float domainEdgeFade = 1.0 - smoothstep(28.0, 74.0, dDist);
           totalEmissiveRadiance += domainSurfaceGlow * insideMask * uDomainIntensity * (0.38 + 0.62 * domainEdgeFade);
           `
               : `
           float rimCrack = smoothstep(0.90, 0.99, sin(vDomainWorldPos.y * 2.2 - uDomainTime * 1.6));
           vec3 propRim = mix(vec3(0.95, 0.09, 0.05), vec3(0.24, 0.72, 1.55), uDomainStyle);
           totalEmissiveRadiance += propRim * rimCrack * insideMask * uDomainIntensity * 0.45;
           `
           }

           vec3 frontierCol = mix(vec3(2.05, 0.24, 0.08), vec3(0.65, 1.48, 2.25), uDomainStyle);
           totalEmissiveRadiance += frontierCol * waveEdge * uDomainIntensity;
         }

         ${
           isGround
             ? `
         // HD+ World-Space Imperial Celestial Astrolabe & 16-Petal Sacred Lotus Mandala Courtyard Floor!
         vec2 wpXZ = vDomainWorldPos.xz;
         float arenaR = length(wpXZ);
         float courtyardFade = 1.0 - smoothstep(0.0, 0.55, uDomainIntensity);
         if (courtyardFade > 0.005) {
           float arenaAng = atan(wpXZ.y, wpXZ.x);
           float macroStone = fbm3(wpXZ * 0.14);
           float fineWeather = fbm3(wpXZ * 0.85);
           vec3 slateVar = mix(vec3(0.78, 0.82, 0.96), vec3(1.16, 1.02, 1.08), macroStone);
           diffuseColor.rgb *= slateVar * (0.86 + 0.26 * fineWeather);
           float wetPool = smoothstep(0.58, 0.82, macroStone) * (1.0 - smoothstep(18.0, 26.0, arenaR));
           totalEmissiveRadiance += vec3(0.055, 0.085, 0.175) * wetPool * (1.0 - uDomainIntensity * 0.85);
           float outsideRing = smoothstep(23.2, 31.0, arenaR);
           diffuseColor.rgb *= mix(1.0, 0.58, outsideRing);

           if (arenaR < 24.5) {
             float fwR = max(fwidth(arenaR), 0.02);
             float ringCore = smoothstep(0.12 + fwR, 0.025, abs(arenaR - 2.35));
             float ringIn1 = smoothstep(0.15 + fwR, 0.03, abs(arenaR - 7.8));
             float ringIn2 = smoothstep(0.09 + fwR, 0.02, abs(arenaR - 8.45));
             float ringSutra1 = smoothstep(0.10 + fwR, 0.02, abs(arenaR - 11.4));
             float ringSutra2 = smoothstep(0.10 + fwR, 0.02, abs(arenaR - 12.25));
             float ringMid1 = smoothstep(0.18 + fwR, 0.04, abs(arenaR - 15.6));
             float ringMid2 = smoothstep(0.09 + fwR, 0.02, abs(arenaR - 16.4));
             float ringOuter = smoothstep(0.22 + fwR, 0.05, abs(arenaR - 22.8));
             float sutraTicks = smoothstep(0.78, 0.94, cos(arenaAng * 36.0)) * smoothstep(11.4, 11.55, arenaR) * smoothstep(12.25, 12.1, arenaR);
             float inlayTicks = smoothstep(0.80, 0.95, cos(arenaAng * 48.0)) * smoothstep(15.6, 15.75, arenaR) * smoothstep(16.4, 16.25, arenaR);
             float innerTicks = smoothstep(0.82, 0.95, cos(arenaAng * 24.0)) * smoothstep(7.8, 7.9, arenaR) * smoothstep(8.45, 8.35, arenaR);

             float lotusOuterR = 4.65 + 2.85 * abs(sin(arenaAng * 8.0));
             float lotusInnerR = 3.15 + 1.85 * abs(cos(arenaAng * 8.0));
             float lotusOuter = smoothstep(0.16 + fwR, 0.03, abs(arenaR - lotusOuterR)) * smoothstep(7.9, 7.5, arenaR) * smoothstep(2.2, 2.5, arenaR);
             float lotusInner = smoothstep(0.14 + fwR, 0.03, abs(arenaR - lotusInnerR)) * smoothstep(6.2, 5.8, arenaR) * smoothstep(2.1, 2.4, arenaR);
             float zodiacArcR = 13.9 + 1.35 * sin(arenaAng * 8.0);
             float zodiacArc = smoothstep(0.13 + fwR, 0.03, abs(arenaR - zodiacArcR)) * smoothstep(12.2, 12.5, arenaR) * smoothstep(15.65, 15.35, arenaR);

             float fwX = max(fwidth(wpXZ.x), 0.02);
             float fwZ = max(fwidth(wpXZ.y), 0.02);
             float axisX = smoothstep(0.12 + fwZ, 0.03, abs(abs(wpXZ.y) - 1.35)) * step(8.45, arenaR) * step(arenaR, 23.0);
             float axisZ = smoothstep(0.12 + fwX, 0.03, abs(abs(wpXZ.x) - 1.35)) * step(8.45, arenaR) * step(arenaR, 23.0);

             float starAng = mod(arenaAng + 3.14159265, 0.78539816) - 0.39269908;
             float starRay = smoothstep(0.045, 0.012, abs(starAng) * max(arenaR, 0.6)) * smoothstep(1.0, 1.8, arenaR) * smoothstep(7.8, 7.4, arenaR);

             float kintsugiCell = voronoiCell(wpXZ * 0.42);
             float kintsugiVein = smoothstep(0.032, 0.008, abs(kintsugiCell - 0.5)) * smoothstep(24.0, 14.0, arenaR) * 0.42;

             float templeInlay = clamp(
               ringCore + ringIn1 + ringIn2 * 0.75 + ringSutra1 * 0.72 + ringSutra2 * 0.72 + ringMid1 + ringMid2 * 0.75 + ringOuter
               + sutraTicks * 0.85 + inlayTicks * 0.85 + innerTicks * 0.8
               + lotusOuter * 0.95 + lotusInner * 0.82 + zodiacArc * 0.78
               + (axisX + axisZ) * 0.82 + starRay * 0.75 + kintsugiVein,
               0.0, 1.0
             );
             float inlayWear = smoothstep(0.20, 0.62, fineWeather);
             float inlayVis = templeInlay * (0.52 + 0.48 * inlayWear) * courtyardFade;
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.50, 0.16), inlayVis * 0.92);
             float ritualPulse = 0.80 + 0.20 * sin(uDomainTime * 1.1 - arenaR * 0.20);
             totalEmissiveRadiance += vec3(0.86, 0.50, 0.10) * inlayVis * ritualPulse * 0.72;
           }

           // Warm amber-vermilion hearth pools beneath the 8 Perimeter Stone Lanterns!
           if (arenaR > 16.0 && arenaR < 29.0) {
             float lAng = mod(arenaAng - 0.39269908 + 6.2831853, 0.78539816) - 0.39269908;
             vec2 lLocal = vec2(arenaR - 22.5, lAng * 22.5);
             float lPool = exp(-dot(lLocal, lLocal) * 0.085) * courtyardFade;
             totalEmissiveRadiance += vec3(0.78, 0.28, 0.05) * lPool * (0.90 + 0.10 * sin(uDomainTime * 2.4 + arenaAng * 8.0));
           }
         }

         // Real-Time HD+ Fractured Basalt Cooling Ground Trench Shader (Lazy Voronoi: 0 cost outside active trenches!)
         bool trenchNoiseComputed = false;
         float vLarge = 0.0;
         float crackNoise = 0.0;
         float plateCrack = 0.0;

         for (int i = 0; i < ${MAX_TRENCHES}; i++) {
           vec4 tA = uTrenchA[i];
           if (uDomainTime - tA.z > 6.2 || tA.z < -100.0) continue;

           vec4 tB = uTrenchB[i];
           vec2 segStart = tA.xy;
           vec2 segEnd = tB.xy;
           vec2 pa = wpXZ - segStart;
           vec2 ba = segEnd - segStart;
           float segLen = max(length(ba), 0.001);
           float h = clamp(dot(pa, ba) / (segLen * segLen), 0.0, 1.0);
           float distToSeg = length(pa - ba * h);

           float width = tB.z;
           if (distToSeg > width * 1.68) continue;

           // Exact age since the arrow / Hollow Purple orb passed this pixel!
           float distAlong = h * segLen;
           float passTime = tA.z + distAlong / max(tA.w, 1.0);
           float age = uDomainTime - passTime;
           if (age < 0.0 || age > 5.8) continue;

           if (!trenchNoiseComputed) {
             vLarge = voronoiCell(wpXZ * 1.05);
             float vMicro = voronoiCell(wpXZ * 3.1);
             crackNoise = vLarge * 0.55 + fbm3(wpXZ * 1.75) * 0.45;
             plateCrack = smoothstep(0.16, 0.02, abs(vLarge - 0.52)) + smoothstep(0.12, 0.015, abs(vMicro - 0.48)) * 0.7;
             trenchNoiseComputed = true;
           }

           float warpedDist = distToSeg - (crackNoise - 0.5) * width * 0.78;
           if (warpedDist > width * 1.28) continue;

           float coolNorm = clamp(1.0 - age / 5.5, 0.0, 1.0);
           float radialCore = clamp(1.0 - warpedDist / max(width, 0.1), 0.0, 1.0);
           float heat = radialCore * coolNorm + (crackNoise - 0.45) * 0.26 * coolNorm + plateCrack * 0.24 * radialCore * coolNorm;

           // Scorch the stone deep cracked obsidian beneath & around the trench
           float charMask = smoothstep(width * 1.24, width * 0.35, warpedDist) * smoothstep(5.8, 3.8, age);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.008, 0.014), charMask * 0.94);

           // HD+ Fractured crust plates with glowing incandescent fissure veins!
           if (heat > 0.14) {
             vec3 bandCol;
             float veinBoost = 1.0 + plateCrack * 0.65;
             if (tB.w < 0.5) {
               // Flame / Fuga molten basalt fissures
               bandCol = heat > 0.80
                 ? vec3(1.92, 1.38, 0.42)
                 : (heat > 0.46
                   ? vec3(1.22, 0.30, 0.04)
                   : vec3(0.46, 0.06, 0.015));
             } else if (tB.w > 1.5) {
               // Reversal Red: crimson-ruby + magenta fractured obsidian rift
               bandCol = heat > 0.80
                 ? vec3(2.05, 0.38, 0.66)
                 : (heat > 0.46
                   ? vec3(1.28, 0.08, 0.30)
                   : vec3(0.44, 0.02, 0.15));
             } else {
               // Void / Hollow Purple crystalline spatial canyon
               bandCol = heat > 0.80
                 ? vec3(1.22, 1.78, 2.20)
                 : (heat > 0.46
                   ? vec3(0.86, 0.22, 1.56)
                   : vec3(0.24, 0.09, 0.72));
             }
             // Dark cooled slag islands floating on top of glowing cracks for 4K geological realism!
             float crustIsland = smoothstep(0.62, 0.78, vLarge) * (1.0 - smoothstep(0.76, 0.94, radialCore));
             bandCol *= mix(veinBoost, 0.18, crustIsland * 0.75);
             totalEmissiveRadiance += bandCol * smoothstep(0.12, 0.18, heat);
           }
         }
         totalEmissiveRadiance = min(totalEmissiveRadiance, vec3(2.45));
         `
             : ''
         }`,
      );
  };
  material.customProgramCacheKey = () =>
    isGround ? 'domain_trench_ground_hd_v3' : 'domain_prop_v3';
}

export interface CelVfxMaterialOptions {
  noiseMap: THREE.Texture;
  coreColor: THREE.Color; // HDR values (e.g. 6.0 - 10.0 on GPU)
  midColor: THREE.Color;
  rimColor: THREE.Color;
  scrollSpeed?: THREE.Vector2;
  uvScale?: THREE.Vector2;
  displacement?: number;
  fresnelPower?: number;
  polarUv?: boolean;
  darkSmoke?: boolean;
  inkOutline?: boolean;
  steppedFps?: number; // 12.0 = anime "on twos"!
  additive?: boolean;
  side?: THREE.Side;
  depthWrite?: boolean;
}

/**
 * Pillar 2, 3, 5, 6: Pure Procedural Hard-Stepped 3-Band Cel Anime Shader with Ink Outlines.
 * - Uses mathematical fragment-shader Voronoi + fBM (sharp at 4K/8K!)
 * - Hard stepped color bands: `v > 0.88 ? c0 : (v > 0.54 ? c1 : c2)`
 * - Anti-aliased fwidth() alpha erosion
 * - Optional pitch-black opaque cel smoke mode (`darkSmoke: true`, `NormalBlending`)
 * - Optional crisp black ink silhouette outline (`inkOutline: true`)
 * - Mixed anime cadence (`steppedFps = 12.0` "on twos"!)
 */
export function createAnimeVfxMaterial(opts: CelVfxMaterialOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uNoiseMap: { value: opts.noiseMap },
      uTime: { value: 0 },
      uDissolve: { value: 0.18 },
      uOpacity: { value: 1.0 },
      uCoreColor: { value: opts.coreColor.clone() },
      uMidColor: { value: opts.midColor.clone() },
      uRimColor: { value: opts.rimColor.clone() },
      uScrollSpeed: { value: (opts.scrollSpeed ?? new THREE.Vector2(0.0, -2.2)).clone() },
      uUvScale: { value: (opts.uvScale ?? new THREE.Vector2(3.2, 3.2)).clone() },
      uDisplacement: { value: opts.displacement ?? 0.0 },
      uFresnelPower: { value: opts.fresnelPower ?? 2.3 },
      uPolarUv: { value: opts.polarUv ? 1.0 : 0.0 },
      uDarkSmoke: { value: opts.darkSmoke ? 1.0 : 0.0 },
      uInkOutline: { value: opts.inkOutline ? 1.0 : 0.0 },
      uSteppedFps: { value: opts.steppedFps ?? 12.0 },
    },
    vertexShader: `
      uniform sampler2D uNoiseMap;
      uniform float uTime;
      uniform float uDisplacement;
      uniform float uSteppedFps;
      uniform vec2 uScrollSpeed;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        float t = uSteppedFps > 0.0 ? floor(uTime * uSteppedFps) / uSteppedFps : uTime;
        vec3 pos = position;

        if (uDisplacement > 0.001) {
          vec2 dispUv = uv * 1.5 + uScrollSpeed * t * 0.35;
          float n = texture2D(uNoiseMap, dispUv).r;
          pos += normal * ((n - 0.44) * uDisplacement);
        }

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uDissolve;
      uniform float uOpacity;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform vec3 uRimColor;
      uniform vec2 uScrollSpeed;
      uniform vec2 uUvScale;
      uniform float uFresnelPower;
      uniform float uPolarUv;
      uniform float uDarkSmoke;
      uniform float uInkOutline;
      uniform float uSteppedFps;

      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        // Animate "on twos" (12 Hz) when steppedFps > 0 for hand-drawn sakuga cadence
        float t = uSteppedFps > 0.0 ? floor(uTime * uSteppedFps) / uSteppedFps : uTime;

        vec2 baseUv = vUv;
        float radialMask = 1.0;
        float v;
        if (uPolarUv > 0.5) {
          // 100% seamless radial polar noise (NO atan() discontinuity seam!)
          vec2 centered = (vUv - 0.5) * 2.0;
          float r = length(centered);
          vec2 dir = r > 0.0001 ? centered / r : vec2(1.0, 0.0);
          vec2 radialFlow = dir * (r * 2.6 + uScrollSpeed.y * t * 0.55);
          float warp = fbm3(radialFlow * 1.15 + vec2(t * 0.35, -t * 0.45));
          float voro = voronoiCell(radialFlow * 1.65 + dir * (warp * 0.65));
          float detail = fbm3(radialFlow * 2.4 - dir * (t * 0.5));
          radialMask = smoothstep(1.0, 0.72, r) * smoothstep(0.08, 0.30, r);
          v = clamp((voro * 0.62 + detail * 0.52) * radialMask, 0.0, 1.0);
        } else {
          vec2 uvScaled = baseUv * uUvScale + uScrollSpeed * t;
          float warp = fbm3(uvScaled * 0.75 + vec2(t * 0.4, -t * 0.6));
          float voro = voronoiCell(uvScaled + vec2(warp * 0.65));
          float detail = fbm3(uvScaled * 1.7 - uScrollSpeed * t * 0.35);
          v = clamp((voro * 0.62 + detail * 0.52) * radialMask, 0.0, 1.0);
        }

        // Razor-sharp fwidth() anti-aliased alpha erosion (zero blurriness at 4K)
        float fw = max(fwidth(v), 0.012);
        float alphaCut = smoothstep(uDissolve - fw, uDissolve + fw, v);
        if (alphaCut < 0.05) discard;

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = abs(dot(normalize(vNormalWorld), viewDir));
        float fresnel = pow(max(0.0001, clamp(1.0 - ndotv, 0.0, 1.0)), uFresnelPower);

        vec3 finalColor;
        if (uDarkSmoke > 0.5) {
          // Pillar 5: Solid opaque pitch-black cel smoke with razor-thin glowing rim + bold ink folds
          float rimIntensity = fresnel + (1.0 - v) * 0.24;
          float innerGlow = step(uDissolve, v) * (1.0 - step(uDissolve + 0.085, v));
          float inkCrease = smoothstep(0.028, 0.008, abs(v - 0.52)) * (1.0 - innerGlow);
          finalColor = rimIntensity > 0.62
            ? uMidColor
            : (rimIntensity > 0.38 ? uRimColor : vec3(0.018, 0.014, 0.026));
          finalColor = mix(finalColor, uCoreColor, innerGlow);
          finalColor = mix(finalColor, vec3(0.008, 0.006, 0.012), inkCrease * 0.92);
        } else {
          // Pillar 3: Hard-stepped 3-band anime cel shading with bold hand-inked contours & cracks
          float bandVal = clamp((v - uDissolve) / max(1.0 - uDissolve, 0.08), 0.0, 1.0);
          finalColor = bandVal > 0.72
            ? uCoreColor
            : (bandVal > 0.36 ? uMidColor : uRimColor);

          // Bold anti-aliased Sumi-e black anime ink contour on silhouettes + internal hand-drawn band cracks!
          if (uInkOutline > 0.5) {
            float fwF = max(fwidth(fresnel), 0.032);
            float silhouetteInk = smoothstep(0.55 - fwF, 0.55 + fwF, fresnel);
            float crackHi = smoothstep(0.032, 0.010, abs(bandVal - 0.72));
            float crackLo = smoothstep(0.034, 0.011, abs(bandVal - 0.36));
            float edgeInk = smoothstep(0.13, 0.055, bandVal);
            float inkMask = clamp(max(max(silhouetteInk, edgeInk), max(crackHi, crackLo) * 0.92), 0.0, 1.0);
            finalColor = mix(finalColor, vec3(0.010, 0.007, 0.016), inkMask);
          }
        }

        gl_FragColor = vec4(finalColor, alphaCut * uOpacity);
      }
    `,
    transparent: true,
    side: opts.side ?? THREE.DoubleSide,
    depthWrite: opts.depthWrite ?? (opts.darkSmoke === true),
    blending: opts.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
}

/**
 * Hand-inked 3D ribbon shader for curved slashes, helix beam wraps, and black sakuga brush arcs.
 * Uses NormalBlending with crisp black ink border + scrolling cel flame/void interior so
 * overlapping ribbons stay razor-sharp without ever washing out!
 */
export function createInkRibbonMaterial(
  coreColor: THREE.Color,
  midColor: THREE.Color,
  scrollSpeed = 3.6,
  blackCore = false,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uHead: { value: 1.0 },
      uTail: { value: 0.0 },
      uCoreColor: { value: coreColor.clone() },
      uMidColor: { value: midColor.clone() },
      uScrollSpeed: { value: scrollSpeed },
      uBlackCore: { value: blackCore ? 1.0 : 0.0 },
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
      uniform float uOpacity;
      uniform float uHead;
      uniform float uTail;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform float uScrollSpeed;
      uniform float uBlackCore;
      varying vec2 vUv;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        // Clip along ribbon length [uTail .. uHead] with jagged tapered tip
        float tStep = floor(uTime * 16.0) / 16.0;
        float n = fbm3(vec2(vUv.x * 6.0 - tStep * uScrollSpeed, vUv.y * 2.5));
        float lenMask = smoothstep(uTail, uTail + 0.14, vUv.x) * smoothstep(uHead + 0.04, uHead - 0.08, vUv.x);
        if (lenMask < 0.05) discard;

        // Taper width cleanly to razor points at head & tail
        float taper = sin(clamp((vUv.x - uTail) / max(uHead - uTail, 0.05), 0.0, 1.0) * 3.14159);
        float halfW = (0.35 + n * 0.62) * taper;
        float distEdge = abs(vUv.y - 0.5) * 2.0;
        if (distEdge > halfW) discard;

        float normW = distEdge / max(halfW, 0.01);
        vec3 col;
        if (uBlackCore > 0.5) {
          // Black Flash / Sakuga Calligraphy Brush Stroke: pitch-black center + blazing glowing edge!
          col = normW > 0.68 ? uCoreColor : (normW > 0.52 ? uMidColor : vec3(0.014, 0.01, 0.022));
        } else {
          // Hand-inked anime ribbon: black outer ink contour -> vivid mid -> hot inner core
          col = normW > 0.80
            ? vec3(0.014, 0.01, 0.022)
            : (normW > 0.36 ? uMidColor : uCoreColor);
        }

        gl_FragColor = vec4(col, lenMask * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Obsidian Crystal Monolith Rim Shader for Infinite Void (dark void core + luminous cyan Fresnel edges).
 */
export function createVoidCrystalRimMaterial(
  baseHex = 0x030714,
  rimHex = 0x24dcff,
  power = 2.0,
  intensity = 1.65,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseHex) },
      uRimColor: { value: new THREE.Color(rimHex).multiplyScalar(intensity) },
      uPower: { value: power },
      uOpacity: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vNormalWorld = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
        #endif
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uRimColor;
      uniform float uPower;
      uniform float uOpacity;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      void main() {
        vec3 vd = normalize(cameraPosition - vWorldPos);
        float rim = pow(max(0.0001, clamp(1.0 - abs(dot(normalize(vNormalWorld), vd)), 0.0, 1.0)), uPower);
        vec3 col = mix(uBaseColor, uRimColor, smoothstep(0.18, 0.88, rim));
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
  });
}

/**
 * Razor-thin horizontal Sakuga ignition slit + pinpoint singularity flash
 * used during the 130ms anticipation implosion beat before major detonations.
 */
export function createHorizonSlitMaterial(
  coreColor: THREE.Color,
  rimColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: coreColor.clone() },
      uRimColor: { value: rimColor.clone() },
      uOpacity: { value: 1.0 },
      uPinch: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uCoreColor;
      uniform vec3 uRimColor;
      uniform float uOpacity;
      uniform float uPinch;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float horiz = exp(-abs(p.y) * (28.0 + uPinch * 36.0)) * smoothstep(1.0, 0.08, abs(p.x));
        float pinpoint = smoothstep(0.18 - uPinch * 0.09, 0.03, length(p));
        float darkRing = smoothstep(0.32, 0.22, length(p)) * (1.0 - smoothstep(0.20, 0.14, length(p)));
        float v = clamp(horiz * 1.15 + pinpoint * 1.2, 0.0, 1.0);
        if (v < 0.08 && darkRing < 0.1) discard;

        vec3 col = v > 0.52 ? uCoreColor : uRimColor;
        if (darkRing > 0.25 && v < 0.35) {
          col = vec3(0.015, 0.01, 0.022);
          gl_FragColor = vec4(col, darkRing * uOpacity * 0.9);
          return;
        }
        gl_FragColor = vec4(col, smoothstep(0.08, 0.16, v) * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Procedural Radial Voronoi Ground Caldera / Spatial Fault-Line Fracture Decal Shader.
 * Etches jagged spiderweb obsidian cracks with real-time cooling molten magma or void veins
 * directly onto the courtyard stone beneath every major detonation!
 */
export function createGroundFractureMaterial(
  coreColor: THREE.Color,
  midColor: THREE.Color,
  rimColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCool: { value: 0.0 }, // 0 = white-hot fresh impact, 1 = cooled charcoal scar
      uOpacity: { value: 1.0 },
      uSeed: { value: Math.random() * 100.0 },
      uCoreColor: { value: coreColor.clone() },
      uMidColor: { value: midColor.clone() },
      uRimColor: { value: rimColor.clone() },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uCool;
      uniform float uOpacity;
      uniform float uSeed;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform vec3 uRimColor;
      varying vec2 vUv;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.98) discard;

        float angle = atan(p.y, p.x);
        // Jagged spoke fissures radiating outward + Voronoi stone shatter cells
        float jitter = fbm3(vec2(angle * 3.0 + uSeed, r * 5.0)) * 0.48;
        float spokes = abs(sin((angle + jitter * 0.55) * 7.0 + uSeed));
        float radialCrack = smoothstep(0.14, 0.015, spokes) * smoothstep(0.96, 0.16, r);
        float ringCrack = smoothstep(0.11, 0.02, abs(sin(r * 11.0 + jitter * 3.5))) * smoothstep(0.92, 0.25, r);
        float cellV = voronoiCell(p * 4.5 + vec2(uSeed));
        float cellEdge = smoothstep(0.18, 0.02, cellV) * smoothstep(0.9, 0.1, r);

        // Center scorch pit + jagged outer char
        float scorch = smoothstep(0.92, 0.22, r + (jitter - 0.24) * 0.42);
        float crackMask = clamp(radialCrack * 1.15 + ringCrack * 0.72 + cellEdge * 0.85, 0.0, 1.0);
        if (scorch < 0.08 && crackMask < 0.08) discard;

        // Real-time cooling from rim inward (outer cracks cool first, center caldera stays molten longest)
        float heat = clamp((1.0 - r * 0.65) * (1.0 - uCool) * 1.25, 0.0, 1.0);
        vec3 charcoal = vec3(0.015, 0.011, 0.018);

        vec3 crackCol = heat > 0.68
          ? uCoreColor
          : (heat > 0.34 ? uMidColor : (heat > 0.12 ? uRimColor : vec3(0.03, 0.02, 0.03)));

        vec3 finalCol = mix(charcoal, crackCol, step(0.28, crackMask) * clamp(heat * 1.4, 0.0, 1.0));
        // Pitch-black razor border hugging the scorch pit
        float alpha = clamp(max(scorch * 0.86, crackMask * 0.95), 0.0, 1.0) * uOpacity;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 12 Hz Flickering Anime Cursed Energy / Flame Aura Shader wrapping the Sorcerer silhouette.
 */
export function createSorcererAuraMaterial(
  coreColor: THREE.Color,
  midColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.45 },
      uCoreColor: { value: coreColor.clone() },
      uMidColor: { value: midColor.clone() },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        float t = floor(uTime * 12.0) / 12.0;
        vec3 pos = position;
        float wave = sin(uv.y * 14.0 - t * 12.0 + uv.x * 6.283) * 0.055 * (0.4 + uIntensity);
        pos += normal * wave;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        float t = floor(uTime * 12.0) / 12.0;
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(max(0.0001, clamp(1.0 - abs(dot(normalize(vNormalWorld), viewDir)), 0.0, 1.0)), 1.15);

        float tongues = 0.55 + 0.45 * sin(vUv.x * 37.699 + t * 5.0 + vUv.y * 6.0);
        float n = fbm3(vec2(vUv.x * 6.5, vUv.y * 4.2 - t * 3.4));
        float topFade = smoothstep(1.0, 0.28, vUv.y) * smoothstep(0.0, 0.12, vUv.y);
        float flame = (n * 0.7 + tongues * 0.38) * (0.35 + fresnel * 0.85) * topFade * (1.05 + uIntensity * 0.85);
        float cut = 0.38 - uIntensity * 0.12;
        if (flame < cut) discard;

        vec3 col = flame > cut + 0.28
          ? uCoreColor
          : (flame > cut + 0.08 ? uMidColor : vec3(0.016, 0.012, 0.024));
        gl_FragColor = vec4(col, clamp(0.42 + uIntensity * 0.42, 0.0, 0.86));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Pillar 2 & 5: Pure Fragment-Shader 4-Point + 8-Point Anime Star Flash.
 * Blazing HDR ignition pop that peaks on frames 1-3 of any explosion.
 */
export function createStarFlashMaterial(coreColor: THREE.Color, rimColor: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: coreColor.clone() },
      uRimColor: { value: rimColor.clone() },
      uOpacity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uCoreColor;
      uniform vec3 uRimColor;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.99) discard;

        // Taper radial envelope cleanly to 0 before edge so spikes end in sharp needle tips
        float edgeTaper = smoothstep(0.98, 0.18, r);
        float crossMain = max(
          exp(-abs(p.x) * 30.0) * edgeTaper,
          exp(-abs(p.y) * 30.0) * edgeTaper
        );
        vec2 dp = vec2(p.x + p.y, p.x - p.y) * 0.7071;
        float diagTaper = smoothstep(0.76, 0.14, r);
        float crossDiag = max(
          exp(-abs(dp.x) * 38.0) * diagTaper,
          exp(-abs(dp.y) * 38.0) * diagTaper
        );
        float centerDisk = smoothstep(0.28, 0.06, r);
        float v = clamp(centerDisk + crossMain * 1.15 + crossDiag * 0.72, 0.0, 1.0);
        if (v < 0.12) discard;

        // Hard 2-band anime star core + sharp rim
        vec3 col = v > 0.54 ? uCoreColor : uRimColor;
        gl_FragColor = vec4(col, smoothstep(0.12, 0.18, v) * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Pillar 1 & 7: Unified Final "Satsuei" Master Compositing Post-Processing Shader.
 * Runs directly on the Half-Float HDR buffer + Bloom output and combines:
 * 1. Expanding Shockwave Screen-Space Refraction
 * 2. Radial Volumetric God Rays from projected blast/domain screen center
 * 3. Horizontal Anamorphic Lens Streak on ultra-hot HDR highlights (> 2.2)
 * 4. Radial Chromatic Aberration
 * 5. 3-Frame High-Contrast B&W / Inverted Impact Cut + Polar Speed Lines
 * 6. 35mm Anime Film Grain + Vignette + Low-HP Crimson Edge
 * 7. Custom ACES Filmic Tone Mapping + Linear->sRGB Encoding
 */
export const SatsueiMasterShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0.0 },
    uChromatic: { value: 0.0 },
    uImpactFrame: { value: 0.0 },
    uImpactInvert: { value: 0.0 },
    uLowHp: { value: 0.0 },
    uDomainTint: { value: 0.0 },
    uDomainStyle: { value: 0.0 }, // 0 = Crimson Shrine, 1 = Indigo Unlimited Void
    uBlastScreenUv: { value: new THREE.Vector2(0.5, 0.5) },
    uShockwaveProgress: { value: 0.0 }, // 0 = off, 0.01..1.0 = expanding ring
    uShockwaveStrength: { value: 0.0 },
    uGodRayStrength: { value: 0.0 },
    uAnamorphicStrength: { value: 0.0 },
    uDarkenWorld: { value: 0.0 }, // Anticipation implosion contrast drop (0..1)
    uLensScreenUv: { value: new THREE.Vector2(0.5, 0.5) },
    uLensStrength: { value: 0.0 }, // Gravitational spatial lensing warp around Void orbs
    uHeatHaze: { value: 0.0 }, // Subtle rising heat shimmer around active Fuga furnace
    uSpeedLines: { value: 0.0 }, // Peripheral anime action speed-lines on dashes, Tier III & ultimates
    uBlackFlashMode: { value: 0.0 }, // 1.0 during Black Flash spatial crimson-ink impact frames
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uChromatic;
    uniform float uImpactFrame;
    uniform float uImpactInvert;
    uniform float uLowHp;
    uniform float uDomainTint;
    uniform float uDomainStyle;
    uniform vec2 uBlastScreenUv;
    uniform float uShockwaveProgress;
    uniform float uShockwaveStrength;
    uniform float uGodRayStrength;
    uniform float uAnamorphicStrength;
    uniform float uDarkenWorld;
    uniform vec2 uLensScreenUv;
    uniform float uLensStrength;
    uniform float uHeatHaze;
    uniform float uSpeedLines;
    uniform float uBlackFlashMode;
    varying vec2 vUv;

    // Pillar 1: Custom ACES Filmic Tone Mapping
    vec3 acesToneMap(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    float filmHash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;

      // 1a. Gravitational Lensing Warp around Void singularities / Hollow Purple convergence
      if (uLensStrength > 0.002) {
        vec2 toLens = uv - uLensScreenUv;
        float dL = length(toLens);
        if (dL > 0.004 && dL < 0.34) {
          float lDist = (dL - 0.105) * 14.0;
          float ringPull = exp(-(lDist * lDist)) * min(uLensStrength, 0.65);
          vec2 dirL = toLens / dL;
          vec2 tang = vec2(-dirL.y, dirL.x);
          uv -= (dirL * 0.022 + tang * 0.009) * ringPull;
        }
      }

      // 1b. Expanding Shockwave Screen-Space Prismatic Refraction Distortion
      float shockRingBand = 0.0;
      vec2 shockDir = vec2(0.0);
      if (uShockwaveStrength > 0.001 && uShockwaveProgress > 0.001) {
        vec2 toBlast = uv - uBlastScreenUv;
        // Aspect-corrected circular shockwave on 16:9 screens
        vec2 aspectBlast = vec2(toBlast.x * 1.6, toBlast.y);
        float distB = length(aspectBlast);
        float ringR = uShockwaveProgress * 1.18;
        float rDiff = (distB - ringR) * 16.5;
        shockRingBand = exp(-(rDiff * rDiff));
        shockDir = distB > 0.001 ? toBlast / distB : vec2(0.0);
        float warpAmt = shockRingBand * min(uShockwaveStrength, 0.85) * 0.038;
        uv -= shockDir * warpAmt;
      }

      // 1c. Subtle Thermal Heat-Haze Shimmer rising near Fuga blasts
      if (uHeatHaze > 0.005) {
        float distHeat = length(uv - uBlastScreenUv);
        float heatMask = exp(-distHeat * 4.8) * min(uHeatHaze, 0.65);
        float wave = sin(uv.y * 55.0 - uTime * 18.0 + sin(uv.x * 28.0) * 1.4);
        uv.x += wave * heatMask * 0.0025;
      }

      uv = clamp(uv, vec2(0.001), vec2(0.999));
      vec2 centered = uv - 0.5;
      float dist = length(centered);

      // 2. Razor-Clean Micro Chromatic Aberration + Shockwave Prism Split
      vec3 hdrCol;
      float chrom = min(uChromatic, 0.0048);
      vec2 ringPrism = shockDir * shockRingBand * min(uShockwaveStrength, 0.85) * 0.011;
      if (chrom > 0.0003 || shockRingBand > 0.02) {
        vec2 offset = centered * chrom * (0.4 + dist * 0.8) + ringPrism;
        hdrCol.r = texture2D(tDiffuse, clamp(uv - offset, 0.001, 0.999)).r;
        hdrCol.g = texture2D(tDiffuse, uv).g;
        hdrCol.b = texture2D(tDiffuse, clamp(uv + offset, 0.001, 0.999)).b;
      } else {
        hdrCol = texture2D(tDiffuse, uv).rgb;
      }
      // Subtle luminous wavefront rim along expanding shockwave
      if (shockRingBand > 0.05) {
        vec3 waveEdgeCol = uBlackFlashMode > 0.5
          ? vec3(1.6, 0.14, 0.28)
          : mix(vec3(1.4, 0.62, 0.22), vec3(0.42, 0.88, 1.65), uDomainStyle);
        hdrCol += waveEdgeCol * shockRingBand * min(uShockwaveStrength, 0.85) * 0.22;
      }
      // Guard against any non-finite / negative HDR values before compositing
      hdrCol = clamp(hdrCol, vec3(0.0), vec3(6.5));

      // 2b. Anticipation Implosion Contrast Drop (dramatically dims outer stone while blazing cores pop!)
      if (uDarkenWorld > 0.005) {
        float peak = max(hdrCol.r, max(hdrCol.g, hdrCol.b));
        float keepHot = smoothstep(0.75, 1.35, peak);
        float dimFactor = mix(1.0 - min(uDarkenWorld, 0.62) * 0.62, 1.0, keepHot);
        hdrCol *= dimFactor;
      }

      // 3. Smooth 8-Tap Volumetric God Rays (identical shafts, 33% lighter bandwidth!)
      if (uGodRayStrength > 0.005) {
        vec2 delta = (uv - uBlastScreenUv) * (1.0 / 8.0) * 0.27;
        vec2 rayUv = uv;
        vec3 rayAccum = vec3(0.0);
        float decay = 1.0;
        for (int i = 0; i < 8; i++) {
          rayUv -= delta;
          vec3 s = clamp(texture2D(tDiffuse, clamp(rayUv, 0.001, 0.999)).rgb, vec3(0.0), vec3(2.5));
          float hot = smoothstep(1.38, 2.35, max(s.r, max(s.g, s.b)));
          rayAccum += s * hot * decay;
          decay *= 0.82;
        }
        hdrCol += min(rayAccum * (min(uGodRayStrength, 0.55) * 0.030), vec3(0.24));
      }

      // 4. Dynamic 8-Tap Anamorphic Cinema Streak (0 taps when idle, flares cleanly on blasts!)
      if (uAnamorphicStrength > 0.01) {
        vec3 streak = vec3(0.0);
        for (int i = -4; i <= 4; i++) {
          if (i == 0) continue;
          float fi = float(i);
          vec2 sUv = vec2(clamp(uv.x + fi * 0.0055, 0.001, 0.999), uv.y);
          vec3 sampleCol = clamp(texture2D(tDiffuse, sUv).rgb, vec3(0.0), vec3(2.8));
          float lum = max(sampleCol.r, max(sampleCol.g, sampleCol.b));
          float hot = smoothstep(1.68, 2.55, lum);
          float w = 1.0 - abs(fi) / 5.0;
          streak += sampleCol * hot * (w * w);
        }
        vec3 streakTint = mix(vec3(1.0, 0.56, 0.20), vec3(0.42, 0.78, 1.0), uDomainStyle);
        hdrCol += min(streak * streakTint * (uAnamorphicStrength * 0.072), vec3(0.18));
      }

      // 5. Domain atmospheric grade
      if (uDomainTint > 0.001) {
        vec3 grade = mix(vec3(1.10, 0.94, 0.91), vec3(0.91, 0.97, 1.14), uDomainStyle);
        hdrCol *= mix(vec3(1.0), grade, uDomainTint);
      }

      // 6. Cinema "96-Bit" Chroma-Preserving HDR10+ Jewel-Tone Grading + Fast 2-Tap Diagonal Micro-Contrast Sharpening!
      vec2 px = vec2(1.0 / 1440.0, 1.0 / 900.0);
      vec3 blur2 = (
        texture2D(tDiffuse, clamp(uv + px, 0.001, 0.999)).rgb +
        texture2D(tDiffuse, clamp(uv - px, 0.001, 0.999)).rgb
      ) * 0.5;
      vec3 sharpDelta = clamp(hdrCol - blur2, vec3(-0.35), vec3(0.35));
      hdrCol = max(vec3(0.0), hdrCol + sharpDelta * 0.28);

      // Chroma-Preserving Filmic Tone Map (prevents vivid crimson, molten gold, cobalt & violet from bleaching to pastel white!)
      vec3 exposed = hdrCol * 1.12;
      vec3 acesCol = acesToneMap(exposed);
      float hdrLum = max(dot(exposed, vec3(0.2126, 0.7152, 0.0722)), 0.0001);
      float mappedLum = (hdrLum * (2.51 * hdrLum + 0.03)) / (hdrLum * (2.43 * hdrLum + 0.59) + 0.14);
      vec3 chromaPreserved = clamp(exposed * (mappedLum / hdrLum), 0.0, 1.0);
      // Blend 58% chroma-preserving + 42% ACES shoulder for jewel-deep theatrical anime color richness!
      vec3 col = mix(acesCol, chromaPreserved, 0.58);

      // Cinema 96-Bit Precision Color Grading:
      // 1) Deep velvety black floor (eliminates washed grey haze completely!)
      col = max(vec3(0.0), (col - 0.012) / 0.988);
      // 2) Bold perceptual jewel-tone vibrance (+36% richness on mid-saturated colors, zero muddy clipping!)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float maxCh = max(col.r, max(col.g, col.b));
      float minCh = min(col.r, min(col.g, col.b));
      float sat = maxCh - minCh;
      float vibBoost = 1.16 + (1.0 - clamp(sat * 1.35, 0.0, 1.0)) * 0.28;
      col = clamp(mix(vec3(luma), col, vibBoost), 0.0, 1.0);
      // 3) Theatrical S-curve contrast + midnight-sapphire shadow / warm liquid-gold highlight split-tone
      vec3 sCurve = col * col * (3.0 - 2.0 * col);
      col = mix(col, sCurve, 0.36);
      vec3 shadowTint = vec3(0.88, 0.91, 1.14);
      vec3 hiTint = vec3(1.07, 1.01, 0.94);
      col *= mix(shadowTint, hiTint, smoothstep(0.14, 0.78, luma));
      col = clamp(col, 0.0, 1.0);

      // Deep velvety cinema vignette + Low HP crimson peripheral cue
      float vig = smoothstep(1.04, 0.32, dist);
      col *= mix(0.64, 1.0, vig);
      if (uLowHp > 0.01) {
        float edgeMask = smoothstep(0.35, 0.85, dist);
        col = mix(col, vec3(0.82, 0.03, 0.06), edgeMask * uLowHp * 0.54);
      }

      // 6b. Silky Smooth Peripheral Anime Action Lines (zero buzzing flicker!)
      if (uSpeedLines > 0.01) {
        vec2 sc = uv - 0.5;
        float sDist = length(sc);
        float edgeRing = smoothstep(0.48, 0.74, sDist);
        float sAng = atan(sc.y, sc.x);
        float lineWave = sin(sAng * 36.0 + uTime * 2.4) * sin(sAng * 54.0 - uTime * 1.8);
        float lineMask = smoothstep(0.72, 0.90, lineWave) * edgeRing * min(uSpeedLines, 0.65);
        vec3 lineCol = mix(vec3(1.0, 0.72, 0.22), vec3(0.32, 0.78, 1.0), uDomainStyle);
        col = mix(col, lineCol, lineMask * 0.24);
      }

      // 7. ICONIC 3-FRAME HAND-DRAWN SUMI-E MANGA INK IMPACT CUT + BLACK FLASH SPATIAL LIGHTNING
      if (uImpactFrame > 0.01) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        float bw = smoothstep(0.18, 0.29, lum);
        vec2 rel = uv - uBlastScreenUv;
        float relDist = length(rel);
        float angle = atan(rel.y, rel.x);
        float spikeWave = sin(angle * 24.0 + uTime * 3.0) + 0.45 * sin(angle * 48.0 - uTime * 2.5);
        float rays = smoothstep(0.74, 0.95, spikeWave) * smoothstep(0.12, 0.46, relDist);
        float inkVal = clamp(bw + rays * 0.78, 0.0, 1.0);
        if (uImpactInvert > 0.5) inkVal = 1.0 - inkVal;
        vec3 paperCol = vec3(0.96, 0.93, 0.88);
        vec3 sumiInk = vec3(0.010, 0.006, 0.016);
        vec3 impactAccent = uBlackFlashMode > 0.5
          ? vec3(1.0, 0.07, 0.22)
          : mix(vec3(1.0, 0.16, 0.04), vec3(0.24, 0.74, 1.0), uDomainStyle);
        vec3 mangaCol = mix(sumiInk, paperCol, inkVal);
        mangaCol = mix(mangaCol, impactAccent, rays * (uBlackFlashMode > 0.5 ? 0.85 : 0.48));
        // Jagged Black Flash spatial crack arcs tearing across the sumi-e frame
        if (uBlackFlashMode > 0.5) {
          float jag = sin(angle * 11.0 + sin(relDist * 34.0) * 1.9) * sin(angle * 7.0 - relDist * 18.0);
          float crack = smoothstep(0.84, 0.96, abs(jag)) * smoothstep(0.06, 0.45, relDist);
          float crackCore = smoothstep(0.92, 0.98, abs(jag)) * smoothstep(0.06, 0.45, relDist);
          mangaCol = mix(mangaCol, vec3(1.0, 0.08, 0.24), crack * 0.92);
          mangaCol = mix(mangaCol, vec3(0.01, 0.0, 0.02), crackCore * 0.88);
        }
        col = mix(col, mangaCol, clamp(uImpactFrame * 0.92, 0.0, 0.92));
      }

      // Clean NaN-safe Linear -> sRGB encoding + ultra-fine triangular RGB micro-dither (silky 96-bit gradient smoothness, zero 8-bit banding!)
      col = pow(max(clamp(col, 0.0, 1.0), vec3(0.00001)), vec3(1.0 / 2.2));
      float ditherA = filmHash(gl_FragCoord.xy + vec2(0.13, 0.71));
      float ditherB = filmHash(gl_FragCoord.xy + vec2(0.57, 0.29));
      col = clamp(col + (ditherA - ditherB) * (0.45 / 255.0), 0.0, 1.0);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

/**
 * Persistent Battle-Scarred Courtyard Crater & Glowing Fissure Shader.
 * Uses polygonOffset to sit flush over the courtyard tiles with zero Z-fighting.
 */
export function createPersistentCraterMaterial(
  coreColor: THREE.Color,
  fissureColor: THREE.Color,
  scorchColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uHeat: { value: 1.0 },
      uOpacity: { value: 1.0 },
      uSeed: { value: Math.random() * 100.0 },
      uCore: { value: coreColor.clone() },
      uFissure: { value: fissureColor.clone() },
      uScorch: { value: scorchColor.clone() },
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
      uniform float uHeat;
      uniform float uOpacity;
      uniform float uSeed;
      uniform vec3 uCore;
      uniform vec3 uFissure;
      uniform vec3 uScorch;
      varying vec2 vUv;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float ang = atan(p.y, p.x);
        float warp = fbm3(p * 3.8 + vec2(uSeed, uSeed * 0.37));
        float distWarped = r + (warp - 0.5) * 0.22;

        // Charred obsidian crater pit + shattered rim ring
        float pit = smoothstep(0.62, 0.14, distWarped);
        float scorch = smoothstep(0.98, 0.42, distWarped);

        // Domain-warped jagged radial fissure cracks splitting outward from impact center
        float spokeField = abs(sin(ang * 7.0 + warp * 4.4 + uSeed) * sin(ang * 4.0 - warp * 3.2));
        float radialCrack = smoothstep(0.11, 0.015, spokeField) * smoothstep(0.94, 0.14, distWarped);
        float ringCrack = smoothstep(0.065, 0.01, abs(distWarped - 0.48 + (warp - 0.5) * 0.12)) * smoothstep(0.88, 0.2, r);
        float microCrack = pow(ridged4(p * 5.8 + vec2(uSeed * 0.4, -uSeed * 0.2)), 4.2) * smoothstep(0.92, 0.15, distWarped);

        float fissureMask = clamp(radialCrack * 0.95 + ringCrack * 0.65 + microCrack * 0.85, 0.0, 1.0);
        float pulse = 0.78 + 0.22 * sin(uTime * 3.4 - r * 7.0 + uSeed);
        float glowStrength = (0.38 + 0.62 * uHeat) * pulse;

        vec3 col = uScorch * (0.35 + 0.65 * (1.0 - pit));
        col = mix(col, vec3(0.015, 0.010, 0.022), pit * 0.86);
        col += uFissure * fissureMask * glowStrength * 1.85;
        col += uCore * pow(fissureMask, 2.2) * smoothstep(0.68, 0.05, r) * glowStrength * 2.1;

        float alpha = clamp((scorch * 0.74 + pit * 0.28 + fissureMask * 0.95) * uOpacity, 0.0, 0.96);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/**
 * Black Flash Spatial Lightning Shader:
 * Pitch-black ink inner bolt framed by blazing arterial crimson-scarlet rim fire.
 */
export function createBlackFlashLightningMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec2 vUv;

      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(n, v)), 1.65);
        float crackle = 0.72 + 0.28 * sin(vUv.y * 28.0 - uTime * 32.0);
        vec3 inkCore = vec3(0.015, 0.002, 0.010);
        vec3 scarletEdge = vec3(2.85, 0.09, 0.24) * crackle;
        vec3 whiteHot = vec3(2.9, 1.9, 2.1) * pow(fresnel, 3.6);
        vec3 col = mix(inkCore, scarletEdge, smoothstep(0.18, 0.78, fresnel)) + whiteHot * 0.55;
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

// =========================================================================
// EXORBITANT ANIME SAKUGA SHADERS (MANDALA, SINGULARITY, PLASMA, RIFT, AURORA)
// =========================================================================

/**
 * 1. Ultra-HD Procedural GLSL Sacred Runic Mandala Circle!
 * Concentric counter-rotating geometric rings, 64 arcane glyph blocks, nested hexagram/octagram stars,
 * 8 orbital seal nodes, crisp sumi-e black ink backing, and animated outward spell-draw reveal!
 */
export function createRunicMandalaMaterial(
  primaryColor: THREE.Color,
  secondaryColor: THREE.Color,
  spinSpeed = 1.0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uReveal: { value: 1.0 },
      uSpinSpeed: { value: spinSpeed },
      uPrimary: { value: primaryColor.clone() },
      uSecondary: { value: secondaryColor.clone() },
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
      uniform float uOpacity;
      uniform float uReveal;
      uniform float uSpinSpeed;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      varying vec2 vUv;

      const float PI = 3.14159265359;
      const float TAU = 6.28318530718;

      mat2 rot2(float a) {
        float c = cos(a);
        float s = sin(a);
        return mat2(c, -s, s, c);
      }

      // Signed distance to a regular N-gon perimeter
      float sdPolygonRing(vec2 p, float r, float n) {
        float a = atan(p.y, p.x) + PI;
        float seg = TAU / n;
        float d = cos(floor(0.5 + a / seg) * seg - a) * length(p);
        return abs(d - r);
      }

      float hash1(float n) {
        return fract(sin(n * 127.1) * 43758.5453);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 0.99 || r > uReveal) discard;

        float t = uTime * uSpinSpeed;
        float revealEdge = smoothstep(uReveal, max(0.0, uReveal - 0.08), r);

        // 1. Concentric razor rings (bezel, double glyph tracks, inner sanctuary, core halo)
        float ringOuter = smoothstep(0.016, 0.004, abs(r - 0.95));
        float ringOuter2 = smoothstep(0.010, 0.0025, abs(r - 0.90));
        float ringMid = smoothstep(0.014, 0.0035, abs(r - 0.73));
        float ringMid2 = smoothstep(0.009, 0.0025, abs(r - 0.68));
        float ringInner = smoothstep(0.013, 0.0035, abs(r - 0.45));
        float ringInner2 = smoothstep(0.008, 0.002, abs(r - 0.34));
        float ringCore = smoothstep(0.015, 0.0035, abs(r - 0.18));

        // 2a. Outer Rotating Arcane Glyph Track (48 multi-stroke glyphs between r=0.75 and r=0.88)
        vec2 pGlyph = rot2(t * 0.45) * p;
        float angG = atan(pGlyph.y, pGlyph.x) + PI;
        float cellCount = 48.0;
        float cellId = floor(angG / (TAU / cellCount));
        float cellU = fract(angG / (TAU / cellCount));
        float trackMask = smoothstep(0.745, 0.76, r) * smoothstep(0.885, 0.87, r);
        float glyphV = clamp((r - 0.75) / 0.13, 0.0, 1.0);
        float h1 = hash1(cellId + 1.3);
        float h2 = hash1(cellId * 2.1 + 7.7);
        float strokeA = smoothstep(0.12, 0.035, abs(cellU - (0.28 + h1 * 0.44))) * step(0.14, glyphV) * step(glyphV, 0.88);
        float strokeB = smoothstep(0.14, 0.04, abs(glyphV - (0.26 + h2 * 0.48))) * step(0.16, cellU) * step(cellU, 0.84);
        float strokeC = smoothstep(0.11, 0.03, abs((cellU - 0.5) - (glyphV - 0.5) * (h1 > 0.5 ? 0.85 : -0.85))) * step(0.20, glyphV) * step(glyphV, 0.80);
        float glyphs = clamp(strokeA + strokeB + strokeC * step(0.30, h2), 0.0, 1.0) * trackMask;

        // 2b. Counter-Rotating Inner Micro-Script Band (24 fine runes between r=0.36 and r=0.43)
        vec2 pGlyph2 = rot2(-t * 0.82) * p;
        float angG2 = atan(pGlyph2.y, pGlyph2.x) + PI;
        float cellId2 = floor(angG2 / (TAU / 24.0));
        float cellU2 = fract(angG2 / (TAU / 24.0));
        float trackMask2 = smoothstep(0.355, 0.368, r) * smoothstep(0.435, 0.422, r);
        float glyphV2 = clamp((r - 0.36) / 0.07, 0.0, 1.0);
        float h3 = hash1(cellId2 * 3.7 + 19.1);
        float innerGlyph = (smoothstep(0.14, 0.04, abs(cellU2 - 0.5)) * step(0.18, glyphV2) * step(glyphV2, 0.84)
          + smoothstep(0.18, 0.05, abs(glyphV2 - (0.3 + h3 * 0.4))) * step(0.22, cellU2) * step(cellU2, 0.78)) * trackMask2;

        // 3. Counter-Rotating Nested Sacred Star Polygons (Double Octagram + Double Hexagram + Inner Diamond)
        vec2 pStarA = rot2(-t * 0.65) * p;
        vec2 pStarB = rot2(-t * 0.65 + PI * 0.25) * p;
        float octagram = max(
          smoothstep(0.015, 0.0035, sdPolygonRing(pStarA, 0.65, 4.0)),
          smoothstep(0.015, 0.0035, sdPolygonRing(pStarB, 0.65, 4.0))
        );
        float octagramInner = max(
          smoothstep(0.010, 0.0025, sdPolygonRing(pStarA, 0.59, 4.0)),
          smoothstep(0.010, 0.0025, sdPolygonRing(pStarB, 0.59, 4.0))
        ) * 0.68;

        vec2 pHexA = rot2(t * 0.95) * p;
        vec2 pHexB = rot2(t * 0.95 + PI / 3.0) * p;
        float hexagram = max(
          smoothstep(0.013, 0.003, sdPolygonRing(pHexA, 0.32, 3.0)),
          smoothstep(0.013, 0.003, sdPolygonRing(pHexB, 0.32, 3.0))
        );

        // 4. 8 Orbital Satellite Seal Nodes around r=0.72 WITH nested mini-triangles inside each node!
        vec2 pNodes = rot2(-t * 0.65) * p;
        float nAng = atan(pNodes.y, pNodes.x) + PI;
        float seg8 = TAU / 8.0;
        float snapAng = floor(nAng / seg8 + 0.5) * seg8 - PI;
        vec2 nodeCenter = vec2(cos(snapAng), sin(snapAng)) * 0.72;
        vec2 nodeLocal = rot2(t * 2.4) * (pNodes - nodeCenter);
        float dNode = length(nodeLocal);
        float nodeRing = smoothstep(0.011, 0.0025, abs(dNode - 0.072));
        float nodeTri = smoothstep(0.009, 0.002, sdPolygonRing(nodeLocal, 0.044, 3.0)) * 0.85;
        float nodeDot = smoothstep(0.022, 0.009, dNode);

        // 5. Fine 96-Tick Celestial Compass Rays + Sacred Geometric Filigree Lattice
        float angR = atan(p.y, p.x);
        float ticks = smoothstep(0.84, 0.96, cos(angR * 96.0 + t * 1.2))
          * smoothstep(0.90, 0.91, r) * smoothstep(0.952, 0.942, r);
        float innerRays = smoothstep(0.88, 0.98, cos(angR * 24.0 - t * 2.0))
          * smoothstep(0.18, 0.20, r) * smoothstep(0.34, 0.32, r) * 0.72;
        float filigree = smoothstep(0.92, 0.99, sin(r * 46.0 - t * 4.0) * cos(angR * 16.0 + t * 1.4))
          * smoothstep(0.46, 0.50, r) * smoothstep(0.68, 0.64, r) * 0.38;

        float goldLine = clamp(
          ringOuter + ringOuter2 * 0.85 + ringMid + ringMid2 * 0.65 + ringInner + ringInner2 * 0.7 + ringCore +
          octagram * 1.15 + octagramInner + hexagram * 1.05 + nodeRing + nodeTri + nodeDot +
          glyphs * 0.96 + innerGlyph * 0.82 + ticks + innerRays + filigree,
          0.0,
          1.3
        );

        // Crisp pitch-black sumi-e ink halo directly backing the sacred geometry so it NEVER washes out!
        float inkTrack = smoothstep(0.046, 0.015, abs(r - 0.95))
          + smoothstep(0.044, 0.014, abs(r - 0.73))
          + smoothstep(0.036, 0.012, abs(r - 0.45))
          + smoothstep(0.040, 0.013, sdPolygonRing(pStarA, 0.65, 4.0)) * 0.85
          + smoothstep(0.040, 0.013, sdPolygonRing(pStarB, 0.65, 4.0)) * 0.85
          + trackMask * 0.48
          + trackMask2 * 0.38;
        inkTrack = clamp(inkTrack, 0.0, 1.0);

        float alpha = max(goldLine, inkTrack * 0.80) * revealEdge * uOpacity;
        if (alpha < 0.04) discard;

        float pulse = 0.88 + 0.12 * sin(t * 8.0 - r * 16.0);
        float spectralShift = 0.5 + 0.5 * sin(angR * 4.0 - t * 3.0 + r * 6.0);
        vec3 lineCol = mix(uSecondary, uPrimary, clamp(octagram + ringOuter + nodeDot + hexagram * 0.75 + spectralShift * 0.28, 0.0, 1.0)) * pulse;
        // Hue-preserving chromatic soft-knee: keeps gold/crimson/cyan/violet deeply saturated with ZERO whiteout glare!
        float maxC = max(lineCol.r, max(lineCol.g, lineCol.b));
        if (maxC > 2.0) lineCol *= (2.0 + (maxC - 2.0) * 0.12) / maxC;
        vec3 finalCol = mix(vec3(0.012, 0.006, 0.022), lineCol, smoothstep(0.12, 0.45, goldLine));
        gl_FragColor = vec4(finalCol, clamp(alpha, 0.0, 0.96));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 2. True Relativistic Black-Hole Event Horizon & Photon Ring Shader (HD+ Doppler & Lensing Edition)!
 * Pitch-black abyssal singularity core, razor-sharp incandescent Doppler-beamed Einstein Photon Ring,
 * multi-band gravitational lensing filaments, and high-frequency electric space cracks!
 */
export function createBlackHoleLensMaterial(
  photonColor: THREE.Color,
  accretionColor: THREE.Color,
  accentColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uPhoton: { value: photonColor.clone() },
      uAccretion: { value: accretionColor.clone() },
      uAccent: { value: accentColor.clone() },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      void main() {
        vLocalPos = position;
        // Silky slow relativistic gravitational breathing (zero high-frequency buzz!)
        float wobble = sin(position.x * 4.0 + uTime * 2.4) * cos(position.y * 4.0 - uTime * 1.9) * 0.016;
        vec3 displaced = position + normal * wobble;
        vec4 wp = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uPhoton;
      uniform vec3 uAccretion;
      uniform vec3 uAccent;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 nrm = normalize(vNormalWorld);
        float ndotv = clamp(abs(dot(nrm, viewDir)), 0.0, 1.0);
        float fresnel = 1.0 - ndotv;

        // Asymmetric Relativistic Doppler Beaming (Interstellar Gargantua crescent luminance!)
        vec3 dopplerAxis = normalize(vec3(0.68, 0.52, 0.35));
        float dopplerRaw = dot(nrm, dopplerAxis);
        float doppler = 0.58 + 0.72 * smoothstep(-0.65, 0.85, dopplerRaw);

        // High-res 4-octave domain-warped cosmic accretion filaments + micro-starlight parallax!
        vec2 swirlUv = vLocalPos.xz * 3.1 + vec2(vLocalPos.y * 2.4, -uTime * 2.1);
        float warp = fbm4(swirlUv * 1.45 + vec2(uTime * 0.85, -uTime * 1.25));
        float fil = ridged4(swirlUv * 3.4 + vec2(warp * 2.6, -warp * 2.1 + uTime * 2.6));
        float microStars = smoothstep(0.955, 0.992, hash21(floor(swirlUv * 18.0 + warp * 2.0)));

        // True velvety abyssal Event Horizon center (deep ink-indigo black, NEVER flat plastic grey!)
        float horizonRim = smoothstep(0.54, 0.86, fresnel);
        // Razor-crisp Doppler-beamed Einstein Photon Crescent + inner lensed gravitational echo
        float photonRing = pow(max(0.0001, fresnel), 4.6) * (1.2 + fil * 0.85) * doppler;
        float razorArc = smoothstep(0.048, 0.008, abs(fresnel - 0.78)) * (0.65 + 0.65 * fil) * doppler;
        float innerEcho = smoothstep(0.036, 0.006, abs(fresnel - 0.61)) * (0.38 + 0.62 * fil);
        // Chromatic gravitational lensing dispersion arcs
        float crack = smoothstep(0.70, 0.90, fil) * smoothstep(0.40, 0.86, fresnel);

        vec3 col = vec3(0.003, 0.002, 0.008);
        // Subtle lensed cosmic nebula depth inside the shadow horizon
        col += uAccretion * (microStars * 0.42 * smoothstep(0.68, 0.12, fresnel));
        col = mix(col, uAccretion * 0.78 * doppler, horizonRim * (0.38 + fil * 0.72));
        col += uAccent * (crack * 0.88 + innerEcho * 0.68);
        col += uPhoton * (photonRing * 1.12 + razorArc * 1.35);

        // Hue-preserving luxury soft-knee so photon crescent glows jewel-vivid with ZERO flat washout!
        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.25) col *= (2.25 + (maxC - 2.25) * 0.14) / maxC;

        // Smooth feathered atmospheric corona edge so sphere blends seamlessly into space (no hard bowling-ball outline!)
        float edgeFade = smoothstep(1.0, 0.88, fresnel);
        gl_FragColor = vec4(col, clamp((0.96 - pow(fresnel, 6.0) * 0.35) * edgeFade * uOpacity, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: true,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
  });
}

/**
 * 3. Domain-Warped HD+ Volumetric Anime Inferno / Plasma Shader!
 * 4-octave ridged curl fire + molten gold magma filigree + embedded soaring ember sparks + hand-inked rim!
 */
export function createInfernoPlasmaMaterial(
  hotColor: THREE.Color,
  midColor: THREE.Color,
  darkColor: THREE.Color,
  scrollSpeed = 3.6,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uDissolve: { value: 0.0 },
      uScrollSpeed: { value: scrollSpeed },
      uHot: { value: hotColor.clone() },
      uMid: { value: midColor.clone() },
      uDark: { value: darkColor.clone() },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uScrollSpeed;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      void main() {
        vUv = uv;
        vLocalPos = position;
        // Smoothly tapered displacement (zero at cone tips/caps so silhouettes stay sleek & aerodynamic!)
        float endTaper = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
        float disp = (
          sin(position.y * 5.2 - uTime * uScrollSpeed * 2.2 + position.x * 3.5) * 0.55 +
          cos(position.z * 6.4 - uTime * uScrollSpeed * 1.7) * 0.45
        ) * 0.042 * endTaper;
        vec3 pos = position + normal * disp;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uDissolve;
      uniform float uScrollSpeed;
      uniform vec3 uHot;
      uniform vec3 uMid;
      uniform vec3 uDark;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        float t = floor(uTime * 18.0) / 18.0; // crisp 18fps sakuga fire cadence!
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = clamp(1.0 - abs(dot(normalize(vNormalWorld), viewDir)), 0.0, 1.0);

        // Two-stage 4-octave ridged domain-warped curl flames (ultra-detailed anime flame tongues!)
        vec2 p = vec2(vUv.x * 5.0, vUv.y * 3.5 - t * uScrollSpeed);
        float q = fbm4(p * 1.25 + vec2(0.0, -t * 1.6));
        float f = fbm4(p * 2.45 + vec2(q * 2.2, -q * 1.75 - t * 1.3));
        float ridge = ridged4(p * 3.2 + vec2(q * 1.6, -t * 2.2));

        // Crisp vertical lick erosion at dissolve & tips so flame tongues separate cleanly!
        float lick = f * 0.82 + ridge * 0.18 + (1.0 - fresnel) * 0.20;
        if (lick < uDissolve + 0.22) discard;

        // Sharp volcanic char + blazing crimson-vermilion + incandescent gold core veins!
        float hotBand = smoothstep(0.58, 0.74, f + ridge * 0.14);
        float midBand = smoothstep(0.34, 0.50, f);
        vec3 col = mix(uDark, uMid, midBand);
        col = mix(col, uHot, hotBand);

        // High-frequency incandescent magma filigree + embedded soaring micro-ember sparks!
        float vein = smoothstep(0.055, 0.012, abs(f - 0.55)) + smoothstep(0.76, 0.92, ridge) * 0.55;
        float sparks = smoothstep(0.91, 0.97, vNoise(vec2(vUv.x * 28.0, vUv.y * 18.0 - uTime * uScrollSpeed * 2.8)));
        col += uHot * (vein * 0.48 + sparks * 0.9);

        // Hue-preserving soft-knee so golden flame stays molten-gold & never washes white
        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.15) col *= (2.15 + (maxC - 2.15) * 0.12) / maxC;

        // Hand-inked sumi-e contour on silhouette rim
        float inkRim = smoothstep(0.78, 0.91, fresnel);
        col = mix(col, vec3(0.018, 0.008, 0.022), inkRim * 0.84);

        float alpha = smoothstep(uDissolve + 0.22, uDissolve + 0.34, lick) * uOpacity;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 4. HD+ Jagged Prismatic "Reality Tear" Dimensional Rift Shader!
 * Slices open a star-flecked pitch-black void fracture bordered by prismatic glass cracks & branching sub-fissures!
 */
export function createRealityTearMaterial(
  edgeColor: THREE.Color,
  coreGlowColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uOpen: { value: 1.0 },
      uEdge: { value: edgeColor.clone() },
      uGlow: { value: coreGlowColor.clone() },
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
      uniform float uOpacity;
      uniform float uOpen;
      uniform vec3 uEdge;
      uniform vec3 uGlow;
      varying vec2 vUv;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec2 p = (vUv - 0.5) * 2.0; // x in -1..1 along length, y in -1..1 across tear
        float taper = max(0.0, 1.0 - p.x * p.x);
        if (taper <= 0.01) discard;

        // Jagged lightning-fissured dimensional crack center line + secondary hairline branches!
        float stepT = floor(uTime * 16.0) / 16.0;
        float jag = (fbm4(vec2(p.x * 5.8 + stepT * 2.0, 1.7)) - 0.5) * 0.36;
        float jag2 = (fbm3(vec2(p.x * 16.0 - stepT * 3.5, 4.2)) - 0.5) * 0.14;
        float centerY = (jag + jag2) * taper;
        float d = abs(p.y - centerY);

        float halfW = (0.16 + 0.14 * uOpen) * pow(taper, 0.72);
        float glowW = halfW + 0.24 * taper;

        // Branching hairline glass-shatter sub-cracks radiating outward from the main tear
        float branchNoise = ridged4(vec2(p.x * 9.5 + p.y * 4.5, p.y * 8.0 - stepT * 1.5));
        float subCrack = smoothstep(0.84, 0.95, branchNoise) * smoothstep(glowW * 1.45, halfW, d) * taper;

        if (d > glowW && subCrack < 0.05) discard;

        // Pitch-black cosmic void interior studded with faint astral pinpoints!
        float voidCore = smoothstep(halfW + 0.02, max(0.001, halfW - 0.03), d);
        // Razor blazing prismatic border right on the torn edge of reality!
        float crackBorder = smoothstep(0.095 * taper, 0.012 * taper, abs(d - halfW));
        float prismShift = sin(p.x * 18.0 + uTime * 8.0) * 0.5 + 0.5;
        vec3 prismCol = mix(uEdge, uGlow, crackBorder * 0.8 + prismShift * 0.25);

        float outerAura = smoothstep(glowW, halfW, d) * (0.6 + 0.4 * sin(p.x * 26.0 - uTime * 22.0));

        vec3 col = prismCol;
        col = mix(col, vec3(0.004, 0.002, 0.012), voidCore);
        // Electric micro-sparks & astral star-glints bridging across the pitch-black tear
        float bridge = smoothstep(0.74, 0.88, ridged4(vec2(p.x * 12.0, p.y * 9.0 + stepT * 6.0))) * voidCore;
        float voidStars = smoothstep(0.95, 0.99, hash21(floor(p * 42.0))) * voidCore;
        col += uGlow * (bridge * 0.82 + subCrack * 1.15) + vec3(0.85, 0.92, 1.0) * voidStars * 0.95;

        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.15) col *= (2.15 + (maxC - 2.15) * 0.12) / maxC;

        float alpha = clamp(max(max(voidCore, crackBorder), max(outerAura * 0.75, subCrack * 0.92)), 0.0, 1.0) * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 5. HD+ Feature-Film Volumetric Anime Aurora Sky-Pillar / Energy Beam Shader!
 * Multi-layered braided plasma ribbons + counter-rotating helices + embedded ascending energy sparks + ink rim!
 */
export function createAuroraBeamMaterial(
  coreColor: THREE.Color,
  midColor: THREE.Color,
  outerColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uCore: { value: coreColor.clone() },
      uMid: { value: midColor.clone() },
      uOuter: { value: outerColor.clone() },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        float pulse = sin(uv.y * 12.0 - uTime * 18.0) * 0.055;
        vec3 pos = position + vec3(normal.x, 0.0, normal.z) * pulse;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uOuter;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(abs(dot(normalize(vNormalWorld), viewDir)), 0.0, 1.0);
        float fresnel = 1.0 - ndotv;

        // Vertical fading cleanly at sky apex & anchored hot at ground base
        float yFade = smoothstep(1.0, 0.72, vUv.y) * smoothstep(0.0, 0.06, vUv.y);

        // Multi-stream HD+ braided plasma curtains + counter-spiraling lightning helices + rising sparks!
        float streamA = fbm4(vec2(vUv.x * 7.0, vUv.y * 2.8 - uTime * 5.2));
        float streamB = ridged4(vec2(vUv.x * 12.0 + vUv.y * 3.5, vUv.y * 4.5 - uTime * 7.8));
        float helixA = smoothstep(0.72, 0.94, sin((vUv.x * 6.28318 * 3.0) + vUv.y * 18.0 - uTime * 16.0));
        float helixB = smoothstep(0.78, 0.96, sin((vUv.x * 6.28318 * 4.0) - vUv.y * 22.0 - uTime * 13.0));
        float riseSparks = smoothstep(0.92, 0.98, vNoise(vec2(vUv.x * 34.0, vUv.y * 22.0 - uTime * 14.0)));
        float coreBeam = pow(max(0.0001, ndotv), 1.65);

        float energy = clamp(coreBeam * 0.92 + streamA * 0.48 + streamB * 0.42 + helixA * 0.42 + helixB * 0.28, 0.0, 1.55);
        vec3 col = mix(uOuter, uMid, smoothstep(0.28, 0.66, energy));
        col = mix(col, uCore, smoothstep(0.76, 1.15, energy));
        col += uCore * riseSparks * 0.65;
        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.05) col *= (2.05 + (maxC - 2.05) * 0.12) / maxC;

        // Crisp sumi-e black ink rim on silhouette edge so the sky pillar cuts starkly through air!
        float inkRim = smoothstep(0.72, 0.88, fresnel);
        col = mix(col, vec3(0.014, 0.006, 0.022), inkRim * 0.82);

        float alpha = clamp((0.35 + energy * 0.65) * yFade * smoothstep(0.99, 0.82, fresnel) * uOpacity, 0.0, 0.95);
        if (alpha < 0.03) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 6. Fine-Art Fluttering Japanese Shrine "Ofuda" Paper Talisman Shader!
 * Warm aged washi parchment, bold sumi-e black brush calligraphy kanji strokes,
 * vermilion hanko stamp seal, singed burning molten-gold edges, and 3D cloth flutter wave!
 */
export function createOfudaTalismanMaterial(
  emberColor: THREE.Color,
  sealColor: THREE.Color,
  phase = 0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uBurn: { value: 0.0 },
      uPhase: { value: phase },
      uEmber: { value: emberColor.clone() },
      uSeal: { value: sealColor.clone() },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uPhase;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        // Organic fluttering washi paper wave along card height
        float flutter = sin(uv.y * 5.2 - uTime * 11.5 + uPhase) * 0.12 * (0.25 + uv.y * 0.75);
        float twist = cos(uv.x * 3.5 + uTime * 7.0 + uPhase) * 0.05;
        p.z += flutter + twist;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uBurn;
      uniform vec3 uEmber;
      uniform vec3 uSeal;
      varying vec2 vUv;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec2 uv = vUv;
        float burnNoise = fbm3(uv * vec2(3.5, 6.5) + vec2(1.7, 2.3));
        float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y * 0.5, (1.0 - uv.y) * 0.5));
        float burnCut = uBurn * 0.85 + burnNoise * 0.32;
        if (edgeDist + 0.14 < burnCut - 0.18) discard;

        // Warm textured washi paper fiber base
        float paperTex = vNoise(uv * vec2(18.0, 42.0)) * 0.08;
        vec3 col = vec3(0.95, 0.89, 0.74) - paperTex;

        // Crisp double shrine border frame in sumi-e black & vermilion
        float outerBorder = step(uv.x, 0.09) + step(0.91, uv.x) + step(uv.y, 0.04) + step(0.96, uv.y);
        float innerFrame = smoothstep(0.025, 0.008, abs(uv.x - 0.15)) * step(0.08, uv.y) * step(uv.y, 0.92)
          + smoothstep(0.025, 0.008, abs(uv.x - 0.85)) * step(0.08, uv.y) * step(uv.y, 0.92)
          + smoothstep(0.015, 0.005, abs(uv.y - 0.08)) * step(0.15, uv.x) * step(uv.x, 0.85)
          + smoothstep(0.015, 0.005, abs(uv.y - 0.92)) * step(0.15, uv.x) * step(uv.x, 0.85);
        col = mix(col, vec3(0.03, 0.02, 0.03), clamp(outerBorder, 0.0, 1.0) * 0.92);
        col = mix(col, uSeal * 0.62, clamp(innerFrame, 0.0, 1.0) * 0.9);

        // Bold procedural vertical sumi-e brush kanji strokes down the center spine
        float row = floor(uv.y * 5.0);
        float ry = fract(uv.y * 5.0);
        float inBody = step(0.22, uv.x) * step(uv.x, 0.78) * step(0.12, uv.y) * step(uv.y, 0.86);
        float h1 = hash21(vec2(row, 3.1));
        float h2 = hash21(vec2(row, 8.7));
        float sVert = smoothstep(0.075, 0.02, abs(uv.x - (0.46 + (h1 - 0.5) * 0.16))) * step(0.12, ry) * step(ry, 0.88);
        float sHoriz = smoothstep(0.12, 0.03, abs(ry - (0.35 + h2 * 0.35))) * step(0.24, uv.x) * step(uv.x, 0.76);
        float sDiag = smoothstep(0.08, 0.025, abs((uv.x - 0.5) * 1.4 - (ry - 0.5) * (h1 > 0.5 ? 0.9 : -0.9))) * step(0.2, ry) * step(ry, 0.8);
        float brushInk = clamp(sVert + sHoriz + sDiag * 0.85, 0.0, 1.0) * inBody;
        col = mix(col, vec3(0.02, 0.015, 0.025), brushInk * 0.95);

        // Iconic square vermilion Hanko Shrine Seal stamped near bottom
        float stamp = step(0.32, uv.x) * step(uv.x, 0.68) * step(0.13, uv.y) * step(uv.y, 0.27);
        float stampBorder = stamp * (step(uv.x, 0.36) + step(0.64, uv.x) + step(uv.y, 0.15) + step(0.25, uv.y));
        col = mix(col, uSeal * 0.85, clamp(stamp * 0.45 + stampBorder * 0.85, 0.0, 1.0));

        // Glowing singed molten-gold ember rim along burning edge!
        float emberRim = smoothstep(0.14, 0.0, abs((edgeDist + 0.14) - (burnCut - 0.14))) + smoothstep(0.08, 0.0, edgeDist) * 0.55;
        col += uEmber * emberRim * 1.25;

        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.0) col *= (2.0 + (maxC - 2.0) * 0.12) / maxC;
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 7. Fine-Art Gothic Cathedral Leaded "Stained-Glass Prism" Shader!
 * Crisp Voronoi stained-glass crystal facets framed by pitch-black leaded borders,
 * shifting cyan/violet/crimson/gold prismatic caustics & shimmering Fresnel edge light!
 */
export function createStainedGlassPrismMaterial(
  primaryColor: THREE.Color,
  secondaryColor: THREE.Color,
  accentColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.92 },
      uShatter: { value: 0.0 },
      uPrimary: { value: primaryColor.clone() },
      uSecondary: { value: secondaryColor.clone() },
      uAccent: { value: accentColor.clone() },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uShatter;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uAccent;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ang = atan(p.y, p.x);

        // True polygonal F2-F1 Voronoi crystal facet borders (sharp straight leaded stained-glass panes!)
        vec2 gp = p * 3.2;
        vec2 ip = floor(gp);
        vec2 fp = fract(gp);
        float f1 = 8.0;
        float f2 = 8.0;
        float cellId = 0.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec2 nb = vec2(float(x), float(y));
            vec2 o = vec2(hash21(ip + nb), hash21(ip + nb + vec2(37.2, 17.9)));
            vec2 diff = nb + 0.18 + 0.64 * o - fp;
            float d = length(diff);
            if (d < f1) {
              f2 = f1;
              f1 = d;
              cellId = hash21(ip + nb + vec2(9.1, 5.4));
            } else if (d < f2) {
              f2 = d;
            }
          }
        }
        float edgeDist = f2 - f1;
        float leadLine = smoothstep(0.085, 0.025, edgeDist);

        // Gothic Rose-Window architectural tracery: 12 radial lancet spokes + concentric rings + diamond mullions
        float radialRib = smoothstep(0.042, 0.014, abs(sin(ang * 6.0))) * smoothstep(0.14, 0.24, r);
        float trefoil = smoothstep(0.036, 0.012, abs(r - (0.64 + 0.08 * cos(ang * 6.0))));
        float ringRib = smoothstep(0.048, 0.014, abs(r - 0.90)) + smoothstep(0.026, 0.008, abs(r - 0.36));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = 1.0 - clamp(abs(dot(normalize(vNormalWorld), viewDir)), 0.0, 1.0);

        // Deep cathedral stained-glass jewel tones per polygonal pane (distinct ruby/amber or sapphire/amethyst facets)
        float paneTone = fract(cellId * 1.73 + floor(ang * 1.91) * 0.23);
        vec3 glassCol = mix(uPrimary, uSecondary, smoothstep(0.18, 0.82, paneTone));
        float specularSheen = pow(max(0.0, sin(ang * 2.0 - uTime * 2.2 + cellId * 6.28)), 4.0) * 0.45;
        glassCol = mix(glassCol, uAccent, pow(max(0.0001, fresnel), 2.0) * 0.55 + specularSheen);

        // Crisp pitch-black leaded glass cames + incandescent fracture lines right before shatter
        float structure = clamp(radialRib + ringRib + trefoil, 0.0, 1.0);
        vec3 col = mix(glassCol * 0.62, vec3(0.015, 0.01, 0.024), structure * 0.94);
        col = mix(col, vec3(0.012, 0.008, 0.02), leadLine * (1.0 - uShatter * 0.85) * 0.88);

        // Glowing hairline fracture pulse & gold rim highlight
        float crackGlow = leadLine * (0.18 + uShatter * 1.55);
        col += uAccent * (crackGlow + smoothstep(0.055, 0.012, abs(r - 0.90)) * 0.65);

        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 1.85) col *= (1.85 + (maxC - 1.85) * 0.12) / maxC;

        float alpha = clamp((0.36 + fresnel * 0.34 + structure * 0.48 + leadLine * 0.32) * uOpacity, 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 8. Fine-Art Ukiyo-e Woodblock Ink × Molten-Gold "Kintsugi Petal / Hokusai Wave" Shader!
 * Used for blooming 3D Fire-Lotus petals, Crimson Spider-Lilies (Higanbana), and curling Hokusai flame waves:
 * lacquer-crimson gradient, golden Kintsugi vein cracks, delicate sumi-e woodblock ink contours!
 */
export function createKintsugiPetalMaterial(
  baseColor: THREE.Color,
  tipColor: THREE.Color,
  goldColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uBase: { value: baseColor.clone() },
      uTip: { value: tipColor.clone() },
      uGold: { value: goldColor.clone() },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // Graceful botanical breeze sway near petal tip
        pos.z += sin(uTime * 4.5 + uv.y * 3.8 + position.x * 2.0) * 0.06 * uv.y * uv.y;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uBase;
      uniform vec3 uTip;
      uniform vec3 uGold;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = 1.0 - clamp(abs(dot(normalize(vNormalWorld), viewDir)), 0.0, 1.0);

        // Rich Japanese lacquer-crimson base sweeping into incandescent vermilion-gold tips
        float grad = smoothstep(0.08, 0.92, vUv.y);
        vec3 col = mix(uBase, uTip, grad);

        // Delicate botanical ribs + golden Kintsugi lacquer vein lines!
        float ribs = smoothstep(0.82, 0.96, sin((vUv.x - 0.5) * 28.0) * (1.0 - vUv.y * 0.4));
        float kintsugi = smoothstep(0.84, 0.94, ridged4(vec2(vUv.x * 5.0, vUv.y * 6.0 - uTime * 0.4)));
        float edgeTrim = smoothstep(0.42, 0.48, abs(vUv.x - 0.5)) + smoothstep(0.88, 0.98, vUv.y);

        col += uGold * (ribs * 0.28 + kintsugi * 0.85 + edgeTrim * 0.55);

        // Crisp sumi-e woodblock ink contour on outer grazing edge
        float inkOutline = smoothstep(0.72, 0.90, fresnel);
        col = mix(col, vec3(0.018, 0.008, 0.022), inkOutline * 0.86);

        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.05) col *= (2.05 + (maxC - 2.05) * 0.12) / maxC;

        float alpha = smoothstep(0.0, 0.08, vUv.y) * uOpacity;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

// =========================================================================
// AAA LUXURY PROCEDURAL MATERIAL SHADERS (FORGED RELIC, ENERGY RING, CRYSTAL, SLASH)
// =========================================================================

/**
 * 9. AAA Forged Divine Relic Metalwork Shader!
 * Replaces flat plastic MeshStandardMaterial on the Heavenly Temple Bell, Damascus Katana Blades,
 * Celestial Zodiac Clockwork, Armillary Rings, and Shrine Sun-Spears with:
 * - Hammered / brushed Damascus metallic surface micro-grain
 * - Anisotropic two-tone anime cel-specular highlight ribbon (shifts with camera angle)
 * - Etched luminous filigree, kanji sutra bands, and molten Kintsugi crack veins
 * - Razor iridescent Fresnel rim light + crisp hand-inked outer edge!
 * patternMode: 0 = Carved Bronze Bell / Sutra Bands, 1 = Damascus Katana / Spear, 2 = Celestial Gold Clockwork / Armillary
 */
export function createForgedRelicShaderMaterial(
  baseMetal: THREE.Color,
  veinColor: THREE.Color,
  rimColor: THREE.Color,
  patternMode = 0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uHeat: { value: 0.65 },
      uPatternMode: { value: patternMode },
      uBaseMetal: { value: baseMetal.clone() },
      uVeinColor: { value: veinColor.clone() },
      uRimColor: { value: rimColor.clone() },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uHeat;
      uniform float uPatternMode;
      uniform vec3 uBaseMetal;
      uniform vec3 uVeinColor;
      uniform vec3 uRimColor;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec3 N = normalize(vNormalWorld);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L1 = normalize(vec3(0.55, 0.82, 0.42));
        vec3 L2 = normalize(vec3(-0.65, 0.35, -0.58));

        float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fresnel = 1.0 - ndotv;

        // Hammered patina / brushed Damascus metal micro-grain
        vec2 grainUv = vUv * vec2(14.0, 18.0) + vLocalPos.xy * 1.4;
        float grain = fbm4(grainUv);
        float damascus = sin(vUv.y * 52.0 + grain * 7.5 + vUv.x * 8.0) * 0.5 + 0.5;

        // Perturbed stylized lighting: crisp 2-tone anime metallic cel-shading + blazing anisotropic specular ribbon!
        float nDotL = dot(N, L1) + (grain - 0.5) * 0.22;
        float celDiff = mix(0.28, 1.0, smoothstep(-0.08, 0.32, nDotL));
        vec3 H1 = normalize(L1 + V);
        float specSharp = pow(max(0.0, dot(N, H1)), 38.0) * (0.75 + 0.45 * damascus);
        float specAniso = pow(max(0.0, 1.0 - abs(dot(N, normalize(L1 + V * 0.6)))), 14.0) * 0.42;
        float backRim = pow(max(0.0, dot(N, L2) * 0.5 + 0.5), 2.0) * pow(max(0.0001, fresnel), 2.4);

        vec3 col = uBaseMetal * (0.45 + celDiff * 0.95);
        // Subtle metallic Damascus contrast modulation
        col *= (0.82 + 0.36 * damascus);
        // Crisp warm/cool anime metallic specular gleam!
        col += mix(uRimColor, vec3(1.0, 0.94, 0.82), 0.45) * (specSharp * 1.45 + specAniso * 0.65);

        // Mode-specific engraved luminous filigree & glowing inlays!
        float engraving = 0.0;
        if (uPatternMode < 0.5) {
          // Mode 0: Ancient Japanese Temple Bell (Bonsho) carved horizontal sutra bands, vertical panel ribs & glowing molten fractures!
          float hBands = smoothstep(0.028, 0.006, abs(vUv.y - 0.16))
            + smoothstep(0.024, 0.005, abs(vUv.y - 0.46))
            + smoothstep(0.024, 0.005, abs(vUv.y - 0.72));
          float vPanels = smoothstep(0.05, 0.012, abs(sin(vUv.x * 12.56637)));
          float sutraBand = smoothstep(0.20, 0.23, vUv.y) * smoothstep(0.44, 0.41, vUv.y);
          float sutraTicks = smoothstep(0.62, 0.86, sin(vUv.x * 110.0) * cos(vUv.y * 65.0 + grain * 3.0)) * sutraBand;
          float moltenCracks = smoothstep(0.76, 0.92, ridged4(vec2(vUv.x * 9.0, vUv.y * 6.0 - uTime * 0.25)));
          float heatBase = smoothstep(0.32, 0.0, vUv.y);
          engraving = clamp(hBands * 1.15 + vPanels * 0.38 + sutraTicks * 0.95 + moltenCracks * 0.85 * uHeat + heatBase * 0.9, 0.0, 1.4);
        } else if (uPatternMode < 1.5) {
          // Mode 1: Forged Damascus Katana / Divine Sun-Spear (glowing hamon wave along blade edge + fuller spine + energy flow)
          float hamonWave = 0.72 + 0.12 * sin(vUv.y * 28.0 - uTime * 6.0) + (grain - 0.5) * 0.08;
          float edgeGlow = smoothstep(hamonWave - 0.14, hamonWave + 0.08, vUv.x) + smoothstep(0.84, 0.98, vUv.y);
          float fuller = smoothstep(0.06, 0.015, abs(vUv.x - 0.38)) * 0.72;
          float surge = smoothstep(0.74, 0.94, sin(vUv.y * 16.0 - uTime * 11.0 + damascus * 2.5)) * 0.45;
          engraving = clamp(edgeGlow * 1.15 + fuller + surge * uHeat, 0.0, 1.4);
        } else {
          // Mode 2: Celestial Astronomical Gold Filigree (Zodiac Clockwork & Intersecting Armillary Rings)
          float fineTicks = smoothstep(0.72, 0.94, cos(vUv.x * 160.0 + uTime * 1.2));
          float centerTrack = smoothstep(0.18, 0.04, abs(vUv.y - 0.5));
          float runes = smoothstep(0.65, 0.88, sin(vUv.x * 64.0 - uTime * 3.5) * cos(vUv.y * 18.0 + grain * 4.0));
          float shimmer = 0.72 + 0.28 * sin(vUv.x * 18.0 - uTime * 5.0);
          engraving = clamp((fineTicks * 0.55 + centerTrack * 0.75 + runes * 0.95) * shimmer, 0.0, 1.4);
        }

        float pulse = 0.86 + 0.14 * sin(uTime * 7.0 - vUv.y * 8.0);
        col += uVeinColor * engraving * (0.72 + uHeat * 0.55) * pulse;
        col += uRimColor * (pow(max(0.0001, fresnel), 2.6) * 1.15 + backRim * 0.95);

        // Hue-preserving luxury soft-knee
        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.2) col *= (2.2 + (maxC - 2.2) * 0.14) / maxC;

        // Crisp sumi-e contour on extreme grazing silhouette edge
        float inkEdge = smoothstep(0.86, 0.97, fresnel);
        col = mix(col, vec3(0.014, 0.008, 0.022), inkEdge * 0.72);

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
    transparent: true,
    depthWrite: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 10. AAA Luminous Calligraphic Energy Ring Shader!
 * Replaces flat solid MeshBasicMaterial rings/orbits/soundwaves with flowing plasma streaks,
 * geometric celestial ticks, shimmering star motes, and smooth radial alpha fade!
 */
export function createPremiumEnergyRingMaterial(
  coreColor: THREE.Color,
  outerColor: THREE.Color,
  spinSpeed = 2.4,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uSpin: { value: spinSpeed },
      uCore: { value: coreColor.clone() },
      uOuter: { value: outerColor.clone() },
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
      uniform float uOpacity;
      uniform float uSpin;
      uniform vec3 uCore;
      uniform vec3 uOuter;
      varying vec2 vUv;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        // Works seamlessly on BOTH TorusGeometry (vUv.x around ring, vUv.y across tube) AND RingGeometry!
        float across = abs(vUv.y - 0.5) * 2.0;
        float t = uTime * uSpin;

        float streamA = fbm3(vec2(vUv.x * 12.0 - t, vUv.y * 4.0 + t * 0.4));
        float streamB = ridged4(vec2(vUv.x * 20.0 + t * 1.4, vUv.y * 6.0));
        float runeTicks = smoothstep(0.76, 0.94, cos(vUv.x * 188.495 - t * 2.5)) * smoothstep(0.65, 0.25, across);
        float sparkles = smoothstep(0.89, 0.97, vNoise(vec2(vUv.x * 48.0 - t * 3.0, vUv.y * 12.0)));

        float coreBand = smoothstep(0.62, 0.08, across);
        float energy = clamp(coreBand * (0.65 + streamA * 0.65) + streamB * 0.45 + runeTicks * 0.55, 0.0, 1.4);
        if (energy < 0.14) discard;

        vec3 col = mix(uOuter, uCore, smoothstep(0.32, 0.92, energy));
        col += uCore * (sparkles * 1.15 + runeTicks * 0.45);

        // Crisp thin ink accent along outer edge for anime readability
        float inkRim = smoothstep(0.72, 0.94, across);
        col = mix(col, vec3(0.015, 0.008, 0.025), inkRim * 0.58);

        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.2) col *= (2.2 + (maxC - 2.2) * 0.14) / maxC;

        float alpha = smoothstep(0.98, 0.55, across) * clamp(0.42 + energy * 0.62, 0.0, 0.96) * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 11. AAA Chiseled Arcane Crystal / Gemstone Shader!
 * Used on Orbiting Solar System Planets, Frost-Blue Star-Cathedral Spires, and Shattered Diamond Shards:
 * internal polygonal refraction facets, caustic parallax shimmer, razor diamond speculars & iridescent rim!
 */
export function createChiseledCrystalShaderMaterial(
  deepColor: THREE.Color,
  midColor: THREE.Color,
  facetGlow: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.96 },
      uDeep: { value: deepColor.clone() },
      uMid: { value: midColor.clone() },
      uFacet: { value: facetGlow.clone() },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uDeep;
      uniform vec3 uMid;
      uniform vec3 uFacet;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec3 N = normalize(vNormalWorld);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(vec3(0.48, 0.85, 0.35));
        float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fresnel = 1.0 - ndotv;

        // Parallax-shifted internal Voronoi crystal cleavage planes!
        vec2 parallaxUv = vLocalPos.xz * 2.2 + vec2(vLocalPos.y * 1.8, 0.0) - V.xz * 0.45;
        float facetA = voronoiCell(parallaxUv * 2.4);
        float facetB = ridged4(parallaxUv * 3.1 + vec2(uTime * 0.45, -uTime * 0.3));
        float caustic = smoothstep(0.55, 0.95, facetB) * (0.45 + 0.55 * sin(uTime * 4.5 + facetA * 9.0));

        vec3 H = normalize(L + V);
        float diamondSpec = pow(max(0.0, dot(N, H)), 54.0);
        float sparkle = smoothstep(0.86, 0.98, sin(vLocalPos.x * 24.0 + V.x * 16.0) * cos(vLocalPos.y * 24.0 + uTime * 5.0));

        vec3 col = mix(uDeep, uMid, smoothstep(0.12, 0.85, facetA + fresnel * 0.45));
        col += uFacet * (caustic * 0.72 + pow(max(0.0001, fresnel), 2.2) * 1.15);
        col += mix(uFacet, vec3(1.0, 0.98, 1.0), 0.6) * (diamondSpec * 1.65 + sparkle * 0.85);

        // Crisp faceted dark cleavage edge for gem-like clarity
        float edgeCut = smoothstep(0.09, 0.015, facetA);
        col = mix(col, uFacet * 1.35, edgeCut * 0.65);

        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.25) col *= (2.25 + (maxC - 2.25) * 0.14) / maxC;

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
    transparent: true,
    depthWrite: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 12. AAA Volumetric Anime Watercolor/Ink Slash Wave Shader!
 * Multi-layered hand-painted speed striations, razor iridescent cutting edge,
 * dissolving sumi-e ink splatter wake, and tapered crescent needle tips!
 */
export function createVolumetricSlashWaveMaterial(
  coreColor: THREE.Color,
  midColor: THREE.Color,
  inkColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uHead: { value: 1.0 },
      uTail: { value: 0.0 },
      uCore: { value: coreColor.clone() },
      uMid: { value: midColor.clone() },
      uInk: { value: inkColor.clone() },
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
      uniform float uOpacity;
      uniform float uHead;
      uniform float uTail;
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uInk;
      varying vec2 vUv;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        // vUv.x = sweep progression along arc (0..1), vUv.y = inner-to-outer blade width (0..1)
        float sweepMask = smoothstep(uTail - 0.05, uTail + 0.16, vUv.x) * smoothstep(uHead + 0.04, uHead - 0.12, vUv.x);
        if (sweepMask < 0.02) discard;

        // Crescent tip taper (razor sharp at head & tail!)
        float archTaper = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        float streakNoise = fbm4(vec2(vUv.x * 9.0 - uTime * 8.0, vUv.y * 14.0));
        float speedNeedles = ridged4(vec2(vUv.x * 16.0 - uTime * 12.0, vUv.y * 22.0));

        // Razor leading edge at vUv.y ~ 0.85, trailing ink splatter dissolving toward vUv.y = 0
        float edgeDist = 1.0 - vUv.y;
        float cutWidth = (0.28 + archTaper * 0.68) * (0.72 + streakNoise * 0.55);
        float bodyMask = smoothstep(cutWidth, cutWidth * 0.25, edgeDist) * smoothstep(0.0, 0.09, edgeDist);
        if (bodyMask < 0.08) discard;

        float razorCore = smoothstep(0.24, 0.04, edgeDist) * archTaper;
        float inkSplatter = smoothstep(0.52, 0.85, streakNoise) * smoothstep(0.18, 0.72, edgeDist);

        vec3 col = mix(uInk, uMid, smoothstep(0.18, 0.62, bodyMask + speedNeedles * 0.35));
        col = mix(col, uCore, clamp(razorCore * 1.25 + speedNeedles * 0.42 * archTaper, 0.0, 1.0));
        // Bold sumi-e ink brush strokes along the trailing wake
        col = mix(col, vec3(0.012, 0.006, 0.02), inkSplatter * 0.78);

        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.3) col *= (2.3 + (maxC - 2.3) * 0.14) / maxC;

        float alpha = clamp(bodyMask * sweepMask * uOpacity * 1.15, 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * 13. AAA Photographic-Negative / Polarity-Inverted Domain Shader!
 * Renders Domain-Awakened inverted sculptures with breathtaking anime negative-frame artistry:
 * - mode 0 (Shrine Black-Sun Negative): Pitch-obsidian void core + carved arterial-crimson & bone-silver Voronoi veins + blinding bone-white negative Fresnel rim + spectral cyan-teal negative edge glint
 * - mode 1 (Void White-Hole Negative): Incandescent pearl-ivory / liquid-platinum core + carved pitch-black ink celestial filigree + golden-rose prism refraction rim + razor pitch-black sumi-e inversion halo!
 * Zero washed-out flat white: hue-preserving soft knee + crisp dark contour lines ensure 100% sculptural depth!
 */
export function createInvertedNegativeMaterial(
  coreColor: THREE.Color,
  rimColor: THREE.Color,
  veinColor: THREE.Color,
  invertMode = 0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.98 },
      uMode: { value: invertMode },
      uCore: { value: coreColor.clone() },
      uRim: { value: rimColor.clone() },
      uVein: { value: veinColor.clone() },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uMode;
      uniform vec3 uCore;
      uniform vec3 uRim;
      uniform vec3 uVein;
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      ${GLSL_PROCEDURAL_NOISE}

      void main() {
        vec3 N = normalize(vNormalWorld);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(vec3(0.45, 0.85, 0.38));

        float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fresnel = 1.0 - ndotv;

        vec2 pUv = vLocalPos.xz * 2.1 + vec2(vLocalPos.y * 1.9, -uTime * 0.22);
        // Razor fractal kintsugi / anime-ink crack veins (ZERO polka-dots!)
        float rA = ridged4(pUv * 2.4 + vec2(uTime * 0.25, -uTime * 0.14));
        float rB = ridged4(pUv * 4.2 - vec2(rA * 1.35, uTime * 0.20));
        float fissure = smoothstep(0.80, 0.95, rA * 0.58 + rB * 0.52);
        float ridge = smoothstep(0.62, 0.88, rA);
        // Sleek geometric celestial meridian / filigree rings instead of dot grids
        float meridian = smoothstep(0.94, 0.995, abs(sin(vUv.x * 37.699 + uTime * 0.65)));
        float latitude = smoothstep(0.94, 0.995, abs(sin(vUv.y * 18.849 - uTime * 0.45)));
        float runeBand = max(meridian, latitude) * 0.72;

        // Inverted lighting ramp (shadow side catches luminous negative rim, lit side stays crisp sculpted!)
        float nDotL = dot(N, L);
        float invShade = smoothstep(0.42, -0.35, nDotL);
        vec3 H = normalize(L + V);
        float spec = pow(max(0.0, dot(N, H)), 42.0);

        vec3 col;
        if (uMode < 0.5) {
          // Mode 0: Malevolent Shrine Negative (Velvet Pitch-Obsidian Core -> Blazing Arterial Crimson Veins -> Razor Bone-White Negative Rim!)
          col = uCore * (0.28 + 0.42 * (1.0 - invShade));
          col += uVein * (fissure * 1.45 + ridge * 0.72 + runeBand * 0.65);
          // Razor photographic-negative bone-white rim shell
          float negShell = smoothstep(0.32, 0.76, fresnel);
          col = mix(col, uRim, negShell * 0.94);
          col += uRim * (spec * 1.25 + pow(max(0.0001, fresnel), 2.6) * 0.85);
          // Outermost ink silhouette wire keeps every fang/petal/blade razor-crisp!
          float outerInk = smoothstep(0.90, 0.99, fresnel);
          col = mix(col, vec3(0.008, 0.003, 0.012), outerInk * 0.88);
        } else {
          // Mode 1: Unlimited Void Negative (Incandescent Pearl-Ivory Core -> Deep Pitch-Black Sumi-e Ink Filigree -> Prismatic Gold-Cyan Edge -> Black-Ink Outer Halo!)
          col = uCore * (0.86 + 0.18 * (1.0 - invShade));
          // Carved pitch-black sumi-e ink negative cracks & astronomical filigree inside the pearl-white core!
          float inkCarve = clamp(fissure * 1.12 + runeBand * 0.78, 0.0, 1.0);
          col = mix(col, vec3(0.01, 0.008, 0.025), inkCarve * 0.92);
          // Liquid gold / inverted cyan-prism luminous vein glow beside the ink cracks
          col += uVein * (ridge * 0.78 + spec * 1.05);
          // Crisp inverted pitch-black eclipse band framing the outer luminous prism rim!
          float darkEclipseRim = smoothstep(0.46, 0.72, fresnel) * smoothstep(0.94, 0.78, fresnel);
          col = mix(col, vec3(0.008, 0.006, 0.022), darkEclipseRim * 0.96);
          float outerPrismRim = smoothstep(0.76, 0.95, fresnel);
          col = mix(col, uRim, outerPrismRim * 0.96);
        }

        float maxC = max(col.r, max(col.g, col.b));
        if (maxC > 2.25) col *= (2.25 + (maxC - 2.25) * 0.14) / maxC;

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
    transparent: true,
    depthWrite: true,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}




