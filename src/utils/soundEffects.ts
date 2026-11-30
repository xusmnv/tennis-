class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.8;

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0 || typeof window === "undefined") {
      return null;
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Qisqa white-noise buferi zarba va to'r tovushlari uchun
      const len = Math.floor(this.ctx.sampleRate * 0.15);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime
      );
    }
    return this.ctx;
  }

  private getOutput(): AudioNode | null {
    const ctx = this.ensureContext();
    return ctx && this.masterGain ? this.masterGain : null;
  }

  public unlock() {
    this.ensureContext();
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(
        muted ? 0 : this.volume,
        this.ctx.currentTime
      );
    }
  }

  public isMuted() {
    return this.muted;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime
      );
    }
  }

  public getVolume() {
    return this.volume;
  }

  private playNoiseBurst(
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    gainVal: number
  ) {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  public playPaddleHit(kind: "power" | "soft" | "super" = "power") {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;

    const now = ctx.currentTime;

    if (kind === "soft") {
      // Astagina yumshoq rezina tegishi
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(118, now + 0.036);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.05);
      this.playNoiseBurst(0.018, "bandpass", 1200, 1.5, 0.06);
      return;
    }

    if (kind === "super") {
      // Kinematografik Super Udar portlashi + zaryad ovozi
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(160, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.22);
      subGain.gain.setValueAtTime(0.5, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      sub.connect(subGain);
      subGain.connect(out);
      sub.start(now);
      sub.stop(now + 0.25);

      const crack = ctx.createOscillator();
      const crackGain = ctx.createGain();
      crack.type = "sawtooth";
      crack.frequency.setValueAtTime(640, now);
      crack.frequency.exponentialRampToValueAtTime(140, now + 0.14);
      crackGain.gain.setValueAtTime(0.28, now);
      crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      crack.connect(crackGain);
      crackGain.connect(out);
      crack.start(now);
      crack.stop(now + 0.17);

      const shimmer = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmer.type = "triangle";
      shimmer.frequency.setValueAtTime(920, now);
      shimmer.frequency.exponentialRampToValueAtTime(1680, now + 0.18);
      shimmerGain.gain.setValueAtTime(0.16, now);
      shimmerGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      shimmer.connect(shimmerGain);
      shimmerGain.connect(out);
      shimmer.start(now);
      shimmer.stop(now + 0.21);

      this.playNoiseBurst(0.09, "bandpass", 2400, 1.2, 0.32);
      return;
    }

    // Kuchli "tok" yog'och+rezina zarbasi
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = "triangle";
    body.frequency.setValueAtTime(430, now);
    body.frequency.exponentialRampToValueAtTime(135, now + 0.052);
    bodyGain.gain.setValueAtTime(0.32, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    body.connect(bodyGain);
    bodyGain.connect(out);
    body.start(now);
    body.stop(now + 0.065);

    const ping = ctx.createOscillator();
    const pingGain = ctx.createGain();
    ping.type = "sine";
    ping.frequency.setValueAtTime(980, now);
    ping.frequency.exponentialRampToValueAtTime(420, now + 0.025);
    pingGain.gain.setValueAtTime(0.14, now);
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    ping.connect(pingGain);
    pingGain.connect(out);
    ping.start(now);
    ping.stop(now + 0.035);

    this.playNoiseBurst(0.025, "bandpass", 2100, 1.8, 0.16);
  }

  public playTableBounce(intensity = 1) {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const vol = Math.min(0.45, Math.max(0.1, 0.26 * intensity));

    // Haqiqiy sellyuloid ping-pong to'pining stolga "tik" urilishi
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1150 + intensity * 120, now);
    osc.frequency.exponentialRampToValueAtTime(590, now + 0.028);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.04);

    this.playNoiseBurst(0.012, "highpass", 2800, 1.4, vol * 0.45);
  }

  public playNetHit() {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.075);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.09);

    this.playNoiseBurst(0.06, "bandpass", 950, 2.0, 0.14);
  }

  public playSuperReady() {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    [660, 880, 1320].forEach((freq, i) => {
      const t = now + i * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  public playCountdownTick() {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playCoinToss() {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1400, now);
    osc.frequency.exponentialRampToValueAtTime(2200, now + 0.08);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playPoint(won: boolean) {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const notes = won ? [523.25, 659.25] : [330, 246.94];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.18, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.19);
    });
  }

  public playWinFanfare() {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.1;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.24, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.34);
    });
  }

  public playPinHit() {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    [520, 740, 390].forEach((freq, idx) => {
      const start = now + idx * 0.025;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.45, start + 0.08);
      gain.gain.setValueAtTime(0.22, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.09);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.095);
    });
    this.playNoiseBurst(0.045, "bandpass", 1800, 1.4, 0.16);
  }

  public playTargetHit(bullseye = false) {
    const ctx = this.ensureContext();
    const out = this.getOutput();
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const notes = bullseye ? [880, 1174.66, 1567.98] : [698.46, 987.77];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.18, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.17);
    });
  }
}

export const soundEngine = new SoundEngine();
