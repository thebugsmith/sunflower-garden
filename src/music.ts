/**
 * A small generative score in D: slow pads, kalimba plucks and moving air.
 * Eight six-second chords make 48 s, the same length as the visual loop.
 */
const CHORDS: number[][] = [
  [38, 57, 61, 64, 66],
  [35, 54, 57, 61, 66],
  [43, 55, 59, 62, 66],
  [45, 52, 57, 59, 64],
  [42, 54, 57, 62, 64],
  [40, 55, 59, 62, 66],
  [43, 54, 59, 62, 69],
  [45, 55, 57, 62, 64],
];
const SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83];
const BAR = 6;
const STEP = BAR / 8;
const PHI = (Math.sqrt(5) - 1) / 2;
const hz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

/** Music starts on; the AudioContext is unlocked by the first user gesture. */
export const MUSIC_ON_BY_DEFAULT = true;

export class Music {
  on = MUSIC_ON_BY_DEFAULT;
  started = false;
  onNote: (index: number, delay: number) => void = () => {};
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private wet!: GainNode;
  private dry!: GainNode;
  private next = 0;
  private step = 0;
  private timer = 0;

  /**
   * Unlocks audio on the first user gesture and starts the score.
   * Browsers block an AudioContext until then, so the UI says "on" and the
   * sound begins as soon as the visitor touches the garden.
   */
  async start(): Promise<boolean> {
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    const state: string = ctx.state;
    this.started = true;
    this.on = true;
    if (state !== 'running') {
      await ctx.resume();
      if ((ctx.state as string) !== 'running') {
        // Some mobile browsers only honour a resume that arrives after the
        // gesture itself; retry once before giving up.
        await new Promise((r) => setTimeout(r, 120));
        if ((ctx.state as string) !== 'running') await ctx.resume();
      }
    }
    if ((ctx.state as string) !== 'running') return false;
    if (this.timer) return true;
    const g = this.master.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(0.75, ctx.currentTime + 2.5);
    this.next = ctx.currentTime + 0.12;
    this.step -= this.step % 8;
    this.timer = window.setInterval(() => this.schedule(), 120);
    this.schedule();
    return true;
  }

  async stop(): Promise<void> {
    this.on = false;
    if (!this.ctx) return;
    const ctx = this.ctx;
    const g = this.master.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(0, ctx.currentTime + 0.7);
    clearInterval(this.timer);
    this.timer = 0;
    window.setTimeout(() => { if (!this.on) void ctx.suspend(); }, 900);
  }

  async toggle(): Promise<boolean> {
    if (this.on && this.started && (this.ctx?.state as string) === 'running') {
      await this.stop();
      return false;
    }
    await this.start();
    return this.on;
  }

  hidden(h: boolean): void {
    if (!this.ctx || !this.on) return;
    if (h) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  get running(): boolean {
    return !!this.ctx && this.started && (this.ctx.state as string) === 'running';
  }

  /** A flower answering a touch. */
  chime(index: number): void {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime + 0.01;
    [0, 2, 4].forEach((o, i) => this.pluck(SCALE[(index + o) % SCALE.length]! + 12, t + i * 0.09, 0.16));
  }

  private build(): void {
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);
    this.dry = ctx.createGain();
    this.dry.connect(this.master);

    // Reverb: exponentially decaying noise, computed here rather than sampled.
    const len = Math.floor(ctx.sampleRate * 3.6);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        lp += ((Math.random() * 2 - 1) - lp) * (0.75 - 0.6 * x);
        d[i] = lp * (1 - x) ** 3.2;
      }
    }
    const verb = ctx.createConvolver();
    verb.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.connect(verb).connect(this.master);

    // Breeze.
    const n = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
    const nd = n.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const air = ctx.createBufferSource();
    air.buffer = n;
    air.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 480;
    band.Q.value = 0.7;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.016;
    for (const [rate, depth, param] of [
      [3 / 48, 220, band.frequency], [5 / 48, 0.009, airGain.gain],
    ] as const) {
      const lfo = ctx.createOscillator();
      const amt = ctx.createGain();
      lfo.frequency.value = rate;
      amt.gain.value = depth;
      lfo.connect(amt).connect(param);
      lfo.start();
    }
    air.connect(band).connect(airGain).connect(this.dry);
    air.start();
  }

  private schedule(): void {
    const ctx = this.ctx!;
    if (this.next < ctx.currentTime - 1) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.4) {
      const s = this.step++;
      const chord = CHORDS[Math.floor(s / 8) % CHORDS.length]!;
      if (s % 8 === 0) this.pad(chord, this.next);
      // Golden-ratio rhythm: evenly spread, never quite repeating within the loop.
      const g = ((s % 64) * PHI) % 1;
      if (g < 0.56 || s % 8 === 0) {
        const pool = SCALE.filter((m) => chord.some((c) => (m - c) % 12 === 0) || g < 0.16);
        const note = pool[Math.floor(((g * 7.3) % 1) * pool.length)] ?? 74;
        const when = this.next + (s % 2 ? 0.035 : 0);
        this.pluck(note, when, 0.1 + 0.07 * (1 - g));
        this.onNote(s, when - ctx.currentTime);
      }
      this.next += STEP;
    }
  }

  private pad(chord: number[], t: number): void {
    const ctx = this.ctx!;
    chord.forEach((m, i) => {
      const g = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(320, t);
      lp.frequency.linearRampToValueAtTime(i ? 1100 : 420, t + BAR * 0.55);
      lp.frequency.linearRampToValueAtTime(340, t + BAR + 2.4);
      const peak = i ? 0.03 : 0.075;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 2.2);
      g.gain.setValueAtTime(peak, t + BAR - 0.6);
      g.gain.linearRampToValueAtTime(0, t + BAR + 2.4);
      for (const det of i ? [-6, 5] : [0]) {
        const o = ctx.createOscillator();
        o.type = i ? 'sawtooth' : 'triangle';
        o.frequency.value = hz(m);
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + BAR + 2.6);
      }
      lp.connect(g);
      g.connect(this.dry);
      g.connect(this.wet);
    });
  }

  private pluck(m: number, t: number, vel: number): void {
    const ctx = this.ctx!;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.sin(m * 2.4) * 0.5;
    for (const [ratio, amp, decay] of [[1, 1, 2.1], [2.01, 0.28, 0.9], [5.42, 0.12, 0.22]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = hz(m) * ratio;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vel * amp, t + 0.006);
      g.gain.exponentialRampToValueAtTime(1e-4, t + decay);
      o.connect(g).connect(pan);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
    pan.connect(this.dry);
    pan.connect(this.wet);
  }
}
