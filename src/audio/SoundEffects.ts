/**
 * PROCEDURAL WEB AUDIO SYNTHESIZER
 * Zero external mp3 dependencies: crisp camera shutter, notebook page, stamp, and dialogue sounds.
 */
export class SoundEffects {
  private ctx: AudioContext | null = null;
  public muted: boolean = false;
  private crashNoiseBuffer: AudioBuffer | null = null;

  // Continuous procedural engine loop nodes
  private engineActive: boolean = false;
  private engineBodyScale: number = 1.0;
  private engineLowOsc: OscillatorNode | null = null;
  private engineMidOsc: OscillatorNode | null = null;
  private engineHighOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineMasterGain: GainNode | null = null;
  private enginePhase: number = 0;

  // Continuous procedural tire screech / gravel drift loop nodes
  private driftActive: boolean = false;
  private driftNoiseNode: AudioBufferSourceNode | null = null;
  private driftFilterA: BiquadFilterNode | null = null;
  private driftFilterB: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  // Continuous procedural helicopter turbine + main/tail rotor blade-slap nodes
  private heliActive: boolean = false;
  private heliRotorNoise: AudioBufferSourceNode | null = null;
  private heliRotorFilter: BiquadFilterNode | null = null;
  private heliRotorGate: GainNode | null = null;
  private heliRotorLfo: OscillatorNode | null = null;
  private heliRotorLfoGain: GainNode | null = null;
  private heliSubOsc: OscillatorNode | null = null;
  private heliSubGain: GainNode | null = null;
  private heliTurbineOsc: OscillatorNode | null = null;
  private heliTurbineGain: GainNode | null = null;
  private heliTailOsc: OscillatorNode | null = null;
  private heliTailGain: GainNode | null = null;
  private heliMasterGain: GainNode | null = null;

