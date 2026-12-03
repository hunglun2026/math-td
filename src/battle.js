/* 戰場主場景：地圖、出怪節奏、氣球、Boss、獎勵動畫。
 * 氣球沿路徑進度 s 移動（無物理引擎）；多層氣球用「剝皮換色」，一顆只有一個圖。 */
(function () {
  var TD = window.TD = window.TD || {};
  var C = TD.CFG, M = TD.MAP;
  var PATH = M.path, N = PATH.length, CUM = [0], i;
  for (i = 1; i < N; i++) CUM[i] = CUM[i - 1] + Math.hypot(PATH[i][0] - PATH[i - 1][0], PATH[i][1] - PATH[i - 1][1]);
  var TOTAL = CUM[N - 1];

  class Battle extends Phaser.Scene {
    constructor() { super('battle'); }

    preload() {
      this.load.image('mapimg', 'assets/map.webp?v=' + TD.ASSET_V);
      this.load.image('atlasimg', 'assets/atlas.webp?v=' + TD.ASSET_V);
    }

    create() {
      var self = this;
      this.textures.addAtlas('a', this.textures.get('atlasimg').getSourceImage(), TD.ATLAS);
      this.add.image(270, 360, 'mapimg').setDisplaySize(C.W, C.H).setDepth(0);
      this.ambient = new TD.Ambient(this);
      this.towers = new TD.Towers(this);
      this.parts = new TD.Particles(this, 64, 50);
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
      this.add.image(270, 360, 'a', 'vignette').setDisplaySize(C.W, C.H).setDepth(58).setAlpha(0.5);

      this.input.addPointer(2);
      TD.Quality.onChange(function (lv) { self.parts.limit = [64, 40, 20, 8][lv]; });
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
    startRun() {
      this.balloons.forEach(function (b) { b.active = false; b.slowOn = false; b.img.setVisible(false); b.shadow.setVisible(false); });
      this.bolts.forEach(function (b) { b.life = 0; });
      this.crowns.forEach(function (c) { c.used = false; c.img.setVisible(false); });
      this.towers.reset();
      this.parts.clear(); this.floats.clear(); this.flyers.clear();
      this.shield.setVisible(false); this.bossBar.clear(); this.boss = null;
      this.ambient.setWave(1, true);
      this.waveIdx = -1; this.clock = 0; this.startAt = C.firstWaveMs;
      this.lastTier = 0; this.over = false;
      TD.state.running = true;
      TD.state.wave = 0;
      TD.emit('hud');
    }

    /* ---- 出怪節奏 ---- */
    startWave(n) {
      var W = C.waves[n], list = [], t = 0;
      W.groups.forEach(function (g) {
        for (var k = 0; k < g.count; k++) { list.push({ t: t, type: 'n', layer: g.layer }); t += g.gap; }
        t += 1200;
      });
      if (W.lucky) list.push({ t: 3000, type: 'lucky', layer: 2 });
      if (W.boss) list.push({ t: 1800, type: 'boss', layer: 1 });
      list.sort(function (a, b) { return a.t - b.t; });
      this.list = list; this.si = 0; this.wc = 0; this.waveIdx = n;
      this.lastT = list[list.length - 1].t;
      TD.state.wave = n + 1;
      this.ambient.setWave(n + 1);
      TD.emit('wave', { n: n + 1, total: C.waves.length, boss: !!W.boss });
    }

    waves(dt) {
      if (this.waveIdx < 0) {
        if (this.clock >= this.startAt) this.startWave(0);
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
          if (this.wc >= this.lastT + C.waveGap) this.startWave(this.waveIdx + 1);
        } else if (this.activeCount() === 0) this.finish(true);
      }
    }

    activeCount() {
      var c = 0;
      for (var k = 0; k < this.balloons.length; k++) if (this.balloons[k].active) c++;
      return c;
    }

    /* ---- 氣球 ---- */
    spawn(type, layer) {
      var b = null, k;
      for (k = 0; k < this.balloons.length; k++) if (!this.balloons[k].active) { b = this.balloons[k]; break; }
      if (!b) return false;         // 池子滿了：回傳 false，讓出怪稍後再試，不能憑空少一顆
      b.active = true; b.gen++; b.type = type; b.s = 0; b.idx = 0; b.pend = 0; b.sq = 0; b.stunUntil = 0;
      b.slowOn = false; b.slowUntil = 0; b.slowMul = 1;
      if (type === 'boss') {
        b.layers = 1; b.hp = b.maxHp = C.boss.hp; b.base = 0.64; b.shieldOn = true; b.reopenAt = 0;
        b.img.setFrame('boss').clearTint().setOrigin(0.5, 0.5);
        this.boss = b;
        TD.quiz.requestWeak();
        TD.audio.shield();
        this.cameras.main.shake(300, 0.006);
        TD.emit('boss');
      } else if (type === 'lucky') {
        b.layers = 2; b.base = 0.64;
        b.img.setFrame('balloon').setTint(0xffc83d).setOrigin(0.5, 0.6);
      } else {
        b.layers = layer; b.base = 0.5;
        b.img.setFrame('balloon').setTint(C.layerTint[layer]).setOrigin(0.5, 0.6);
      }
      b.img.setPosition(PATH[0][0], PATH[0][1]).setScale(b.base).setAlpha(1).setVisible(true).setActive(true);
      var ss = type === 'boss' ? 0.62 : 0.26 * (b.base / 0.5);
      b.shadow.setScale(ss, ss * 0.6).setVisible(true);
      return true;
    }

    moveBalloons(time, dt) {
      var d = dt * 0.001;
      for (var k = 0; k < this.balloons.length; k++) {
        var b = this.balloons[k];
        if (!b.active) continue;
        var sp = b.type === 'boss' ? C.boss.speed : (b.type === 'lucky' ? C.lucky.speed : C.layerSpeed[b.layers]);
        if (b.type === 'boss' && time < b.stunUntil) sp = 0;
        if (b.slowOn) {
          if (time >= b.slowUntil) { b.slowOn = false; this.retint(b); } else sp *= b.slowMul;
        }
        b.s += sp * d;
        if (b.s >= TOTAL) { this.leak(b); continue; }
        while (b.idx < N - 2 && CUM[b.idx + 1] < b.s) b.idx++;
        var t = (b.s - CUM[b.idx]) / (CUM[b.idx + 1] - CUM[b.idx]);
        var x = PATH[b.idx][0] + (PATH[b.idx + 1][0] - PATH[b.idx][0]) * t;
        var y = PATH[b.idx][1] + (PATH[b.idx + 1][1] - PATH[b.idx][1]) * t;
        var img = b.img;
        img.setPosition(x, y);
        img.rotation = Math.sin(time * 0.005 + b.phase) * (b.type === 'boss' ? 0.04 : 0.09);
        if (b.sq > 0) b.sq = Math.max(0, b.sq - dt * 0.006);
        img.setScale(b.base * (1 + b.sq * 0.28), b.base * (1 - b.sq * 0.2));
        b.shadow.setPosition(x + 6, y + (b.type === 'boss' ? 44 : 26));
        if (b.crown) b.crown.img.setPosition(x, y - 46 * b.base / 0.5);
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
        TD.audio.pop();
        TD.addCoins(C.popCoin);
        if (b.layers <= 0) { this.kill(b); return; }
        this.retint(b);
      }
    }

    /* ---- 特殊攻擊：減速、濺射、連鎖 ---- */
    retint(b) {
      if (b.type === 'boss') return;
      var c = b.type === 'lucky' ? 0xffc83d : C.layerTint[b.layers];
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
    explode(x, y, cfg) {
      var r2 = cfg.splash * cfg.splash;
      this.parts.burst(x, y, 10, 0xff9a4d, 170, 'dot');
      this.parts.burst(x, y, 4, 0xffe27a, 130, 'star');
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
      bo.col = col; bo.life = 150;
      bo.x[n] = px; bo.y[n] = py; n++;
      for (k = 0; k < list.length && n < 13; k++) {
        var tx = list[k].img.x, ty = list[k].img.y;
        bo.x[n] = (px + tx) / 2 + (Math.random() - 0.5) * 16; bo.y[n] = (py + ty) / 2 + (Math.random() - 0.5) * 16; n++;
        bo.x[n] = tx; bo.y[n] = ty; n++;
        px = tx; py = ty;
      }
      bo.n = n;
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
        g.lineStyle(5, b.col, 0.5 * a).beginPath().moveTo(b.x[0], b.y[0]);
        for (k = 1; k < b.n; k++) g.lineTo(b.x[k], b.y[k]);
        g.strokePath();
        g.lineStyle(2, 0xffffff, a).beginPath().moveTo(b.x[0], b.y[0]);
        for (k = 1; k < b.n; k++) g.lineTo(b.x[k], b.y[k]);
        g.strokePath();
      }
      return any;
    }

    kill(b) {
      if (b.type === 'lucky') {
        TD.addCoins(C.lucky.bonus);
        this.parts.burst(b.img.x, b.img.y, 16, 0xffd23f, 200, 'star');
        this.floats.spawn(b.img.x, b.img.y - 20, '+' + C.lucky.bonus, '#ffe27a', 30);
        TD.audio.upgrade();
      }
      this.release(b);
    }
    release(b) {
      b.active = false; b.img.setVisible(false); b.shadow.setVisible(false);
      if (b.crown) { b.crown.used = false; b.crown.img.setVisible(false); b.crown = null; }
    }

    leak(b) {
      var n = b.type === 'boss' ? TD.state.lives : b.layers;   // Boss 突破＝直接失敗
      if (b.type === 'boss') { this.boss = null; this.shield.setVisible(false); this.bossBar.clear(); }
      this.release(b);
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
      if (!b.shieldOn && time >= b.reopenAt) {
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
      TD.audio.boom();
      this.boss = null; this.shield.setVisible(false); this.bossBar.clear();
      this.release(b);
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
          TD.emit('tier', res.tier);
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
        if (b.active && !b.crown && b.type === 'n' && (!best || b.s > best.s)) best = b;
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
        if (b.active && b.type !== 'boss' && (TOTAL - b.s) / C.layerSpeed[b.layers || 1] < 3 && b.s > TOTAL * 0.6) urgent = true;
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
      TD.quiz.stop();
      TD.audio.music(false);
      TD.audio[won ? 'win' : 'alert']();
      TD.emit('end', { won: won });
    }

    /* ---- 每幀 ---- */
    update(time, delta) {
      var t0 = performance.now(), S = TD.state, dt = Math.min(delta, 50) * TD.SPEED;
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
        this.comboDecay(performance.now());
        this.clutchCheck(performance.now());
      }
      this.towers.update(time, dt, gw, run);
      this.parts.update(dt); this.floats.update(dt); this.drawBolts(dt);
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
