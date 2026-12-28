// Synthesized game audio: no audio files, everything is WebAudio.
// - BGM: a looping 4-bar adventure groove (Am–F–C–G) scheduled with a
//   lookahead timer. Menu mode is a gentle marimba + pad; battle mode
//   adds kick/shaker/clap, a denser melody and a faster tempo.
// - SFX: bowstring twang per volley, hit ticks, section bursts, gate
//   drop/catch, win/lose jingles and UI clicks.
// Browsers only allow audio after a user gesture, so unlock() is wired
// to the first pointer/key press and to every toggle/start button.

export type MusicMode = "menu" | "battle";

const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// One chord per bar: root (bass), chord tones (pad), melody scale pool.
const BARS = [
  { root: 45, chord: [57, 60, 64] }, // Am
  { root: 41, chord: [53, 57, 60] }, // F
  { root: 48, chord: [55, 60, 64] }, // C
  { root: 43, chord: [55, 59, 62] }, // G
] as const;

// Marimba melody per bar, 16th-note steps; -1 = rest. A-minor pentatonic
// flavour so it sits over the whole progression.
const MELODY_MENU: ReadonlyArray<ReadonlyArray<number>> = [
  [69, -1, -1, 72, -1, -1, 76, -1, -1, -1, 72, -1, 69, -1, -1, -1],
  [69, -1, -1, -1, 65, -1, -1, 69, -1, -1, -1, -1, 72, -1, -1, -1],
  [72, -1, -1, 76, -1, -1, -1, -1, 79, -1, -1, 76, -1, -1, -1, -1],
  [74, -1, -1, -1, 71, -1, 74, -1, -1, -1, 79, -1, 76, -1, -1, -1],
];
const MELODY_BATTLE: ReadonlyArray<ReadonlyArray<number>> = [
  [69, -1, 72, -1, 76, -1, 72, 69, -1, 69, -1, 72, 76, -1, 79, -1],
  [77, -1, 76, -1, 72, -1, 69, -1, 65, -1, 69, -1, 72, -1, -1, -1],
  [72, -1, 76, -1, 79, -1, 76, 72, -1, 72, -1, 76, 81, -1, 79, -1],
  [79, -1, 74, -1, 71, -1, 74, -1, 79, -1, 83, -1, 79, -1, 76, -1],
];

class GameAudio {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private mode: MusicMode = "menu";
  private sfxOn = true;
  private musicOn = true;
  private lastShootAt = 0;
  private lastHitAt = 0;
  private lastClangAt = 0;

