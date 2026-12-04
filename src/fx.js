/* 特效池與效能監控。戰鬥中不 new、不 destroy，全部預先建好重複使用。 */
(function () {
  var TD = window.TD = window.TD || {};

  /* 粒子：共用主圖集的 dot／star，環狀覆寫，降級時只改 limit */
  TD.Particles = function (scene, n, depth) {
    this.n = n; this.cur = 0; this.limit = n;
    this.img = [];
    for (var i = 0; i < n; i++) {
      this.img.push(scene.add.image(0, 0, 'a', 'dot').setDepth(depth).setVisible(false).setActive(false));
    }
    this.vx = new Float32Array(n); this.vy = new Float32Array(n);
    this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.s0 = new Float32Array(n); this.s1 = new Float32Array(n); this.g = new Float32Array(n);
  };
  TD.Particles.prototype.spawn = function (x, y, vx, vy, life, s0, s1, tint, frame, g) {
    if (this.limit <= 0) return;
    var i = this.cur; this.cur = (this.cur + 1) % this.limit;
    this.img[i].setFrame(frame || 'dot').setPosition(x, y).setTint(tint).setAlpha(1)
      .setScale(s0).setVisible(true).setActive(true);
    this.vx[i] = vx; this.vy[i] = vy; this.life[i] = life; this.max[i] = life;
    this.s0[i] = s0; this.s1[i] = s1; this.g[i] = g || 0;
  };
  TD.Particles.prototype.burst = function (x, y, count, tint, speed, frame) {
    for (var k = 0; k < count; k++) {
      var a = Math.random() * 6.283, v = speed * (0.4 + Math.random() * 0.8);
      this.spawn(x, y, Math.cos(a) * v, Math.sin(a) * v - 20, 380 + Math.random() * 200,
        0.5 + Math.random() * 0.3, 0.05, tint, frame, 260);
    }
  };
  TD.Particles.prototype.update = function (dt) {
    var d = dt * 0.001;
    for (var i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      var im = this.img[i];
      if (this.life[i] <= 0) { im.setVisible(false).setActive(false); continue; }
      this.vy[i] += this.g[i] * d;
      im.x += this.vx[i] * d; im.y += this.vy[i] * d;
      var r = this.life[i] / this.max[i];
      im.setAlpha(r < 0.5 ? r * 2 : 1).setScale(this.s1[i] + (this.s0[i] - this.s1[i]) * r);
    }
  };
  TD.Particles.prototype.clear = function () {
    for (var i = 0; i < this.n; i++) { this.life[i] = 0; this.img[i].setVisible(false).setActive(false); }
  };

  /* 衝擊波圈：一支 Graphics 重畫，池子重複使用（爆炸、命中、發射閃光用） */
  TD.Rings = function (scene, n, depth) {
    this.g = scene.add.graphics().setDepth(depth); this.n = n; this.cur = 0; this.r = [];
    for (var i = 0; i < n; i++) this.r.push({ life: 0, max: 1, x: 0, y: 0, r0: 0, r1: 0, col: 0, w: 2 });
  };
  TD.Rings.prototype.spawn = function (x, y, r0, r1, col, life, w) {
    if (TD.Quality.level >= 3) return;
    var o = this.r[this.cur]; this.cur = (this.cur + 1) % this.n;
    o.x = x; o.y = y; o.r0 = r0; o.r1 = r1; o.col = col; o.life = o.max = life; o.w = w || 3;
  };
  TD.Rings.prototype.update = function (dt) {
    var g = this.g.clear();
    for (var i = 0; i < this.n; i++) {
      var o = this.r[i];
      if (o.life <= 0) continue;
      o.life -= dt;
      if (o.life <= 0) continue;
      var p = 1 - o.life / o.max, e = 1 - (1 - p) * (1 - p);
      g.lineStyle(o.w * (1 - p * 0.6), o.col, 1 - p).strokeCircle(o.x, o.y, o.r0 + (o.r1 - o.r0) * e);
    }
  };
  TD.Rings.prototype.clear = function () { for (var i = 0; i < this.n; i++) this.r[i].life = 0; this.g.clear(); };

  /* 飄字：預先建好 Text，答題得分、連擊用 */
  TD.Floaters = function (scene, n, depth) {
    this.n = n; this.cur = 0; this.t = [];
    for (var i = 0; i < n; i++) {
      this.t.push(scene.add.text(0, 0, '', {
        fontFamily: '"Noto Sans TC", sans-serif', fontSize: '24px', fontStyle: '900',
        color: '#fff', stroke: '#5b3fb3', strokeThickness: 5
      }).setOrigin(0.5).setDepth(depth).setVisible(false));
    }
    this.life = new Float32Array(n); this.max = new Float32Array(n);
  };
  TD.Floaters.prototype.spawn = function (x, y, str, color, size) {
    var i = this.cur; this.cur = (this.cur + 1) % this.n;
    this.t[i].setText(str).setColor(color || '#fff').setFontSize(size || 24)
      .setPosition(x, y).setAlpha(1).setScale(0.5).setVisible(true);
    this.life[i] = this.max[i] = 900;
  };
  TD.Floaters.prototype.update = function (dt) {
    for (var i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      var t = this.t[i];
      if (this.life[i] <= 0) { t.setVisible(false); continue; }
      var p = 1 - this.life[i] / this.max[i];
      t.y -= dt * 0.045;
      t.setScale(p < 0.15 ? 0.5 + p / 0.15 * 0.7 : 1.2 - Math.min(0.2, (p - 0.15) * 0.3));
      t.setAlpha(p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1);
    }
  };
  TD.Floaters.prototype.clear = function () {
    for (var i = 0; i < this.n; i++) { this.life[i] = 0; this.t[i].setVisible(false); }
  };

  /* 金幣飛向左上角：視覺回饋，金幣數字本身已即時更新 */
  TD.Flyers = function (scene, n, depth) {
    this.n = n; this.cur = 0; this.img = [];
    for (var i = 0; i < n; i++) this.img.push(scene.add.image(0, 0, 'a', 'coin').setDepth(depth).setVisible(false).setScale(0.55));
    this.t = new Float32Array(n); this.dur = new Float32Array(n); this.delay = new Float32Array(n);
    this.x0 = new Float32Array(n); this.y0 = new Float32Array(n);
    this.x1 = new Float32Array(n); this.y1 = new Float32Array(n);
    this.on = new Uint8Array(n);
  };
  TD.Flyers.prototype.spawn = function (x0, y0, x1, y1, delay, dur) {
    var i = this.cur; this.cur = (this.cur + 1) % this.n;
    this.x0[i] = x0; this.y0[i] = y0; this.x1[i] = x1; this.y1[i] = y1;
    this.t[i] = 0; this.delay[i] = delay; this.dur[i] = dur; this.on[i] = 1;
    this.img[i].setPosition(x0, y0).setVisible(false);
  };
  TD.Flyers.prototype.update = function (dt, onArrive) {
    for (var i = 0; i < this.n; i++) {
      if (!this.on[i]) continue;
      this.t[i] += dt;
      var t = this.t[i] - this.delay[i];
      if (t < 0) continue;
      var im = this.img[i];
      if (t >= this.dur[i]) { this.on[i] = 0; im.setVisible(false); if (onArrive) onArrive(); continue; }
      var p = t / this.dur[i], e = p * p * (3 - 2 * p);
      im.setVisible(true);
      im.x = this.x0[i] + (this.x1[i] - this.x0[i]) * e + Math.sin(p * 3.14) * 28;
      im.y = this.y0[i] + (this.y1[i] - this.y0[i]) * e;
      im.setScale(0.55 * (1 - 0.35 * p));
    }
  };
  TD.Flyers.prototype.clear = function () {
    for (var i = 0; i < this.n; i++) { this.on[i] = 0; this.img[i].setVisible(false); }
  };

  /* 效能監控：2 秒平均 FPS，連續兩次低於門檻才降級，回升要穩定 15 秒（防止來回閃） */
  TD.Quality = {
    level: 0, fps: 60, frames: 0, t: 0, low: 0, lastDown: 0, lock: false, cbs: [],
    onChange: function (fn) { this.cbs.push(fn); },
    set: function (lv) {
      if (lv === this.level) return;
      this.level = lv;
      for (var i = 0; i < this.cbs.length; i++) this.cbs[i](lv);
    },
    tick: function (rawDelta, now) {
      this.frames++; this.t += rawDelta;
      if (this.t < 2000) return;
      this.fps = this.frames * 1000 / this.t;
      this.frames = 0; this.t = 0;
      if (this.lock) return;
      var th = [48, 38, 28][this.level];
      if (th && this.fps < th) {
        if (++this.low >= 2) { this.low = 0; this.lastDown = now; this.set(this.level + 1); }
      } else {
        this.low = 0;
        if (this.level > 0 && this.fps > 56 && now - this.lastDown > 15000) { this.lastDown = now; this.set(this.level - 1); }
      }
    }
  };
})();
