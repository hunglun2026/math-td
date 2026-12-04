/* 戰場主場景：地圖、出怪節奏、氣球、Boss、獎勵動畫。
 * 氣球沿路徑進度 s 移動（無物理引擎）；多層氣球用「剝皮換色」，一顆只有一個圖。 */
(function () {
  var TD = window.TD = window.TD || {};
  var C = TD.CFG, M, i;
  var LANES, FLYS;                      // 每張地圖可有多條路線（多入口、分岔、匯流）；一隻敵人整趟只走自己那一條 lane
  function setMap(m) {                  // 換關時重算每條路線的長度與飛行怪的直線航道
    M = TD.MAP = m;
    var list = m.paths && m.paths.length ? m.paths : [m.path];
    LANES = []; FLYS = [];
    list.forEach(function (PATH) {
      var N = PATH.length, CUM = [0];
      for (var k = 1; k < N; k++) CUM[k] = CUM[k - 1] + Math.hypot(PATH[k][0] - PATH[k - 1][0], PATH[k][1] - PATH[k - 1][1]);
      LANES.push({ P: PATH, N: N, CUM: CUM, TOTAL: CUM[N - 1] });
      var a = PATH[0], z = PATH[N - 1];
      FLYS.push({ x0: a[0], y0: a[1], x1: z[0], y1: z[1], len: Math.hypot(z[0] - a[0], z[1] - a[1]) });
    });
  }
  setMap(TD.MAPS[0]);
  /* 特殊敵人用的圖（圖集裡有才用，沒有就退回氣球加著色）：h 顯示高度 px */
  var ART = { slime: ['slime', 58], mini: ['slime_mini', 36], dash: ['sandworm', 64], fly: ['flyer', 70], ghost: ['yeti', 64], healer: ['priest', 66], lucky: ['goblin', 68] };
  var BALLOON_H = 0;

  class Battle extends Phaser.Scene {
    constructor() { super('battle'); }

    preload() {
      for (var k = 0; k < TD.MAPS.length; k++) this.load.image('map' + k, 'assets/map' + k + '.webp?v=' + TD.ASSET_V);
      this.load.image('atlasimg', 'assets/atlas.webp?v=' + TD.ASSET_V);
    }

    create() {
      var self = this;
      this.textures.addAtlas('a', this.textures.get('atlasimg').getSourceImage(), TD.ATLAS);
      this.mapImg = this.add.image(270, 360, 'map0').setDisplaySize(C.W, C.H).setDepth(0);
      BALLOON_H = this.textures.getFrame('a', 'balloon').height * 0.5;
      this.ambient = new TD.Ambient(this);
      this.towers = new TD.Towers(this);
      this.parts = new TD.Particles(this, 130, 50);
      this.floats = new TD.Floaters(this, 8, 55);
      this.flyers = new TD.Flyers(this, 14, 56);

      this.balloons = [];
      for (i = 0; i < 80; i++) {
        this.balloons.push({
          img: this.add.image(0, 0, 'a', 'balloon').setOrigin(0.5, 0.6).setDepth(40).setVisible(false),
          active: false, gen: 0, s: 0, idx: 0, layers: 0, type: 'n', hp: 0, maxHp: 0, pend: 0,
          phase: Math.random() * 6.28, sq: 0, base: 0.5, stunUntil: 0, crown: null, shieldOn: false, reopenAt: 0,
          slowUntil: 0, slowMul: 1, slowOn: false,
          shadow: this.add.image(0, 0, 'a', 'cloud').setTint(0x1d3a2a).setAlpha(0.3).setDepth(39).setVisible(false)
        });
      }
      this.crowns = [];
      for (i = 0; i < 6; i++) this.crowns.push({ img: this.add.image(0, 0, 'a', 'crown').setScale(0.55).setDepth(41).setVisible(false), used: false });
      this.shield = this.add.image(0, 0, 'a', 'shield').setScale(0.9).setDepth(42).setVisible(false);
      this.bossBar = this.add.graphics().setDepth(43);
      this.boss = null;
      this.boltGfx = this.add.graphics().setDepth(46);
      this.bolts = [];
      for (i = 0; i < 8; i++) this.bolts.push({ n: 0, x: new Float32Array(16), y: new Float32Array(16), life: 0, col: 0xffe84d });
      this.boltI = 0; this._chain = [];
      this.hpGfx = this.add.graphics().setDepth(44);
      this.rings = new TD.Rings(this, 14, 57);
      this.scorch = [];
      for (i = 0; i < 6; i++) this.scorch.push({ img: this.add.image(0, 0, 'a', 'cloud').setTint(0x1a0f08).setDepth(1.4).setVisible(false), life: 0 });
      this.scorchI = 0;
      this.focus = null;
      this.input.on('pointerdown', function (ptr) { if (!self.collectOrb(ptr.x, ptr.y) && !self.collectPick(ptr.x, ptr.y)) self.tapFocus(ptr.x, ptr.y); });
      this.picks = [];                                                   // 娛樂模式：打倒氣球掉出的金幣，點一下撿起來
      for (i = 0; i < 24; i++) this.picks.push({ on: false, v: 0, life: 0, x: 0, y: 0, vy: 0, img: this.add.image(0, 0, 'a', 'coin').setDepth(52).setVisible(false) });
      this.orbs = [];                                                    // 驚喜寶物：戰場上隨機浮出，點一下拿到
      for (i = 0; i < 3; i++) this.orbs.push({
        on: false, kind: '', life: 0, x: 0, y: 0, ph: 0,
        glow: this.add.image(0, 0, 'a', 'dot').setDepth(51).setBlendMode(Phaser.BlendModes.ADD).setVisible(false),
        img: this.add.image(0, 0, 'a', 'ico_bag').setDepth(53).setVisible(false)
      });
      this.orbQ = 0; this.orbAt = 0; this.streak = 0; this.lastKillAt = -9999; this.killE = 0;
      this.strikes = []; this.strikeGfx = this.add.graphics().setDepth(47);   // 大招落雷
      this.rays = this.add.graphics().setDepth(59.5).setBlendMode(Phaser.BlendModes.ADD).setVisible(false); this.rayT = 0; this.rayA = 0;
      this.slowT = 0;
      TD.on('skill', function (kind) { self.onSkill(kind); });
      TD.on('rest', function (on) { if (on) self.restFx(); });
      TD.on('setdone', function (d) { self.setFx(d); });
      TD.on('storm', function () { self.storm(); });
      this.add.image(270, 360, 'a', 'vignette').setDisplaySize(C.W, C.H).setDepth(58).setAlpha(0.5);

      this.input.addPointer(2);
      TD.Quality.onChange(function (lv) { self.parts.limit = [130, 80, 40, 14][lv]; });
      var qs = /[?&]q=(\d)/.exec(location.search);
      if (qs) { TD.Quality.lock = true; TD.Quality.set(+qs[1]); }

      TD.on('answer', function (d) { self.onAnswer(d); });
      TD.on('weak', function () { self.breakShield(); });
      TD.on('hud', function () { self.towers.dirty = true; });

      this.dbg = /[?&]debug=1/.test(location.search) ? document.getElementById('dbg') : null;
      if (this.dbg) this.dbg.style.display = 'block';
      this.dbgAt = 0; this.jsMs = 0;
      this.lastTier = 0; this.lastDecay = 0; this.clutchAt = 0;
      this.waveIdx = -1; this.clock = 0; this.gt = 0;
      TD.emit('ready');
    }

    /* ---- 開局／重來 ---- */
    startRun(lv) {
      lv = lv || 0;
      var mi = TD.level.map === undefined ? lv : TD.level.map;
      if (!TD.MAPS[mi]) mi = mi % 4;              // 新地圖還沒做好時，先用前四張頂著
      setMap(TD.MAPS[mi]);
      this.mapImg.setTexture('map' + mi);
      this.towers.setMap(M);
      this.ambient.setTheme(TD.level.ambient);
      this.cameras.main.setBackgroundColor(TD.level.bg);
      this.focus = null; this.freezeAt = 0; this.summoned = false; this.pT = 0; this.eT = 0;
      this.balloons.forEach(function (b) { b.active = false; b.slowOn = false; b.img.setVisible(false); b.shadow.setVisible(false); });
      this.bolts.forEach(function (b) { b.life = 0; });
      this.crowns.forEach(function (c) { c.used = false; c.img.setVisible(false); });
      this.towers.reset();
      this.parts.clear(); this.floats.clear(); this.flyers.clear(); this.rings.clear();
      this.scorch.forEach(function (o) { o.life = 0; o.img.setVisible(false); });
      this.picks.forEach(function (o) { o.on = false; o.img.setVisible(false); });
      this.orbs.forEach(function (o) { o.on = false; o.img.setVisible(false); o.glow.setVisible(false); });
      this.orbQ = 0; this.orbAt = 0; this.streak = 0; this.lastKillAt = -9999; this.killE = 0;
      this.strikes.length = 0; this.strikeGfx.clear(); this.rayT = 0; this.rays.setVisible(false); this.slowT = 0;
      this.shield.setVisible(false); this.bossBar.clear(); this.boss = null;
      this.ambient.setWave(1, true);
      this.waveIdx = -1; this.clock = 0; this.startAt = C.firstWaveMs;
      this.lastTier = 0; this.over = false;
      TD.state.running = true;
      TD.state.wave = 0; TD.state.countdown = 0;
      TD.emit('hud');
    }

    /* ---- 出怪節奏 ---- */
    startWave(n) {
      var W = C.waves[n], list = [], t = 0;
      if (n > 0) { this.orbQ = C.pace.orbsPerWave || 1; this.orbAt = this.gt + 3500 + Math.random() * 4000; }   // 第 2 波起，每波浮出寶物
      if (n > 0 && C.pace.quiz === false) {                              // 娛樂模式：每打完一波有獎勵金幣
        var wb = C.pace.waveBonus + n * 6;
        TD.addCoins(wb); this.floats.spawn(C.W / 2, C.H * 0.46, '過波獎勵 +' + wb, '#ffe27a', 28);
      }
      W.groups.forEach(function (g) {
        var cnt = Math.round(g.count * (1 + ((C.pace.countMul || 1) - 1) * Math.min(1, n / 6)) * (C.pace.countMul ? 1 + 0.06 * TD.levelIndex : 1));        // 娛樂模式敵人更多，前幾波友善、第 6 波起達到完整倍率
        for (var k = 0; k < cnt; k++) { list.push({ t: t, type: g.type || 'n', layer: g.layer }); t += g.gap; }
        t += 1200;
      });
      if (W.lucky) list.push({ t: 3000, type: 'lucky', layer: 2 });
      if (W.boss) list.push({ t: 1800, type: 'boss', layer: 1 });
      list.sort(function (a, b) { return a.t - b.t; });
      this.list = list; this.si = 0; this.wc = 0; this.waveIdx = n; this.clearT = 0;
      this.lastT = list[list.length - 1].t;
      TD.state.wave = n + 1;
      this.ambient.setWave(n + 1);
      TD.emit('wave', { n: n + 1, total: C.waves.length, boss: !!W.boss, types: this.waveTypes(W) });
      var nx = C.waves[n + 1];
      TD.emit('preview', nx ? { n: n + 2, boss: !!nx.boss, types: this.waveTypes(nx) } : null);
    }

    setCount(n) {                        // 倒數秒數：整數變了才通知介面
      n = Math.max(0, n);
      if (n !== TD.state.countdown) { TD.state.countdown = n; TD.emit('hud'); }
    }

    waveTypes(W) {                       // 這一波有哪些特殊敵人（給預告氣泡與第一次登場提示用）
      var out = [];
      W.groups.forEach(function (g) { if (g.type && g.type !== 'n' && out.indexOf(g.type) < 0) out.push(g.type); });
      if (W.lucky) out.push('lucky');
      if (W.boss) out.push('boss');
      return out;
    }

    waves(dt) {
      if (this.waveIdx < 0) {
        this.setCount(Math.ceil((this.startAt - this.clock) / 1000));
        if (this.clock >= this.startAt) { this.setCount(0); this.startWave(0); }
        return;
      }
      this.wc += dt;
      while (this.si < this.list.length && this.list[this.si].t <= this.wc) {
        var e = this.list[this.si];
        if (!this.spawn(e.type, e.layer)) break;
        this.si++;
      }
      if (this.si >= this.list.length) {
        if (this.waveIdx < C.waves.length - 1) {
          var rem = this.lastT + C.waveGap - this.wc;                    // 最慢等到這個時間
          this.clearT = this.activeCount() === 0 ? (this.clearT || 0) + dt : 0;
          if (this.clearT > 0) rem = Math.min(rem, C.clearGap - this.clearT);   // 場上清光後只再等幾秒
          this.setCount(Math.ceil(rem / 1000));
          if (rem <= 0) { this.setCount(0); this.startWave(this.waveIdx + 1); }
        } else if (this.activeCount() === 0) this.finish(true);
      }
    }

    activeCount() {
      var c = 0;
      for (var k = 0; k < this.balloons.length; k++) if (this.balloons[k].active) c++;
      return c;
    }

    /* ---- 氣球 ---- */
    artOf(type) {                       // 該型別的圖集圖與目標高度；圖集沒有就回 null（退回氣球加著色）
      var d = ART[type];
      return d && this.textures.getFrame('a', d[0]) ? d : null;
    }
    nextLane() { this.laneRR = ((this.laneRR || 0) + 1) % LANES.length; return this.laneRR; }
    spawn(type, layer, s0, lane) {
      var b = null, k;
      for (k = 0; k < this.balloons.length; k++) if (!this.balloons[k].active) { b = this.balloons[k]; break; }
      if (!b) return false;         // 池子滿了：回傳 false，讓出怪稍後再試，不能憑空少一顆
      b.active = true; b.gen++; b.type = type; b.s = s0 || 0; b.idx = 0; b.pend = 0; b.sq = 0; b.stunUntil = 0; b.pr = 0;
      b.lane = lane !== undefined ? lane : (type === 'boss' ? 0 : this.nextLane());
      b.slowOn = false; b.slowUntil = 0; b.slowMul = 1; b.untarget = false; b.nextHeal = this.gt + 2500; b.art = false;
      b.img.clearTint().setAlpha(1).setOrigin(0.5, 0.6);
      if (type === 'boss') {
        var bf = C.boss.frame && this.textures.getFrame('a', C.boss.frame) ? C.boss.frame : 'boss';
        var fh = this.textures.getFrame('a', bf).height;
        b.layers = 1; b.hp = b.maxHp = C.boss.hp * (C.pace.bossMul || 1); b.shieldOn = C.pace.quiz !== false; b.reopenAt = 0;   // 娛樂模式沒有題目，Boss 沒有護盾
        b.base = this.textures.getFrame('a', 'boss').height * 0.64 / fh;
        b.img.setFrame(bf).setOrigin(0.5, 0.5);
        this.boss = b; this.freezeAt = this.gt + 7000; this.summoned = false;
        if (C.pace.quiz !== false) TD.quiz.requestWeak();
        if (C.pace.quiz !== false) TD.audio.shield();
        TD.audio.bossIn(); TD.audio.bossMusic(true);
        this.cameras.main.shake(300, 0.006);
        TD.emit('boss');
      } else {
        var art = this.artOf(type);
        b.layers = type === 'mini' ? 1 : layer;
        if (type === 'lucky') b.layers = 2;
        b.maxL = b.layers;
        if (art) {
          b.art = true;
          b.base = art[1] / this.textures.getFrame('a', art[0]).height;
          b.img.setFrame(art[0]);
        } else {                   // 沒圖：用氣球加著色頂著，玩法照樣能測
          b.base = type === 'lucky' ? 0.64 : (type === 'mini' ? 0.36 : 0.5);
          b.img.setFrame('balloon').setTint(type === 'lucky' ? 0xffc83d : C.layerTint[b.layers]);
          if (type === 'slime' || type === 'mini') b.img.setTint(0x7be07b);
          if (type === 'healer') b.img.setTint(0x6bff9a);
          if (type === 'fly') b.base = 0.58;
        }
      }
      var p0 = type === 'fly' ? [FLYS[b.lane].x0, FLYS[b.lane].y0] : [LANES[b.lane].P[0][0], LANES[b.lane].P[0][1]];
      b.img.setPosition(p0[0], p0[1]).setScale(b.base).setVisible(true).setActive(true);
      var ss = type === 'boss' ? 0.62 : 0.26 * (b.base * b.img.height / BALLOON_H);
      b.shadow.setScale(ss, ss * 0.6).setVisible(true);
      return true;
    }

    speedOf(b, time) {
      var t = b.type;
      if (t === 'boss') return time < b.stunUntil ? 0 : C.boss.speed;
      if (t === 'lucky') return C.lucky.speed;
      var sp = C.layerSpeed[Math.max(1, b.layers)] * (1 + ((C.pace.speedMul || 1) - 1) * Math.min(1, Math.max(0, this.waveIdx) / 6));
      if (t === 'dash') {                // 每 4 秒暴衝 0.9 秒
        var ph = (time + b.phase * 640) % 4000;
        if (ph < 900) { sp *= 2.3; if (Math.random() < 0.25) this.parts.burst(b.img.x, b.img.y + 14, 1, 0xf0d9a0, 50, 'dot'); }
        else sp *= 0.85;
      } else if (t === 'healer') sp *= 0.6;
      else if (t === 'fly') sp *= 0.85;
      else if (t === 'mini') sp *= 1.15;
      return sp;
    }

    healTick(b, time) {                  // 祭司：每 2.5 秒讓周圍 110px 的氣球補回 1 層（補不超過原本層數）
      if (time < b.nextHeal) return;
      b.nextHeal = time + 2500;
      var any = false, r2 = 110 * 110;
      for (var k = 0; k < this.balloons.length; k++) {
        var o = this.balloons[k];
        if (!o.active || o === b || o.type === 'boss' || o.layers >= o.maxL) continue;
        var dx = o.img.x - b.img.x, dy = o.img.y - b.img.y;
        if (dx * dx + dy * dy <= r2) {
          o.layers++; any = true; this.retint(o);
          this.parts.burst(o.img.x, o.img.y - 8, 3, 0x7dffa6, 70, 'star');
        }
      }
      if (any) this.parts.burst(b.img.x, b.img.y - 20, 6, 0x7dffa6, 110, 'dot');
    }

    moveBalloons(time, dt) {
      var d = dt * 0.001, gfx = this.hpGfx.clear();
      for (var k = 0; k < this.balloons.length; k++) {
        var b = this.balloons[k];
        if (!b.active) continue;
        var sp = this.speedOf(b, time), fly = b.type === 'fly';
        if (b.slowOn) {
          if (time >= b.slowUntil) { b.slowOn = false; this.retint(b); } else sp *= b.slowMul;
        }
        b.s += sp * d;
        var x, y, L = LANES[b.lane], FY = FLYS[b.lane];
        if (fly) {
          if (b.s >= FY.len) { this.leak(b); continue; }
          var f = b.s / FY.len; b.pr = f;
          x = FY.x0 + (FY.x1 - FY.x0) * f; y = FY.y0 + (FY.y1 - FY.y0) * f + Math.sin(time * 0.004 + b.phase) * 6;
        } else {
          if (b.s >= L.TOTAL) { this.leak(b); continue; }
          b.pr = b.s / L.TOTAL;
          while (b.idx < L.N - 2 && L.CUM[b.idx + 1] < b.s) b.idx++;
          var t = (b.s - L.CUM[b.idx]) / (L.CUM[b.idx + 1] - L.CUM[b.idx]);
          x = L.P[b.idx][0] + (L.P[b.idx + 1][0] - L.P[b.idx][0]) * t;
          y = L.P[b.idx][1] + (L.P[b.idx + 1][1] - L.P[b.idx][1]) * t;
        }
        if (b.type === 'ghost') {          // 幽靈：走過一半才現形；被冰霜減速的也看得到
          var hid = b.pr < 0.5 && !b.slowOn;
          if (hid !== b.untarget) { b.untarget = hid; b.img.setAlpha(hid ? 0.38 : 1); if (!hid) this.parts.burst(x, y - 10, 8, 0xd8f0ff, 120, 'star'); }
        }
        if (b.type === 'healer') this.healTick(b, time);
        var img = b.img;
        img.setPosition(x, y);
        img.rotation = b.art ? Math.sin(time * 0.008 + b.phase) * 0.1 : Math.sin(time * 0.005 + b.phase) * (b.type === 'boss' ? 0.04 : 0.09);
        if (b.sq > 0) b.sq = Math.max(0, b.sq - dt * 0.006);
        var bob = b.art ? 1 + Math.sin(time * 0.012 + b.phase) * 0.05 : 1;       // 靜態圖用擠壓拉伸做出走動感
        img.setScale(b.base * (1 + b.sq * 0.28) / bob, b.base * (1 - b.sq * 0.2) * bob);
        b.shadow.setPosition(x + 6, y + (b.type === 'boss' ? 44 : (fly ? 54 : 26)));
        if (b.crown) b.crown.img.setPosition(x, y - 46 * b.base / 0.5);
        if (b.art && b.layers > 1 && b.type !== 'boss') {          // 有圖的敵人用小圓點顯示剩幾層
          for (var q = 0; q < b.layers; q++) gfx.fillStyle(C.layerTint[Math.min(6, q + 1)], 1).fillCircle(x + (q - (b.layers - 1) / 2) * 9, y - img.displayHeight * 0.62, 3.6);
        }
      }
    }

    damage(b, dmg) {
      if (!b.active) return;
      b.sq = 1;
      if (b.type === 'boss') {
        b.hp -= dmg * (b.shieldOn ? C.boss.shieldMul : 1);
        this.parts.burst(b.img.x, b.img.y, 2, 0xffffff, 90, 'dot');
        if (b.hp <= 0) this.killBoss(b);
        return;
      }
      for (var k = 0; k < dmg && b.layers > 0; k++) {
        var tint = b.type === 'lucky' ? 0xffd23f : C.layerTint[b.layers];
        b.layers--;
        this.parts.burst(b.img.x, b.img.y - 6, 6, tint, 130, k === 0 ? 'dot' : 'star');
        this.rings.spawn(b.img.x, b.img.y - 6, 4, 20 + k * 6, tint, 220, 2);
        TD.audio.pop(b.layers);
        TD.addCoins(C.popCoin);
        if (b.layers <= 0) { this.kill(b); return; }
        this.retint(b);
      }
    }

    /* ---- 特殊攻擊：減速、濺射、連鎖 ---- */
    retint(b) {
      if (b.type === 'boss') return;
      if (b.art && !b.slowOn) { b.img.clearTint(); return; }
      var c = b.art ? 0xffffff : (b.type === 'lucky' ? 0xffc83d : (b.type === 'slime' || b.type === 'mini' ? 0x7be07b : (b.type === 'healer' ? 0x6bff9a : C.layerTint[b.layers])));
      if (b.slowOn) {                       // 被減速時整顆偏冰藍
        var r = ((c >> 16) & 255) * 0.45 + 0x8f * 0.55, g = ((c >> 8) & 255) * 0.45 + 0xd8 * 0.55, bl = (c & 255) * 0.45 + 0xff * 0.55;
        c = (r << 16) | (g << 8) | bl;
      }
      b.img.setTint(c);
    }
    applySlow(b, mul, ms) {
      if (b.type === 'boss') mul = 1 - (1 - mul) * 0.5;      // Boss 只吃一半減速
      if (!b.slowOn || mul <= b.slowMul) b.slowMul = mul;
      b.slowUntil = Math.max(b.slowUntil, this.gt + ms);
      if (!b.slowOn) { b.slowOn = true; this.retint(b); }
      this.parts.burst(b.img.x, b.img.y, 3, 0xbfeaff, 70, 'dot');
    }
    addScorch(x, y, r) {                 // 爆炸後的焦黑痕跡，慢慢淡掉
      var o = this.scorch[this.scorchI = (this.scorchI + 1) % this.scorch.length];
      o.life = 2600; o.r = r; o.img.setPosition(x, y + 6).setScale(r / 22, r / 38).setAlpha(0.5).setVisible(true);
    }
    fadeScorch(dt) {
      for (var k = 0; k < this.scorch.length; k++) {
        var o = this.scorch[k];
        if (o.life <= 0) continue;
        o.life -= dt;
        if (o.life <= 0) o.img.setVisible(false); else o.img.setAlpha(0.5 * Math.min(1, o.life / 1200));
      }
    }
    explode(x, y, cfg) {
      var r2 = cfg.splash * cfg.splash, rr = cfg.splash;
      this.parts.burst(x, y, 12 + Math.round(rr / 8), 0xff9a4d, 190, 'dot');
      this.parts.burst(x, y, 6, 0xffe27a, 150, 'star');
      this.parts.burst(x, y - 6, 4, 0xffffff, 90, 'dot');
      this.rings.spawn(x, y, 8, rr * 1.05, 0xff8a3d, 420, 7);
      this.rings.spawn(x, y, 4, rr * 0.65, 0xffe27a, 300, 4);
      this.addScorch(x, y, rr * 0.8);
      TD.audio.explode();
      for (var k = 0; k < this.balloons.length; k++) {
        var b = this.balloons[k];
        if (!b.active) continue;
        var dx = b.img.x - x, dy = b.img.y - y;
        if (dx * dx + dy * dy <= r2) this.damage(b, cfg.dmg);
      }
      this.cameras.main.shake(70, 0.0025);
    }
    chainStrike(p, tg, cfg, col) {
      var list = this._chain, cur = tg, k, j;
      list.length = 0; list.push(tg);
      for (k = 1; k < cfg.chain; k++) {
        var best = null, bd = cfg.chainR * cfg.chainR;
        for (j = 0; j < this.balloons.length; j++) {
          var b = this.balloons[j];
          if (!b.active || list.indexOf(b) >= 0) continue;
          var dx = b.img.x - cur.img.x, dy = b.img.y - cur.img.y, d2 = dx * dx + dy * dy;
          if (d2 < bd) { bd = d2; best = b; }
        }
        if (!best) break;
        list.push(best); cur = best;
      }
      var bo = this.bolts[this.boltI = (this.boltI + 1) % this.bolts.length], n = 0, px = p.x, py = p.y - 50;
      var lv = p.lvl || 1, jit = 14 + lv * 3;
      bo.col = col; bo.life = 190; bo.w = 3 + lv;
      bo.x[n] = px; bo.y[n] = py; n++;
      for (k = 0; k < list.length && n < 13; k++) {
        var tx = list[k].img.x, ty = list[k].img.y;
        bo.x[n] = (px + tx) / 2 + (Math.random() - 0.5) * jit; bo.y[n] = (py + ty) / 2 + (Math.random() - 0.5) * jit; n++;
        bo.x[n] = tx; bo.y[n] = ty; n++;
        this.rings.spawn(tx, ty, 4, 16 + lv * 4, 0xffffff, 200, 3);       // 每個被電到的位置閃一圈
        this.parts.burst(tx, ty, 3, col, 90, 'star');
        px = tx; py = ty;
      }
      bo.n = n;
      this.rings.spawn(p.x, p.y - 50, 4, 20 + lv * 4, col, 240, 4);
      if (lv >= 3) {                       // 3 階以上多一道分岔閃電
        var b2 = this.bolts[this.boltI = (this.boltI + 1) % this.bolts.length], m = 0;
        b2.col = 0xffffff; b2.life = 150; b2.w = 2;
        for (k = 0; k < bo.n && m < 15; k++) { b2.x[m] = bo.x[k] + (k ? (Math.random() - 0.5) * 22 : 0); b2.y[m] = bo.y[k] + (k ? (Math.random() - 0.5) * 22 : 0); m++; }
        b2.n = m;
      }
      var hit = list.slice();               // 先複製：傷害可能讓氣球被回收
      for (k = 0; k < hit.length; k++) { this.damage(hit[k], cfg.dmg); if (hit[k].active) this.parts.burst(hit[k].img.x, hit[k].img.y, 2, col, 80, 'star'); }
    }
    drawBolts(dt) {
      var g = this.boltGfx, any = false, i, k;
      g.clear();
      for (i = 0; i < this.bolts.length; i++) {
        var b = this.bolts[i];
        if (b.life <= 0) continue;
        b.life -= dt; any = true;
        var a = Math.max(0, b.life / 150);
        g.lineStyle((b.w || 3) * 2.2, b.col, 0.35 * a).beginPath().moveTo(b.x[0], b.y[0]);
        for (k = 1; k < b.n; k++) g.lineTo(b.x[k], b.y[k]);
        g.strokePath();
        g.lineStyle((b.w || 3) + 1, b.col, 0.6 * a).beginPath().moveTo(b.x[0], b.y[0]);
        for (k = 1; k < b.n; k++) g.lineTo(b.x[k], b.y[k]);
        g.strokePath();
        g.lineStyle(Math.max(1.5, (b.w || 3) * 0.5), 0xffffff, a).beginPath().moveTo(b.x[0], b.y[0]);
        for (k = 1; k < b.n; k++) g.lineTo(b.x[k], b.y[k]);
        g.strokePath();
      }
      return any;
    }

    /* ---- 娛樂模式：氣球倒下掉金幣，點一下撿；沒撿的會自動收下 40%，所以不點也不會餓死 ---- */
    dropPick(x, y, layers) {
      var P = C.pace;
      if (P.quiz !== false) return;
      var v = P.pickBase + P.pickPerLayer * Math.max(1, layers), o = null, k;
      for (k = 0; k < this.picks.length; k++) if (!this.picks[k].on) { o = this.picks[k]; break; }
      if (!o) { TD.addCoins(Math.round(v * P.pickAuto)); return; }
      o.on = true; o.v = v; o.life = P.pickLife; o.x = x + (Math.random() - 0.5) * 16; o.y = y; o.vy = -150;
      o.img.setPosition(o.x, o.y).setScale(0.6).setAlpha(1).setVisible(true);
    }
    updatePicks(dt) {
      var P = C.pace, k;
      for (k = 0; k < this.picks.length; k++) {
        var o = this.picks[k];
        if (!o.on) continue;
        o.life -= dt;
        if (o.vy < 0 || o.y < o.gy) { o.y += o.vy * dt * 0.001; o.vy += 520 * dt * 0.001; if (o.vy > 0 && !o.gy) o.gy = o.y + 14; if (o.gy && o.y >= o.gy) { o.y = o.gy; o.vy = 0; } }
        var pulse = 0.62 + 0.1 * Math.sin((P.pickLife - o.life) * 0.012);
        o.img.setPosition(o.x, o.y).setScale(pulse).setAlpha(o.life < 900 ? Math.max(0.25, o.life / 900) : 1);
        if (o.life <= 0) { o.on = false; o.img.setVisible(false); TD.addCoins(Math.round(o.v * P.pickAuto)); this.floats.spawn(o.x, o.y - 10, '+' + Math.round(o.v * P.pickAuto), '#fff3b0', 18); }
      }
    }
    collectPick(px, py) {                  // 回傳 true 表示有撿到金幣（這一下不再當成點氣球）
      var best = null, bd = 52 * 52, k, got = 0;
      for (k = 0; k < this.picks.length; k++) {
        var o = this.picks[k];
        if (!o.on) continue;
        var dx = o.x - px, dy = o.y - py;
        if (dx * dx + dy * dy <= bd) { this.takePick(o); got++; }
      }
      return got > 0;
    }
    takePick(o) {
      o.on = false; o.img.setVisible(false);
      var now = this.gt, chain = (now - (this.lastPickAt || -9999) < 900) ? Math.min(5, (this.pickChain || 0) + 1) : 0;
      this.lastPickAt = now; this.pickChain = chain;
      var v = Math.round(o.v * (1 + chain * 0.1));                        // 連續撿金幣有加成
      TD.addCoins(v);
      this.parts.burst(o.x, o.y, 5, 0xffd23f, 110, 'star');
      this.floats.spawn(o.x, o.y - 16, '+' + v + (chain >= 2 ? ' x' + (1 + chain * 0.1).toFixed(1) : ''), '#ffe27a', 22);
      TD.audio.coin();
    }

    killFx(b) {                            // 倒下的特效：依敵人種類換顏色，大隻的更誇張
      var col = ({ slime: 0x7be07b, mini: 0x9bf08a, healer: 0x6bff9a, ghost: 0xd8f0ff, dash: 0xf0d9a0, fly: 0xff9a9a, lucky: 0xffd23f })[b.type] || C.layerTint[Math.max(1, b.maxL || 1)] || 0xffffff;
      var big = (b.maxL || 1) >= 4 || b.type === 'healer';
      this.parts.burst(b.img.x, b.img.y, big ? 16 : 10, col, big ? 210 : 170, 'dot');
      this.parts.burst(b.img.x, b.img.y - 6, big ? 6 : 3, 0xffffff, 120, 'star');
      this.rings.spawn(b.img.x, b.img.y, 6, big ? 56 : 38, col, 320, 4);
      if (big) { this.rings.spawn(b.img.x, b.img.y, 4, 30, 0xffffff, 240, 3); this.cameras.main.shake(60, 0.0018); }
    }
    registerKill(b) {                      // 連殺：2.2 秒內連續打倒敵人；5、10、15、20、30、40、50 殺有提示（娛樂模式另有獎勵）
      var S = TD.state, now = this.gt, P = C.pace;
      S.kills++;
      this.streak = (now - this.lastKillAt < 2200) ? this.streak + 1 : 1;
      this.lastKillAt = now;
      if (this.streak > S.bestStreak) S.bestStreak = this.streak;
      var ms = [5, 10, 15, 20, 30, 40, 50];
      if (ms.indexOf(this.streak) >= 0) {
        this.floats.spawn(C.W / 2, C.H * 0.36, this.streak + ' 連殺！', this.streak >= 20 ? '#ff9ee0' : '#fff6b0', 34 + Math.min(14, this.streak / 3));
        this.rings.spawn(C.W / 2, C.H * 0.36, 10, 120, 0xffe27a, 420, 5);
        TD.audio.comboUp();
        if (P.quiz === false) {
          var g = P.streakCoin + this.streak; TD.addCoins(g);
          this.floats.spawn(C.W / 2, C.H * 0.36 + 34, '+' + g + ' 金幣', '#ffe27a', 24);
          if (S.energy < TD.energyNeed()) { S.energy++; TD.emit('hud'); }
        }
      }
      if (P.quiz === false && P.killsPerEnergy && S.kills % P.killsPerEnergy === 0 && S.energy < TD.energyNeed()) { S.energy++; TD.emit('hud'); }   // 娛樂模式：打倒敵人也會充能大招
    }

    /* ---- 驚喜寶物：戰場上隨機浮出，7 秒內點一下拿到 ---- */
    spawnOrb(kind) {
      var o = null, k;
      for (k = 0; k < this.orbs.length; k++) if (!this.orbs[k].on) { o = this.orbs[k]; break; }
      if (!o) return;
      var kinds = ['coin', 'speed', 'freeze', 'heal'], pick = kind;
      if (!pick) {
        pick = kinds[Math.floor(Math.random() * kinds.length)];
        if (pick === 'heal' && TD.state.lives >= C.lives) pick = 'coin';        // 水晶滿血時不出回血
      }
      var fr = { coin: 'ico_bag', speed: 'ico_boots', freeze: 'star', heal: 'ico_heal' }[pick], tint = { coin: 0xffd23f, speed: 0xfff08a, freeze: 0x9fe8ff, heal: 0x7dffa6 }[pick];
      o.on = true; o.kind = pick; o.life = 7000; o.ph = Math.random() * 6;
      o.x = 50 + Math.random() * 440; o.y = 150 + Math.random() * 400;
      o.img.setFrame(fr).clearTint().setPosition(o.x, o.y).setScale(pick === 'freeze' ? 0.9 : 0.85).setAlpha(1).setVisible(true);
      if (pick === 'freeze') o.img.setTint(0x9fe8ff);
      o.glow.setTint(tint).setPosition(o.x, o.y).setScale(2.6).setAlpha(0.6).setVisible(true);
      this.rings.spawn(o.x, o.y, 6, 52, tint, 420, 4);
      this.floats.spawn(o.x, o.y - 44, { coin: '寶藏！', speed: '塔狂熱！', freeze: '冰凍！', heal: '回血！' }[pick] + ' 點我', '#fff', 20);
      TD.audio.comboUp();
    }
    updateOrbs(dt, gdt) {
      if (TD.state.running && !TD.state.paused && this.orbQ > 0 && this.gt >= this.orbAt) {
        this.spawnOrb(); this.orbQ--; this.orbAt = this.gt + 5000 + Math.random() * 4000;
      }
      for (var k = 0; k < this.orbs.length; k++) {
        var o = this.orbs[k];
        if (!o.on) continue;
        o.life -= dt;
        o.ph += dt * 0.006;
        var by = Math.sin(o.ph) * 7;
        o.img.setPosition(o.x, o.y + by).setAngle(Math.sin(o.ph * 0.7) * 8);
        o.glow.setPosition(o.x, o.y + by).setScale(2.4 + 0.4 * Math.sin(o.ph * 1.6)).setAlpha(0.4 + 0.2 * Math.sin(o.ph * 1.6));
        if (o.life < 1800) { var bl = (Math.floor(o.life / 150) % 2) ? 0.35 : 1; o.img.setAlpha(bl); }
        if (o.life <= 0) { o.on = false; o.img.setVisible(false); o.glow.setVisible(false); }
      }
    }
    collectOrb(px, py) {                   // 回傳 true 表示點到寶物
      var best = null, bd = 60 * 60, k;
      for (k = 0; k < this.orbs.length; k++) {
        var o = this.orbs[k];
        if (!o.on) continue;
        var dx = o.x - px, dy = o.y - py, d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; best = o; }
      }
      if (!best) return false;
      this.takeOrb(best);
      return true;
    }
    takeOrb(o) {
      o.on = false; o.img.setVisible(false); o.glow.setVisible(false);
      var fun = C.pace.quiz === false, S = TD.state;
      this.parts.burst(o.x, o.y, 14, 0xffffff, 190, 'star');
      this.rings.spawn(o.x, o.y, 8, 90, 0xffffff, 420, 5);
      if (o.kind === 'coin') {
        var v = fun ? 90 : 55; TD.addCoins(v);
        this.floats.spawn(o.x, o.y - 20, '+' + v + ' 金幣', '#ffe27a', 30); TD.audio.coinRain();
      } else if (o.kind === 'speed') {
        S.orbBoostUntil = this.gt + 8000;
        this.floats.spawn(C.W / 2, C.H * 0.42, '塔狂熱 8 秒！', '#fff08a', 36); TD.audio.upgrade(5);
        var pads = this.towers.pads;
        for (var q = 0; q < pads.length; q++) if (pads[q].on && pads[q].lvl > 0) this.rings.spawn(pads[q].x, pads[q].y - 20, 6, 34, 0xfff08a, 420, 4);
      } else if (o.kind === 'freeze') {
        for (var z = 0; z < this.balloons.length; z++) {
          var b = this.balloons[z];
          if (b.active) this.applySlow(b, b.type === 'boss' ? 0.55 : 0.25, 3500);
        }
        this.cameras.main.flash(200, 190, 230, 255);
        this.rings.spawn(C.W / 2, C.H / 2, 30, 520, 0x9fe8ff, 800, 10);
        this.floats.spawn(C.W / 2, C.H * 0.42, '全場冰凍！', '#dff6ff', 36); TD.audio.skillCast('thunder');
      } else if (o.kind === 'heal') {
        var add = Math.min(2, C.lives - S.lives);
        if (add > 0) { S.lives += add; TD.emit('hud'); }
        this.floats.spawn(o.x, o.y - 20, '水晶回 ' + Math.max(add, 0) + ' 命', '#ffb0c8', 28); TD.audio.upgrade(3);
      }
    }

    kill(b) {
      this.killFx(b);
      this.registerKill(b);
      this.dropPick(b.img.x, b.img.y, b.maxL || b.layers);
      if (b.type === 'lucky') {
        TD.addCoins(C.lucky.bonus);
        this.parts.burst(b.img.x, b.img.y, 22, 0xffd23f, 220, 'star');
        this.floats.spawn(b.img.x, b.img.y - 20, '+' + C.lucky.bonus, '#ffe27a', 30);
        TD.audio.upgrade();
      }
      var split = b.type === 'slime', s0 = b.s, ln = b.lane;
      if (this.focus === b) this.focus = null;
      this.release(b);
      if (split) {                       // 史萊姆分裂：原地冒出 2 隻小的，一前一後
        this.spawn('mini', 1, s0 + 10, ln); this.spawn('mini', 1, Math.max(0, s0 - 12), ln);
        this.parts.burst(b.img.x, b.img.y, 6, 0x9bf08a, 110, 'dot');
      }
    }
    release(b) {
      b.active = false; b.img.setVisible(false); b.shadow.setVisible(false);
      if (b.crown) { b.crown.used = false; b.crown.img.setVisible(false); b.crown = null; }
    }

    leak(b) {
      var n = b.type === 'boss' ? TD.state.lives : b.layers;   // Boss 突破＝直接失敗
      if (b.type === 'boss') { this.boss = null; this.shield.setVisible(false); this.bossBar.clear(); }
      if (this.focus === b) this.focus = null;
      this.release(b);
      if (b.type === 'lucky') { this.floats.spawn(b.img.x, b.img.y - 20, '嘿嘿，溜掉啦', '#ffe27a', 24); return; }   // 黃金地精逃走不扣血
      TD.loseLife(n);
      TD.audio.alert();
      this.cameras.main.shake(140, 0.005);
      TD.emit('leak');
      if (TD.state.lives <= 0) this.finish(false);
    }

    /* ---- Boss ---- */
    breakShield() {
      var b = this.boss, now = this.gt;
      if (!b || !b.active || !b.shieldOn) return;
      b.shieldOn = false; b.stunUntil = now + C.boss.stun; b.reopenAt = now + C.boss.openMs;
      this.parts.burst(b.img.x, b.img.y, 20, 0xc9b5ff, 220, 'star');
      this.floats.spawn(b.img.x, b.img.y - 60, '破盾！', '#fff', 34);
      TD.audio.boom();
      this.cameras.main.shake(220, 0.008);
      TD.emit('shieldbreak');
    }
    bossLogic(time) {
      var b = this.boss;
      if (!b || !b.active) return;
      var sp = C.boss.special || '';
      if (sp.indexOf('freeze') >= 0 && time >= this.freezeAt) {            // 冰龍：每 10 秒凍住一座塔 4 秒
        this.freezeAt = time + 10000;
        this.towers.freezeRandom(time, 4000);
      }
      if (sp.indexOf('summon') >= 0 && !this.summoned && b.hp <= b.maxHp * 0.5) {   // 魔王：半血召喚一排小兵
        this.summoned = true;
        for (var q = 0; q < 8; q++) this.spawn('n', 3, Math.max(0, b.s - 20 - q * 34), b.lane);
        this.floats.spawn(b.img.x, b.img.y - 70, '魔王召喚！', '#ffb0b0', 32);
        this.cameras.main.shake(260, 0.009);
        this.parts.burst(b.img.x, b.img.y, 24, 0xff7a3d, 240, 'star');
      }
      if (C.pace.quiz !== false && !b.shieldOn && time >= b.reopenAt) {
        b.shieldOn = true; TD.quiz.requestWeak(); TD.audio.shield(); TD.emit('shieldback');
      }
      this.shield.setVisible(b.shieldOn).setPosition(b.img.x, b.img.y)
        .setAlpha(0.55 + 0.3 * Math.sin(time * 0.006)).setScale(0.78 + 0.03 * Math.sin(time * 0.004));
      var w = 96, h = 9, x = b.img.x - w / 2, y = b.img.y - 92;
      this.bossBar.clear().fillStyle(0x2c2a55, 0.7).fillRoundedRect(x - 2, y - 2, w + 4, h + 4, 6)
        .fillStyle(b.shieldOn ? 0xb79cff : 0xff6b81, 1).fillRoundedRect(x, y, Math.max(2, w * b.hp / b.maxHp), h, 5);
    }
    killBoss(b) {
      this.parts.burst(b.img.x, b.img.y, 30, 0xffd23f, 280, 'star');
      this.parts.burst(b.img.x, b.img.y, 20, 0xffffff, 220, 'dot');
      TD.addCoins(C.boss.coin);
      this.cameras.main.shake(380, 0.012);
      TD.audio.bossDown(); TD.audio.bossMusic(false);
      this.boss = null; this.shield.setVisible(false); this.bossBar.clear();
      this.release(b);
    }

    /* ---- 點擊黃金地精：全部的塔優先打它 ---- */
    tapFocus(px, py) {
      var cr = this.game.canvas.getBoundingClientRect();
      var wx = (px * 1) , wy = py;                   // Phaser 已換成遊戲座標
      var best = null, bd = 46 * 46;
      for (var k = 0; k < this.balloons.length; k++) {
        var b = this.balloons[k];
        if (!b.active || b.type !== 'lucky') continue;
        var dx = b.img.x - wx, dy = b.img.y - wy, d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; best = b; }
      }
      if (best) {
        this.focus = best;
        this.floats.spawn(best.img.x, best.img.y - 44, '集火！', '#ffffff', 26);
        this.parts.burst(best.img.x, best.img.y, 6, 0xffffff, 90, 'star');
      }
    }

    /* ---- 題組完成的獎勵飄字（金幣、全對、回血）；準備時間不停頓但獎勵照樣顯示 ---- */
    setFx(d) {
      this.floats.spawn(C.W / 2, C.H * 0.52, '+' + d.bonus + ' 金幣', '#ffe27a', 34);
      if (d.perfect) this.floats.spawn(C.W / 2, C.H * 0.52 + 36, '全對！大招多 2 格', '#fff6b0', 26);
      if (d.healed) this.floats.spawn(C.W / 2, C.H * 0.52 + 66, '水晶回 1 命', '#ffb0c8', 26);
      this.parts.burst(C.W / 2, C.H * 0.5, 10, 0xffd23f, 180, 'star');
    }

    /* ---- 娛樂模式：沒有題目，金幣隨時間自動增加，大招慢慢充能 ---- */
    passive(dt) {
      var P = C.pace;
      if (P.quiz !== false) return;
      this.pT = (this.pT || 0) + dt; this.eT = (this.eT || 0) + dt;
      if (this.pT >= P.passiveMs) { this.pT -= P.passiveMs; TD.addCoins(Math.round(P.passive * P.passiveMs / 1000)); TD.emit('coinarrive'); }
      if (this.eT >= P.energyMs) { this.eT -= P.energyMs; if (TD.state.energy < TD.energyNeed()) { TD.state.energy++; TD.emit('hud'); } }
    }

    /* ---- 題組完成：全塔加速一段時間，並在塔上放亮光，提醒玩家抬頭看 ---- */
    restFx() {
      TD.state.boostUntil = this.gt + C.pace.restMs;
      this.floats.spawn(C.W / 2, C.H * 0.42, '水晶充能！', '#fff6b0', 40);
      this.cameras.main.flash(180, 200, 230, 255);
      TD.audio.comboUp();
      var pads = this.towers.pads;
      for (var k = 0; k < pads.length; k++) {
        var p = pads[k];
        if (p.on && p.lvl > 0) { this.parts.burst(p.x, p.y - 36, 5, 0x9fe8ff, 120, 'star'); this.rings.spawn(p.x, p.y - 20, 6, 34, 0x9fe8ff, 420, 4); }
      }
    }

    /* ---- 大招 ---- */
    /* ===== 大招施放動畫（2026-12-05 加強）=====
     * 黑邊滑入、畫面變暗、旋轉光芒、大招圖示衝進畫面並留下殘影、標題大字砸下、鏡頭拉近、短暫慢動作，
     * 然後才打出效果：雷冰風暴是每隻敵人頭上落雷＋冰刺炸開，金幣雨是金幣瀑布。 */
    cine(kind) {
      var self = this, rain = kind === 'rain', tex = rain ? 'skill_rain' : 'skill_storm', col = rain ? '#ffe27a' : '#bfeaff', rc = rain ? 0xffd23f : 0x9fe8ff;
      if (!this.dim) {
        this.dim = this.add.rectangle(270, 360, 540, 720, 0x0a1030, 0).setDepth(60);
        this.barT = this.add.rectangle(270, -50, 540, 100, 0x000000, 0.92).setDepth(63);
        this.barB = this.add.rectangle(270, 770, 540, 100, 0x000000, 0.92).setDepth(63);
        this.ultImg = this.add.image(270, 320, 'a', tex).setDepth(61).setVisible(false);
        this.ultGhost = [];
        for (var g = 0; g < 3; g++) this.ultGhost.push(this.add.image(270, 320, 'a', tex).setDepth(60.8).setVisible(false).setBlendMode(Phaser.BlendModes.ADD));
        this.ultTxt = this.add.text(270, 480, '', { fontFamily: '"Noto Sans TC", sans-serif', fontSize: '66px', fontStyle: '900', color: '#fff', stroke: '#2f2a8a', strokeThickness: 12 })
          .setOrigin(0.5).setDepth(62).setVisible(false);
        this.ultSub = this.add.text(270, 540, '', { fontFamily: '"Noto Sans TC", sans-serif', fontSize: '24px', fontStyle: '900', color: '#fff', stroke: '#2f2a8a', strokeThickness: 6 })
          .setOrigin(0.5).setDepth(62).setVisible(false);
      }
      var all = [this.dim, this.barT, this.barB, this.ultImg, this.ultTxt, this.ultSub].concat(this.ultGhost);
      this.tweens.killTweensOf(all);
      this.slowT = 700;                                                   // 慢動作 0.7 秒
      this.rayT = 1100; this.rayA = 0; this.rayCol = rc; this.rays.setVisible(true);
      this.cameras.main.zoomTo(1.07, 180);
      this.time.delayedCall(700, function () { self.cameras.main.zoomTo(1, 260); });
      this.dim.setAlpha(0);
      this.tweens.add({ targets: this.dim, alpha: 0.62, duration: 200, hold: 620, yoyo: true });
      this.barT.setY(-50); this.barB.setY(770);                           // 電影黑邊
      this.tweens.add({ targets: this.barT, y: 50, duration: 220, hold: 700, yoyo: true, ease: 'Cubic.Out' });
      this.tweens.add({ targets: this.barB, y: 670, duration: 220, hold: 700, yoyo: true, ease: 'Cubic.Out' });
      this.ultImg.setFrame(tex).setVisible(true).setAlpha(0).setScale(0.2).setAngle(-80).setPosition(270, 320);
      this.tweens.add({ targets: this.ultImg, alpha: 1, scale: 2.6, angle: 0, duration: 340, ease: 'Back.Out', hold: 420, yoyo: true,
        onComplete: function () { self.ultImg.setVisible(false); } });
      this.ultGhost.forEach(function (gi, n) {                            // 殘影：三張比較大、半透明的圖示接力放大
        gi.setFrame(tex).setVisible(true).setAlpha(0).setScale(0.3).setAngle(-60).setTint(rc);
        self.tweens.add({ targets: gi, alpha: 0.5 - n * 0.12, scale: 3.0 + n * 0.6, angle: 0, duration: 360, delay: 80 + n * 70, ease: 'Cubic.Out', hold: 40, yoyo: true,
          onComplete: function () { gi.setVisible(false); } });
      });
      this.ultTxt.setText(rain ? '金幣雨！' : '雷冰風暴！').setColor(col).setVisible(true).setAlpha(0).setScale(3.2).setPosition(270, 470);
      this.tweens.add({ targets: this.ultTxt, alpha: 1, scale: 1.1, duration: 240, delay: 140, ease: 'Back.Out', hold: 500, yoyo: true,
        onComplete: function () { self.ultTxt.setVisible(false); } });
      this.ultSub.setText(rain ? '天上掉下大把金幣' : '全場落雷　敵人全部凍住').setVisible(true).setAlpha(0).setScale(0.6);
      this.tweens.add({ targets: this.ultSub, alpha: 1, scale: 1, duration: 220, delay: 340, hold: 380, yoyo: true,
        onComplete: function () { self.ultSub.setVisible(false); } });
      this.rings.spawn(270, 320, 30, 380, rc, 700, 12);
      this.rings.spawn(270, 320, 10, 260, 0xffffff, 560, 6);
      this.rings.spawn(270, 320, 50, 460, rc, 900, 5);
      this.cameras.main.shake(260, 0.006);
    }
    drawRays(dt) {                                                         // 放射光芒：從大招圖示中心轉出去
      if (this.rayT <= 0) return;
      this.rayT -= dt;
      var g = this.rays.clear();
      if (this.rayT <= 0) { this.rays.setVisible(false); return; }
      var p = 1 - this.rayT / 1100, a = (p < 0.2 ? p / 0.2 : (p > 0.75 ? (1 - p) / 0.25 : 1)) * 0.5, rot = p * 2.2, n = 14, k;
      g.fillStyle(this.rayCol || 0xffffff, a);
      for (k = 0; k < n; k++) {
        var a0 = rot + k * (6.2832 / n), a1 = a0 + 0.14;
        g.beginPath().moveTo(270, 320).lineTo(270 + Math.cos(a0) * 720, 320 + Math.sin(a0) * 720).lineTo(270 + Math.cos(a1) * 720, 320 + Math.sin(a1) * 720).closePath().fillPath();
      }
    }
    addStrike(x, y, delay) {                                               // 一道落雷：由上到敵人頭上，抵達後炸出冰刺
      var pts = [], n = 8, k, sx = x + (Math.random() - 0.5) * 70;
      for (k = 0; k <= n; k++) {
        var f = k / n;
        pts.push([sx + (x - sx) * f + (k && k < n ? (Math.random() - 0.5) * 36 : 0), -20 + (y + 20) * f]);
      }
      this.strikes.push({ pts: pts, t: -delay, life: 340, x: x, y: y, hit: false });
    }
    drawStrikes(dt) {
      var g = this.strikeGfx.clear(), i, k;
      for (i = this.strikes.length - 1; i >= 0; i--) {
        var st = this.strikes[i];
        st.t += dt;
        if (st.t < 0) continue;
        if (!st.hit) {
          st.hit = true;
          this.rings.spawn(st.x, st.y, 4, 54, 0xffffff, 300, 5); this.rings.spawn(st.x, st.y, 6, 80, 0x9fe8ff, 460, 4);
          this.parts.burst(st.x, st.y, 7, 0xdff6ff, 160, 'star'); this.parts.burst(st.x, st.y, 4, 0xfff6b0, 120, 'dot');
          if (Math.random() < 0.5) TD.audio.hit();
        }
        if (st.t > st.life) { this.strikes.splice(i, 1); continue; }
        var a = 1 - st.t / st.life, p = st.pts;
        g.lineStyle(14 * a + 3, 0x7fd0ff, 0.35 * a).beginPath().moveTo(p[0][0], p[0][1]);
        for (k = 1; k < p.length; k++) g.lineTo(p[k][0], p[k][1]);
        g.strokePath();
        g.lineStyle(6 * a + 1.5, 0xfff6b0, 0.9 * a).beginPath().moveTo(p[0][0], p[0][1]);
        for (k = 1; k < p.length; k++) g.lineTo(p[k][0], p[k][1]);
        g.strokePath();
        g.lineStyle(2.5 * a + 1, 0xffffff, a).beginPath().moveTo(p[0][0], p[0][1]);
        for (k = 1; k < p.length; k++) g.lineTo(p[k][0], p[k][1]);
        g.strokePath();
        var gr = Math.min(1, st.t / 120);                                // 冰刺：八個方向長出來
        g.lineStyle(5 * a + 1, 0xcfefff, 0.9 * a);
        for (k = 0; k < 8; k++) {
          var an = k * 0.7854 + 0.2, len = (k % 2 ? 24 : 40) * gr;
          g.beginPath().moveTo(st.x, st.y).lineTo(st.x + Math.cos(an) * len, st.y + Math.sin(an) * len * 0.8).strokePath();
        }
      }
    }
    storm() {                            // 先放施放動畫，再在約 0.6 秒後打出效果
      this.cine('storm');
      TD.audio.skillCast('thunder');
      this.time.delayedCall(600, this.stormHit, [], this);
    }
    stormHit() {                         // 全場落雷＋冰凍：每隻剝 3 層、減速 3 秒；Boss 受小傷
      this.cameras.main.flash(300, 255, 255, 255);
      this.cameras.main.shake(460, 0.016);
      this.rings.spawn(270, 360, 30, 700, 0xbfeaff, 900, 14);
      this.rings.spawn(270, 360, 10, 500, 0xffffff, 700, 7);
      this.rings.spawn(270, 360, 60, 800, 0x7fd0ff, 1100, 6);
      var z, k;
      for (z = 0; z < 36; z++) this.parts.burst(Math.random() * 540, Math.random() * 720, 2, z % 2 ? 0xdff6ff : 0xfff6b0, 140, 'star');
      for (z = 0; z < 6; z++) this.addStrike(40 + z * 92 + Math.random() * 30, 120 + Math.random() * 480, z * 45);      // 滿版落雷（沒有敵人也有看頭）
      var list = this.balloons.filter(function (b) { return b.active; });
      for (k = 0; k < list.length; k++) {
        var b = list[k];
        if (k < 16) this.addStrike(b.img.x, b.img.y, 120 + k * 38);
        this.parts.burst(b.img.x, b.img.y, 6, 0xbfeaff, 120, 'star');
        if (b.type === 'boss') { this.damage(b, C.boss.hp * 0.06); this.applySlow(b, 0.4, 2500); }
        else { this.applySlow(b, 0.2, 3000); this.damage(b, 3); }
      }
      this.floats.spawn(C.W / 2, C.H * 0.3, '全場凍結！', '#dff6ff', 36);
    }
    onSkill(kind) {
      if (kind !== 'rain') return;
      var self = this;
      this.cine('rain');
      TD.audio.skillCast('coin');
      this.time.delayedCall(560, function () {              // 金幣瀑布：72 枚從天上灑下，金光閃閃
        self.cameras.main.flash(240, 255, 236, 160);
        self.cameras.main.shake(300, 0.008);
        self.rings.spawn(270, 360, 30, 650, 0xffd23f, 900, 12);
        for (var k = 0; k < 72; k++) {
          (function (k) {
            self.time.delayedCall(k * 18, function () {
              self.parts.spawn(10 + Math.random() * 520, -14, (Math.random() - 0.5) * 60, 280 + Math.random() * 200, 1700, 0.5 + Math.random() * 0.3, 0.5, 0xffffff, 'coin', 260);
              if (k % 4 === 0) self.parts.burst(30 + Math.random() * 480, 80 + Math.random() * 560, 3, 0xffd23f, 110, 'star');
              if (k % 12 === 0) self.rings.spawn(30 + Math.random() * 480, 120 + Math.random() * 480, 4, 46, 0xfff3b0, 380, 3);
            });
          })(k);
        }
        self.floats.spawn(C.W / 2, C.H / 2 - 20, '+80 金幣', '#ffe27a', 52);
      });
    }

    /* ---- 作答回饋 ---- */
    onAnswer(d) {
      var cr = this.game.canvas.getBoundingClientRect();
      var wx = (d.cx - cr.left) / cr.width * C.W, wy = Math.min((d.cy - cr.top) / cr.height * C.H, C.H - 6);
      var res = d.res;
      if (d.ok) {
        var cc = document.getElementById('chipCoin').getBoundingClientRect();
        var tx = (cc.left + cc.width / 2 - cr.left) / cr.width * C.W, ty = Math.min((cc.top + cc.height / 2 - cr.top) / cr.height * C.H, C.H - 8);
        for (var k = 0; k < 5; k++) this.flyers.spawn(wx + (Math.random() - 0.5) * 30, wy, tx, ty, k * 50, 380 + k * 40);
        this.floats.spawn(wx, C.H - 56, '+' + res.gold, '#ffe27a', 26);
        if (res.combo >= 3 && (res.combo === 3 || res.combo % 5 === 0)) {
          this.floats.spawn(C.W / 2, C.H - 120, res.combo + ' 連擊！', '#ffffff', 34);
        }
        if (d.q.bounty) this.settleCrown();
        if (res.tier > this.lastTier) {
          this.floats.spawn(C.W / 2, C.H / 2, res.tier === 2 ? '水晶暴走！' : '水晶點燃！', '#fff2a8', 38);
          this.cameras.main.shake(160, 0.004);
          TD.emit('tier', res.tier); if (res.tier === 1) TD.audio.voice('combo');
        }
      } else if (!d.q.bounty) {
        this.crownFront();
      }
      this.lastTier = res.tier;
    }
    crownFront() {          // 答錯：場上最前面的氣球戴上挑釁小皇冠，之後的復仇題答對就能轟掉
      var best = null, k;
      for (k = 0; k < this.balloons.length; k++) {
        var b = this.balloons[k];
        if (b.active && !b.crown && b.type === 'n' && (!best || b.pr > best.pr)) best = b;
      }
      if (!best) return;
      for (k = 0; k < this.crowns.length; k++) {
        if (!this.crowns[k].used) { this.crowns[k].used = true; best.crown = this.crowns[k]; this.crowns[k].img.setVisible(true); return; }
      }
    }
    settleCrown() {         // 復仇題答對：皇冠氣球直接轟飛
      for (var k = 0; k < this.balloons.length; k++) {
        var b = this.balloons[k];
        if (b.active && b.crown) {
          this.parts.burst(b.img.x, b.img.y, 18, 0xffd23f, 230, 'star');
          this.floats.spawn(b.img.x, b.img.y - 30, '復仇成功！', '#ffe27a', 28);
          this.cameras.main.shake(180, 0.007);
          TD.audio.boom();
          this.release(b);
          return;
        }
      }
    }

    /* ---- 狀態檢查 ---- */
    clutchCheck(now) {
      if (now - this.clutchAt < 250) return;
      this.clutchAt = now;
      var S = TD.state, urgent = S.lives <= Math.ceil(C.lives * 0.25);
      for (var k = 0; k < this.balloons.length && !urgent; k++) {
        var b = this.balloons[k];
        if (b.active && b.type !== 'boss' && b.type !== 'fly' && b.type !== 'lucky' && (LANES[b.lane].TOTAL - b.s) / C.layerSpeed[Math.max(1, b.layers)] < 3 && b.pr > 0.6) urgent = true;
      }
      if (urgent !== S.clutch) { S.clutch = urgent; TD.emit('clutch', urgent); }
    }
    comboDecay(now) {
      var S = TD.state;
      if (S.combo > 0 && now - S.lastAnswerAt > C.comboIdleMs && now - this.lastDecay > 2000) {
        S.combo--; this.lastDecay = now; this.lastTier = TD.heatTier(); TD.emit('hud');
      }
    }
    finish(won) {
      if (this.over) return;
      this.over = true;
      var S = TD.state;
      S.running = false; S.won = won;
      if (won) TD.saveStars(TD.levelIndex, TD.stars());
      TD.quiz.stop();
      TD.audio.music(false);
      TD.audio[won ? 'win' : 'lose'](); TD.audio.voice(won ? 'win' : 'lose');
      TD.emit('end', { won: won });
    }

    /* ---- 每幀 ---- */
    update(time, delta) {
      var t0 = performance.now(), S = TD.state, dt = Math.min(delta, 50) * TD.SPEED;
      if (this.slowT > 0) { this.slowT -= delta; dt *= 0.3; }          // 大招施放時短暫慢動作
      TD.Quality.tick(delta, time);
      if (S.paused) return;
      this.gt += dt; time = this.gt;      // 遊戲時鐘（測試加速時與真實時間脫鉤）
      var gw = Math.sin(time * 0.004), run = S.running;
      this.ambient.update(time, dt, TD.Quality.level);
      if (run) {
        this.clock += dt;
        this.waves(dt);
        this.moveBalloons(time, dt);
        this.bossLogic(time);
        this.passive(dt);
        this.comboDecay(performance.now());
        this.clutchCheck(performance.now());
      }
      this.towers.update(time, dt, gw, run);
      this.parts.update(dt); this.floats.update(dt); this.drawBolts(dt); this.rings.update(dt); this.fadeScorch(dt); this.updatePicks(delta); this.drawStrikes(delta); this.drawRays(delta); this.updateOrbs(delta, dt);
      this.flyers.update(dt, function () { TD.emit('coinarrive'); });
      if (!run && this.over) this.moveBalloons(time, 0);
      this.jsMs += (performance.now() - t0 - this.jsMs) * 0.05;
      if (this.dbg && time - this.dbgAt > 500) {
        this.dbgAt = time;
        this.dbg.textContent = 'FPS ' + TD.Quality.fps.toFixed(0) + ' | JS ' + this.jsMs.toFixed(2) + 'ms | 氣球 ' +
          this.activeCount() + ' | 畫質 ' + TD.Quality.level + ' | 波 ' + S.wave + ' | 連擊 ' + S.combo;
      }
    }
  }
  TD.Battle = Battle;
})();
