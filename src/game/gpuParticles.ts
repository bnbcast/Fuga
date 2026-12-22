import * as THREE from 'three';

interface StormEmitter {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  active: boolean;
  elapsed: number;
  duration: number;
}

/**
 * Pure GPU Closed-Form Velocity-Stretched Anime Spark Needle Storm.
 * Renders razor-thin, ink-outlined anime spark needles aligned analytically along
 * each particle's instantaneous velocity V(t) = dP/dt.
 * Tuned strictly below HDR bloom threshold with camera-proximity culling so sparks
 * stay crisp, ground-hugging, and never fill the screen or camera lens with glare.
 */
export class GpuBallisticStorm {
  private readonly scene: THREE.Scene;
  private readonly emitters: StormEmitter[] = [];
  private cursor = 0;
  private readonly sharedGeo: THREE.InstancedBufferGeometry;

  constructor(scene: THREE.Scene, isSoftwareGl: boolean, useHdrPipeline = !isSoftwareGl) {
    this.scene = scene;
    // Crisp, refined needle budget: never floods the screen with giant glowing confetti!
    const countPerEmitter = isSoftwareGl ? 160 : 260;
    this.sharedGeo = this.buildInstancedNeedleGeometry(countPerEmitter);

    for (let i = 0; i < 6; i++) {
      const material = this.createStormMaterial(useHdrPipeline);
      const mesh = new THREE.Mesh(this.sharedGeo, material);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 6;
      scene.add(mesh);

      this.emitters.push({
        mesh,
        material,
        active: false,
        elapsed: 0,
        duration: 2.6,
      });
    }
  }

  private buildInstancedNeedleGeometry(count: number): THREE.InstancedBufferGeometry {
    const geo = new THREE.InstancedBufferGeometry();
    // Base unit diamond-needle quad in local (x = along velocity [-0.5..0.5], y = width [-0.5..0.5])
    const baseVerts = new Float32Array([
      -0.5, 0.0, 0.0,
       0.0, 0.5, 0.0,
       0.5, 0.0, 0.0,
       0.0, -0.5, 0.0,
    ]);
    const baseUvs = new Float32Array([
      0.0, 0.5,
      0.5, 1.0,
      1.0, 0.5,
      0.5, 0.0,
    ]);
    const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
    geo.setAttribute('position', new THREE.BufferAttribute(baseVerts, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(baseUvs, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.instanceCount = count;

    const startPositions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    // [dragK, swirlRate, thickness, colorBand]
    const params = new Float32Array(count * 4);
    const instanceRank = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const u1 = Math.random();
      const u2 = Math.random();
      const u3 = Math.random();

      const theta = u1 * Math.PI * 2;
      const phi = Math.acos(1 - u2 * 0.92);
      const speed = 5.5 + Math.pow(u3, 0.8) * 18.0;

      const vx = Math.sin(phi) * Math.cos(theta) * speed;
      // Low, dramatic arena-hugging arcs so sparks NEVER fly up into the camera lens!
      const vy = Math.abs(Math.cos(phi)) * speed * 0.52 + 2.0;
      const vz = Math.sin(phi) * Math.sin(theta) * speed;

      const i3 = i * 3;
      const spawnR = 0.5 + Math.random() * 1.4;
      startPositions[i3] = Math.cos(theta) * Math.sin(phi) * spawnR;
      startPositions[i3 + 1] = 0.28 + Math.random() * 1.1;
      startPositions[i3 + 2] = Math.sin(theta) * Math.sin(phi) * spawnR;

      velocities[i3] = vx;
      velocities[i3 + 1] = vy;
      velocities[i3 + 2] = vz;

      const i4 = i * 4;
      params[i4] = 1.1 + Math.random() * 1.8; // exponential air drag k
      params[i4 + 1] = (Math.random() - 0.5) * 3.4; // vortex swirl angular velocity
      params[i4 + 2] = 0.022 + Math.pow(Math.random(), 2.2) * 0.036; // razor-thin needle width
      params[i4 + 3] = Math.random(); // color band selector (0..1)
      instanceRank[i] = i / count;
    }

    geo.setAttribute('aStartPos', new THREE.InstancedBufferAttribute(startPositions, 3));
    geo.setAttribute('aVelocity', new THREE.InstancedBufferAttribute(velocities, 3));
    geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4));
    geo.setAttribute('aRank', new THREE.InstancedBufferAttribute(instanceRank, 1));
    return geo;
  }

