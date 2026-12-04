/* 音效與配樂：優先播 assets/aud2/ 的真實音檔（Lyria 配樂、加工音效、TTS 語音），
 * 檔案缺失、載入失敗、解碼失敗時自動退回原本的 WebAudio 合成（不丟錯、不卡）。
 * 配樂依關卡延遲載入（只載當前關，Boss 曲第一次用到才載）；音效與語音在第一次互動後依序預載。
 * 合成部分依 筆記/geminiB-第5輪音效.md 設計。入口是 TD.audio（小寫）。
 *
 * 護耳主線：各匯流排 -> master(0.7) -> highpass 60Hz -> lowpass 3800Hz -> 壓縮器(-14/18/8/0.003/0.15) -> 輸出
 * 節流：同類音效有冷卻（塔發射、命中 65ms；氣球破、爆炸、金幣 45ms；答題、大招、UI 無冷卻）
 * 發聲上限 12（塔發射、命中這類低優先在 10 以上就略過，保留 2 個給答題、連擊、Boss、大招）
 * 音量分層：答題、大招、Boss 約 0.26~0.32；建塔、金幣、破裂約 0.15~0.20；發射 0.07~0.09；配樂另走 mus 匯流排
 *
 * 既有（簽名不變）：
 *   unlock()                    解鎖 AudioContext（使用者點擊後呼叫），有想放的配樂就開始
 *   music(v[, level])           v 為 true 或數字 n 就開配樂（true 等於第 1 關；數字 n 等於第 n+1 關，0 到 9）；false 停止
 *   duck(v)                     v 真值時配樂壓低
 *   isOn() / toggle()           音效開關
 *   ding(combo)                 答對，combo 越高音階越往上（五聲音階，8 階封頂）
 *   wrong()  pop([layer])  build()  upgrade([lv])  deny()  alert()  shield()  boom()  win()  fire([type[, lv]])
 *
 * 新增（一行一個）：
 *   TD.audio.musicLevel(levelIndex)       配樂切到第 levelIndex 關（0 到 9；曲目 0 4 森林、1 5 沙漠、2 6 8 冰原、3 7 9 熔岩），音樂開著才有聲；沒開就只記住
 *   TD.audio.bossMusic(on)                Boss 波次加強：速度 x1.12、低音加密，下一小節起生效；on=false 恢復
 *   TD.audio.fire(type, lv)               塔發射聲；type 為 'crystal'|'frost'|'fire'|'bolt' 或索引 0 到 3；lv 1 到 5；沒傳就是水晶塔 1 階
 *   TD.audio.pop(layer)                   氣球破裂，layer 1 到 4 為剩餘層數（越少越高音）；沒傳就隨機
 *   TD.audio.hit()                        普通命中（軟木篤聲）
 *   TD.audio.explode()                    範圍爆炸（悶爆）
 *   TD.audio.coin()                       金幣叮噹
 *   TD.audio.coinRain()                   金幣雨（七顆下行）
 *   TD.audio.sell()                       賣塔退錢
 *   TD.audio.skillReady()                 大招集滿
 *   TD.audio.skillCast(kind)              施放大招；kind 'thunder'（預設，落雷冰凍）或 'coin'（等於 coinRain）
 *   TD.audio.warn()                       波次預告
 *   TD.audio.bossIn()                     Boss 登場低音號角
 *   TD.audio.bossDown()                   Boss 倒下
 *   TD.audio.lose()                       水晶破碎失敗（win() 是過關，原本就有）
 *   TD.audio.upgrade(lv)                  可選 lv，5 以上最後一音拉長
 *   TD.audio.comboUp()                    連擊升階提示音（沒有檔案就用合成）
 *   TD.audio.voice(name)                  語音播報，name 為 waveStart|boss|shieldBreak|combo|skillReady|win|lose；沒有檔案就靜默
 * 音量分層：配樂檔 0.14（合成配樂 0.3）；音效檔 0.2 到 0.3；語音 0.5；過關與失敗短曲 0.3
 */