  /** Create/resume the context. Call from any user gesture. */
  unlock() {
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Ctor) return;
        const ctx = new Ctor();
        this.ctx = ctx;
        const master = ctx.createGain();
        master.gain.value = 0.9;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.ratio.value = 6;
        master.connect(comp).connect(ctx.destination);
        this.musicGain = ctx.createGain();
        this.musicGain.gain.value = this.musicOn ? 0.42 : 0;
        this.musicGain.connect(master);
        this.sfxGain = ctx.createGain();
        this.sfxGain.gain.value = this.sfxOn ? 0.9 : 0;
        this.sfxGain.connect(master);
        const len = ctx.sampleRate;
        this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === "suspended") void this.ctx.resume();
      this.startScheduler();
    } catch {
      /* audio is decorative; never break the game */
    }
  }

  setEnabled(sfx: boolean, music: boolean) {
    this.sfxOn = sfx;
    this.musicOn = music;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxGain?.gain.setTargetAtTime(sfx ? 0.9 : 0, t, 0.03);
    this.musicGain?.gain.setTargetAtTime(music ? 0.42 : 0, t, 0.08);
    if (music) this.startScheduler();
  }

  setMode(mode: MusicMode) {
    this.mode = mode;
  }

  /** Pause everything while the tab/app is hidden; resume on return. */
  setSuspended(hidden: boolean) {
    if (!this.ctx) return;
    if (hidden) {
      void this.ctx.suspend();
    } else if (this.ctx.state === "suspended") {
      void this.ctx.resume();
      // Don't try to catch up on steps missed while hidden.
      this.nextStepTime = Math.max(this.nextStepTime, this.ctx.currentTime + 0.06);
    }
  }

  // ------------------------------------------------------------ scheduler

  private startScheduler() {
    if (!this.ctx || this.timer !== null) return;
    this.nextStepTime = this.ctx.currentTime + 0.08;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  private schedule() {
    if (!this.ctx) return;
    const bpm = this.mode === "battle" ? 132 : 96;
    const stepDur = 60 / bpm / 4; // 16th notes
    while (this.nextStepTime < this.ctx.currentTime + 0.14) {
      if (this.musicOn) this.playStep(this.step, this.nextStepTime, stepDur);
      this.nextStepTime += stepDur;
      this.step = (this.step + 1) % 64;
    }
  }

  private playStep(step: number, t: number, stepDur: number) {
    const bar = BARS[Math.floor(step / 16)] ?? BARS[0];
    const s16 = step % 16;
    const battle = this.mode === "battle";

    // Pad chord at the top of each bar (battle: shorter stabs).
    if (s16 === 0 || (battle && (s16 === 7 || s16 === 10))) {
      for (const note of bar.chord) {
        this.tone({
          freq: midi(note), at: t, dur: battle ? stepDur * 2.4 : stepDur * 15,
          type: "triangle", vol: battle ? 0.028 : 0.035, dest: "music",
          attack: battle ? 0.005 : 0.35,
        });
      }
    }
    // Bass line.
    if (s16 % 4 === 0 || (battle && s16 === 14)) {
      this.tone({
        freq: midi(bar.root), at: t, dur: stepDur * 3.2, type: "triangle",
        vol: 0.16, dest: "music",
      });
      this.tone({
        freq: midi(bar.root - 12), at: t, dur: stepDur * 3.2, type: "sine",
        vol: 0.12, dest: "music",
      });
    }
    // Marimba melody (fundamental + soft octave partial).
    const melody = (battle ? MELODY_BATTLE : MELODY_MENU)[Math.floor(step / 16)];
    const note = melody?.[s16] ?? -1;
    if (note > 0) {
      this.tone({
        freq: midi(note), at: t, dur: stepDur * 3.4, type: "sine",
        vol: battle ? 0.11 : 0.1, dest: "music",
      });
      this.tone({
        freq: midi(note + 12), at: t, dur: stepDur * 1.4, type: "sine",
        vol: 0.03, dest: "music",
      });
    }
    // Percussion.
    if (battle) {
      if (s16 % 4 === 0) this.kick(t);
      if (s16 === 4 || s16 === 12) this.clap(t);
      if (s16 % 2 === 0) this.shaker(t, s16 % 4 === 2 ? 0.05 : 0.028);
    } else if (s16 % 4 === 2) {
      this.shaker(t, 0.016);
    }
  }

  // ------------------------------------------------------------ primitives

  private tone(opts: {
    freq: number; at?: number; dur: number; type?: OscillatorType;
    vol: number; dest?: "music" | "sfx"; attack?: number; slideTo?: number;
    delay?: number;
  }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const dest = opts.dest === "music" ? this.musicGain : this.sfxGain;
    if (!dest) return;
    const start = opts.at ?? ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? "sine";
    osc.frequency.setValueAtTime(opts.freq, start);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.slideTo), start + opts.dur,
      );
    }
    const attack = opts.attack ?? 0.004;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(opts.vol, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.dur);
    osc.connect(gain).connect(dest);
    osc.start(start);
    osc.stop(start + opts.dur + 0.05);
  }

  private noise(opts: {
    at?: number; dur: number; vol: number; dest?: "music" | "sfx";
    filterType?: BiquadFilterType; freq: number; freqEnd?: number; q?: number;
    delay?: number;
  }) {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const dest = opts.dest === "music" ? this.musicGain : this.sfxGain;
    if (!dest) return;
    const start = opts.at ?? ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType ?? "bandpass";
    filter.frequency.setValueAtTime(opts.freq, start);
    if (opts.freqEnd) {
      filter.frequency.exponentialRampToValueAtTime(opts.freqEnd, start + opts.dur);
    }
    filter.Q.value = opts.q ?? 0.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(opts.vol, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.dur);
    src.connect(filter).connect(gain).connect(dest);
    src.start(start, Math.random() * 0.5);
    src.stop(start + opts.dur + 0.05);
  }

  private kick(t: number) {
    this.tone({
      freq: 130, slideTo: 44, at: t, dur: 0.16, type: "sine",
      vol: 0.32, dest: "music",
    });
  }
  private clap(t: number) {
    this.noise({
      at: t, dur: 0.12, vol: 0.09, dest: "music",
      filterType: "bandpass", freq: 1600, q: 1.4,
    });
  }
  private shaker(t: number, vol: number) {
    this.noise({
      at: t, dur: 0.05, vol, dest: "music",
      filterType: "highpass", freq: 6500,
    });
  }

  // ------------------------------------------------------------------ sfx

  private ready(): boolean {
    return this.sfxOn && !!this.ctx && this.ctx.state === "running";
  }

  /** One bowstring twang + arrow whoosh per volley (not per arrow). */
  shoot(arrowCount: number) {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShootAt < 0.07) return;
    this.lastShootAt = now;
    const detune = 0.94 + Math.random() * 0.12;
    const vol = Math.min(0.2, 0.11 + arrowCount * 0.012);
    // String release: quick pitch drop.
    this.tone({
      freq: 540 * detune, slideTo: 170 * detune, dur: 0.09,
      type: "triangle", vol, dest: "sfx",
    });
    this.tone({
      freq: 1080 * detune, slideTo: 340 * detune, dur: 0.05,
      type: "square", vol: vol * 0.22, dest: "sfx",
    });
    // Arrow whoosh.
    this.noise({
      dur: 0.14, vol: vol * 0.55, dest: "sfx",
      filterType: "bandpass", freq: 2400 * detune, freqEnd: 700, q: 1.6,
    });
  }

  /** Soft tick when an arrow lands; throttled so volleys stay pleasant. */
  hit() {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHitAt < 0.06) return;
    this.lastHitAt = now;
    const detune = 0.9 + Math.random() * 0.25;
    this.noise({
      dur: 0.045, vol: 0.05, dest: "sfx",
      filterType: "highpass", freq: 3200 * detune,
    });
    this.tone({
      freq: 880 * detune, slideTo: 620 * detune, dur: 0.05,
      type: "sine", vol: 0.035, dest: "sfx",
    });
  }

  /** A snake section bursts. */
  burst() {
    if (!this.ready()) return;
    this.noise({
      dur: 0.22, vol: 0.16, dest: "sfx",
      filterType: "lowpass", freq: 1400, freqEnd: 220,
    });
    this.tone({
      freq: 320, slideTo: 72, dur: 0.2, type: "sine", vol: 0.18, dest: "sfx",
    });
    this.tone({
      freq: 1180 + Math.random() * 300, slideTo: 500, dur: 0.1,
      type: "triangle", vol: 0.05, dest: "sfx",
    });
  }

  /** Elemental arrow released (every 5th volley): a brighter twang whose
   *  pitch colour matches the element. */
  elementShoot(kind: "explosion" | "lightning" | "freeze") {
    if (!this.ready()) return;
    const base = kind === "explosion" ? 300 : kind === "lightning" ? 1400 : 980;
    this.tone({
      freq: base, slideTo: base * (kind === "explosion" ? 0.5 : 1.6),
      dur: 0.16, type: "triangle", vol: 0.12, dest: "sfx",
    });
    this.noise({
      dur: 0.18, vol: 0.05, dest: "sfx", filterType: "bandpass",
      freq: kind === "freeze" ? 3600 : 1800, freqEnd: 900, q: 1.2,
    });
  }

  /** Explosion arrow detonating in its 3x3 grid. */
  explosion() {
    if (!this.ready()) return;
    this.noise({
      dur: 0.42, vol: 0.26, dest: "sfx",
      filterType: "lowpass", freq: 900, freqEnd: 90,
    });
    this.tone({ freq: 160, slideTo: 42, dur: 0.4, type: "sine", vol: 0.3, dest: "sfx" });
    this.noise({
      dur: 0.2, vol: 0.08, dest: "sfx", filterType: "highpass", freq: 2400,
    });
  }

  /** Lightning arrow zapping every on-field section. */
  lightning() {
    if (!this.ready()) return;
    this.noise({
      dur: 0.28, vol: 0.14, dest: "sfx",
      filterType: "highpass", freq: 5200, freqEnd: 1800,
    });
    [1760, 2349, 1568].forEach((f, i) =>
      this.tone({
        freq: f, slideTo: f * 0.6, dur: 0.12, type: "square",
        vol: 0.045, dest: "sfx", delay: i * 0.045,
      }),
    );
  }

  /** Freeze arrow locking a section (and the queue behind it) in ice. */
  freeze() {
    if (!this.ready()) return;
    [2093, 2637, 3136].forEach((f, i) =>
      this.tone({
        freq: f, dur: 0.22, type: "sine", vol: 0.06, dest: "sfx", delay: i * 0.05,
      }),
    );
    this.noise({
      dur: 0.3, vol: 0.05, dest: "sfx", filterType: "highpass", freq: 6800,
    });
  }

  /** Normal arrow clanging off a steel section: blocked, no damage.
   *  Throttled hard because whole volleys can hit the steel at once. */
  steelClang() {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastClangAt < 0.16) return;
    this.lastClangAt = now;
    const detune = 0.92 + Math.random() * 0.16;
    this.tone({
      freq: 2217 * detune, dur: 0.14, type: "triangle", vol: 0.07, dest: "sfx",
    });
    this.tone({
      freq: 2960 * detune, dur: 0.09, type: "sine", vol: 0.04, dest: "sfx",
    });
    this.noise({
      dur: 0.05, vol: 0.04, dest: "sfx", filterType: "highpass", freq: 4200,
    });
  }

  /** Demon section charging a fireball: a low rising growl, throttled
   *  so several demons charging at once do not stack up. */
  demonCharge() {
    if (!this.ready() || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastClangAt < 0.2) return;
    this.lastClangAt = now;
    this.tone({
      freq: 98, slideTo: 196, dur: 0.55, type: "sawtooth", vol: 0.045, dest: "sfx",
    });
    this.noise({
      dur: 0.5, vol: 0.03, dest: "sfx", filterType: "bandpass",
      freq: 500, freqEnd: 1600, q: 2,
    });
  }

  /** Fireball launched straight down at the archer. */
  fireballLaunch() {
    if (!this.ready()) return;
    this.noise({
      dur: 0.34, vol: 0.11, dest: "sfx", filterType: "bandpass",
      freq: 1800, freqEnd: 420, q: 1.3,
    });
    this.tone({
      freq: 392, slideTo: 147, dur: 0.3, type: "triangle", vol: 0.07, dest: "sfx",
    });
  }

  /** Fireball hits the archer: attack drops, escalating each hit. */
  fireballHit() {
    if (!this.ready()) return;
    this.noise({
      dur: 0.3, vol: 0.18, dest: "sfx", filterType: "lowpass",
      freq: 1100, freqEnd: 160,
    });
    this.tone({
      freq: 220, slideTo: 82, dur: 0.32, type: "sawtooth", vol: 0.09, dest: "sfx",
    });
    [659, 494, 330].forEach((f, i) =>
      this.tone({
        freq: f, dur: 0.14, type: "square", vol: 0.04, dest: "sfx", delay: i * 0.07,
      }),
    );
  }

  gateDrop(green: boolean) {
    if (!this.ready()) return;
    if (green) {
      this.tone({ freq: 1047, dur: 0.12, type: "triangle", vol: 0.07, dest: "sfx" });
      this.tone({ freq: 1568, dur: 0.14, type: "triangle", vol: 0.06, dest: "sfx", delay: 0.06 });
    } else {
      this.tone({ freq: 330, slideTo: 196, dur: 0.18, type: "triangle", vol: 0.08, dest: "sfx" });
    }
  }

  gateCatch(green: boolean) {
    if (!this.ready()) return;
    if (green) {
      [880, 1175, 1568].forEach((f, i) =>
        this.tone({ freq: f, dur: 0.16, type: "triangle", vol: 0.08, dest: "sfx", delay: i * 0.06 }),
      );
    } else {
      this.tone({ freq: 196, slideTo: 130, dur: 0.26, type: "sawtooth", vol: 0.06, dest: "sfx" });
      this.noise({ dur: 0.18, vol: 0.05, dest: "sfx", filterType: "lowpass", freq: 700, freqEnd: 200 });
    }
  }

  battleStart() {
    if (!this.ready()) return;
    [659, 880, 1175].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.16, type: "triangle", vol: 0.08, dest: "sfx", delay: i * 0.08 }),
    );
  }

  win() {
    if (!this.ready()) return;
    [523, 659, 784, 1047, 1319].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.34, type: "triangle", vol: 0.1, dest: "sfx", delay: i * 0.11 }),
    );
    this.noise({ dur: 0.5, vol: 0.03, dest: "sfx", filterType: "highpass", freq: 7000, delay: 0.35 });
  }

  lose() {
    if (!this.ready()) return;
    [392, 330, 262, 196].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.3, type: "triangle", vol: 0.09, dest: "sfx", delay: i * 0.15 }),
    );
  }

  talentUp() {
    if (!this.ready()) return;
    [784, 1047, 1568].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.2, type: "triangle", vol: 0.08, dest: "sfx", delay: i * 0.07 }),
    );
  }

  error() {
    if (!this.ready()) return;
    this.tone({ freq: 196, dur: 0.16, type: "square", vol: 0.05, dest: "sfx" });
  }

  click() {
    if (!this.ready()) return;
    this.tone({ freq: 720, slideTo: 520, dur: 0.06, type: "triangle", vol: 0.05, dest: "sfx" });
  }
}

export const gameAudio = new GameAudio();
