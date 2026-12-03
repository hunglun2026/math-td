/* 塔與子彈：一點即蓋／升級；索敵 120ms 一次並錯開；子彈鎖定必中（不用物理引擎）。 */
(function () {
  var TD = window.TD = window.TD || {};
  var C = TD.CFG, M = TD.MAP;
  var TXT = { fontFamily: '"Noto Sans TC", sans-serif', fontSize: '20px', fontStyle: '900', color: '#fff', stroke: '#4a3a99', strokeThickness: 5 };

  TD.Towers = function (scene) {
    this.s = scene; this.dirty = true;
    this.pads = []; this.bullets = [];
    var self = this;
    M.pads.forEach(function (pt, i) {
      var x = pt[0], y = pt[1];
      var p = {
        id: i, x: x, y: y, lvl: 0, nextShot: 0, scanAt: 0, target: null, tgen: 0, kick: 0, shake: 0, key: '',
        ring: scene.add.image(x, y, 'a', 'ring').setScale(0.62).setDepth(2),
        img: scene.add.image(x, y + 10, 'a', 'tower1').setOrigin(0.5, 0.8).setDepth(10 + y / 1000).setVisible(false),
        coin: scene.add.image(x - 24, y + 40, 'a', 'coin').setScale(0.42).setDepth(12),
        label: scene.add.text(x + 14, y + 40, '', TXT).setOrigin(0.5).setDepth(12),
        zone: scene.add.zone(x, y, 96, 90).setDepth(13).setInteractive()
      };
      p.zone.on('pointerdown', function () { self.tap(i); });
      self.pads.push(p);
    });
    for (var k = 0; k < 40; k++) {
      this.bullets.push({
        on: false, t: 0, dur: 150, sx: 0, sy: 0, tg: null, gen: 0, dmg: 1,
        img: scene.add.image(0, 0, 'a', 'dot').setDepth(45).setVisible(false)
      });
    }
  };

  TD.Towers.prototype.reset = function () {
    this.pads.forEach(function (p) {
      p.lvl = 0; p.target = null; p.kick = 0; p.shake = 0; p.key = '';
      p.img.setVisible(false);
    });
    this.bullets.forEach(function (b) { b.on = false; b.img.setVisible(false); });
    this.dirty = true;
  };

  TD.Towers.prototype.costOf = function (p) {
    return p.lvl === 0 ? C.buildCost : (p.lvl < 3 ? C.upCost[p.lvl - 1] : 0);
  };

  TD.Towers.prototype.tap = function (i) {
    var S = TD.state;
    if (!S.running || S.paused) return;
    TD.audio.unlock();
    var p = this.pads[i], cost = this.costOf(p);
    if (!cost) return;
    if (!TD.spend(cost)) { p.shake = 1; this.dirty = true; TD.audio.deny(); TD.emit('deny'); return; }
    var first = p.lvl === 0;
    p.lvl++;
    this.show(p);
    p.kick = 1.6;
    var fx = this.s.parts;
    fx.burst(p.x, p.y - 10, first ? 10 : 16, 0xffd23f, 150, 'star');
    fx.burst(p.x, p.y - 10, 8, 0xb79cff, 120, 'dot');
    if (p.lvl === 3) fx.burst(p.x, p.y - 30, 14, 0xffffff, 190, 'star');
    if (first) { S.built++; TD.audio.build(); TD.emit('built'); } else { TD.audio.upgrade(); TD.emit('upgrade'); }
    this.dirty = true;
  };

  TD.Towers.prototype.show = function (p) {
    p.img.setFrame('tower' + p.lvl).setVisible(true);
    p.base = C.towerH[p.lvl - 1] / p.img.height;
    p.img.setScale(p.base);
  };

  TD.Towers.prototype.inRange = function (p, b, r) {
    var dx = b.img.x - p.x, dy = b.img.y - p.y;
    return dx * dx + dy * dy <= r * r;
  };
  function overkill(b) { return b.type !== 'boss' && b.pend >= b.layers; }

  TD.Towers.prototype.scan = function (p, r) {
    var best = null, bs = -1, list = this.s.balloons;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!b.active || overkill(b) || b.s <= 0 || !this.inRange(p, b, r)) continue;
      if (b.s > bs) { bs = b.s; best = b; }
    }
    return best;
  };

  TD.Towers.prototype.fire = function (p, tg, cfg) {
    var k, bl = null;
    for (k = 0; k < this.bullets.length; k++) if (!this.bullets[k].on) { bl = this.bullets[k]; break; }
    if (!bl) return false;
    bl.on = true; bl.t = 0; bl.dur = 150; bl.sx = p.x; bl.sy = p.y - 46; bl.tg = tg; bl.gen = tg.gen; bl.dmg = cfg.dmg;
    bl.img.setTint(cfg.shot).setScale(0.55 + 0.1 * p.lvl).setPosition(bl.sx, bl.sy).setVisible(true);
    tg.pend += cfg.dmg;
    p.kick = 1;
    return true;
  };

  TD.Towers.prototype.update = function (time, dt, gw, canShoot) {
    var S = TD.state, heat = C.heat[TD.heatTier()], i;
    var tint = S.coins;
    for (i = 0; i < this.pads.length; i++) {
      var p = this.pads[i], cost = this.costOf(p), can = cost > 0 && S.coins >= cost;
      // 圓台：買得起就發金光呼吸，買不起變淡
      p.ring.setTint(cost === 0 ? 0x9fe8ff : (can ? 0xffd23f : 0xffffff))
        .setAlpha(cost === 0 ? 0.2 : (can ? 0.62 + 0.3 * gw : 0.32));
      if (p.shake > 0) { p.shake = Math.max(0, p.shake - dt * 0.004); p.ring.x = p.x + Math.sin(time * 0.06) * p.shake * 6; }
      else p.ring.x = p.x;
      if (p.lvl > 0) {
        if (p.kick > 0) p.kick = Math.max(0, p.kick - dt * 0.006);
        var k = p.kick;
        p.img.setScale(p.base * (1 - k * 0.07), p.base * (1 + k * 0.1));
        p.img.y = p.y + 10 + Math.sin(time * 0.003 + p.id * 1.9) * 1.6;
        if (canShoot && time >= p.nextShot) {
          var cfg = C.tower[p.lvl - 1], tg = p.target;
          if (!(tg && tg.active && tg.gen === p.tgen && !overkill(tg) && this.inRange(p, tg, cfg.range))) {
            if (time < p.scanAt) continue;
            p.scanAt = time + 120 + p.id * 15;
            tg = this.scan(p, cfg.range);
            p.target = tg; p.tgen = tg ? tg.gen : 0;
          }
          if (tg && this.fire(p, tg, cfg)) p.nextShot = time + cfg.every * heat;
          else p.nextShot = time + 80;
        }
      }
    }
    this.updateBullets(dt);
    if (this.dirty) this.refreshLabels();
  };

  TD.Towers.prototype.updateBullets = function (dt) {
    for (var i = 0; i < this.bullets.length; i++) {
      var b = this.bullets[i];
      if (!b.on) continue;
      b.t += dt;
      var tg = b.tg;
      if (b.t >= b.dur) {
        b.on = false; b.img.setVisible(false);
        tg.pend = Math.max(0, tg.pend - b.dmg);
        if (tg.active && tg.gen === b.gen) this.s.damage(tg, b.dmg);
        continue;
      }
      var e = b.t / b.dur;
      b.img.x = b.sx + (tg.img.x - b.sx) * e;
      b.img.y = b.sy + (tg.img.y - b.sy) * e;
    }
  };

  TD.Towers.prototype.refreshLabels = function () {
    this.dirty = false;
    var S = TD.state;
    for (var i = 0; i < this.pads.length; i++) {
      var p = this.pads[i], cost = this.costOf(p), can = S.coins >= cost;
      var key = p.lvl + '|' + (can ? 1 : 0);
      if (key === p.key) continue;
      p.key = key;
      if (!cost) { p.label.setVisible(false); p.coin.setVisible(false); continue; }
      p.label.setVisible(true).setText((p.lvl ? '▲' : '') + cost).setColor(can ? '#ffffff' : '#ffc2cb');
      p.coin.setVisible(true).setAlpha(can ? 1 : 0.6);
    }
  };
})();
