// Every sound in the room is synthesised on the fly with Web Audio.

export function createAudio() {
  let ctx = null;
  let master;
  let bus;
  let reverbIn;
  let white;
  let brown;
  let enabled = true;
  let windGain;
  let windFilter;
  let gustGain;
  let sandGain;
  let watchNext = 0;
  let watchStep = 0;
  let watchLevel = 0.012;

  function noiseBuffer(seconds, color) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (color === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
    }
    return buf;
  }

  function impulse(seconds, decay) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function loop(buffer) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? 0.9 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    master.connect(comp).connect(ctx.destination);
    bus = ctx.createGain();
    bus.connect(master);
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(1.8, 3);
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    reverbIn = ctx.createGain();
    reverbIn.connect(reverb).connect(wet).connect(master);

    white = noiseBuffer(3, 'white');
    brown = noiseBuffer(6, 'brown');

    // Winter wind outside the window.
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 260;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    loop(brown).connect(windFilter).connect(windGain).connect(master);

    const whistle = ctx.createBiquadFilter();
    whistle.type = 'bandpass';
    whistle.frequency.value = 620;
    whistle.Q.value = 14;
    gustGain = ctx.createGain();
    gustGain.gain.value = 0;
    loop(white).connect(whistle).connect(gustGain).connect(master);

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 140;
    lfo.connect(lfoDepth).connect(whistle.frequency);
    lfo.start();

    const sandFilter = ctx.createBiquadFilter();
    sandFilter.type = 'highpass';
    sandFilter.frequency.value = 5200;
    sandGain = ctx.createGain();
    sandGain.gain.value = 0;
    loop(white).connect(sandFilter).connect(sandGain).connect(master);
  }

  function ready() {
    return ctx && ctx.state === 'running' && enabled;
  }

  function burst({ type = 'bandpass', freq = 2000, q = 1, gain = 0.3, attack = 0.002, decay = 0.05, when = 0, sweep, wet = 0.2, buffer = white }) {
    if (!ready()) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + attack + decay);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(f).connect(g);
    g.connect(bus);
    if (wet) {
      const s = ctx.createGain();
      s.gain.value = wet;
      g.connect(s).connect(reverbIn);
    }
    src.start(t, Math.random() * (buffer.duration - 1));
    src.stop(t + attack + decay + 0.05);
  }

  function ping({ freq, gain = 0.2, decay = 0.4, when = 0, type = 'sine', wet = 0.3, attack = 0.001, glide }) {
    if (!ready()) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (glide) osc.frequency.exponentialRampToValueAtTime(glide, t + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    osc.connect(g);
    g.connect(bus);
    if (wet) {
      const s = ctx.createGain();
      s.gain.value = wet;
      g.connect(s).connect(reverbIn);
    }
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  }

  const api = {
    unlock() {
      if (!ctx) init();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    setEnabled(v) {
      enabled = v;
      if (ctx) master.gain.setTargetAtTime(v ? 0.9 : 0, ctx.currentTime, 0.08);
    },
    get enabled() {
      return enabled;
    },
    get context() {
      return ctx;
    },
    tick() {
      burst({ freq: 3400, q: 3, gain: 0.18, decay: 0.025 });
    },
    brass(pitch = 1, gain = 1) {
      for (const [ratio, g, d] of [
        [1, 0.09, 0.5],
        [2.76, 0.05, 0.28],
        [5.4, 0.025, 0.16],
      ])
        ping({ freq: 880 * pitch * ratio, gain: g * gain, decay: d });
    },
    wood(gain = 1) {
      ping({ freq: 150, glide: 90, gain: 0.3 * gain, decay: 0.12 });
      burst({ type: 'lowpass', freq: 900, gain: 0.22 * gain, decay: 0.06 });
    },
    ratchet(gain = 1) {
      burst({ freq: 2600 + Math.random() * 500, q: 6, gain: 0.22 * gain, decay: 0.018 });
      ping({ freq: 1900 + Math.random() * 120, gain: 0.015 * gain, decay: 0.05 });
    },
    switchClick() {
      burst({ freq: 2100, q: 4, gain: 0.3, decay: 0.03 });
      burst({ freq: 900, q: 3, gain: 0.25, decay: 0.05, when: 0.045 });
    },
    page() {
      burst({ freq: 900, sweep: 3800, q: 0.7, gain: 0.2, attack: 0.09, decay: 0.26 });
      burst({ type: 'lowpass', freq: 700, gain: 0.18, decay: 0.08, when: 0.38 });
    },
    match() {
      burst({ type: 'highpass', freq: 2400, gain: 0.3, attack: 0.02, decay: 0.16 });
      for (let i = 0; i < 9; i++) burst({ freq: 1800 + Math.random() * 3000, q: 5, gain: 0.08, decay: 0.012, when: 0.03 + Math.random() * 0.25 });
      burst({ type: 'lowpass', freq: 500, gain: 0.3, attack: 0.1, decay: 0.45, when: 0.12, buffer: brown });
    },
    puff() {
      burst({ type: 'lowpass', freq: 1400, sweep: 300, gain: 0.3, attack: 0.03, decay: 0.25 });
    },
    drawer() {
      burst({ type: 'bandpass', freq: 340, q: 0.8, gain: 0.55, attack: 0.12, decay: 0.45, buffer: brown });
      for (let i = 0; i < 5; i++) burst({ freq: 500 + Math.random() * 400, q: 4, gain: 0.07, decay: 0.02, when: 0.05 + i * 0.09 });
      this.woodAt(0.56);
    },
    woodAt(when) {
      ping({ freq: 130, glide: 80, gain: 0.26, decay: 0.12, when });
      burst({ type: 'lowpass', freq: 700, gain: 0.2, decay: 0.07, when });
    },
    chain() {
      for (let i = 0; i < 6; i++) ping({ freq: 3200 + Math.random() * 2400, gain: 0.025, decay: 0.06, when: i * 0.028 });
      burst({ freq: 1600, q: 3, gain: 0.25, decay: 0.03, when: 0.05 });
    },
    creak() {
      for (let i = 0; i < 14; i++) {
        const f = 300 + Math.random() * 180 + i * 18;
        ping({ freq: f, glide: f * 1.12, gain: 0.016, decay: 0.07, when: i * 0.045 + Math.random() * 0.02, type: 'sawtooth', wet: 0.4 });
      }
      this.woodAt(0.75);
    },
    chime(semitones = 0, when = 0) {
      const base = 523.25 * Math.pow(2, semitones / 12);
      ping({ freq: base, gain: 0.09, decay: 1.4, when, wet: 0.6 });
      ping({ freq: base * 2.01, gain: 0.03, decay: 0.8, when, wet: 0.6 });
    },
    shutter() {
      burst({ freq: 1500, q: 2, gain: 0.4, decay: 0.03 });
      burst({ freq: 700, q: 2, gain: 0.35, decay: 0.07, when: 0.09 });
    },
    /** A single tine of the music box, scheduled precisely against the audio clock. */
    tine(midi, when = 0, velocity = 1) {
      const f = 440 * Math.pow(2, (midi - 69) / 12);
      ping({ freq: f, gain: 0.13 * velocity, decay: 2.1, when, wet: 0.5 });
      ping({ freq: f * 2.0, gain: 0.028 * velocity, decay: 0.9, when, wet: 0.5 });
      ping({ freq: f * 6.27, gain: 0.018 * velocity, decay: 0.16, when, wet: 0.4 });
      burst({ freq: f * 4, q: 8, gain: 0.04 * velocity, decay: 0.012, when });
    },
    scratch(intensity) {
      burst({ freq: 2500 + Math.random() * 2500, q: 2.5, gain: 0.05 * intensity, attack: 0.01, decay: 0.05, wet: 0.05 });
    },
    setSand(level) {
      if (ctx && sandGain) sandGain.gain.setTargetAtTime(enabled ? level * 0.035 : 0, ctx.currentTime, 0.1);
    },
    setWatchLevel(v) {
      watchLevel = v;
    },
    update(windOpen) {
      if (!ctx) return;
      const t = ctx.currentTime;
      windGain.gain.setTargetAtTime(0.09 + windOpen * 0.42, t, 0.5);
      windFilter.frequency.setTargetAtTime(230 + windOpen * 900, t, 0.4);
      gustGain.gain.setTargetAtTime(0.0025 + windOpen * 0.02, t, 0.8);
      // Mechanical watch beat, five ticks a second.
      if (ctx.state !== 'running') return;
      if (watchNext < t) watchNext = t + 0.05;
      while (watchNext < t + 0.25) {
        const tock = watchStep++ % 2 === 0;
        burst({ freq: tock ? 4200 : 3600, q: 9, gain: watchLevel * (tock ? 1.6 : 1.1), decay: 0.012, when: watchNext - t, wet: 0.05 });
        watchNext += 0.2;
      }
    },
  };
  return api;
}
