/* 音效全部用 WebAudio 即時合成，不載入任何音檔（零下載、零解碼卡頓） */
(function () {
  var TD = window.TD = window.TD || {};
  var ctx = null, on = true, lastPop = 0, master = null;
  try { on = localStorage.getItem('td_snd') !== '0'; } catch (e) {}

  function ensure() {
    if (!on) return null;
    if (!ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(f0, t0, dur, type, vol, f1) {
    var c = ensure();
    if (!c) return;
    var t = c.currentTime + t0;
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function semi(f, n) { return f * Math.pow(2, n / 12); }

  TD.audio = {
    unlock: function () { ensure(); },
    isOn: function () { return on; },
    toggle: function () {
      on = !on;
      try { localStorage.setItem('td_snd', on ? '1' : '0'); } catch (e) {}
      if (on) ensure();
      return on;
    },
    ding: function (combo) {              // 答對：雙音階，連擊越高音越高
      var k = Math.min(combo || 0, 9);
      tone(semi(523, k), 0, 0.14, 'triangle', 0.22);
      tone(semi(784, k), 0.07, 0.22, 'triangle', 0.2);
    },
    wrong: function () { tone(220, 0, 0.22, 'sine', 0.2, 150); },
    pop: function () {                    // 破氣球：音高隨機，連爆不會膩
      var now = performance.now();
      if (now - lastPop < 40) return;
      lastPop = now;
      var f = 520 + Math.random() * 520;
      tone(f, 0, 0.09, 'triangle', 0.16, f * 0.45);
    },
    build: function () { tone(392, 0, 0.1, 'triangle', 0.2); tone(523, 0.08, 0.1, 'triangle', 0.2); tone(784, 0.16, 0.22, 'triangle', 0.22); },
    upgrade: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.07, 0.18, 'triangle', 0.2); }); },
    deny: function () { tone(180, 0, 0.12, 'square', 0.08, 130); },
    alert: function () { tone(150, 0, 0.18, 'sawtooth', 0.14, 90); },
    shield: function () { tone(900, 0, 0.3, 'sawtooth', 0.12, 120); tone(1400, 0.02, 0.2, 'triangle', 0.12, 300); },
    boom: function () { tone(140, 0, 0.5, 'sawtooth', 0.22, 40); tone(600, 0, 0.25, 'triangle', 0.14, 120); },
    win: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, i * 0.1, 0.3, 'triangle', 0.22); }); },
    fire: function () { tone(1700, 0, 0.05, 'sine', 0.03, 900); }
  };
})();