  private init() {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopEngineAudio();
      this.stopDriftAudio();
      this.stopHeliAudio();
    }
  }

  // Camera mechanical shutter click + mirror slap
  public playCameraShutter() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Fast high click
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2200, t);
    osc.frequency.exponentialRampToValueAtTime(400, t + 0.04);
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.04);

    // Mechanical spring slap
    const noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.08, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.25));
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.25, t + 0.03);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    noise.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(t + 0.03);
  }

  // Notebook page flip / rustle
  public playPageFlip() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(180, t + 0.08);
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  // Vending coin clink -> can chute clunk -> crisp soda tab pop & fizz
  public playSodaPop() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // 1. Coin chime
    const coin = this.ctx.createOscillator();
    const cGain = this.ctx.createGain();
    coin.type = 'sine';
    coin.frequency.setValueAtTime(1760, t);
    coin.frequency.setValueAtTime(2217, t + 0.055);
    cGain.gain.setValueAtTime(0.16, t);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    coin.connect(cGain);
    cGain.connect(this.ctx.destination);
    coin.start(t);
    coin.stop(t + 0.17);

    // 2. Chute drop clunk
    const clunk = this.ctx.createOscillator();
    const clGain = this.ctx.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(165, t + 0.24);
    clunk.frequency.exponentialRampToValueAtTime(62, t + 0.36);
    clGain.gain.setValueAtTime(0.28, t + 0.24);
    clGain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    clunk.connect(clGain);
    clGain.connect(this.ctx.destination);
    clunk.start(t + 0.24);
    clunk.stop(t + 0.39);

    // 3. Crisp aluminum tab pop + fizzy carbonation hiss
    const dur = 0.42;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = i < 900 ? 1.0 : Math.exp(-(i - 900) / (data.length * 0.36));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(4200, t + 0.62);
    bp.Q.value = 1.2;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.18, t + 0.62);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.62 + dur);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(t + 0.62);
  }

  // Dialogue text blip
  public playDialogueBlip() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320 + Math.random() * 40, t);
    gain.gain.setValueAtTime(0.035, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.03);
  }

  // Contradiction Breakthrough chord (Phoenix Wright style dramatic sting!)
  public playContradictionSting() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freqs = [440, 554.37, 659.25, 880]; // A major
    freqs.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t + i * 0.03);
      gain.gain.setValueAtTime(0.18, t + i * 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.start(t + i * 0.03);
      osc.stop(t + 0.5);
    });
  }

  // Rubber stamp thud
  public playStampThud() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(35, t + 0.16);
    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  // Clue discovery forensic chime (D-major sparkle)
  public playClueDiscovered() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freqs = [587.33, 880, 1174.66]; // D5, A5, D6
    freqs.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + i * 0.06);
      gain.gain.setValueAtTime(0.12, t + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.4);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.start(t + i * 0.06);
      osc.stop(t + i * 0.06 + 0.4);
    });
  }

  // Dual-tone classic car horn beep
  public playCarHorn() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [349.23, 440.0].forEach(freq => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.setValueAtTime(0.09, t + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  // Car ignition starter purr
  public playCarStart() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(55, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.18);
    osc.frequency.exponentialRampToValueAtTime(75, t + 0.35);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  // Crisp mechanical latch/thud for opening or closing car doors
  public playCarDoor(open: boolean) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    if (open) {
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.08);
    } else {
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.11);
    }
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  // Crisp air whoosh for player/NPC punch or kick
  public playMeleeSwing(isKick: boolean = false) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dur = isKick ? 0.16 : 0.11;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / data.length) * Math.PI);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isKick ? 320 : 520, t);
    filter.frequency.exponentialRampToValueAtTime(isKick ? 140 : 220, t + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isKick ? 0.16 : 0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t);
  }

  // Heavy fleshy thud impact for punch/kick landing on NPC or player
  public playMeleeHit(isKick: boolean = false) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isKick ? 150 : 190, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + (isKick ? 0.14 : 0.09));
    gain.gain.setValueAtTime(isKick ? 0.28 : 0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (isKick ? 0.15 : 0.10));
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  // Crisp stalk click + optional motorized servo whir for pop-up headlights
  public playHeadlightToggle(on: boolean, isPopup: boolean = false) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    const click = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(on ? 1200 : 880, t);
    click.frequency.exponentialRampToValueAtTime(on ? 720 : 480, t + 0.025);
    clickGain.gain.setValueAtTime(0.06, t);
    clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    click.connect(clickGain);
    clickGain.connect(this.ctx.destination);
    click.start(t);
    click.stop(t + 0.032);

    if (isPopup) {
      const servo = this.ctx.createOscillator();
      const servoGain = this.ctx.createGain();
      servo.type = 'sawtooth';
      servo.frequency.setValueAtTime(on ? 190 : 250, t + 0.02);
      servo.frequency.linearRampToValueAtTime(on ? 280 : 165, t + 0.28);
      servoGain.gain.setValueAtTime(0.001, t + 0.02);
      servoGain.gain.linearRampToValueAtTime(0.035, t + 0.06);
      servoGain.gain.linearRampToValueAtTime(0.030, t + 0.24);
      servoGain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      servo.connect(servoGain);
      servoGain.connect(this.ctx.destination);
      servo.start(t + 0.02);
      servo.stop(t + 0.34);
    }
  }

  // Multi-layered metallic crash impact, crumple noise burst, and frame rattle scaled by crash severity
  public playCarCrash(intensity: number = 0.6, damageAdded: number = 12) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const power = Math.max(intensity, Math.min(1, damageAdded / 32));
    const amp = Math.max(0.08, Math.min(0.45, 0.11 + power * 0.34));

    // 1. Deep chassis thud
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(115 + power * 45, t);
    thud.frequency.exponentialRampToValueAtTime(28, t + 0.26);
    thudGain.gain.setValueAtTime(amp, t);
    thudGain.gain.exponentialRampToValueAtTime(0.001, t + 0.29);
    thud.connect(thudGain);
    thudGain.connect(this.ctx.destination);
    thud.start(t);
    thud.stop(t + 0.30);

    // 2. Bandpass-filtered metallic sheet-metal crumple & debris burst (cached noise buffer)
    if (!this.crashNoiseBuffer || this.crashNoiseBuffer.sampleRate !== this.ctx.sampleRate) {
      const len = Math.floor(this.ctx.sampleRate * 0.45);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.36));
      }
      this.crashNoiseBuffer = buf;
    }

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = this.crashNoiseBuffer;
    const crunchFilter = this.ctx.createBiquadFilter();
    crunchFilter.type = 'bandpass';
    crunchFilter.frequency.setValueAtTime(950 + power * 700, t);
    crunchFilter.Q.setValueAtTime(1.1, t);
    const noiseGain = this.ctx.createGain();
    const noiseDur = 0.18 + power * 0.24;
    noiseGain.gain.setValueAtTime(amp * 0.95, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + noiseDur);
    noiseSrc.connect(crunchFilter);
    crunchFilter.connect(noiseGain);
    noiseGain.connect(this.ctx.destination);
    noiseSrc.start(t);
    noiseSrc.stop(t + noiseDur + 0.02);

    // 3. Mechanical bumper/panel snap & secondary scrape rattle
    const crunch = this.ctx.createOscillator();
    const crunchGain = this.ctx.createGain();
    crunch.type = 'sawtooth';
    crunch.frequency.setValueAtTime(280 + power * 210, t);
    crunch.frequency.exponentialRampToValueAtTime(62, t + 0.19);
    crunchGain.gain.setValueAtTime(amp * 0.55, t);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
    crunch.connect(crunchGain);
    crunchGain.connect(this.ctx.destination);
    crunch.start(t);
    crunch.stop(t + 0.22);
  }

  /**
   * Starts a continuous procedural idle-to-redline Web Audio engine loop for the driven vehicle.
   */
  public startEngineAudio(bodyType: 'sedan' | 'suv' | 'endeavour' | 'hatchback' | 'mini' | 'nsx' | 'motorcycle' | 'sportbike' = 'sedan') {
    this.stopEngineAudio();
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    this.engineBodyScale =
      bodyType === 'endeavour'
        ? 0.72
        : bodyType === 'suv'
          ? 0.80
        : bodyType === 'hatchback'
          ? 1.22
        : bodyType === 'mini'
          ? 1.16
        : bodyType === 'nsx'
          ? 1.42
          : bodyType === 'motorcycle'
            ? 1.52
            : bodyType === 'sportbike'
              ? 1.92
              : 1.0;
    const t = this.ctx.currentTime;
    const idleFreq = 46 * this.engineBodyScale;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(190, t);
    filter.Q.setValueAtTime(2.2, t);

    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, t);
    masterGain.gain.exponentialRampToValueAtTime(0.036, t + 0.18);

    filter.connect(masterGain);
    masterGain.connect(this.ctx.destination);

    // Sub-harmonic cylinder rumble
    const lowOsc = this.ctx.createOscillator();
    const lowGain = this.ctx.createGain();
    lowOsc.type = 'triangle';
    lowOsc.frequency.setValueAtTime(idleFreq * 0.5, t);
    lowGain.gain.setValueAtTime(0.75, t);
    lowOsc.connect(lowGain);
    lowGain.connect(filter);

    // Primary firing frequency
    const midOsc = this.ctx.createOscillator();
    const midGain = this.ctx.createGain();
    midOsc.type = 'sawtooth';
    midOsc.frequency.setValueAtTime(idleFreq, t);
    midGain.gain.setValueAtTime(0.55, t);
    midOsc.connect(midGain);
    midGain.connect(filter);

    // Exhaust harmonic overtone
    const highOsc = this.ctx.createOscillator();
    const highGain = this.ctx.createGain();
    highOsc.type = 'sawtooth';
    highOsc.frequency.setValueAtTime(idleFreq * 1.5, t);
    highGain.gain.setValueAtTime(0.22, t);
    highOsc.connect(highGain);
    highGain.connect(filter);

    lowOsc.start(t);
    midOsc.start(t);
    highOsc.start(t);

    this.engineLowOsc = lowOsc;
    this.engineMidOsc = midOsc;
    this.engineHighOsc = highOsc;
    this.engineFilter = filter;
    this.engineMasterGain = masterGain;
    this.engineActive = true;
    this.enginePhase = 0;
  }

  /**
   * Modulates live engine RPM, multi-gear cadence, filter cutoff & damaged misfire sputter.
   */
  public updateEngineAudio(
    speedKmh: number,
    maxForwardSpeedKmh: number = 65,
    isAccelerating: boolean = false,
    damagePct: number = 0
  ) {
    if (this.muted) {
      if (this.engineActive) this.stopEngineAudio();
      return;
    }
    if (!this.engineActive || !this.ctx || !this.engineLowOsc || !this.engineMidOsc || !this.engineHighOsc || !this.engineFilter || !this.engineMasterGain) {
      return;
    }

    const u = Math.max(0, Math.min(1, Math.abs(speedKmh) / Math.max(25, maxForwardSpeedKmh)));
    // 4-speed automatic gear cadence + speed progression
    const gearU = (u * 3.4) % 1.0;
    const throttleBoost = isAccelerating ? 16 : 0;
    let rpmFreq = (46 + u * 62 + gearU * 38 + throttleBoost) * this.engineBodyScale;

    // Audible misfire/sputter when engine/chassis damage is heavy (>= 45%)
    this.enginePhase += 0.28;
    let sputterGain = 1.0;
    if (damagePct >= 45) {
      const dmgNorm = (damagePct - 45) / 55;
      const flutter = Math.sin(this.enginePhase * 3.7) * Math.cos(this.enginePhase * 1.9);
      rpmFreq += flutter * 8.5 * dmgNorm;
      sputterGain = 1.0 - Math.max(0, flutter) * 0.24 * dmgNorm;
    }

    const t = this.ctx.currentTime;
    this.engineLowOsc.frequency.setTargetAtTime(rpmFreq * 0.5, t, 0.045);
    this.engineMidOsc.frequency.setTargetAtTime(rpmFreq, t, 0.045);
    this.engineHighOsc.frequency.setTargetAtTime(rpmFreq * 1.5, t, 0.045);

    const cutoff = 185 + u * 520 + (isAccelerating ? 260 : 0);
    this.engineFilter.frequency.setTargetAtTime(cutoff, t, 0.05);

    const targetGain = (0.030 + u * 0.026 + (isAccelerating ? 0.020 : 0)) * sputterGain;
    this.engineMasterGain.gain.setTargetAtTime(targetGain, t, 0.06);
  }

  /**
   * Smoothly stops and tears down the continuous vehicle engine sound loop.
   */
  public stopEngineAudio() {
    if (!this.engineActive && !this.engineLowOsc) return;
    this.engineActive = false;
    const low = this.engineLowOsc;
    const mid = this.engineMidOsc;
    const high = this.engineHighOsc;
    const gain = this.engineMasterGain;
    const filter = this.engineFilter;
    this.engineLowOsc = null;
    this.engineMidOsc = null;
    this.engineHighOsc = null;
    this.engineFilter = null;
    this.engineMasterGain = null;

    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    try {
      if (gain) {
        gain.gain.setTargetAtTime(0.0001, t, 0.025);
      }
      const stopAt = t + 0.09;
      low?.stop(stopAt);
      mid?.stop(stopAt);
      high?.stop(stopAt);
      setTimeout(() => {
        try {
          low?.disconnect();
          mid?.disconnect();
          high?.disconnect();
          filter?.disconnect();
          gain?.disconnect();
        } catch {
          // Ignore already disconnected nodes
        }
      }, 130);
    } catch {
      // Ignore oscillator cleanup races
    }
  }

  /**
   * Starts / modulates continuous procedural tire screech (asphalt) or gravel skid (offroad) audio.
   */
  public updateDriftAudio(intensity: number, isOffroad: boolean = false) {
    if (this.muted || intensity < 0.18) {
      if (this.driftActive) this.stopDriftAudio();
      return;
    }
    if (!this.driftActive) {
      this.init();
      if (!this.ctx) return;
      const sr = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, sr * 1.2, sr);
      const data = buffer.getChannelData(0);
      let b0 = 0, b1 = 0;
      for (let i = 0; i < data.length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.992 * b0 + w * 0.055;
        b1 = 0.96 * b1 + w * 0.14;
        data[i] = Math.max(-1, Math.min(1, w * 0.5 + b0 + b1));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const filterA = this.ctx.createBiquadFilter();
      filterA.type = 'bandpass';
      filterA.Q.value = 6.5;
      filterA.frequency.value = 1280;

      const filterB = this.ctx.createBiquadFilter();
      filterB.type = 'bandpass';
      filterB.Q.value = 4.2;
      filterB.frequency.value = 2350;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;

      noise.connect(filterA);
      noise.connect(filterB);
      filterA.connect(gain);
      filterB.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start();

      this.driftNoiseNode = noise;
      this.driftFilterA = filterA;
      this.driftFilterB = filterB;
      this.driftGain = gain;
      this.driftActive = true;
    }

    if (!this.ctx || !this.driftFilterA || !this.driftFilterB || !this.driftGain) return;
    const t = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, intensity));
    if (isOffroad) {
      this.driftFilterA.Q.setTargetAtTime(1.4, t, 0.05);
      this.driftFilterA.frequency.setTargetAtTime(420 + clamped * 220, t, 0.05);
      this.driftFilterB.Q.setTargetAtTime(1.2, t, 0.05);
      this.driftFilterB.frequency.setTargetAtTime(860 + clamped * 320, t, 0.05);
      this.driftGain.gain.setTargetAtTime(0.018 + clamped * 0.036, t, 0.045);
    } else {
      this.driftFilterA.Q.setTargetAtTime(7.2, t, 0.05);
      this.driftFilterA.frequency.setTargetAtTime(1180 + clamped * 440, t, 0.05);
      this.driftFilterB.Q.setTargetAtTime(4.8, t, 0.05);
      this.driftFilterB.frequency.setTargetAtTime(2150 + clamped * 600, t, 0.05);
      this.driftGain.gain.setTargetAtTime(0.012 + clamped * 0.034, t, 0.045);
    }
  }

  public stopDriftAudio() {
    if (!this.driftActive && !this.driftNoiseNode) return;
    this.driftActive = false;
    const noise = this.driftNoiseNode;
    const gain = this.driftGain;
    const fA = this.driftFilterA;
    const fB = this.driftFilterB;
    this.driftNoiseNode = null;
    this.driftGain = null;
    this.driftFilterA = null;
    this.driftFilterB = null;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    try {
      gain?.gain.setTargetAtTime(0.0001, t, 0.03);
      noise?.stop(t + 0.09);
      setTimeout(() => {
        try {
          noise?.disconnect();
          fA?.disconnect();
          fB?.disconnect();
          gain?.disconnect();
        } catch {
          // Ignore already disconnected nodes
        }
      }, 130);
    } catch {
      // Ignore cleanup race
    }
  }

  // Sharp windshield/window fracture crack
  public playGlassCrack() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [1850, 2600].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.02);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.45, t + i * 0.02 + 0.08);
      gain.gain.setValueAtTime(0.11, t + i * 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.02 + 0.09);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.start(t + i * 0.02);
      osc.stop(t + i * 0.02 + 0.1);
    });
  }

  // Cascading crystalline glass shatter burst
  public playGlassBreak() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [2200, 3150, 1720, 3900, 2650].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      const start = t + i * 0.025;
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.55, start + 0.11);
      gain.gain.setValueAtTime(0.09, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.start(start);
      osc.stop(start + 0.14);
    });
  }

  // Ratchet wrench clicks + crisp repair chime
  public playCarRepair() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'triangle';
      const start = t + i * 0.055;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  // Punchy semi-auto 9mm gunshot crack + low-end thump
  public playGunshot() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Supersonic crack (bandpassed white noise burst)
    const dur = 0.22;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.045));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, t);
    filter.frequency.exponentialRampToValueAtTime(340, t + 0.16);
    filter.Q.value = 0.85;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.42, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(t);

    // Sub punch
    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.09);
    oGain.gain.setValueAtTime(0.32, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
    osc.connect(oGain);
    oGain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  public playBulletImpact(kind: 'metal' | 'concrete' | 'flesh') {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (kind === 'metal') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1450 + Math.random() * 400, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.08);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    } else if (kind === 'flesh') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.07);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    } else {
      osc.type = 'square';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + 0.05);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    }

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  public playReload() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [340, 720].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'square';
      const start = t + i * 0.12;
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.35, start + 0.04);
      gain.gain.setValueAtTime(0.08, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.05);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
        osc.start(start);
        osc.stop(start + 0.055);
      });
  }

  /**
   * Starts a continuous procedural Bell-style helicopter audio synth:
   *  - Main rotor "whop-whop" amplitude-modulated low-passed noise
   *  - Sub-bass blade pass thump synced to rotor RPM
   *  - Jet turbine whine & high-frequency tail rotor buzz
   */
  public startHeliAudio() {
    this.stopHeliAudio();
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, t);
    master.gain.exponentialRampToValueAtTime(0.11, t + 0.45);
    master.connect(ctx.destination);

    // 1. Main rotor blade-slap noise loop (2-blade warm brown-ish noise)
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.08 * white) / 1.08;
      data[i] = last * 2.8;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;

    const rotorFilter = ctx.createBiquadFilter();
    rotorFilter.type = 'lowpass';
    rotorFilter.frequency.setValueAtTime(160, t);
    rotorFilter.Q.setValueAtTime(1.6, t);

    const rotorGate = ctx.createGain();
    rotorGate.gain.setValueAtTime(0.45, t);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(2.4, t);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(0.40, t);
    lfo.connect(lfoGain);
    lfoGain.connect(rotorGate.gain);

    noise.connect(rotorFilter);
    rotorFilter.connect(rotorGate);
    rotorGate.connect(master);

    // 2. Sub-bass blade pass thump
    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(22, t);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.32, t);
    subOsc.connect(subGain);
    subGain.connect(master);

    // 3. Turbine jet whine
    const turbOsc = ctx.createOscillator();
    turbOsc.type = 'sine';
    turbOsc.frequency.setValueAtTime(185, t);
    const turbGain = ctx.createGain();
    turbGain.gain.setValueAtTime(0.06, t);
    turbOsc.connect(turbGain);
    turbGain.connect(master);

    // 4. Tail rotor buzz
    const tailOsc = ctx.createOscillator();
    tailOsc.type = 'sawtooth';
    tailOsc.frequency.setValueAtTime(64, t);
    const tailFilter = ctx.createBiquadFilter();
    tailFilter.type = 'bandpass';
    tailFilter.frequency.setValueAtTime(185, t);
    tailFilter.Q.setValueAtTime(2.4, t);
    const tailGain = ctx.createGain();
    tailGain.gain.setValueAtTime(0.035, t);
    tailOsc.connect(tailFilter);
    tailFilter.connect(tailGain);
    tailGain.connect(master);

    noise.start(t);
    lfo.start(t);
    subOsc.start(t);
    turbOsc.start(t);
    tailOsc.start(t);

    this.heliActive = true;
    this.heliRotorNoise = noise;
    this.heliRotorFilter = rotorFilter;
    this.heliRotorGate = rotorGate;
    this.heliRotorLfo = lfo;
    this.heliRotorLfoGain = lfoGain;
    this.heliSubOsc = subOsc;
    this.heliSubGain = subGain;
    this.heliTurbineOsc = turbOsc;
    this.heliTurbineGain = turbGain;
    this.heliTailOsc = tailOsc;
    this.heliTailGain = tailGain;
    this.heliMasterGain = master;
  }

  public updateHeliAudio(rpm: number, collectiveLoad: number, speedKmh: number) {
    if (this.muted) {
      if (this.heliActive) this.stopHeliAudio();
      return;
    }
    if (rpm < 0.02) {
      if (this.heliActive) this.stopHeliAudio();
      return;
    }
    if (!this.heliActive) {
      this.startHeliAudio();
    }
    if (!this.ctx || !this.heliMasterGain) return;
    const t = this.ctx.currentTime;
    const u = Math.max(0, Math.min(1, rpm));
    const load = Math.max(0, Math.min(1, collectiveLoad));
    const spdU = Math.max(0, Math.min(1, speedKmh / 120));

    // Classic 2-blade Bell "whop-whop": ~11 Hz at full flight RPM!
    const bladeHz = 2.2 + u * 8.6 + load * 0.9;
    this.heliRotorLfo?.frequency.setTargetAtTime(bladeHz, t, 0.08);
    this.heliRotorLfoGain?.gain.setTargetAtTime(0.32 + load * 0.28 + spdU * 0.14, t, 0.08);
    this.heliRotorFilter?.frequency.setTargetAtTime(140 + u * 280 + load * 190 + spdU * 90, t, 0.08);

    this.heliSubOsc?.frequency.setTargetAtTime(18 + u * 36 + load * 6, t, 0.08);
    this.heliSubGain?.gain.setTargetAtTime(0.18 + u * 0.24 + load * 0.16, t, 0.08);

    this.heliTurbineOsc?.frequency.setTargetAtTime(165 + u * 360 + load * 48, t, 0.1);
    this.heliTurbineGain?.gain.setTargetAtTime(0.02 + u * 0.065 + load * 0.025, t, 0.1);

    this.heliTailOsc?.frequency.setTargetAtTime(52 + u * 118, t, 0.09);
    this.heliTailGain?.gain.setTargetAtTime(0.015 + u * 0.038 + load * 0.018, t, 0.09);

    this.heliMasterGain.gain.setTargetAtTime(0.025 + u * 0.085 + load * 0.035, t, 0.09);
  }

  public stopHeliAudio() {
    if (!this.heliActive && !this.heliMasterGain) return;
    this.heliActive = false;
    const nodes = [this.heliRotorNoise, this.heliRotorLfo, this.heliSubOsc, this.heliTurbineOsc, this.heliTailOsc];
    const gains = [this.heliMasterGain, this.heliRotorGate, this.heliRotorLfoGain, this.heliSubGain, this.heliTurbineGain, this.heliTailGain, this.heliRotorFilter];
    this.heliRotorNoise = null;
    this.heliRotorFilter = null;
    this.heliRotorGate = null;
    this.heliRotorLfo = null;
    this.heliRotorLfoGain = null;
    this.heliSubOsc = null;
    this.heliSubGain = null;
    this.heliTurbineOsc = null;
    this.heliTurbineGain = null;
    this.heliTailOsc = null;
    this.heliTailGain = null;
    this.heliMasterGain = null;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    try {
      const m = gains[0] as GainNode | null;
      if (m) m.gain.setTargetAtTime(0.0001, t, 0.04);
      const stopAt = t + 0.14;
      for (const n of nodes) n?.stop(stopAt);
      setTimeout(() => {
        for (const n of [...nodes, ...gains]) {
          try { n?.disconnect(); } catch { /* ignore */ }
        }
      }, 220);
    } catch { /* ignore */ }
  }
}

