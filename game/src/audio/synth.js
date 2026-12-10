// synth.js — all sound is synthesized with WebAudio. No audio files, no
// network. The AudioContext is created only after the player's first
// interaction (browser autoplay policy), and every call is guarded so the
// game never crashes when audio is unavailable.

export function createSynth() {
  return {
    ctx: null,
    master: null,
    muted: false,
    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.35;
        this.master.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
      }
    },
    tone(freq, dur, type, vol, slideTo) {
      if (!this.ctx || this.muted) return;
      try {
        const t0 = this.ctx.currentTime;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, t0);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
        g.gain.setValueAtTime(vol || 0.4, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        o.connect(g);
        g.connect(this.master);
        o.start(t0);
        o.stop(t0 + dur + 0.02);
      } catch {
        // audio is a nicety, never a crash.
      }
    },
    noise(dur, vol, filterFreq) {
      if (!this.ctx || this.muted) return;
      try {
        const t0 = this.ctx.currentTime;
        const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const f = this.ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = filterFreq || 1200;
        f.Q.value = 0.8;
        const g = this.ctx.createGain();
        g.gain.value = vol || 0.3;
        src.connect(f);
        f.connect(g);
        g.connect(this.master);
        src.start(t0);
      } catch {
        // ignore
      }
    },
    flipper() { this.tone(190, 0.06, 'square', 0.25, 120); this.noise(0.04, 0.12, 2500); },
    bumper() { this.tone(880, 0.14, 'sine', 0.4, 1320); this.tone(1320, 0.1, 'sine', 0.18); },
    sling() { this.tone(300, 0.07, 'square', 0.3, 180); },
    target() { this.tone(660, 0.09, 'triangle', 0.35, 990); },
    ramp() { this.noise(0.35, 0.3, 900); this.tone(420, 0.3, 'sine', 0.2, 840); },
    drain() { this.tone(320, 0.4, 'sawtooth', 0.2, 90); },
    kickback() { this.tone(520, 0.12, 'square', 0.3, 1040); },
    bonus() {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.16, 'triangle', 0.35), i * 70);
      });
    },
    skill() { this.tone(784, 0.1, 'triangle', 0.35); this.tone(1046, 0.18, 'triangle', 0.3); },
    // Phase C: ball lock (a soft click + rising tone), Festival fanfare,
    // culvert whoosh (the ball vanishes down the pipe), Rally arpeggio,
    // rank-up two-note.
    lock() { this.noise(0.05, 0.15, 1800); this.tone(520, 0.1, 'triangle', 0.35, 780); },
    festival() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.18, 'triangle', 0.35), i * 80);
      });
    },
    culvert() { this.noise(0.3, 0.3, 600); this.tone(880, 0.25, 'sine', 0.25, 220); },
    rally() {
      [660, 880, 1108].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.12, 'triangle', 0.32), i * 60);
      });
    },
    // Phase C step 1: Dragon Pearl — a small two-note chime (high,
    // bright) for the mode starting and for the pearl being caught.
    dragon() { this.tone(1046, 0.2, 'triangle', 0.3); setTimeout(() => this.tone(1568, 0.3, 'triangle', 0.25), 100); },
    rank() { this.tone(784, 0.15, 'triangle', 0.35); setTimeout(() => this.tone(1174, 0.3, 'triangle', 0.3), 120); },
    tilt() { this.tone(140, 0.5, 'sawtooth', 0.3, 60); },
    start() { this.tone(392, 0.1, 'triangle', 0.3); this.tone(523, 0.14, 'triangle', 0.3); },
  };
}
