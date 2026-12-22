/**
 * Zero-Buzz Celestial Shrine & Symphony Web Audio Synthesizer.
 * Re-scored with 100% pure sine/triangle Japanese Bonsho temple bells,
 * Hirajoshi pentatonic crystal chimes, resonant Taiko sub-bass drums,
 * and silky warm-filtered wind swells (ZERO raw sawtooth, square, or static buzz!).
 */
export class SorceryAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.44, this.ctx.currentTime, 0.025);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master silky cinema lowpass shelf at 5800 Hz to guarantee warm studio resonance with zero harsh buzz
      this.masterFilter = this.ctx.createBiquadFilter();
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.value = 5800;
      this.masterFilter.Q.value = 0.7;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.44;
      this.masterGain.connect(this.masterFilter).connect(this.ctx.destination);
      this.noiseBuffer = this.createPinkNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /**
   * Warm velvet pink-tinted noise buffer (far silkier and warmer than harsh white noise).
   */
  private createPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 2.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.06) * 1.8));
    }
    return buffer;
  }

  private ready(): { ctx: AudioContext; out: GainNode } | null {
    if (this.muted) return null;
    if (!this.ctx || !this.masterGain) this.unlock();
    if (!this.ctx || !this.masterGain) return null;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, out: this.masterGain };
  }

  private jitter(base: number, pct = 0.05): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  /**
   * Authentic Japanese Bonsho bronze temple bell using pure sine inharmonic partials.
   */
  private playTempleBell(
    ctx: AudioContext,
    out: GainNode,
    now: number,
    fundamental: number,
    duration: number,
    volume: number,
  ): void {
    const ratios = [1.0, 2.0, 2.756, 4.07, 5.40];
    const weights = [1.0, 0.52, 0.34, 0.18, 0.09];
    const decays = [1.0, 0.78, 0.56, 0.38, 0.24];

    for (let i = 0; i < ratios.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : i === 1 ? 'triangle' : 'sine';
      const freq = fundamental * ratios[i];
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.992, now + duration * decays[i]);

      const g = ctx.createGain();
      const peak = volume * weights[i];
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, now + duration * decays[i]);

      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + duration * decays[i] + 0.04);
    }
  }

  /**
   * Shimmering crystalline glass-harp / celestial chime arpeggio.
   */
  private playCrystalChime(
    ctx: AudioContext,
    out: GainNode,
    now: number,
    freqs: number[],
    stagger: number,
    duration: number,
    volume: number,
  ): void {
    for (let i = 0; i < freqs.length; i++) {
      const t = now + i * stagger;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 1.004, t + duration);

      const g = ctx.createGain();
      const peak = volume / Math.sqrt(i + 1);
      g.gain.setValueAtTime(0.0008, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + duration);

      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + duration + 0.03);
    }
  }

  /**
   * Deep resonant Japanese Taiko drum sub-bass impact.
   */
  private playTaikoDrum(
    ctx: AudioContext,
    out: GainNode,
    now: number,
    startHz: number,
    endHz: number,
    duration: number,
    volume: number,
  ): void {
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(startHz, now);
    sub.frequency.exponentialRampToValueAtTime(endHz, now + duration * 0.85);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    sub.connect(g).connect(out);
    sub.start(now);
    sub.stop(now + duration + 0.04);
  }

  /**
   * Silky lowpass-filtered wind / flame silk swell (zero static buzz).
   */
  private playSilkWhoosh(
    ctx: AudioContext,
    out: GainNode,
    now: number,
    startHz: number,
    endHz: number,
    duration: number,
    volume: number,
  ): void {
    if (!this.noiseBuffer) return;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(startHz, now);
    lp.frequency.exponentialRampToValueAtTime(Math.max(90, endHz), now + duration);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(volume, now + Math.min(0.04, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    noise.connect(lp).connect(g).connect(out);
    noise.start(now);
    noise.stop(now + duration + 0.04);
  }

  public playSlash(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Silky silk-fan blade whoosh + resonant Damascus steel harmonic ring
    this.playSilkWhoosh(ctx, out, now, this.jitter(1350), this.jitter(260), 0.22, 0.24);
    this.playCrystalChime(
      ctx,
      out,
      now,
      [this.jitter(880), this.jitter(1318.5)],
      0.018,
      0.26,
      0.11,
    );
  }

  public playDash(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    this.playSilkWhoosh(ctx, out, now, 980, 220, 0.2, 0.2);
    this.playCrystalChime(ctx, out, now, [587.33, 880], 0.02, 0.18, 0.07);
  }

  public playNovaCharge(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(293.66, now);
    osc.frequency.exponentialRampToValueAtTime(587.33, now + 0.28);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playNovaBlast(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Solemn Celestial Bonsho Temple Bell Toll + deep Taiko resonance + airy silk swell
    this.playTaikoDrum(ctx, out, now, 128, 36, 0.62, 0.56);
    this.playTempleBell(ctx, out, now, this.jitter(146.83, 0.02), 1.45, 0.24);
    this.playSilkWhoosh(ctx, out, now, 1180, 210, 0.55, 0.28);
  }

  public playFugaForge(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Lush rising Japanese Hirajoshi golden pentatonic harmonic swell (pure sine + triangle, ZERO sawtooth!)
    const freqs = [293.66, 329.63, 440, 587.33, 880];
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i];
      const osc = ctx.createOscillator();
      osc.type = i < 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 0.94, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, now + 0.65);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0008, now);
      gain.gain.linearRampToValueAtTime(0.11 / Math.sqrt(i + 1), now + 0.42);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.72);
      osc.connect(gain).connect(out);
      osc.start(now);
      osc.stop(now + 0.75);
    }

    this.playSilkWhoosh(ctx, out, now, 420, 1280, 0.62, 0.22);
  }

  public playFugaLaunch(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Majestic Suzaku Phoenix wing-sweep + golden pentatonic chord
    this.playSilkWhoosh(ctx, out, now, 1480, 240, 0.42, 0.3);
    this.playCrystalChime(ctx, out, now, [587.33, 880, 1174.66, 1760], 0.028, 0.52, 0.14);
  }

  public playFugaDetonate(overdrive: boolean): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // 1. Cataclysmic Taiko & Great Temple Gong drop (ZERO harsh square snap!)
    this.playTaikoDrum(ctx, out, now, overdrive ? 115 : 98, 24, 1.45, 0.85);
    this.playTempleBell(ctx, out, now + 0.02, overdrive ? 110 : 130.81, 2.2, 0.3);

    // 2. Shimmering golden lotus ember-chimes blooming skyward
    const bloomNotes = overdrive
      ? [587.33, 880, 1174.66, 1318.51, 1760]
      : [440, 659.25, 880, 1174.66];
    this.playCrystalChime(ctx, out, now + 0.04, bloomNotes, 0.042, 0.95, 0.14);

    // 3. Warm roaring solar wind column
    this.playSilkWhoosh(ctx, out, now + 0.02, 1650, 140, 1.55, 0.42);
  }

  public playDomainOpen(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Monumental Ancient Shrine Bonsho Bell + deep resonant pedal fifth
    this.playTaikoDrum(ctx, out, now, 88, 28, 1.85, 0.62);
    this.playTempleBell(ctx, out, now, 73.42, 2.6, 0.36);
    this.playCrystalChime(ctx, out, now + 0.08, [293.66, 440, 659.25], 0.07, 1.6, 0.1);
  }

  public playDomainSlash(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Delicate crystalline katana chime (ZERO sawtooth buzz!)
    this.playCrystalChime(ctx, out, now, [this.jitter(1174.66), this.jitter(1760)], 0.012, 0.14, 0.07);
  }

  public playDomainShatter(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Graceful glass-cathedral chime cascade + soft wind exhale (ZERO harsh static!)
    this.playCrystalChime(ctx, out, now, [1760, 1318.5, 1174.66, 880, 587.33], 0.032, 0.65, 0.13);
    this.playSilkWhoosh(ctx, out, now, 1400, 260, 0.45, 0.2);
  }

  public playHit(heavy = false): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Warm muffled Taiko strike + subtle bell overtone (ZERO sawtooth!)
    this.playTaikoDrum(ctx, out, now, this.jitter(heavy ? 140 : 210), 48, heavy ? 0.18 : 0.11, heavy ? 0.34 : 0.18);
    if (heavy) {
      this.playCrystalChime(ctx, out, now, [this.jitter(587.33)], 0, 0.16, 0.08);
    }
  }

  public playTelegraph(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(392, now);
    osc.frequency.exponentialRampToValueAtTime(784, now + 0.18);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playPlayerHurt(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Deep resonant muted low-drum thump (ZERO sawtooth!)
    this.playTaikoDrum(ctx, out, now, 132, 42, 0.28, 0.42);
  }

  public playDefeat(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    const freqs = [293.66, 261.63, 220, 146.83];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.16;
      this.playTempleBell(ctx, out, t, f, 0.85, 0.16);
    });
  }

  public playChargeTick(tier: 1 | 2 | 3, isVoid: boolean): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    const chord = isVoid
      ? tier === 1 ? [392, 587.33] : tier === 2 ? [523.25, 783.99] : [659.25, 987.77, 1318.5]
      : tier === 1 ? [293.66, 440] : tier === 2 ? [440, 659.25] : [587.33, 880, 1174.66];

    this.playCrystalChime(ctx, out, now, chord, 0.025, 0.34, 0.12 + tier * 0.03);
  }

  public playHollowPurpleCharge(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Dual celestial Lapse (sapphire) + Reversal (ruby) glass-harp harmonic convergence (ZERO sawtooth!)
    const leftOsc = ctx.createOscillator();
    leftOsc.type = 'sine';
    leftOsc.frequency.setValueAtTime(293.66, now);
    leftOsc.frequency.exponentialRampToValueAtTime(440, now + 0.58);

    const rightOsc = ctx.createOscillator();
    rightOsc.type = 'triangle';
    rightOsc.frequency.setValueAtTime(659.25, now);
    rightOsc.frequency.exponentialRampToValueAtTime(442, now + 0.58);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(0.2, now + 0.38);
    g1.gain.exponentialRampToValueAtTime(0.0008, now + 0.66);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.001, now);
    g2.gain.linearRampToValueAtTime(0.14, now + 0.38);
    g2.gain.exponentialRampToValueAtTime(0.0008, now + 0.66);

    leftOsc.connect(g1).connect(out);
    rightOsc.connect(g2).connect(out);
    leftOsc.start(now);
    rightOsc.start(now);
    leftOsc.stop(now + 0.68);
    rightOsc.stop(now + 0.68);

    this.playCrystalChime(ctx, out, now + 0.05, [880, 1174.66, 1318.5], 0.06, 0.55, 0.09);
  }

  public playHollowPurpleLaunch(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Deep gravitational cello/sub pull + ethereal crystal shimmer
    this.playTaikoDrum(ctx, out, now, 320, 62, 0.42, 0.34);
    this.playSilkWhoosh(ctx, out, now, 1350, 220, 0.38, 0.24);
    this.playCrystalChime(ctx, out, now, [987.77, 1318.5, 1975.5], 0.025, 0.45, 0.11);
  }

  public playHollowPurpleDetonate(overdrive: boolean): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // 1. Celestial Cathedral Crystal Chime Cascade (pure luminous overtones!)
    const chimes = overdrive
      ? [587.33, 880, 1174.66, 1760, 2349.3]
      : [440, 659.25, 987.77, 1480];
    this.playCrystalChime(ctx, out, now, chimes, 0.032, 1.15, 0.16);

    // 2. Monumental Interstellar Gravitational Sub-Bass Drop + Celestial Bell
    this.playTaikoDrum(ctx, out, now + 0.02, overdrive ? 132 : 112, 22, 1.55, 0.88);
    this.playTempleBell(ctx, out, now + 0.04, 98.0, 2.25, 0.26);

    // 3. Silky cosmic wind sweep (capped warm, zero static harshness)
    this.playSilkWhoosh(ctx, out, now + 0.02, 1600, 120, 1.5, 0.34);
  }

  public playVoidDomainOpen(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Haunting Interstellar Organ-Chime Cathedral Chord + Deep Event-Horizon Pedal
    const freqs = [48.99, 146.83, 293.66, 440, 659.25, 1174.66];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 0.985, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.01, now + 2.2);

      const g = ctx.createGain();
      const peak = idx === 0 ? 0.54 : 0.12 / Math.sqrt(idx);
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 2.35);

      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 2.4);
    });
  }

  public playVoidFracture(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    // Delicate crystalline star-glass chime
    this.playCrystalChime(ctx, out, now, [this.jitter(1760), this.jitter(2349.3)], 0.015, 0.22, 0.09);
  }

  public playLightningCrackle(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    this.playCrystalChime(ctx, out, now, [this.jitter(1567.98, 0.08), this.jitter(2093, 0.08)], 0.014, 0.18, 0.06);
  }

  /**
   * Iconic Anime "Vacuum Silence -> Bass Drop":
   * Ducks the master lowpass filter briefly into eerie muffled stillness, then snaps wide open on impact!
   */
  public triggerVacuumHush(duckSeconds = 0.105): void {
    const r = this.ready();
    if (!r || !this.masterFilter) return;
    const { ctx } = r;
    const now = ctx.currentTime;
    const f = this.masterFilter.frequency;
    f.cancelScheduledValues(now);
    f.setValueAtTime(f.value, now);
    f.exponentialRampToValueAtTime(180, now + 0.024);
    f.setValueAtTime(180, now + duckSeconds);
    f.exponentialRampToValueAtTime(5800, now + duckSeconds + 0.045);
  }

  /**
   * Black Flash (黒閃) Signature Sound:
   * Brief spatial vacuum intake -> sub-bass thunder crack -> harmonic crimson glass-bell snap!
   */
  public playBlackFlash(streak = 1): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;
    const dropAt = now + 0.085;

    this.triggerVacuumHush(0.082);

    // Seismic sub-bass spatial snap
    this.playTaikoDrum(ctx, out, dropAt, 168 + streak * 14, 21, 1.35, 0.92);
    // Low bronze temple gong punch
    this.playTempleBell(ctx, out, dropAt + 0.01, 110 * (1 + (streak - 1) * 0.06), 1.85, 0.34);
    // Crystalline spatial fracture chime ascending with Black Flash streak
    const mult = 1 + (Math.min(4, streak) - 1) * 0.12;
    this.playCrystalChime(
      ctx,
      out,
      dropAt + 0.02,
      [587.33 * mult, 880 * mult, 1318.5 * mult, 1760 * mult],
      0.018,
      0.85,
      0.17,
    );
    this.playSilkWhoosh(ctx, out, dropAt, 1950, 140, 0.72, 0.38);
  }

  /**
   * Resonance Clash: Dual-polarity harmonic chord + interlocking bass pulse!
   */
  public playResonanceClash(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    this.playTaikoDrum(ctx, out, now, 142, 32, 0.82, 0.68);
    this.playTempleBell(ctx, out, now + 0.02, 164.81, 1.5, 0.24);
    this.playCrystalChime(ctx, out, now, [440, 659.25, 987.77, 1318.5, 1975.5], 0.022, 0.75, 0.15);
    this.playSilkWhoosh(ctx, out, now, 1680, 220, 0.68, 0.32);
  }

  /**
   * Destructible Stone Pillar / Lantern Shatter rumble + stone tumble impacts.
   */
  public playDebrisShatter(isPillar = true): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    this.playTaikoDrum(ctx, out, now, isPillar ? 96 : 124, 34, isPillar ? 0.52 : 0.34, isPillar ? 0.52 : 0.34);
    this.playSilkWhoosh(ctx, out, now, 860, 140, isPillar ? 0.62 : 0.42, 0.28);
    // Secondary bouncing stone thuds
    this.playTaikoDrum(ctx, out, now + 0.16, 135, 58, 0.14, 0.18);
    if (isPillar) {
      this.playTaikoDrum(ctx, out, now + 0.31, 118, 52, 0.16, 0.14);
    }
  }

  /**
   * Escalating Cataclysm Storm Thunder Rumble.
   */
  public playSkyThunder(): void {
    const r = this.ready();
    if (!r) return;
    const { ctx, out } = r;
    const now = ctx.currentTime;

    this.playTaikoDrum(ctx, out, now, 82, 24, 1.15, 0.44);
    this.playSilkWhoosh(ctx, out, now + 0.04, 720, 110, 1.25, 0.24);
    this.playCrystalChime(ctx, out, now, [1174.66, 1760], 0.02, 0.24, 0.07);
  }
}
