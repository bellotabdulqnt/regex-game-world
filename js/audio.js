// Regex Game World — sound. Everything is synthesised with the Web Audio API (no audio files),
// so the repo stays tiny and the sounds can be tuned in code.
const Sound = (() => {
  let ctx = null, master = null, sfxBus = null, musicBus = null;
  const prefs = { sfx: 0.7, music: 0.35, muted: false };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem("rgw:sound") || "{}")); } catch {}
  const save = () => { try { localStorage.setItem("rgw:sound", JSON.stringify(prefs)); } catch {} };
  let duckLevel = 1;
  let skin = "palace", musicOn = false, musicTimer = null, nextNote = 0, step = 0, mood = "map";

  function init() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
    sfxBus = ctx.createGain(); sfxBus.connect(comp);
    musicBus = ctx.createGain(); musicBus.connect(comp);
    apply();
    return true;
  }
  function apply() {
    if (!ctx) return;
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(prefs.muted ? 0 : 1, t, 0.03);   // ramps, never jumps: no clicks
    sfxBus.gain.setTargetAtTime(prefs.sfx, t, 0.03);
    musicBus.gain.setTargetAtTime(prefs.music * duckLevel, t, 0.08);
  }

  // ---------- primitives ----------
  function tone(freq, dur, { type = "sine", vol = 0.25, at = 0, slide = 0, attack = 0.005, bus = sfxBus, detune = 0 } = {}) {
    if (!ctx) return;
    const t0 = ctx.currentTime + at;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0); o.detune.value = detune || (bus === sfxBus ? (Math.random() - 0.5) * 50 : 0); // small pitch variation stops repeat fatigue
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(bus);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  let noiseBuf = null;
  function noise(dur, { vol = 0.3, at = 0, filter = 1800, q = 0.8, type = "bandpass", bus = sfxBus, sweep = 0 } = {}) {
    if (!ctx) return;
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = ctx.currentTime + at;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(filter, t0); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(filter * sweep, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(bus);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }
  const hose = () => skin === "hose";
  const wave = () => (hose() ? "square" : "triangle");

  // ---------- sound effects ----------
  const SFX = {
    click() { tone(hose() ? 520 : 880, 0.05, { type: wave(), vol: 0.12 }); },
    hover() { tone(1200, 0.03, { vol: 0.04 }); },
    roll() { noise(0.25, { vol: 0.08, filter: 300, type: "lowpass" }); tone(110, 0.2, { type: "sine", vol: 0.08 }); },
    pass() { tone(660, 0.07, { type: wave(), vol: 0.14 }); tone(990, 0.09, { type: "sine", vol: 0.1, at: 0.05 }); },
    grab(n = 1) { for (let i = 0; i < Math.min(n, 6); i++) { tone(300 + i * 70, 0.08, { type: wave(), vol: 0.13, at: i * 0.06, slide: 1.6 }); } noise(0.12, { vol: 0.05, filter: 900, at: 0 }); },
    spit() { tone(700, 0.14, { type: wave(), vol: 0.14, slide: 0.4 }); noise(0.06, { vol: 0.06, filter: 2500, at: 0.02 }); },
    take() { tone(420, 0.08, { type: wave(), vol: 0.12, slide: 1.3 }); },
    crash() {
      noise(0.35, { vol: 0.45, filter: 900, q: 0.4, type: "lowpass", sweep: 0.3 });
      tone(160, 0.3, { type: "sawtooth", vol: 0.18, slide: 0.35 });
      if (hose()) tone(90, 0.25, { type: "square", vol: 0.12, at: 0.03, slide: 0.6 });
      else tone(1400, 0.08, { type: "sine", vol: 0.06, at: 0.02 });
    },
    guilt(n = 4) { for (let i = 0; i < Math.min(n, 8); i++) { noise(0.04, { vol: 0.22, filter: 3000 - i * 200, q: 6, at: i * 0.075 }); tone(900 - i * 60, 0.03, { type: "square", vol: 0.04, at: i * 0.075 }); } },
    gateOpen() { tone(330, 0.12, { type: wave(), vol: 0.12 }); tone(495, 0.16, { type: wave(), vol: 0.1, at: 0.08 }); },
    gateShut() { noise(0.12, { vol: 0.25, filter: 400, type: "lowpass" }); tone(120, 0.15, { type: "square", vol: 0.12 }); },
    lever() { noise(0.05, { vol: 0.2, filter: 4000, q: 4 }); tone(240, 0.08, { type: "square", vol: 0.08, at: 0.03 }); },
    clone() { tone(520, 0.1, { vol: 0.12 }); tone(780, 0.1, { vol: 0.1, at: 0.06 }); tone(1040, 0.14, { vol: 0.08, at: 0.12 }); },
    drone() { tone(380, 0.35, { type: "sawtooth", vol: 0.05, slide: 1.5 }); noise(0.35, { vol: 0.05, filter: 2200, q: 2 }); },
    droneOk() { tone(880, 0.09, { vol: 0.1 }); tone(1320, 0.12, { vol: 0.08, at: 0.07 }); },
    seal() { tone(70, 0.4, { type: "sine", vol: 0.4, slide: 0.6 }); noise(0.2, { vol: 0.3, filter: 300, type: "lowpass" }); },
    ruthless() { tone(110, 0.15, { type: "square", vol: 0.15 }); tone(98, 0.18, { type: "square", vol: 0.15, at: 0.16 }); tone(82, 0.3, { type: "square", vol: 0.15, at: 0.34 }); },
    revive() { tone(196, 0.12, { vol: 0.3 }); tone(196, 0.16, { vol: 0.25, at: 0.18 }); },
    shatter() { for (let i = 0; i < 6; i++) tone(2000 + Math.random() * 1600, 0.12, { vol: 0.07, at: i * 0.03 }); noise(0.4, { vol: 0.3, filter: 5000, q: 0.6, type: "highpass" }); },
    win() { const notes = hose() ? [392, 494, 587, 784] : [523, 659, 784, 1047]; notes.forEach((f, i) => tone(f, 0.22, { type: wave(), vol: 0.16, at: i * 0.09 })); tone(notes[3] * 1.25, 0.5, { vol: 0.1, at: 0.4 }); },
    collect() { tone(988, 0.08, { vol: 0.12 }); tone(1319, 0.14, { vol: 0.1, at: 0.06 }); },
    lose() { [392, 349, 311, 262].forEach((f, i) => tone(f, 0.28, { type: wave(), vol: 0.14, at: i * 0.16 })); },
    call() { tone(784, 0.12, { vol: 0.12 }); tone(1175, 0.18, { vol: 0.1, at: 0.1 }); },
    right() { tone(660, 0.1, { type: wave(), vol: 0.14 }); tone(880, 0.1, { type: wave(), vol: 0.14, at: 0.08 }); tone(1320, 0.16, { vol: 0.1, at: 0.16 }); },
    wrong() { tone(220, 0.25, { type: "sawtooth", vol: 0.14, slide: 0.7 }); tone(207, 0.3, { type: "sawtooth", vol: 0.1, at: 0.1, slide: 0.7 }); },
    stamp() { noise(0.1, { vol: 0.35, filter: 200, type: "lowpass" }); },
    star(i = 0) { tone(1046 + i * 220, 0.2, { vol: 0.12, at: i * 0.18 }); },
    fanfare() { const n = [523, 523, 659, 784, 659, 784, 1047]; n.forEach((f, i) => tone(f, 0.2, { type: wave(), vol: 0.14, at: i * 0.12 })); },
    sweep() { noise(0.3, { vol: 0.08, filter: 1200, q: 1, sweep: 2.5 }); },
    typing() { tone(1500 + Math.random() * 300, 0.02, { type: "square", vol: 0.03 }); },
  };

  // ---------- music: a tiny step sequencer per style ----------
  const SONGS = {
    palace: { bpm: 96, scale: [0, 2, 4, 7, 9], root: 60, chords: [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]] },
    hose: { bpm: 132, scale: [0, 2, 3, 5, 7, 9, 10], root: 55, chords: [[0, 4, 7, 10], [5, 9, 12, 15], [0, 4, 7, 10], [7, 11, 14, 17]] },
  };
  const midi = m => 440 * Math.pow(2, (m - 69) / 12);
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  function schedule() {
    if (!ctx || !musicOn) return;
    const song = SONGS[skin] || SONGS.palace;
    const spb = 60 / song.bpm / 2; // eighth notes
    while (nextNote < ctx.currentTime + 0.2) {
      const bar = Math.floor(step / 8) % song.chords.length, beat = step % 8;
      const ch = song.chords[bar];
      const at = nextNote - ctx.currentTime;
      const calm = mood === "map" ? 1 : 0.8;
      if (skin === "hose") {
        if (beat % 2 === 0) tone(midi(song.root - 24 + ch[(beat / 2) % 2 === 0 ? 0 : 2]), spb * 0.9, { type: "triangle", vol: 0.16 * calm, at: Math.max(0, at), bus: musicBus });
        if (beat % 2 === 1) ch.slice(1).forEach(n => tone(midi(song.root + n), spb * 0.5, { type: "square", vol: 0.025 * calm, at: Math.max(0, at), bus: musicBus }));
        if (beat === 0 || beat === 3 || beat === 6) { const n = song.scale[Math.floor(rnd() * song.scale.length)]; tone(midi(song.root + 12 + n), spb * 1.4, { type: "square", vol: 0.03 * calm, at: Math.max(0, at), bus: musicBus, detune: 6 }); }
        if (beat % 4 === 2) noise(0.05, { vol: 0.05, filter: 6000, q: 0.7, type: "highpass", at: Math.max(0, at), bus: musicBus });
      } else {
        if (beat === 0) ch.forEach(n => tone(midi(song.root - 12 + n), spb * 7, { type: "sine", vol: 0.05 * calm, at: Math.max(0, at), attack: 0.2, bus: musicBus }));
        const n = song.scale[Math.floor(rnd() * song.scale.length)] + (rnd() < 0.3 ? 12 : 0);
        if (beat % 2 === 0 || rnd() < 0.3) tone(midi(song.root + 12 + n), spb * 1.8, { type: "triangle", vol: 0.045 * calm, at: Math.max(0, at), bus: musicBus });
        if (beat === 4) tone(midi(song.root + 24 + ch[1]), spb * 2, { type: "sine", vol: 0.025, at: Math.max(0, at), bus: musicBus });
      }
      nextNote += spb; step++;
    }
    musicTimer = setTimeout(schedule, 60);
  }

  return {
    init,
    play(name, ...args) { if (!ctx || prefs.muted) return; try { SFX[name] && SFX[name](...args); } catch {} },
    setSkin(s) { skin = s; },
    setMood(m) { mood = m; },
    startMusic() { if (!init()) return; if (musicOn) return; musicOn = true; nextNote = ctx.currentTime + 0.1; seed = 7; schedule(); },
    stopMusic() { musicOn = false; clearTimeout(musicTimer); },
    prefs,
    set(k, v) { prefs[k] = v; apply(); save(); },
    duck(on) { duckLevel = on ? 0.35 : 1; apply(); }, // music steps back while the player makes a call
    toggleMute() { prefs.muted = !prefs.muted; apply(); save(); return prefs.muted; },
  };
})();
