/* 音效與配樂全部用 WebAudio 即時合成，不載入任何音檔（零下載、零解碼卡頓） */
(function () {
  var TD = window.TD = window.TD || {};
  var ctx = null, on = true, lastPop = 0, master = null, sfx = null, mus = null, noiseBuf = null;
  var musicWanted = false, musicTimer = null, nextBar = 0, barIdx = 0;
  try { on = localStorage.getItem('td_snd') !== '0'; } catch (e) {}

  function ensure() {
    if (!on) return null;
    if (!ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
      master = ctx.createGain(); master.gain.value = 0.55;
      // 輕微壓縮，避免連爆時爆音
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      master.connect(comp); comp.connect(ctx.destination);
      sfx = ctx.createGain(); sfx.gain.value = 1; sfx.connect(master);
      mus = ctx.createGain(); mus.gain.value = 0.34;
      // 配樂走低通＋短回音，聽起來柔和有空間
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
      var dl = ctx.createDelay(0.5); dl.delayTime.value = 0.28;
      var fb = ctx.createGain(); fb.gain.value = 0.28;
      var wet = ctx.createGain(); wet.gain.value = 0.35;
      mus.connect(lp); lp.connect(master);
      lp.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(master);
      var n = ctx.sampleRate * 0.5;
      noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // bus：sfx 或 mus；at 是絕對時間
  function note(bus, f0, at, dur, type, vol, f1, attack) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, at);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, at + (attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(bus);
    o.start(at); o.stop(at + dur + 0.02);
  }
  function tone(f0, t0, dur, type, vol, f1) {
    var c = ensure();
    if (!c) return;
    note(sfx, f0, c.currentTime + t0, dur, type, vol, f1);
  }
  function noise(t0, dur, vol, freq, q, type) {
    var c = ensure();
    if (!c) return;
    var t = c.currentTime + t0;
    var s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf; f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(sfx);
    s.start(t); s.stop(t + dur + 0.02);
  }
  function semi(f, n) { return f * Math.pow(2, n / 12); }

  // ---------- 配樂：C 大調 4 和弦循環（C Am F G），每小節 4 拍，約 96 BPM ----------
  var BEAT = 60 / 96;
  var CHORDS = [
    { bass: 65.41, notes: [261.63, 329.63, 392.0, 523.25] },    // C
    { bass: 55.0,  notes: [220.0, 261.63, 329.63, 440.0] },     // Am
    { bass: 87.31, notes: [174.61, 261.63, 349.23, 440.0] },    // F
    { bass: 98.0,  notes: [196.0, 246.94, 293.66, 392.0] }      // G
  ];
  // 旋律（五聲音階，每小節 8 個八分音符；0 代表休止）
  var MEL = [
    [784, 0, 659, 784, 1047, 0, 784, 659],
    [880, 0, 784, 659, 880, 0, 659, 523],
    [698, 0, 880, 698, 1047, 0, 880, 698],
    [784, 0, 987, 784, 1175, 0, 987, 784]
  ];
  function scheduleBar(t) {
    var ch = CHORDS[barIdx % 4], mel = MEL[barIdx % 4];
    var alt = (barIdx >> 2) % 2;            // 每 4 小節換一次，旋律八度與音色變化
    var i;
    // 柔和和弦墊底
    ch.notes.forEach(function (f) { note(mus, f, t, BEAT * 4, 'triangle', 0.05, 0, 0.25); });
    // 低音：第 1、3 拍
    note(mus, ch.bass, t, BEAT * 1.6, 'sine', 0.24, 0, 0.02);
    note(mus, ch.bass, t + BEAT * 2, BEAT * 1.6, 'sine', 0.2, 0, 0.02);
    // 琶音（八分音符）
    for (i = 0; i < 8; i++) {
      var f = ch.notes[[0, 1, 2, 3, 2, 1, 2, 3][i]] * 2;
      note(mus, f, t + i * BEAT / 2, BEAT * 0.5, 'sine', 0.06, 0, 0.01);
    }
    // 旋律
    for (i = 0; i < 8; i++) {
      if (!mel[i]) continue;
      var m = mel[i];
      note(mus, m, t + i * BEAT / 2, BEAT * 0.62, alt ? 'triangle' : 'square', alt ? 0.09 : 0.035, 0, 0.012);
    }
    // 輕鼓點：每拍一下小踢鼓，反拍 shaker
    for (i = 0; i < 4; i++) {
      var tt = t + i * BEAT;
      if (i % 2 === 0) note(mus, 130, tt, 0.14, 'sine', 0.22, 45, 0.004);
      var s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; fl.type = 'highpass'; fl.frequency.value = 6500;
      g.gain.setValueAtTime(0.0001, tt + BEAT / 2);
      g.gain.exponentialRampToValueAtTime(0.05, tt + BEAT / 2 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + BEAT / 2 + 0.06);
      s.connect(fl); fl.connect(g); g.connect(mus);
      s.start(tt + BEAT / 2); s.stop(tt + BEAT / 2 + 0.08);
    }
    barIdx++;
  }
  function pump() {
    if (!musicWanted || !on || !ctx) { musicTimer = null; return; }
    while (nextBar < ctx.currentTime + 0.9) { scheduleBar(Math.max(nextBar, ctx.currentTime + 0.05)); nextBar = Math.max(nextBar, ctx.currentTime + 0.05) + BEAT * 4; }
    musicTimer = setTimeout(pump, 300);
  }
  function startMusic() {
    musicWanted = true;
    if (!ensure() || musicTimer) return;
    nextBar = ctx.currentTime + 0.1;
    pump();
  }

  TD.audio = {
    unlock: function () { if (ensure() && musicWanted) startMusic(); },
    music: function (v) {
      if (v) startMusic();
      else { musicWanted = false; if (musicTimer) { clearTimeout(musicTimer); musicTimer = null; } }
    },
    duck: function (v) { if (mus) mus.gain.setTargetAtTime(v ? 0.12 : 0.34, ctx.currentTime, 0.15); },
    isOn: function () { return on; },
    toggle: function () {
      on = !on;
      try { localStorage.setItem('td_snd', on ? '1' : '0'); } catch (e) {}
      if (on) { ensure(); if (musicWanted) { if (musicTimer) { clearTimeout(musicTimer); musicTimer = null; } startMusic(); } }
      else if (ctx) ctx.suspend();
      return on;
    },
    ding: function (combo) {              // 答對：清脆鐘聲＋金幣閃光，連擊越高音越高
      var k = Math.min(combo || 0, 9);
      tone(semi(784, k), 0, 0.3, 'sine', 0.2);
      tone(semi(1568, k), 0, 0.25, 'sine', 0.07);
      tone(semi(1047, k), 0.08, 0.34, 'sine', 0.2);
      tone(semi(2093, k), 0.08, 0.2, 'sine', 0.06);
      noise(0.1, 0.12, 0.05, 9000, 2, 'highpass');
    },
    wrong: function () { tone(262, 0, 0.18, 'triangle', 0.16, 196); tone(196, 0.12, 0.26, 'triangle', 0.14, 150); },
    pop: function () {                    // 破氣球：噗一聲，音高隨機，連爆不會膩
      var now = performance.now();
      if (now - lastPop < 45) return;
      lastPop = now;
      var f = 420 + Math.random() * 380;
      tone(f, 0, 0.1, 'sine', 0.2, f * 0.4);
      noise(0, 0.07, 0.12, 1800 + Math.random() * 1500, 0.8);
    },
    build: function () {
      noise(0, 0.06, 0.1, 700, 1.2);
      tone(330, 0.02, 0.1, 'triangle', 0.2); tone(494, 0.09, 0.1, 'triangle', 0.2); tone(659, 0.16, 0.12, 'triangle', 0.2);
      tone(988, 0.24, 0.3, 'sine', 0.2); tone(1319, 0.24, 0.3, 'sine', 0.06);
    },
    upgrade: function () {
      [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, i * 0.06, 0.2, 'triangle', 0.18); tone(f * 2, i * 0.06, 0.14, 'sine', 0.05); });
    },
    deny: function () { tone(180, 0, 0.12, 'square', 0.07, 130); },
    alert: function () { tone(200, 0, 0.2, 'sawtooth', 0.12, 110); tone(200, 0.25, 0.2, 'sawtooth', 0.12, 110); },
    shield: function () { tone(900, 0, 0.3, 'sawtooth', 0.1, 120); tone(1400, 0.02, 0.2, 'triangle', 0.1, 300); noise(0, 0.2, 0.08, 3000, 1); },
    boom: function () { tone(120, 0, 0.55, 'sawtooth', 0.2, 35); tone(500, 0, 0.25, 'triangle', 0.12, 100); noise(0, 0.35, 0.2, 500, 0.6, 'lowpass'); },
    win: function () { [523, 659, 784, 1047, 1319, 1568].forEach(function (f, i) { tone(f, i * 0.11, 0.4, 'triangle', 0.2); tone(f * 2, i * 0.11, 0.3, 'sine', 0.05); }); },
    fire: function () { tone(1500, 0, 0.06, 'sine', 0.035, 700); }
  };
})();
