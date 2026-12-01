import { AudioSettings, QuestionTier } from './types';

const AUDIO_STORAGE_KEY = 'mt_audio_settings_v1';

const DEFAULT_AUDIO: AudioSettings = {
  musicEnabled: true,
  sfxEnabled: true,
  volume: 0.72,
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Procedural Web Audio API TV-Show Orchestral Sound Engine.
 * Zero external MP3 files: synthesizes adaptive tension beds (with +1 semitone rise
 * per step in steps 6-10), orchestral stings, suspense sweeps, lifelines, and PTT squelches.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private settings: AudioSettings = this.loadSettings();
  private bedTimer: number | null = null;
  private currentStep = 0; // 1..15, 0 = stopped
  private bedBeatIndex = 0;
  private bedMutedForSuspense = false;
  private droneOscs: OscillatorNode[] = [];
  private droneGain: GainNode | null = null;

  private loadSettings(): AudioSettings {
    try {
      const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AudioSettings>;
        return {
          musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : true,
          sfxEnabled: typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : true,
          volume:
            typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1
              ? parsed.volume
              : 0.72,
        };
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_AUDIO };
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public updateSettings(patch: Partial<AudioSettings>): AudioSettings {
    this.settings = { ...this.settings, ...patch };
    this.saveSettings();
    this.applyGains();
    if (!this.settings.musicEnabled) {
      this.stopDrone();
    } else if (this.currentStep > 0) {
      this.startDroneForStep(this.currentStep);
    }
    return this.getSettings();
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyGains();
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.volume, now, 0.04);
    this.musicGain.gain.setTargetAtTime(
      this.settings.musicEnabled && !this.bedMutedForSuspense ? 0.42 : 0,
      now,
      0.08
    );
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxEnabled ? 0.85 : 0, now, 0.03);
  }

  private ensureReady(): boolean {
    this.unlock();
    return Boolean(this.ctx && this.musicGain && this.sfxGain);
  }

  // =========================================================================
  // ADAPTIVE PROCEDURAL SOUNDTRACK BED (Steps 1–15)
  // =========================================================================
  public startMusicForStep(step: number): void {
    this.currentStep = Math.max(1, Math.min(15, step));
    this.bedMutedForSuspense = false;
    if (!this.ensureReady()) return;

    this.applyGains();
    this.stopBedLoopOnly();
    this.startDroneForStep(this.currentStep);

    // Tempo & interval depend on tension tier
    const intervalMs = this.currentStep <= 5 ? 500 : this.currentStep <= 10 ? 540 : 680;
    this.bedBeatIndex = 0;

    this.triggerBedPulse();
    this.bedTimer = window.setInterval(() => {
      if (this.settings.musicEnabled && !this.bedMutedForSuspense) {
        this.triggerBedPulse();
      }
    }, intervalMs);
  }

  public duckMusicForSuspense(duck: boolean): void {
    this.bedMutedForSuspense = duck;
    this.applyGains();
  }

  public stopMusic(): void {
    this.currentStep = 0;
    this.stopBedLoopOnly();
    this.stopDrone();
  }

  private stopBedLoopOnly(): void {
    if (this.bedTimer !== null) {
      window.clearInterval(this.bedTimer);
      this.bedTimer = null;
    }
  }

  private stopDrone(): void {
    if (this.droneGain && this.ctx) {
      try {
        this.droneGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      } catch {
        // ignore
      }
    }
    const oldOscs = this.droneOscs;
    this.droneOscs = [];
    this.droneGain = null;
    window.setTimeout(() => {
      oldOscs.forEach((o) => {
        try {
          o.stop();
          o.disconnect();
        } catch {
          // ignore
        }
      });
    }, 260);
  }

  private getRootMidiForStep(step: number): number {
    // Steps 1-5: D minor studio groove (MIDI 38 = D2)
    if (step <= 5) return 38;
    // Steps 6-10: Chromatic +1 semitone rise per question! (E2, F2, F#2, G2, G#2)
    if (step <= 10) return 40 + (step - 6);
    // Steps 11-15: Deep dramatic cinematic register (A1 -> C#2 rising semitone)
    return 33 + (step - 11);
  }

  private startDroneForStep(step: number): void {
    this.stopDrone();
    if (!this.ctx || !this.musicGain || !this.settings.musicEnabled) return;

    const now = this.ctx.currentTime;
    const rootMidi = this.getRootMidiForStep(step);
    const droneGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(step <= 5 ? 360 : step <= 10 ? 480 : 320, now);

    droneGain.gain.setValueAtTime(0.0001, now);
    droneGain.gain.exponentialRampToValueAtTime(
      step <= 5 ? 0.14 : step <= 10 ? 0.2 : 0.28,
      now + 0.9
    );

    droneGain.connect(filter);
    filter.connect(this.musicGain);

    // Rich dark string pad (root + minor third / fifth + detuned octave)
    const intervals = step <= 5 ? [0, 7, 12] : step <= 10 ? [0, 3, 7, 12] : [0, 7, 13, 15];
    const oscs: OscillatorNode[] = [];

    intervals.forEach((semi, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(rootMidi + semi + (i > 1 ? 12 : 0)), now);
      osc.detune.setValueAtTime(i % 2 === 0 ? -5 : 6, now);

      const subG = this.ctx.createGain();
      subG.gain.value = i === 0 ? 0.45 : 0.16;
      osc.connect(subG);
      subG.connect(droneGain);
      osc.start(now);
      oscs.push(osc);
    });

    this.droneOscs = oscs;
    this.droneGain = droneGain;
  }

  private triggerBedPulse(): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const step = this.currentStep;
    const beat = this.bedBeatIndex % 8;
    const rootMidi = this.getRootMidiForStep(step);

    if (step <= 5) {
      // Steps 1-5: Soft electronic-orchestral pulse & subtle studio rhythm
      const pattern = [0, 7, 12, 7, 3, 7, 10, 7];
      const noteFreq = midiToFreq(rootMidi + 12 + pattern[beat]);

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(noteFreq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(beat % 2 === 0 ? 0.14 : 0.08, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.36);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.38);

      // Gentle bass pulse on beats 0 and 4
      if (beat === 0 || beat === 4) {
        this.playSubThump(midiToFreq(rootMidi), 0.16, 0.25, this.musicGain);
      }
    } else if (step <= 10) {
      // Steps 6-10: Deep sub-bass heartbeat (lub-dub) + tense rising strings tick
      if (beat === 0 || beat === 4) {
        this.playSubThump(midiToFreq(rootMidi), 0.28, 0.22, this.musicGain);
        window.setTimeout(() => {
          if (this.ctx && this.musicGain && this.settings.musicEnabled && !this.bedMutedForSuspense) {
            this.playSubThump(midiToFreq(rootMidi - 2), 0.19, 0.18, this.musicGain);
          }
        }, 165);
      }
      // Subtle high metallic studio pulse
      if (beat % 2 === 1) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToFreq(rootMidi + 31), now);
        g.gain.setValueAtTime(0.035, now);
        g.gain.exponentialRampToValueAtTime(0.0005, now + 0.09);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.1);
      }
    } else {
      // Steps 11-15: Sparse dramatic heartbeat + taut cinematic tick
      if (beat === 0) {
        this.playSubThump(midiToFreq(rootMidi), 0.34, 0.35, this.musicGain);
      }
      if (beat === 2 || beat === 6) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1480, now);
        g.gain.setValueAtTime(0.03, now);
        g.gain.exponentialRampToValueAtTime(0.0004, now + 0.045);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.055);
      }
    }

    this.bedBeatIndex += 1;
  }

  private playSubThump(freq: number, volume: number, duration: number, target: AudioNode): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(42, freq * 1.35), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(36, freq * 0.85), now + duration);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(volume, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(g);
    g.connect(target);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  // =========================================================================
  // SIGNATURE TV SHOW STINGS & EFFECTS
  // =========================================================================
  public playStartGame(): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    // Dramatic orchestral D-minor -> D-major studio entrance swell
    const notes = [50, 57, 62, 66, 69, 74];
    notes.forEach((midi, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), now + idx * 0.045);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(600, now + idx * 0.045);
      filter.frequency.exponentialRampToValueAtTime(2800, now + 0.45);

      g.gain.setValueAtTime(0.001, now + idx * 0.045);
      g.gain.linearRampToValueAtTime(0.14, now + idx * 0.045 + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 1.55);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + idx * 0.045);
      osc.stop(now + 1.6);
    });
  }

  public playSelectPending(): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(740, now + 0.08);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /**
   * 1.8 second rising suspense rumble for "Окончательный ответ!"
   */
  public playFinalAnswer(): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Deep resonant brass-like lock-in chord that swells over 1.75s
    const freqs = [110, 164.81, 220, 261.63];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.linearRampToValueAtTime(f * 1.03, now + 1.75);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240, now);
      filter.frequency.exponentialRampToValueAtTime(1600, now + 1.72);

      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.16 : 0.1, now + 0.15);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.24 : 0.15, now + 1.68);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.82);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 1.85);
    });

    // Three dramatic heartbeat pulses inside the 1.8s pause
    [0, 0.55, 1.1].forEach((offset, idx) => {
      window.setTimeout(() => {
        if (this.ctx && this.sfxGain && this.settings.sfxEnabled) {
          this.playSubThump(68 + idx * 8, 0.24 + idx * 0.05, 0.25, this.sfxGain);
        }
      }, offset * 1000);
    });
  }

  public playCorrect(tier: QuestionTier, isMilestone = false, isMillion = false): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const chord = isMillion
      ? [55, 62, 67, 71, 74, 79, 83, 86] // Grand G major fanfare
      : isMilestone
        ? [52, 59, 64, 68, 71, 76] // E major milestone triumph
        : tier === 3
          ? [53, 60, 65, 69, 72]
          : [50, 57, 62, 66, 69];

    const duration = isMillion ? 2.6 : isMilestone ? 1.8 : 1.1;

    chord.forEach((midi, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = now + idx * (isMillion ? 0.075 : 0.045);
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(midi), start);
      osc2.frequency.setValueAtTime(midiToFreq(midi + 12), start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3200, start);

      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(isMillion ? 0.14 : 0.12, start + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0008, start + duration);

      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);

      osc.start(start);
      osc2.start(start);
      osc.stop(start + duration + 0.05);
      osc2.stop(start + duration + 0.05);
    });
  }

  public playWrong(): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Cold low dramatic orchestral drop (tritone/minor fall)
    const tones = [
      { f1: 185, f2: 130.81, delay: 0 },
      { f1: 138.59, f2: 98, delay: 0.12 },
      { f1: 92.5, f2: 65.41, delay: 0.2 },
    ];

    tones.forEach(({ f1, f2, delay }) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f1, now + delay);
      osc.frequency.exponentialRampToValueAtTime(f2, now + delay + 0.65);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(720, now + delay);
      filter.frequency.exponentialRampToValueAtTime(160, now + delay + 0.9);

      g.gain.setValueAtTime(0.001, now + delay);
      g.gain.linearRampToValueAtTime(0.18, now + delay + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0008, now + delay + 1.15);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + delay);
      osc.stop(now + delay + 1.2);
    });
  }

  public playWalkAway(): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = [60, 64, 67, 72];
    notes.forEach((m, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(m), now + idx * 0.1);
      g.gain.setValueAtTime(0.001, now + idx * 0.1);
      g.gain.linearRampToValueAtTime(0.14, now + idx * 0.1 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.85);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + idx * 0.1);
      osc.stop(now + idx * 0.1 + 0.9);
    });
  }

  public playLifeline5050(): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(980, now + offset);
      osc.frequency.exponentialRampToValueAtTime(160, now + offset + 0.16);
      g.gain.setValueAtTime(0.16, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.2);
    });
  }

  public playLifelineConcordance(): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    // Soft harp-like scroll reveal arpeggio
    const arp = [62, 66, 69, 74, 78];
    arp.forEach((m, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(m), now + i * 0.055);
      g.gain.setValueAtTime(0.001, now + i * 0.055);
      g.gain.linearRampToValueAtTime(0.13, now + i * 0.055 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.055 + 0.55);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.6);
    });
  }

  public playLifelineAudience(): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.45);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  public playLifelineDoubleDip(): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      g.gain.setValueAtTime(0.001, now + idx * 0.11);
      g.gain.linearRampToValueAtTime(0.17, now + idx * 0.11 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.36);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.38);
    });
  }

  public playTimerTick(urgent = false): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 1180 : 880, now);
    g.gain.setValueAtTime(urgent ? 0.12 : 0.06, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playPttOpen(): void {
    this.playSquelch(true);
  }

  public playPttClose(): void {
    this.playSquelch(false);
  }

  private playSquelch(open: boolean): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    // Short filtered noise burst + crisp radio roger beep
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.045);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.35;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = open ? 2200 : 1600;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.14, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxGain);
    noise.start(now);

    const beep = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    beep.type = 'sine';
    beep.frequency.setValueAtTime(open ? 1320 : 940, now + 0.02);
    bg.gain.setValueAtTime(0.11, now + 0.02);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    beep.connect(bg);
    bg.connect(this.sfxGain);
    beep.start(now + 0.02);
    beep.stop(now + 0.09);
  }

  public playReaction(): void {
    if (!this.ensureReady() || !this.settings.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(780, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.075);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }
}

export const soundEngine = new SoundEngine();