(function () {
  var TD = window.TD = window.TD || {};
  var ctx = null, on = true, master = null, sfx = null, mus = null, noiseBuf = null;
  var mlp = null, mdl = null, mfb = null, mwet = null, mbus = null;
  var musicWanted = false, musicTimer = null, nextBar = 0, barIdx = 0, curLevel = 0, bossMode = false;
  var CAP = 12, LOW_CAP = 10;
  var fmus = null, fm = null, mtok = 0, fileTrack = '', synthLv = -1;   // 音檔配樂：匯流排、目前播放的 {src,gain,key}、世代；合成配樂目前的關卡
  var ends = [];            // 每個音效聲部的結束時間，用來算現在有幾個聲部
  var lastAt = {};          // 冷卻表
  try { on = localStorage.getItem('td_snd') !== '0'; } catch (e) {}

  function ensure() {
    if (!on) return null;
    if (!ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
      // 護耳主線
      master = ctx.createGain(); master.gain.value = 0.7;
      var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 60; hp.Q.value = 0.7;
      var lp0 = ctx.createBiquadFilter(); lp0.type = 'lowpass'; lp0.frequency.value = 3800; lp0.Q.value = 0.7;
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 8;
      comp.attack.value = 0.003; comp.release.value = 0.15;
      master.connect(hp); hp.connect(lp0); lp0.connect(comp); comp.connect(ctx.destination);
      sfx = ctx.createGain(); sfx.gain.value = 1; sfx.connect(master);
      mus = ctx.createGain(); mus.gain.value = 0.3;
      // 配樂走低通＋短回音，聽起來柔和有空間
      mlp = ctx.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 2600;
      mdl = ctx.createDelay(0.5); mdl.delayTime.value = 0.28;
      mfb = ctx.createGain(); mfb.gain.value = 0.28;
      mwet = ctx.createGain(); mwet.gain.value = 0.35;
      fmus = ctx.createGain(); fmus.gain.value = 0.14; fmus.connect(master);   // 音檔配樂直接進護耳主線，不走合成配樂的低通與回音
      mus.connect(mlp); mlp.connect(master);
      mlp.connect(mdl); mdl.connect(mfb); mfb.connect(mdl); mdl.connect(mwet); mwet.connect(master);
      var n = Math.floor(ctx.sampleRate * 0.5);
      noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      var b0 = 0;
      for (var i = 0; i < n; i++) {             // 帶一點低通的粉紅感噪音，比白噪音柔和
        var w = Math.random() * 2 - 1;
        b0 = b0 * 0.6 + w * 0.4;
        d[i] = b0 * 1.6;
      }
      setTimeout(preload, 500);                 // 第一次互動後才預載音效與語音
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // ---------- 聲部數與冷卻 ----------
  function voices() {
    var t = ctx ? ctx.currentTime : 0, i;
    for (i = ends.length - 1; i >= 0; i--) { if (ends[i] <= t) ends.splice(i, 1); }
    return ends.length;
  }
  // 每個音效入口先過這關：冷卻、聲部上限；過了回傳 ctx，沒過回傳 null
  function gate(key, prio, cool) {
    var c = ensure();
    if (!c) return null;
    if (cool) {
      var n = performance.now();
      if (n - (lastAt[key] || 0) < cool) return null;
      lastAt[key] = n;
    }
    if (voices() >= (prio === 0 ? LOW_CAP : CAP)) return null;
    return c;
  }

  // bus：sfx、自訂音效匯流排或配樂閘門（_m 為真，不算音效聲部）
  // flt：{t:型別, f:頻率, q:Q, f1:掃頻終點}；det：detune 音分
  function note(bus, f0, at, dur, type, vol, f1, attack, flt, det) {
    if (!bus._m) {
      if (voices() >= CAP) return;
      ends.push(at + dur + 0.02);
    }
    var o = ctx.createOscillator(), g = ctx.createGain(), out = g;
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, at);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    if (det) o.detune.value = det;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, at + Math.min(attack || 0.008, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    if (flt) {
      var f = ctx.createBiquadFilter();
      f.type = flt.t || 'lowpass'; f.frequency.setValueAtTime(flt.f, at); f.Q.value = flt.q || 0.7;
      if (flt.f1) f.frequency.exponentialRampToValueAtTime(flt.f1, at + dur);
      o.connect(f); f.connect(g);
    } else o.connect(g);
    out.connect(bus);
    o.start(at); o.stop(at + dur + 0.02);
  }
  function nz(bus, at, dur, vol, freq, q, type, f1) {
    if (!bus._m) {
      if (voices() >= CAP) return;
      ends.push(at + dur + 0.02);
    }
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = dur > 0.45;
    f.type = type || 'bandpass'; f.frequency.setValueAtTime(freq, at); f.Q.value = q || 1;
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(at); s.stop(at + dur + 0.02);
  }
  // 音效用：t0 是相對現在的秒數（呼叫前一定先過 gate，所以 ctx 存在）
  function tone(f0, t0, dur, type, vol, f1, flt, det) { note(sfx, f0, ctx.currentTime + t0, dur, type, vol, f1, 0.008, flt, det); }
  function noise(t0, dur, vol, freq, q, type, f1) { nz(sfx, ctx.currentTime + t0, dur, vol, freq, q, type, f1); }
  function semi(f, n) { return f * Math.pow(2, n / 12); }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function LP(f, q) { return { t: 'lowpass', f: f, q: q || 0.7 }; }

  // ---------- 音檔層：載入、播放；失敗一律回報 false 讓呼叫端退回合成 ----------
  var BASE = 'assets/aud2/', AV = '?v=1';   // 音檔資料夾名稱就是版本：換了音檔內容就改資料夾名（assets 設了一年快取，邊緣節點會留著舊檔，光改 ?v= 不保證拿到新檔）
  // 實際存在的檔案清單（build 完對照 assets/aud2/，selftest 會核對檔案真的在磁碟上）
  var AVAIL = {};
  // 2026-12-04：短音效與過關失敗短曲由 Lyria（帳號 A）生成，tools/gen_sfx.sh 生成、tools/pack_audio.py 裁切；新增檔案後把檔名補進下面清單
  ['bgm_forest', 'bgm_desert', 'bgm_ice', 'bgm_lava', 'bgm_boss', 'jingle_win', 'jingle_lose',
    'sfx_fire_crystal', 'sfx_fire_frost', 'sfx_fire_fire', 'sfx_fire_bolt', 'sfx_explode', 'sfx_pop', 'sfx_coin', 'sfx_coinRain',
    'sfx_ding', 'sfx_wrong', 'sfx_upgrade', 'sfx_build', 'sfx_sell', 'sfx_skill', 'sfx_bossIn', 'sfx_bossDown', 'sfx_combo',
    'voice_waveStart', 'voice_boss', 'voice_shieldBreak', 'voice_combo', 'voice_skillReady', 'voice_win', 'voice_lose'
  ].forEach(function (k) { AVAIL[k] = 1; });
  var BUF = {}, BAD = {}, WAIT = {};      // 已解碼、失敗、載入中的回呼

  function load(key, cb) {
    if (BUF[key]) { if (cb) cb(true); return; }
    if (typeof fetch !== 'function') BAD[key] = 1;       // 這個環境不能載檔，一律走合成
    if (BAD[key] || !AVAIL[key] || !ctx || typeof fetch !== 'function') { if (cb) cb(false); return; }
    if (WAIT[key]) { if (cb) WAIT[key].push(cb); return; }
    WAIT[key] = cb ? [cb] : [];
    function done(b) {
      var q = WAIT[key];
      if (!q) return;
      delete WAIT[key];
      if (b) BUF[key] = b; else BAD[key] = 1;
      q.forEach(function (f) { try { f(!!b); } catch (e) {} });
    }
    try {
      fetch(BASE + key + '.mp3' + AV).then(function (r) { if (!r.ok) throw new Error('http'); return r.arrayBuffer(); })
        .then(function (ab) {
          var p = ctx.decodeAudioData(ab, function (b) { done(b); }, function () { done(null); });
          if (p && p.catch) p.catch(function () {});
        })
        .catch(function () { done(null); });
    } catch (e) { done(null); }
  }
  // 預載短音檔（不含配樂），一個接一個，避免一次搶頻寬
  function preload() {
    var keys = Object.keys(AVAIL).filter(function (k) { return k.indexOf('bgm_') !== 0; }), i = 0;
    (function next() { if (i < keys.length) load(keys[i++], function () { setTimeout(next, 30); }); })();
  }
  // 播一個音效檔：呼叫前一定先過 gate。沒有緩衝就回 false（呼叫端退回合成）
  function playFile(key, vol, rate) {
    var b = BUF[key];
    if (!b || !ctx) return false;
    try {
      var s = ctx.createBufferSource(), g = ctx.createGain(), r = rate || 1;
      s.buffer = b;
      if (s.playbackRate) s.playbackRate.value = r;
      g.gain.value = vol;
      s.connect(g); g.connect(sfx);
      ends.push(ctx.currentTime + (b.duration || 1) / r + 0.02);
      s.start(ctx.currentTime);
      return true;
    } catch (e) { return false; }
  }

  // ---------- 配樂：4 關，資料驅動 ----------
  // 每關：bpm、配樂低通、回音（時間、回授、濕度）、和弦、旋律（每小節 8 個八分音符，0 為休止）、bar 函式負責排一小節
  function shaker(t, B, vol, freq) { for (var i = 0; i < 4; i++) nz(mbus, t + i * B + B / 2, 0.05, vol, freq || 1200, 1.2, 'bandpass'); }
  function kick(at, vol) { note(mbus, 130, at, 0.14, 'sine', vol, 38, 0.004); }
  function pad(ch, t, B, vol, attack, flt) { ch.n.forEach(function (m) { note(mbus, hz(m), t, B * 4, 'triangle', vol, 0, attack, flt); }); }

  var LV = [
    { // 0 晨曦森林：G 大調五聲音階，108 BPM，G Em C D
      bpm: 108, lp: 2600, dl: 0.28, fb: 0.28, wet: 0.35,
      chords: [{ b: 43, n: [55, 59, 62, 67] }, { b: 40, n: [52, 55, 59, 64] }, { b: 48, n: [52, 55, 60, 64] }, { b: 50, n: [50, 54, 57, 62] }],
      mel: [[79, 0, 76, 79, 83, 0, 79, 76], [76, 0, 79, 83, 81, 0, 79, 76], [79, 0, 81, 79, 76, 0, 74, 76], [74, 0, 79, 81, 86, 0, 83, 81]],
      bar: function (t, ch, mel, B, boss) {
        var i;
        pad(ch, t, B, 0.035, 0.25);
        for (i = 0; i < 4; i++) note(mbus, hz(ch.b + (i % 2 ? 7 : 0)), t + i * B, B * 0.8, 'triangle', 0.2, 0, 0.02, LP(400));
        if (boss) for (i = 0; i < 4; i++) note(mbus, hz(ch.b), t + i * B + B / 2, B * 0.4, 'triangle', 0.12, 0, 0.01, LP(400));
        for (i = 0; i < 8; i++) {
          if (!mel[i]) continue;
          var at = t + i * B / 2;
          note(mbus, hz(mel[i]), at, B * 0.45, 'triangle', 0.12, 0, 0.01, LP(2200));
          note(mbus, hz(mel[i] + 12), at, B * 0.3, 'sine', 0.025, 0, 0.01);
        }
        shaker(t, B, 0.045, 1200);
        kick(t, 0.16); kick(t + B * 2, 0.14);
      }
    },
    { // 1 黃金沙丘：D 弗里吉亞支配，118 BPM，D Eb Cm D
      bpm: 118, lp: 2400, dl: 0.3, fb: 0.25, wet: 0.3,
      chords: [{ b: 50, n: [62, 66, 69, 74] }, { b: 51, n: [63, 67, 70, 75] }, { b: 48, n: [60, 63, 67, 72] }, { b: 50, n: [62, 66, 69, 74] }],
      mel: [[74, 0, 75, 78, 0, 81, 78, 75], [75, 0, 78, 82, 0, 81, 78, 75], [72, 0, 75, 79, 0, 75, 72, 74], [78, 0, 75, 74, 0, 75, 78, 81]],
      bar: function (t, ch, mel, B, boss) {
        var i, fl = { t: 'bandpass', f: 950, q: 2.5 };
        pad(ch, t, B, 0.03, 0.2);
        note(mbus, hz(ch.b), t, B * 1.6, 'sine', 0.22, 0, 0.02);
        note(mbus, hz(ch.b), t + B * 2, B * 1.6, 'sine', 0.2, 0, 0.02);
        if (boss) { note(mbus, hz(ch.b + 7), t + B, B * 0.8, 'sine', 0.14, 0, 0.02); note(mbus, hz(ch.b + 7), t + B * 3, B * 0.8, 'sine', 0.14, 0, 0.02); }
        for (i = 0; i < 8; i++) {
          if (!mel[i]) continue;
          var at = t + i * B / 2, f = hz(mel[i]);
          // 鄰音滑音：從低半音 20ms 滑上來，模擬中東木管
          note(mbus, f * 0.944, at, 0.03, 'sawtooth', 0.025, f, 0.005, fl, -6);
          note(mbus, f, at + 0.02, B * 0.5, 'sawtooth', 0.07, 0, 0.03, fl, 6);
          note(mbus, f, at + 0.02, B * 0.5, 'sawtooth', 0.07, 0, 0.03, fl, -6);
        }
        // 手鼓：Dum 第 1、3 拍；Tek 在 2+ 與 4+
        note(mbus, 150, t, 0.16, 'sine', 0.22, 55, 0.004);
        note(mbus, 150, t + B * 2, 0.16, 'sine', 0.2, 55, 0.004);
        note(mbus, 260, t + B * 1.5, 0.08, 'sine', 0.13, 110, 0.003);
        note(mbus, 260, t + B * 3.5, 0.08, 'sine', 0.13, 110, 0.003);
      }
    },
    { // 2 迷霧冰原：E 多利亞，96 BPM，Em9 A/E Cmaj7 Bm7
      bpm: 96, lp: 3000, dl: 0.22, fb: 0.3, wet: 0.5,
      chords: [{ b: 40, n: [64, 67, 71, 74] }, { b: 40, n: [57, 64, 69, 73] }, { b: 40, n: [60, 64, 67, 71] }, { b: 40, n: [59, 62, 66, 69] }],
      mel: [[88, 0, 0, 0, 86, 0, 0, 0], [85, 0, 0, 0, 88, 0, 0, 0], [83, 0, 0, 0, 84, 0, 0, 0], [81, 0, 0, 0, 83, 0, 86, 0]],
      bar: function (t, ch, mel, B, boss) {
        var i, order = [0, 2, 1, 3, 2, 3, 1, 2, 0, 3, 2, 1, 3, 2, 1, 3];
        ch.n.forEach(function (m) { note(mbus, hz(m - 12), t, B * 4, 'triangle', 0.03, 0, 0.4, LP(800)); });
        note(mbus, hz(ch.b), t, B * 3.6, 'sine', 0.24, 0, 0.05);
        for (i = 0; i < 16; i++) {
          if (!boss && i % 4 === 3) continue;            // 平時稀疏一點，Boss 時填滿
          var f = hz(ch.n[order[i]] + 12);
          note(mbus, f, t + i * B / 4, 0.45, 'sine', 0.045, 0, 0.005);
          note(mbus, f * 2, t + i * B / 4, 0.2, 'sine', 0.012, 0, 0.005);
        }
        for (i = 0; i < 8; i++) {
          if (!mel[i]) continue;
          note(mbus, hz(mel[i]), t + i * B / 2, B * 1.6, 'triangle', 0.09, 0, 0.03);
        }
        if (boss) { kick(t, 0.14); kick(t + B * 2, 0.12); }
      }
    },
    { // 3 熔岩魔城：A 和聲小調，134 BPM，Am F Dm E7
      bpm: 134, lp: 2800, dl: 0.2, fb: 0.2, wet: 0.2,
      chords: [{ b: 45, n: [57, 60, 64, 69] }, { b: 41, n: [53, 57, 60, 65] }, { b: 38, n: [50, 53, 57, 62] }, { b: 40, n: [52, 56, 59, 62] }],
      mel: [[81, 0, 84, 0, 88, 0, 84, 81], [89, 0, 0, 88, 84, 0, 81, 77], [86, 0, 81, 86, 84, 0, 83, 81], [83, 0, 80, 83, 86, 0, 83, 80]],
      bar: function (t, ch, mel, B, boss) {
        var i, n = boss ? 16 : 8, step = B * 4 / n;
        for (i = 0; i < n; i++) note(mbus, hz(ch.b + (i === n - 1 ? 12 : 0)), t + i * step, step * 0.8, 'sawtooth', 0.15, 0, 0.005, LP(320, 4));
        for (i = 0; i < 8; i++) {
          if (!mel[i]) continue;
          note(mbus, hz(mel[i]), t + i * B / 2, B * 0.42, 'sawtooth', 0.045, 0, 0.01, LP(1600, 3));
        }
        for (i = 0; i < 4; i++) kick(t + i * B, 0.2);
        for (i = 0; i < 4; i++) nz(mbus, t + i * B + B / 2, 0.04, 0.04, 6500, 1, 'highpass');
        ch.n.forEach(function (m) { note(mbus, hz(m), t, B * 4, 'triangle', 0.02, 0, 0.3, LP(900)); });
      }
    }
  ];

  // 關卡 0 到 9 對應的主題：合成配樂的 4 種編曲與音檔曲目都用它
  var THEME = [0, 1, 2, 3, 0, 1, 2, 3, 2, 3];
  var TRACK = ['bgm_forest', 'bgm_desert', 'bgm_ice', 'bgm_lava'];
  function clampLv(lv) { return Math.max(0, Math.min(THEME.length - 1, Math.floor(lv) || 0)); }
  function scheduleBar(t) {
    var L = LV[THEME[curLevel]], B = 60 / (L.bpm * (bossMode ? 1.12 : 1));
    var k = barIdx % 4;
    L.bar(t, L.chords[k], L.mel[k], B, bossMode);
    barIdx++;
    return B * 4;
  }
  function pump() {
    if (!musicWanted || !on || !ctx || !mbus) { musicTimer = null; return; }
    while (nextBar < ctx.currentTime + 0.9) {
      var t = Math.max(nextBar, ctx.currentTime + 0.05);
      nextBar = t + scheduleBar(t);
    }
    musicTimer = setTimeout(pump, 300);
  }
  // 切到某一關：舊的閘門快速淡出，新的閘門從頭排
  function applyLevel(lv) {
    var now = ctx.currentTime, L;
    if (mbus) { mbus.gain.cancelScheduledValues(now); mbus.gain.setTargetAtTime(0, now, 0.08); }
    curLevel = lv; synthLv = lv; L = LV[THEME[lv]];
    mbus = ctx.createGain(); mbus._m = true; mbus.gain.value = 1; mbus.connect(mus);
    mlp.frequency.setValueAtTime(L.lp, now);
    mdl.delayTime.setValueAtTime(L.dl, now); mfb.gain.setValueAtTime(L.fb, now); mwet.gain.setValueAtTime(L.wet, now);
    barIdx = 0; nextBar = now + 0.1;
  }
  // ---- 音檔配樂：每次只播一首，換曲時舊的淡出、新的淡入 ----
  function wantTrack() { return (bossMode && AVAIL.bgm_boss && !BAD.bgm_boss) ? 'bgm_boss' : TRACK[THEME[curLevel]]; }
  function fadeOutFile(sec) {
    var o = fm; fm = null; fileTrack = '';
    if (!o || !ctx) return;
    try {
      o.gain.gain.cancelScheduledValues(ctx.currentTime);
      o.gain.gain.setTargetAtTime(0, ctx.currentTime, sec / 3);
      o.src.stop(ctx.currentTime + sec + 0.3);
    } catch (e) {}
  }
  function stopSynth() {
    if (musicTimer) { clearTimeout(musicTimer); musicTimer = null; }
    if (ctx && mbus) { mbus.gain.cancelScheduledValues(ctx.currentTime); mbus.gain.setTargetAtTime(0, ctx.currentTime, 0.1); mbus = null; }
  }
  function playTrack(key) {
    if (fm && fm.key === key) return;
    var s = ctx.createBufferSource(), g = ctx.createGain(), now = ctx.currentTime;
    s.buffer = BUF[key]; s.loop = true;
    g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(1, now + 0.8);
    s.connect(g); g.connect(fmus);
    stopSynth(); fadeOutFile(0.8);
    s.start(now);
    fm = { src: s, gain: g, key: key }; fileTrack = key;
    fmus.gain.setTargetAtTime(0.14 * (duckOn ? 0.33 : 1), now, 0.1);
  }
  var duckOn = false;
  function startSynth(want) {
    if (!(musicTimer && mbus && synthLv === want)) applyLevel(want);
    if (!musicTimer) pump();
  }
  function startMusic(lv) {
    var want = (lv == null || isNaN(lv)) ? curLevel : clampLv(lv);
    musicWanted = true;
    if (!ensure()) return;
    var changed = want !== curLevel;
    var tok = ++mtok, key;
    if (changed) curLevel = want;
    key = wantTrack();
    if (BUF[key]) { playTrack(key); return; }
    if (BAD[key] || !AVAIL[key]) {                 // 沒有這首：退回合成配樂（Boss 曲缺檔就維持原曲，Boss 加強由合成端處理）
      if (key === 'bgm_boss') { key = TRACK[THEME[curLevel]]; if (BUF[key]) { playTrack(key); return; } }
      if (!(fm && fm.key === key)) { fadeOutFile(0.3); startSynth(want); }
      return;
    }
    // 還在載入：先不動現有的聲音，載好再接手
    load(key, function (ok) {
      if (tok !== mtok || !musicWanted || !on) return;
      if (ok) playTrack(key); else startMusic();
    });
  }
  function stopMusic() {
    musicWanted = false; mtok++;
    stopSynth(); fadeOutFile(0.4);
  }

  // ---------- 塔發射聲：依塔種與階級 ----------
  var TOWER_IDX = ['crystal', 'frost', 'fire', 'bolt'];
  function fireSnd(type, lv) {
    var c = gate('fire', 0, 65);
    if (!c) return;
    if (typeof type === 'number') type = TOWER_IDX[type];
    lv = Math.max(1, Math.min(5, Math.floor(lv) || 1));
    var fm = (1 - (lv - 1) * 0.06) * Math.pow(2, (Math.random() * 80 - 40) / 1200);   // 階高聲音變厚，另加隨機微調
    var cm = Math.min(2800, 1 + (lv - 1) * 0.12), v = 0.08;
    if (playFile('sfx_fire_' + (TOWER_IDX.indexOf(type) >= 0 ? type : 'crystal'), 0.2, fm)) return;
    switch (type) {
      case 'fire':     // 重砲
        tone(190 * fm, 0, 0.16, 'sine', v * 1.1, 48 * fm);
        noise(0, 0.1, v * 0.8, 450 * cm, 0.7, 'lowpass');
        break;
      case 'frost':    // 冰霜
        tone(880 * fm, 0, 0.11, 'sine', v, 1180 * fm, LP(Math.min(2400 * cm, 2800)));
        tone(1320 * fm, 0, 0.1, 'sine', v * 0.5, 1770 * fm);
        break;
      case 'bolt':     // 閃電
        tone(920 * fm, 0, 0.09, 'sawtooth', v * 0.8, 310 * fm, LP(Math.min(1850 * cm, 2800), 3.5));
        break;
      default:         // 水晶，清脆木弦咻聲
        tone(680 * fm, 0, 0.055, 'triangle', v, 240 * fm);
        noise(0, 0.03, v * 0.6, 1400 * cm, 1.8, 'bandpass');
    }
    if (lv >= 4) {     // 4 到 5 階疊一顆微弱高五度泛音
      var base = type === 'fire' ? 190 : type === 'frost' ? 880 : type === 'bolt' ? 920 : 680;
      note(sfx, base * fm * 1.5, c.currentTime + 0.018, 0.08, 'triangle', v * 0.3, 0, 0.005);
    }
  }
  function coinAt(t0, vol, rnd) {
    var j = rnd ? 1 + (Math.random() * 0.06 - 0.03) : 1;
    tone(987.77 * j, t0, 0.07, 'sine', vol);
    tone(1318.5 * j, t0 + 0.06, 0.24, 'sine', vol);
  }
  var VOICES = { waveStart: 1, boss: 1, shieldBreak: 1, combo: 1, skillReady: 1, win: 1, lose: 1 };
  var SCALE = [72, 74, 76, 79, 81, 84, 86, 88];   // C 大調五聲階，連擊 1 到 8，封頂 E6

  TD.audio = {
    unlock: function () { if (ensure() && musicWanted) startMusic(); },
    music: function (v, lv) {
      if (v === false || v == null || v === '') { stopMusic(); return; }
      startMusic(typeof v === 'number' ? v : lv);
    },
    musicLevel: function (lv) {
      var n = clampLv(lv);
      if (musicWanted && ctx && on) startMusic(n); else curLevel = n;
    },
    bossMusic: function (v) {
      var was = bossMode; bossMode = !!v;
      if (was !== bossMode && musicWanted && ctx && on && AVAIL.bgm_boss) startMusic();   // 有 Boss 曲就換曲；沒有就只影響合成端下一小節
    },
    duck: function (v) {
      duckOn = !!v;
      if (!ctx) return;
      if (mus) mus.gain.setTargetAtTime(v ? 0.1 : 0.3, ctx.currentTime, 0.15);
      if (fmus) fmus.gain.setTargetAtTime(v ? 0.046 : 0.14, ctx.currentTime, 0.15);
    },
    isOn: function () { return on; },
    toggle: function () {
      on = !on;
      try { localStorage.setItem('td_snd', on ? '1' : '0'); } catch (e) {}
      if (on) { ensure(); if (musicWanted) { if (musicTimer) { clearTimeout(musicTimer); musicTimer = null; } startMusic(); } }
      else if (ctx) ctx.suspend();
      return on;
    },
    ding: function (combo) {              // 答對：雙音快琶音，連擊越高音階越往上，8 階封頂
      if (!gate('ding', 2, 0)) return;
      var f = hz(SCALE[Math.max(0, Math.min(7, (combo || 1) - 1))]);
      if (playFile('sfx_ding', 0.28, f / hz(SCALE[0]))) return;
      tone(f, 0, 0.2, 'triangle', 0.26, 0, LP(2600));
      tone(f, 0, 0.18, 'sine', 0.08);
      tone(f * 1.25, 0.055, 0.24, 'triangle', 0.24, 0, LP(2600));
      tone(f * 1.25, 0.055, 0.2, 'sine', 0.07);
    },
    wrong: function () {                  // 答錯：圓潤卡通下行，不嚇人
      if (!gate('wrong', 2, 0)) return;
      if (playFile('sfx_wrong', 0.28)) return;
      tone(220, 0, 0.09, 'triangle', 0.3, 0, LP(550));
      tone(155.56, 0.08, 0.18, 'triangle', 0.3, 140, LP(550));
    },
    pop: function (layer) {               // 破氣球：剩餘層數越少音越高
      if (!gate('pop', 1, 45)) return;
      var l = layer ? Math.max(1, Math.min(4, layer)) : 1 + Math.floor(Math.random() * 4);
      var f = (380 + (4 - l) * 110) * (1 + (Math.random() * 0.04 - 0.02));
      if (playFile('sfx_pop', 0.22, (0.85 + (4 - l) * 0.12) * (f / (380 + (4 - l) * 110)))) return;
      noise(0, 0.025, 0.12, 1600, 3, 'bandpass');
      tone(f, 0, 0.1, 'sine', 0.18, f * 0.55);
    },
    hit: function () {
      if (!gate('hit', 0, 65)) return;
      tone(220, 0, 0.035, 'triangle', 0.12, 90, LP(700));
    },
    explode: function () {
      if (!gate('explode', 1, 45)) return;
      if (playFile('sfx_explode', 0.3)) return;
      noise(0, 0.28, 0.2, 900, 0.7, 'lowpass', 140);
      tone(110, 0, 0.28, 'sine', 0.2, 35);
    },
    coin: function () { if (!gate('coin', 1, 45)) return; if (playFile('sfx_coin', 0.25, 1 + (Math.random() * 0.06 - 0.03))) return; coinAt(0, 0.16, true); },
    coinRain: function () {
      if (!gate('coinRain', 1, 0)) return;
      if (playFile('sfx_coinRain', 0.25)) return;
      var fs = [1318.5, 1174.7, 1046.5, 880, 783.99, 659.25, 659.25];
      for (var i = 0; i < 7; i++) tone(fs[i], i * 0.06, 0.2, 'sine', 0.14);
    },
    build: function () {
      if (!gate('build', 1, 0)) return;
      if (playFile('sfx_build', 0.25)) return;
      tone(140, 0, 0.09, 'sine', 0.22, 65, LP(900));
      tone(330, 0.02, 0.08, 'triangle', 0.16, 440, LP(900));
      noise(0, 0.05, 0.06, 700, 1.2);
    },
    sell: function () {
      if (!gate('sell', 1, 0)) return;
      if (playFile('sfx_sell', 0.25)) return;
      tone(520, 0, 0.09, 'triangle', 0.16, 260);
      coinAt(0.1, 0.15, false);
    },
    upgrade: function (lv) {
      if (!gate('upgrade', 1, 0)) return;
      if (playFile('sfx_upgrade', 0.25, (lv || 0) >= 5 ? 1.12 : 1)) return;
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
        var last = i === 3, full = (lv || 0) >= 5;
        tone(f, i * 0.05, last && full ? 0.35 : 0.18, 'triangle', 0.17, 0, LP(2400));
      });
    },
    deny: function () { if (!gate('deny', 2, 0)) return; tone(180, 0, 0.12, 'triangle', 0.1, 130, LP(700)); },
    skillReady: function () {
      if (!gate('skillReady', 2, 0)) return;
      [72, 76, 79, 83].forEach(function (m) { tone(hz(m), 0, 0.45, 'sine', 0.1, 0, LP(2200)); });
    },
    skillCast: function (kind) {
      if (kind === 'coin') { TD.audio.coinRain(); return; }
      if (!gate('skillCast', 2, 0)) return;
      if (playFile('sfx_skill', 0.3)) return;
      noise(0, 0.45, 0.3, 1800, 1, 'bandpass', 220);
      for (var i = 0; i < 3; i++) tone(1000 + Math.random() * 400, 0.05 + i * 0.07, 0.12, 'sine', 0.12);
    },
    warn: function () { if (!gate('warn', 2, 0)) return; tone(320, 0, 0.09, 'sine', 0.22, 760); },
    alert: function () {
      if (!gate('alert', 2, 0)) return;
      tone(200, 0, 0.2, 'triangle', 0.24, 110, LP(900));
      tone(200, 0.25, 0.2, 'triangle', 0.24, 110, LP(900));
    },
    bossIn: function () {                 // 低音號角，濾波慢慢推開再收回
      if (!gate('bossIn', 2, 0)) return;
      if (playFile('sfx_bossIn', 0.3)) return;
      var t = ctx.currentTime, d = 1.1;
      var bus = ctx.createGain(), f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.Q.value = 1.2;
      f.frequency.setValueAtTime(180, t);
      f.frequency.linearRampToValueAtTime(950, t + 0.55);
      f.frequency.linearRampToValueAtTime(300, t + d);
      bus.connect(f); f.connect(sfx);
      [110, 164.8].forEach(function (fr) {
        note(bus, fr, t, d, 'sawtooth', 0.14, 0, 0.25, null, -4);
        note(bus, fr, t, d, 'sawtooth', 0.14, 0, 0.25, null, 4);
      });
      note(bus, 110, t, d, 'triangle', 0.16, 0, 0.25);
    },
    bossDown: function () {
      if (!gate('bossDown', 2, 0)) return;
      if (playFile('sfx_bossDown', 0.3)) return;
      tone(160, 0, 0.9, 'sine', 0.3, 32);
      noise(0, 0.9, 0.25, 600, 0.7, 'lowpass', 80);
    },
    shield: function () {
      if (!gate('shield', 1, 45)) return;
      tone(900, 0, 0.3, 'triangle', 0.1, 150, LP(1800));
      tone(1400, 0.02, 0.2, 'triangle', 0.08, 300);
      noise(0, 0.2, 0.07, 2500, 1);
    },
    boom: function () {
      if (!gate('boom', 1, 45)) return;
      if (playFile('sfx_explode', 0.3, 0.8)) return;
      tone(120, 0, 0.55, 'sine', 0.26, 35);
      tone(500, 0, 0.25, 'triangle', 0.1, 100);
      noise(0, 0.35, 0.2, 700, 0.6, 'lowpass', 120);
    },
    win: function () {                    // 噠噠噠啦：G4 C5 E5 G5 E5 C6
      if (!gate('win', 2, 0)) return;
      if (playFile('jingle_win', 0.3)) return;
      var ns = [[392, 0, 0.1], [523.25, 0.1, 0.1], [659.25, 0.2, 0.1], [783.99, 0.3, 0.18], [659.25, 0.48, 0.12], [1046.5, 0.6, 0.55]];
      ns.forEach(function (n) { tone(n[0], n[1], n[2], 'triangle', 0.26, 0, LP(2400)); });
      tone(1046.5, 0.6, 0.55, 'sine', 0.08);
    },
    lose: function () {                   // 水晶碎裂，小調緩慢下行
      if (!gate('lose', 2, 0)) return;
      if (playFile('jingle_lose', 0.3)) return;
      noise(0, 0.06, 0.2, 1800, 1.5, 'bandpass');
      [329.63, 311.13, 293.66, 277.18, 261.63].forEach(function (f, i) { tone(f, 0.1 + i * 0.22, i === 4 ? 0.5 : 0.28, 'triangle', 0.26, 0, LP(800)); });
    },
    comboUp: function () {                // 連擊升階：有檔案播檔案，沒有就用合成快速上行三音
      if (!gate('comboUp', 2, 0)) return;
      if (playFile('sfx_combo', 0.28)) return;
      [79, 83, 86].forEach(function (m, i) { tone(hz(m), i * 0.06, 0.2, 'triangle', 0.2, 0, LP(2600)); });
    },
    voice: function (name) {              // 語音播報；沒有檔案（缺檔、沒載好、名稱不對）就靜默
      if (!VOICES[name] || !gate('voice', 2, 300)) return;
      playFile('voice_' + name, 0.5);
    },
    fire: function (type, lv) { fireSnd(type, lv); }
  };
})();