  private createStormMaterial(useHdrPipeline: boolean): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uOrigin: { value: new THREE.Vector3() },
        uElapsed: { value: 0 },
        uDuration: { value: 2.6 },
        uPower: { value: 1.0 },
        uStyle: { value: 0.0 }, // 0 = Flame/Fuga, 1 = Void/Hollow Purple, 2 = Crimson Red
        uImplode: { value: 0.0 }, // 0 = Outward Explosion, 1 = Inward Vacuum Implosion
        uDensity: { value: 1.0 }, // 0..1 fraction of pool visible for this burst
        uHdrScale: { value: useHdrPipeline ? 0.96 : 0.94 },
      },
      vertexShader: `
        attribute vec3 aStartPos;
        attribute vec3 aVelocity;
        attribute vec4 aParams;
        attribute float aRank;

        uniform vec3 uOrigin;
        uniform float uElapsed;
        uniform float uDuration;
        uniform float uPower;
        uniform float uImplode;
        uniform float uDensity;

        varying vec2 vUv;
        varying float vBand;
        varying float vLife;
        varying float vTwinkle;
        varying float vCamFade;

        void main() {
          vUv = uv;
          if (aRank > uDensity) {
            vLife = 0.0;
            vCamFade = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }

          float t = max(0.0, uElapsed);
          float lifeNorm = clamp(t / max(uDuration, 0.05), 0.0, 1.0);
          vLife = 1.0 - lifeNorm;
          vBand = aParams.w;
          // Silky-smooth sinusoidal starlight breathing (ZERO harsh 12 Hz static buzz!)
          vTwinkle = 0.68 + 0.32 * sin(t * 3.8 + aParams.w * 31.4159);

          float k = aParams.x * 1.15;
          float swirl = aParams.y * 0.72;
          float width = aParams.z * (0.78 + min(uPower, 1.35) * 0.28);

          vec3 worldCenter;
          vec3 instVel;

          if (uImplode > 0.5) {
            float pull = pow(max(0.0001, lifeNorm), 1.5);
            vec3 dirOut = normalize(aVelocity + vec3(0.0001));
            float outerR = (4.2 + aParams.w * 6.5) * min(uPower, 1.35);
            float currR = mix(outerR, 0.25, pull);
            vec3 offset = dirOut * currR;
            offset.y = clamp(offset.y * 0.42 + 1.2, 0.25, 7.5);
            worldCenter = uOrigin + offset;
            instVel = -dirOut * (12.0 + pull * 16.0);
          } else {
            float expKt = exp(-k * t);
            float dragFactor = (1.0 - expKt) / max(k, 0.01);
            vec3 v0 = aVelocity * min(uPower, 1.25) * 0.85;
            vec3 disp = v0 * dragFactor;

            // Graceful floating ember/starlight buoyancy instead of frantic erratic jitter!
            float gravEff = 11.5 * (0.38 + (1.0 - vBand) * 0.45);
            float updraft = (1.0 - exp(-t * 0.9)) * 2.85 * (0.45 + vBand * 0.75);
            disp.y += -0.5 * gravEff * t * t + updraft * t;

            instVel = v0 * expKt;
            instVel.y += -gravEff * t + updraft;

            float angle = swirl * min(t, 2.2) * 0.52;
            float ca = cos(angle);
            float sa = sin(angle);
            vec2 rotDisp = vec2(disp.x * ca - disp.z * sa, disp.x * sa + disp.z * ca);
            disp.x = rotDisp.x;
            disp.z = rotDisp.y;
            vec2 rotVel = vec2(instVel.x * ca - instVel.z * sa, instVel.x * sa + instVel.z * ca);
            instVel.x = rotVel.x;
            instVel.z = rotVel.y;

            worldCenter = uOrigin + aStartPos * min(uPower, 1.3) + disp;
            worldCenter.y = min(worldCenter.y, 11.5);
            if (worldCenter.y < 0.08) {
              worldCenter.y = 0.08 + abs(worldCenter.y - 0.08) * 0.22;
              instVel.y = abs(instVel.y) * 0.32;
            }
          }

          // Strict camera-proximity fade so no spark ever blows up into a huge square on the lens!
          float camDist = distance(cameraPosition, worldCenter);
          vCamFade = smoothstep(8.2, 14.5, camDist);
          if (vCamFade <= 0.02) {
            vLife = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }

          float speed = length(instVel);
          vec3 forward = speed > 0.001 ? instVel / speed : vec3(0.0, 1.0, 0.0);
          vec3 toCam = normalize(cameraPosition - worldCenter);
          vec3 side = cross(toCam, forward);
          float sideLen = length(side);
          side = sideLen > 0.001 ? side / sideLen : vec3(1.0, 0.0, 0.0);

          float sizeCurve = smoothstep(0.0, 0.08, lifeNorm) * smoothstep(1.0, 0.35, lifeNorm);
          float stretchLen = clamp(speed * 0.042, width * 1.8, 1.15) * (0.48 + sizeCurve * 0.62);
          float finalW = width * (0.48 + sizeCurve * 0.62);

          vec3 vertexWorld = worldCenter + forward * (position.x * stretchLen) + side * (position.y * finalW);
          gl_Position = projectionMatrix * viewMatrix * vec4(vertexWorld, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uStyle;
        uniform float uHdrScale;
        varying vec2 vUv;
        varying float vBand;
        varying float vLife;
        varying float vTwinkle;
        varying float vCamFade;

        void main() {
          if (vLife <= 0.02 || vCamFade <= 0.02) discard;

          vec2 p = abs(vUv - 0.5) * 2.0;
          float d = p.x + p.y;
          if (d > 1.0) discard;

          // Bold 96-bit jewel-tone sparks framed in crisp sumi-e ink (silky smooth fade, ZERO strobing!)
          vec3 col;
          if (d > 0.68) {
            col = vec3(0.012, 0.008, 0.020);
          } else if (uStyle > 1.5) {
            col = vBand > 0.68
              ? vec3(1.18, 0.72, 0.36) * (uHdrScale * 1.08)
              : (vBand > 0.3
                ? vec3(1.15, 0.08, 0.24) * (uHdrScale * 1.02)
                : vec3(0.74, 0.02, 0.16) * (uHdrScale * 0.88));
          } else if (uStyle > 0.5) {
            col = vBand > 0.68
              ? vec3(0.32, 0.92, 1.24) * (uHdrScale * 1.08)
              : (vBand > 0.32
                ? vec3(0.66, 0.14, 1.22) * (uHdrScale * 1.02)
                : vec3(0.10, 0.56, 1.24) * (uHdrScale * 0.92));
          } else {
            col = vBand > 0.68
              ? vec3(1.22, 0.84, 0.18) * (uHdrScale * 1.08)
              : (vBand > 0.32
                ? vec3(1.18, 0.28, 0.03) * (uHdrScale * 1.02)
                : vec3(0.88, 0.06, 0.03) * (uHdrScale * 0.88));
          }

          float alpha = smoothstep(0.0, 0.28, vLife) * vTwinkle * vCamFade * 0.92;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
  }

  public triggerBurst(
    origin: THREE.Vector3,
    power: number,
    style: 'pyro' | 'void' | 'red',
    duration = 2.4,
    implode = false,
    density = 0.85,
  ): void {
    const em = this.emitters[this.cursor];
    this.cursor = (this.cursor + 1) % this.emitters.length;
    em.active = true;
    em.elapsed = 0;
    em.duration = Math.min(duration, 2.8);
    em.mesh.visible = true;
    em.material.uniforms.uOrigin.value.copy(origin);
    em.material.uniforms.uElapsed.value = 0;
    em.material.uniforms.uDuration.value = em.duration;
    em.material.uniforms.uPower.value = power;
    em.material.uniforms.uStyle.value = style === 'red' ? 2.0 : style === 'void' ? 1.0 : 0.0;
    em.material.uniforms.uImplode.value = implode ? 1.0 : 0.0;
    em.material.uniforms.uDensity.value = Math.max(0.08, Math.min(1.0, density));
  }

  public update(dt: number): void {
    for (const em of this.emitters) {
      if (!em.active) continue;
      em.elapsed += dt;
      em.material.uniforms.uElapsed.value = em.elapsed;
      if (em.elapsed >= em.duration) {
        em.active = false;
        em.mesh.visible = false;
      }
    }
  }

  public reset(): void {
    for (const em of this.emitters) {
      em.active = false;
      em.elapsed = 0;
      em.mesh.visible = false;
    }
  }

  public setHdrPipeline(useHdrPipeline: boolean): void {
    const scale = useHdrPipeline ? 0.96 : 0.94;
    for (const em of this.emitters) {
      em.material.uniforms.uHdrScale.value = scale;
    }
  }

  public dispose(): void {
    for (const em of this.emitters) {
      this.scene.remove(em.mesh);
      em.material.dispose();
    }
    this.sharedGeo.dispose();
  }
}
