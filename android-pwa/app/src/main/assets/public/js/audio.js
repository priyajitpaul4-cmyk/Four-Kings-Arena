/**
 * audio.js — FOUR KINGS ARENA sound system (v3)
 * -----------------------------------------------------------------------
 * A complete Web Audio engine: 14 distinct game sound effects plus
 * generative background music (lobby / gameplay / victory / defeat).
 * Everything is synthesized in the browser — there are no external or
 * copyrighted audio files, and nothing is faked: every audible event is
 * produced by real oscillators/noise through real gain buses.
 *
 * Signal flow:
 *   [sfx voices]  → sfxGain   ┐
 *                             ├→ masterGain → limiter → destination
 *   [music engine]→ musicGain ┘
 *
 * Browser autoplay policy: no AudioContext is created until the first
 * user gesture (`unlock()`), and music never starts before that.
 */

class SoundManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.soundEnabled = true;
    this.musicEnabled = true;
    this.volumes = { master: 0.9, music: 0.55, sfx: 0.9 };
    this._unlocked = false;
    this._music = null;
    this._pendingTrack = null;
    this._noiseBuffer = null;
    this._applyVolumes();
  }

  // ------------------------------------------------------------------
  // Context / routing
  // ------------------------------------------------------------------

  unlock() {
    if (this._unlocked) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 8;
      comp.connect(this.ctx.destination);
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(comp);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.masterGain);
      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);
      this._unlocked = true;
      this._applyVolumes();
      if (this._pendingTrack) {
        const t = this._pendingTrack;
        this._pendingTrack = null;
        this.startMusic(t);
      }
    } catch (e) {
      console.warn('Audio init failed', e);
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  _applyVolumes() {
    const v = this.volumes;
    if (this.masterGain) this.masterGain.gain.value = v.master;
    if (this.sfxGain) this.sfxGain.gain.value = this.soundEnabled ? v.sfx : 0;
    if (this.musicGain) this.musicGain.gain.value = this.musicEnabled ? v.music : 0;
    if (this._music) this._music.bump();
  }

  setMasterVolume(v) { this.volumes.master = Math.max(0, Math.min(1, v)); this._applyVolumes(); }
  setMusicVolume(v) { this.volumes.music = Math.max(0, Math.min(1, v)); this._applyVolumes(); }
  setSfxVolume(v) { this.volumes.sfx = Math.max(0, Math.min(1, v)); this._applyVolumes(); }
  setSoundEnabled(b) { this.soundEnabled = !!b; this._applyVolumes(); }
  setMusicEnabled(b) {
    this.musicEnabled = !!b;
    this._applyVolumes();
    if (!b) this.stopMusic();
    else if (this._pendingTrack) { const t = this._pendingTrack; this._pendingTrack = null; this.startMusic(t); }
  }

  get enabled() { return this.soundEnabled; }
  setEnabled(v) { this.setSoundEnabled(v); } // backwards-compatible alias

  // ------------------------------------------------------------------
  // Low-level voices
  // ------------------------------------------------------------------

  _noise(dur = 0.2) {
    const ctx = this.ctx;
    if (!this._noiseBuffer) {
      const len = ctx.sampleRate * 1.2;
      this._noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this._noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;
    return src;
  }

  _tone({ freq = 440, dur = 0.12, type = 'sine', gain = 0.14, delay = 0, slideTo = null, attack = 0.008, bus = null }) {
    if (!this.soundEnabled || !this._unlocked || !this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(bus || this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  _noiseBurst({ dur = 0.12, gain = 0.2, delay = 0, filterFreq = 1200, q = 1, type = 'bandpass' }) {
    if (!this.soundEnabled || !this._unlocked || !this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = this._noise(dur);
    const filt = ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.value = filterFreq;
    filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt).connect(g).connect(this.sfxGain);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }

  // ------------------------------------------------------------------
  // Sound-effect catalog
  // ------------------------------------------------------------------

  select() {
    this._tone({ freq: 720, dur: 0.055, type: 'sine', gain: 0.10 });
    this._tone({ freq: 980, dur: 0.05, type: 'sine', gain: 0.07, delay: 0.03 });
  }

  move() {
    this._noiseBurst({ dur: 0.06, gain: 0.16, filterFreq: 2200, q: 1.4 });
    this._tone({ freq: 230, dur: 0.09, type: 'triangle', gain: 0.2, slideTo: 170 });
  }

  capture() {
    this._noiseBurst({ dur: 0.14, gain: 0.26, filterFreq: 900, q: 1.1 });
    this._tone({ freq: 320, dur: 0.16, type: 'square', gain: 0.16, slideTo: 120 });
    this._tone({ freq: 130, dur: 0.18, type: 'triangle', gain: 0.18, delay: 0.05 });
  }

  illegal() {
    this._tone({ freq: 150, dur: 0.14, type: 'square', gain: 0.12 });
    this._tone({ freq: 140, dur: 0.14, type: 'square', gain: 0.12, delay: 0.02 });
  }

  check() {
    this._tone({ freq: 920, dur: 0.09, type: 'square', gain: 0.13 });
    this._tone({ freq: 690, dur: 0.12, type: 'square', gain: 0.13, delay: 0.1 });
  }

  checkmate() {
    [620, 500, 392, 261].forEach((f, i) =>
      this._tone({ freq: f, dur: 0.26, type: 'sawtooth', gain: 0.14, delay: i * 0.16 }));
    this._tone({ freq: 90, dur: 0.7, type: 'triangle', gain: 0.22, delay: 0.62 });
  }

  promote() {
    [523, 659, 784, 1046].forEach((f, i) =>
      this._tone({ freq: f, dur: 0.16, type: 'triangle', gain: 0.15, delay: i * 0.08 }));
  }

  eliminate() {
    this._tone({ freq: 300, dur: 0.8, type: 'sawtooth', gain: 0.16, slideTo: 55 });
    this._noiseBurst({ dur: 0.5, gain: 0.16, filterFreq: 500, q: 0.8, type: 'lowpass' });
  }

  victory() {
    [523, 659, 784, 1046, 1318].forEach((f, i) =>
      this._tone({ freq: f, dur: 0.32, type: 'triangle', gain: 0.16, delay: i * 0.12 }));
    this._tone({ freq: 261, dur: 1.2, type: 'sine', gain: 0.14, delay: 0.55 });
    this._tone({ freq: 392, dur: 1.2, type: 'sine', gain: 0.12, delay: 0.55 });
  }

  defeat() {
    [392, 349, 293, 220].forEach((f, i) =>
      this._tone({ freq: f, dur: 0.5, type: 'triangle', gain: 0.14, delay: i * 0.3 }));
    this._tone({ freq: 110, dur: 1.4, type: 'sine', gain: 0.16, delay: 1.1 });
  }

  click() {
    this._tone({ freq: 1250, dur: 0.028, type: 'sine', gain: 0.08 });
  }

  newGame() {
    this._tone({ freq: 523, dur: 0.12, type: 'sine', gain: 0.13 });
    this._tone({ freq: 784, dur: 0.18, type: 'sine', gain: 0.13, delay: 0.12 });
    this._tone({ freq: 1046, dur: 0.24, type: 'sine', gain: 0.1, delay: 0.26 });
  }

  timerWarning() {
    this._tone({ freq: 1050, dur: 0.05, type: 'square', gain: 0.1 });
    this._tone({ freq: 1050, dur: 0.05, type: 'square', gain: 0.1, delay: 0.12 });
  }

  draw() {
    this._tone({ freq: 440, dur: 0.3, type: 'triangle', gain: 0.13 });
    this._tone({ freq: 554, dur: 0.42, type: 'triangle', gain: 0.13, delay: 0.24 });
  }

  /** Generic dispatcher used by UI code: sound.play('capture') etc. */
  play(name) {
    const fn = this[name];
    if (typeof fn === 'function' && name !== 'play' && name !== 'unlock') fn.call(this);
  }

  // ------------------------------------------------------------------
  // Generative background music
  // ------------------------------------------------------------------

  startMusic(track) {
    if (!track) { this.stopMusic(); return; }
    if (!this._unlocked) { this._pendingTrack = track; return; }
    if (this._music && this._music.track === track) return;
    this.stopMusic();
    this._music = new MusicEngine(this.ctx, this.musicGain, track);
    this._music.start();
  }

  stopMusic() {
    if (this._music) { this._music.stop(); this._music = null; }
    this._pendingTrack = null;
  }

  get musicTrack() { return this._music ? this._music.track : (this._pendingTrack || null); }
}

/**
 * A tiny sequencer: chord pads + arpeggios scheduled slightly ahead of
 * playback so timing stays tight even on busy main threads.
 */
class MusicEngine {
  constructor(ctx, out, track) {
    this.ctx = ctx;
    this.out = out;
    this.track = track;
    this.running = false;
    this._timer = null;
    this._nextNoteTime = 0;
    this._step = 0;
    this._live = []; // nodes to fade on stop
    this._config = {
      lobby: {
        bpm: 56, barSecs: 4.3, wave: 'triangle', padGain: 0.055, arpGain: 0.02,
        chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], // Am F C G (midi)
        bass: [33, 29, 36, 31], arp: true, shimmer: true,
      },
      gameplay: {
        bpm: 84, barSecs: 2.86, wave: 'triangle', padGain: 0.05, arpGain: 0.022,
        chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
        bass: [33, 29, 36, 31], arp: true, shimmer: false,
      },
      victory: {
        bpm: 96, barSecs: 2.5, wave: 'triangle', padGain: 0.06, arpGain: 0.03,
        chords: [[48, 52, 55], [50, 53, 57], [43, 47, 50], [48, 52, 55]], // C Dm G C-ish
        bass: [36, 38, 31, 36], arp: true, shimmer: true,
      },
      defeat: {
        bpm: 48, barSecs: 5.0, wave: 'sine', padGain: 0.05, arpGain: 0.0,
        chords: [[57, 60, 63], [53, 56, 60], [50, 53, 57], [45, 48, 52]], // Am Am F Dm-ish
        bass: [33, 29, 26, 21], arp: false, shimmer: false,
      },
    };
  }

  _midi(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  start() {
    if (this.running) return;
    this.running = true;
    this._nextNoteTime = this.ctx.currentTime + 0.1;
    this._step = 0;
    this._timer = setInterval(() => this._tick(), 120);
    this._tick();
  }

  bump() {
    // Volume changes apply instantly since the bus gain is live.
  }

  stop() {
    this.running = false;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    const now = this.ctx.currentTime;
    for (const g of this._live) {
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0.0001, now, 0.15);
      } catch (e) { /* node already ended */ }
    }
    this._live = [];
  }

  _tick() {
    if (!this.running) return;
    const cfg = this._config[this.track] || this._config.gameplay;
    const ahead = 0.6;
    while (this._nextNoteTime < this.ctx.currentTime + ahead) {
      this._schedule(cfg, this._nextNoteTime, this._step);
      this._step++;
      this._nextNoteTime += cfg.barSecs / 4; // 4 steps per bar
    }
  }

  _schedule(cfg, t, step) {
    const bar = Math.floor(step / 4) % cfg.chords.length;
    const beat = step % 4;
    const ctx = this.ctx;

    // Chord pad at each bar start.
    if (beat === 0) {
      const chord = cfg.chords[bar];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(cfg.padGain, t + cfg.barSecs * 0.35);
      g.gain.linearRampToValueAtTime(0.0001, t + cfg.barSecs * 1.15);
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 950;
      filt.Q.value = 0.6;
      g.connect(filt).connect(this.out);
      for (const m of chord) {
        const o = ctx.createOscillator();
        o.type = cfg.wave;
        o.frequency.value = this._midi(m);
        o.detune.value = (Math.random() * 10 - 5);
        o.connect(g);
        o.start(t);
        o.stop(t + cfg.barSecs * 1.25);
      }
      this._live.push(g);
      // Bass.
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, t);
      bg.gain.linearRampToValueAtTime(cfg.padGain * 1.25, t + 0.4);
      bg.gain.linearRampToValueAtTime(0.0001, t + cfg.barSecs * 1.1);
      bg.connect(this.out);
      const bo = ctx.createOscillator();
      bo.type = 'sine';
      bo.frequency.value = this._midi(cfg.bass[bar]);
      bo.connect(bg);
      bo.start(t);
      bo.stop(t + cfg.barSecs * 1.2);
      this._live.push(bg);
      if (cfg.shimmer && Math.random() < 0.5) {
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0001, t);
        sg.gain.linearRampToValueAtTime(0.012, t + 0.3);
        sg.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
        sg.connect(this.out);
        const so = ctx.createOscillator();
        so.type = 'sine';
        so.frequency.value = this._midi(cfg.chords[bar][2] + 12);
        so.connect(sg);
        so.start(t);
        so.stop(t + 2.5);
        this._live.push(sg);
      }
    }

    // Arpeggio.
    if (cfg.arp && (beat % 2 === 0 || Math.random() < 0.35)) {
      const chord = cfg.chords[bar];
      const note = chord[(step * 2 + beat) % chord.length] + 12;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(cfg.arpGain, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      g.connect(this.out);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = this._midi(note);
      o.connect(g);
      o.start(t);
      o.stop(t + 0.65);
      this._live.push(g);
    }

    // Keep the live-node list bounded.
    if (this._live.length > 60) this._live = this._live.slice(-30);
  }
}

if (typeof window !== 'undefined') {
  window.SoundManager = SoundManager;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SoundManager };
}
