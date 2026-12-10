// music.js — background music for Lantern Harbour Pinball, synthesized
// with Web Audio only. No audio files, no network, no samples: a small
// lookahead scheduler plays soft triangle/sine pads, a sine bass and
// sparse pentatonic plucks, and the theme changes with the game mode.
//   harbour  — calm night-harbour pad (normal play)
//   festival — brighter, faster arpeggio (Lantern Festival multiball)
//   tide5    — tenser, driving arpeggio (TIDE chain at x5)
//   dragon   — mysterious/tense (Dragon Pearl mode: shoot both ramps)
// The AudioContext is created only after the player's first gesture
// (browser autoplay policy): main.js calls start() from its gesture hook.
// Music never touches the sim — it is render/audio only, driven from
// main.js, so it cannot change physics, scoring or the TIDE chain.

const NOTE = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// Chords are MIDI note numbers (pad voicing, roughly octave 3-4).
const THEMES = {
  harbour: {
    // Slow Am - F - C - G pad, ~4 s a chord: a calm harbour at night.
    bar: 4.0, arp: false, padVol: 0.045, bassVol: 0.08, arpVol: 0,
    chords: [
      [57, 60, 64], // Am
      [53, 57, 60], // F
      [60, 64, 67], // C
      [55, 59, 62], // G
    ],
    // Sparse pluck melody, A minor pentatonic, one note per half bar.
    pluck: [69, 72, 76, 79, 81, 79, 76, 72],
  },
  festival: {
    // Faster C - G - Am - F arpeggio, ~1.6 s a chord (~120 BPM feel):
    // bright and celebratory for the 3-ball Festival.
    bar: 1.6, arp: true, padVol: 0.05, bassVol: 0.09, arpVol: 0.05,
    chords: [
      [60, 64, 67], // C
      [55, 59, 62], // G
      [57, 60, 64], // Am
      [53, 57, 60], // F
    ],
    pluck: [],
  },
  tide5: {
    // Driving Am - G - F - E arpeggio, ~2 s a chord: the Andalusian
    // descent, tense and bright for a maxed-out TIDE chain.
    bar: 2.0, arp: true, padVol: 0.05, bassVol: 0.09, arpVol: 0.055,
    chords: [
      [57, 60, 64], // Am
      [55, 59, 62], // G
      [53, 57, 60], // F
      [52, 56, 59], // E
    ],
    pluck: [],
  },
  dragon: {
    // Slow D-minor arpeggio, ~3 s a chord: Dm - Bb - F - C (i - VI -
    // III - VII), a low drone under sparse high plucks. Mysterious and
    // tense for the Dragon Pearl countdown, but deliberately slower and
    // quieter than festival (bright, 1.6 s) and tide5 (driving, 2.0 s):
    // the arpeggio ticks at half the festival's pace and the pluck
    // shimmer (D minor pentatonic, steps 2 and 6) floats above it
    // instead of driving it. Same fields as the other themes, so the
    // existing scheduler works unchanged.
    bar: 3.0, arp: true, padVol: 0.05, bassVol: 0.09, arpVol: 0.03,
    chords: [
      [50, 53, 57], // Dm
      [46, 50, 53], // Bb
      [53, 57, 60], // F
      [48, 52, 55], // C
    ],
    // Sparse high plucks, D minor pentatonic (D5 F5 G5 A5 C6).
    pluck: [74, 77, 79, 81, 84, 81, 79, 77],
  },
};

export function createMusic() {
  return {
    ctx: null,
    master: null,
    mode: 'harbour',
    muted: false,
    started: false,
    timer: null,
    step: 0,
    nextTime: 0,

    // Create/resume the context. Safe to call on every gesture: it is a
    // no-op once running, and it never throws (audio is a nicety).
    start() {
      if (this.started) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
        this.started = true;
        this.step = 0;
        this.nextTime = this.ctx.currentTime + 0.1;
        this.timer = setInterval(() => this.schedule(), 100);
      } catch {
        this.ctx = null;
        this.started = false;
      }
    },

    stop() {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      this.started = false;
      if (this.master && this.ctx) {
        try {
          this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        } catch {
          // ignore
        }
      }
    },

    // Switch theme. The new theme takes over at the next bar boundary
    // (the chord index is derived from the step count), so a switch
    // never cuts a pad off mid-chord. Unknown modes are ignored.
    setMode(mode) {
      if (!THEMES[mode]) return;
      this.mode = mode;
    },

    toggleMute() {
      this.muted = !this.muted;
      if (this.master && this.ctx) {
        try {
          this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.05);
        } catch {
          // ignore
        }
      }
      return this.muted;
    },

    theme() {
      return THEMES[this.mode] || THEMES.harbour;
    },

    // Lookahead scheduler: keep ~0.3 s of notes queued.
    schedule() {
      if (!this.ctx || !this.started) return;
      try {
        while (this.nextTime < this.ctx.currentTime + 0.3) {
          this.scheduleStep(this.step, this.nextTime);
          this.nextTime += this.theme().bar / 8;
          this.step += 1;
        }
      } catch {
        // audio is a nicety, never a crash.
      }
    },

    // One 8th-note step. The pad + bass land on step 0 of each bar; the
    // arpeggio (festival / tide5) ticks every step; the harbour pluck
    // sounds on steps 2 and 6 of each bar.
    scheduleStep(step, t) {
      const th = this.theme();
      const barIndex = Math.floor(step / 8);
      const chord = th.chords[barIndex % th.chords.length];
      const s8 = step % 8;
      if (s8 === 0) {
        for (const midi of chord) {
          this.padNote(NOTE(midi), t, th.bar, th.padVol);
        }
        this.note(NOTE(chord[0] - 12), t, Math.min(1.6, th.bar * 0.8), 'sine', th.bassVol, 0.05);
      }
      if (th.arp) {
        const midi = chord[step % chord.length] + 12;
        this.note(NOTE(midi), t, 0.22, 'triangle', th.arpVol, 0.01);
      }
      if (th.pluck.length && (s8 === 2 || s8 === 6)) {
        const midi = th.pluck[(barIndex * 2 + (s8 === 6 ? 1 : 0)) % th.pluck.length];
        this.note(NOTE(midi), t, 0.5, 'sine', 0.035, 0.02);
      }
    },

    // Short note with a gentle attack and an exponential decay.
    note(freq, t, dur, type, vol, attack) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + (attack || 0.02));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + dur + 0.05);
    },

    // Pad chord tone: slow attack, sustain through the bar, gentle release.
    padNote(freq, t, bar, vol) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.5);
      g.gain.setValueAtTime(vol, t + bar * 0.8);
      g.gain.exponentialRampToValueAtTime(0.0001, t + bar * 1.05);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + bar * 1.1);
    },
  };
}
