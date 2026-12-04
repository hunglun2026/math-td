/* 塔與子彈：空台點一下彈出選塔選單，已蓋的塔點一下升級。
 * 四種塔：單體／減速／濺射／連鎖。索敵 120ms 一次並錯開；子彈鎖定必中（不用物理引擎）。 */
(function () {
  var TD = window.TD = window.TD || {};
  var C = TD.CFG, W = C.W;
  var MAXPADS = 16;
  var FONT = '"Noto Sans TC", sans-serif';
  var TXT = { fontFamily: FONT, fontSize: '20px', fontStyle: '900', color: '#fff', stroke: '#4a3a99', strokeThickness: 5 };
  var MTXT = { fontFamily: FONT, fontSize: '14px', fontStyle: '900', color: '#fff', stroke: '#4a3a99', strokeThickness: 4 };
  var NTXT = { fontFamily: FONT, fontSize: '11px', fontStyle: '700', color: '#4a3a99' };
  var SLOT_W = 64, SLOT_H = 88, GAP = 8;

  TD.Towers = function (scene) {
    this.s = scene; this.dirty = true;
    this.pads = []; this.bullets = [];
    var self = this;
    for (var pi = 0; pi < MAXPADS; pi++) (function (i) {
      var x = 0, y = 0;
      var p = {
        id: i, x: x, y: y, lvl: 0, spent: 0, frozenUntil: 0, on: false, type: 0, nextShot: 0, scanAt: 0, target: null, tgen: 0, kick: 0, shake: 0, key: '', base: 1,
        plate: scene.add.image(x, y, 'a', 'plate').setScale(0.74).setDepth(1.6),
        ring: scene.add.image(x, y, 'a', 'ring').setScale(0.62).setDepth(2),
        glow: scene.add.image(x, y - 22, 'a', 'dot').setDepth(9).setBlendMode(Phaser.BlendModes.ADD).setVisible(false),
        img: scene.add.image(x, y + 10, 'a', 'tower1').setOrigin(0.5, 0.8).setDepth(10 + y / 1000).setVisible(false),
        coin: scene.add.image(x - 24, y + 40, 'a', 'coin').setScale(0.42).setDepth(12),
        label: scene.add.text(x + 14, y + 40, '', TXT).setOrigin(0.5).setDepth(12),
        zone: scene.add.zone(x, y, 96, 90).setDepth(13).setInteractive(),
        pips: []
      };
      for (var q = 0; q < C.maxLevel; q++) {      // 等級星星：蓋好後顯示在底座下方，幾顆就是幾級
        p.pips.push(scene.add.image(x + (q - (C.maxLevel - 1) / 2) * 11, y + 27, 'a', 'star').setScale(0.2).setTint(0xffd23f).setDepth(12).setVisible(false));
      }
      p.zone.on('pointerdown', function () { self.tap(i); });
      self.pads.push(p);
    })(pi);
    for (var k = 0; k < 48; k++) {
      this.bullets.push({
        on: false, t: 0, dur: 150, sx: 0, sy: 0, tg: null, gen: 0, kind: 'single', cfg: null, ti: 0, lv: 1, col: 0xffffff, trailT: 0, spin: 0,
        img: scene.add.image(0, 0, 'a', 'dot').setDepth(45).setVisible(false),
        glow: scene.add.image(0, 0, 'a', 'dot').setDepth(44).setBlendMode(Phaser.BlendModes.ADD).setVisible(false)
      });
    }
    this.buildMenu(); this.buildTMenu();
    scene.input.on('pointerdown', function (ptr, over) {
      if (over.length === 0) { if (self.menu.open) self.closeMenu(); if (self.tmenu.open) self.closeTMenu(); }
    });
  };

  /* 換關：把前 n 個塔位擺到該關地圖的位置，其餘收起來 */
  TD.Towers.prototype.setMap = function (m) {
    this.closeMenu(); this.closeTMenu();
    for (var i = 0; i < this.pads.length; i++) {
      var p = this.pads[i], pt = m.pads[i], on = !!pt;
      p.on = on;
      p.plate.setVisible(on); p.ring.setVisible(on); p.coin.setVisible(on); p.label.setVisible(on);
      var rf = 'ring' + (TD.level ? TD.level.ring : 0);               // 該關的符文圈圖（圖集有才換）
      if (this.s.textures.getFrame('a', rf)) { p.ring.setFrame(rf); p.plate.setVisible(false); }
      else { p.ring.setFrame('ring'); }
      p.zone.input.enabled = on;
      if (!on) { p.img.setVisible(false); p.glow.setVisible(false); p.pips.forEach(function (st) { st.setVisible(false); }); continue; }
      var x = pt[0], y = pt[1], q;
      p.x = x; p.y = y;
      p.plate.setPosition(x, y); p.ring.setPosition(x, y);
      p.glow.setPosition(x, y - 22); p.img.setPosition(x, y + 10);
      p.coin.setPosition(x - 24, y + 40); p.label.setPosition(x + 14, y + 40);
      p.zone.setPosition(x, y);
      for (q = 0; q < p.pips.length; q++) p.pips[q].setPosition(x + (q - (C.maxLevel - 1) / 2) * 11, y + 27);
    }
  };
  TD.Towers.prototype.reset = function () {
    this.closeMenu();
    this.pads.forEach(function (p) {
      p.spent = 0; p.frozenUntil = 0; p.img.clearTint();
      p.lvl = 0; p.type = 0; p.target = null; p.kick = 0; p.shake = 0; p.key = ''; p.nextShot = 0;
      p.img.setVisible(false); p.glow.setVisible(false);
      p.pips.forEach(function (st) { st.setVisible(false); });
    });
    this.bullets.forEach(function (b) { b.on = false; b.img.setVisible(false); });
    this.dirty = true;
  };

  /* ---------- 選塔選單 ---------- */
  TD.Towers.prototype.buildMenu = function () {
    var s = this.s, self = this, n = C.towers.length;
    var m = this.menu = { open: false, pad: null, t: 0, x0: 0, y0: 0, slots: [] };
    m.bg = s.add.graphics().setDepth(70).setVisible(false);
    for (var i = 0; i < n; i++) {
      (function (i) {
        var sl = {
          icon: s.add.image(0, 0, 'a', C.towers[i].frames[0]).setDepth(72).setVisible(false),
          cost: s.add.text(0, 0, '', MTXT).setOrigin(0.5).setDepth(72).setVisible(false),
          name: s.add.text(0, 0, C.towers[i].name, NTXT).setOrigin(0.5).setDepth(72).setVisible(false),
          coin: s.add.image(0, 0, 'a', 'coin').setScale(0.34).setDepth(72).setVisible(false),
          zone: s.add.zone(0, 0, SLOT_W, SLOT_H).setDepth(73).setInteractive()
        };
        sl.zone.input.enabled = false;
        sl.zone.on('pointerdown', function () { self.buildType(i); });
        m.slots.push(sl);
      })(i);
    }
  };

  TD.Towers.prototype.openMenu = function (p) {
    var m = this.menu, n = C.towers.length, total = SLOT_W * n + GAP * (n - 1) + 16;
    m.open = true; m.pad = p; m.t = 0;
    m.x0 = Math.max(6, Math.min(W - 6 - total, p.x - total / 2));
    m.y0 = p.y - 138 >= 66 ? p.y - 138 : p.y + 62;
    var g = m.bg.clear().setVisible(true);
    g.fillStyle(0x2c2a55, 0.18).fillRoundedRect(m.x0 + 2, m.y0 + 5, total, SLOT_H + 16, 16);
    g.fillStyle(0xffffff, 0.97).fillRoundedRect(m.x0, m.y0, total, SLOT_H + 16, 16);
    g.lineStyle(3, 0xcdbbff, 1).strokeRoundedRect(m.x0, m.y0, total, SLOT_H + 16, 16);
    for (var i = 0; i < n; i++) {
      var sl = m.slots[i], cx = m.x0 + 8 + SLOT_W / 2 + i * (SLOT_W + GAP), cy = m.y0 + 8 + SLOT_H / 2;
      var fr = sl.icon.scene.textures.getFrame('a', C.towers[i].frames[0]);
      sl.icon.setPosition(cx, cy - 12).setScale(44 / fr.height).setVisible(true);
      sl.name.setPosition(cx, cy + 14).setVisible(true);
      sl.coin.setPosition(cx - 14, cy + 32).setVisible(true);
      sl.cost.setPosition(cx + 6, cy + 32).setText(C.towers[i].cost).setVisible(true);
      sl.zone.setPosition(cx, cy); sl.zone.input.enabled = true;
    }
    this.refreshMenu();
    TD.audio.unlock();
    TD.emit('menu', true);
  };
  TD.Towers.prototype.refreshMenu = function () {
    var m = this.menu;
    if (!m.open) return;
    for (var i = 0; i < m.slots.length; i++) {
      var can = TD.state.coins >= C.towers[i].cost, sl = m.slots[i];
      sl.cost.setColor(can ? '#ffffff' : '#ffb0bb');
      sl.icon.setAlpha(can ? 1 : 0.5);
      sl.coin.setAlpha(can ? 1 : 0.6);
    }
  };
  TD.Towers.prototype.closeMenu = function () {
    var m = this.menu;
    if (!m.open) return;
    m.open = false; m.pad = null; m.bg.setVisible(false);
    m.slots.forEach(function (sl) {
      sl.icon.setVisible(false); sl.cost.setVisible(false); sl.name.setVisible(false); sl.coin.setVisible(false);
      sl.zone.input.enabled = false;
    });
    TD.emit('menu', false);
  };
  TD.Towers.prototype.menuSlotPos = function (i) {     // 測試用：選單第 i 格的戰場座標
    var s = this.menu.slots[i];
    return { x: s.zone.x, y: s.zone.y };
  };

  /* ---------- 蓋塔／升級 ---------- */
  TD.Towers.prototype.costOf = function (p) {
    return p.lvl > 0 && p.lvl < C.maxLevel ? C.towers[p.type].up[p.lvl - 1] : 0;
  };
  TD.Towers.prototype.cfgOf = function (p) { return C.towers[p.type].tiers[p.lvl - 1]; };

  TD.Towers.prototype.tap = function (i) {
    var S = TD.state;
    if (!S.running || S.paused) return;
    TD.audio.unlock();
    var p = this.pads[i];
    if (p.lvl === 0) {
      if (this.menu.open && this.menu.pad === p) this.closeMenu(); else this.openMenu(p);
      return;
    }
    this.closeMenu();
    if (this.tmenu.open && this.tmenu.pad === p) this.closeTMenu(); else this.openTMenu(p);
  };
  TD.Towers.prototype.upgrade = function (p) {
    var cost = this.costOf(p);
    if (!cost) return;
    if (!TD.spend(cost)) { this.deny(p); return; }
    p.spent += cost;
    p.lvl++;
    this.show(p);
    p.kick = 1.6;
    this.celebrate(p, false);
    TD.audio.upgrade(p.lvl); TD.emit('upgrade');
    this.dirty = true;
  };
  TD.Towers.prototype.sell = function (p) {
    var back = Math.floor(p.spent * 0.8);
    TD.addCoins(back);
    this.s.floats.spawn(p.x, p.y - 40, '+' + back, '#ffe27a', 28);
    this.s.parts.burst(p.x, p.y - 10, 12, 0xffd23f, 150, 'star');
    p.lvl = 0; p.type = 0; p.spent = 0; p.target = null; p.frozenUntil = 0; p.key = '';
    p.img.clearTint().setVisible(false); p.glow.setVisible(false);
    p.pips.forEach(function (st) { st.setVisible(false); });
    TD.audio.sell(); TD.emit('sell');
    this.dirty = true;
  };

  /* ---------- 已蓋塔的小選單：升級／賣出（賣出要按兩次確認，防誤觸） ---------- */
  TD.Towers.prototype.buildTMenu = function () {
    var s = this.s, self = this;
    var m = this.tmenu = { open: false, pad: null, confirmUntil: 0, w: 96, h: 50 };
    m.bg = s.add.graphics().setDepth(70).setVisible(false);
    function btn(kind) {
      var o = { txt: s.add.text(0, 0, '', MTXT).setOrigin(0.5).setDepth(72).setVisible(false), zone: s.add.zone(0, 0, m.w, m.h).setDepth(73).setInteractive() };
      o.zone.input.enabled = false;
      o.zone.on('pointerdown', function () { self.tmenuTap(kind); });
      return o;
    }
    m.up = btn('up'); m.sl = btn('sell');
  };
  TD.Towers.prototype.openTMenu = function (p) {
    var m = this.tmenu, total = m.w * 2 + 8 + 16;
    m.open = true; m.pad = p; m.confirmUntil = 0;
    m.x0 = Math.max(6, Math.min(W - 6 - total, p.x - total / 2));
    m.y0 = p.y - 150 >= 66 ? p.y - 150 : p.y + 58;
    this.drawTMenu();
    TD.audio.unlock();
  };
  TD.Towers.prototype.drawTMenu = function () {
    var m = this.tmenu, p = m.pad;
    if (!m.open || !p) return;
    var total = m.w * 2 + 8 + 16, g = m.bg.clear().setVisible(true), now = this.s.gt;
    g.fillStyle(0x2c2a55, 0.18).fillRoundedRect(m.x0 + 2, m.y0 + 5, total, m.h + 16, 16);
    g.fillStyle(0xffffff, 0.97).fillRoundedRect(m.x0, m.y0, total, m.h + 16, 16);
    g.lineStyle(3, 0xcdbbff, 1).strokeRoundedRect(m.x0, m.y0, total, m.h + 16, 16);
    var maxed = p.lvl >= C.maxLevel, cost = this.costOf(p), can = TD.state.coins >= cost;
    var ux = m.x0 + 8 + m.w / 2, sx = ux + m.w + 8, cy = m.y0 + 8 + m.h / 2;
    g.fillStyle(maxed ? 0xb9b9d6 : (can ? 0x6a5cff : 0x9a93d9), 1).fillRoundedRect(ux - m.w / 2, cy - m.h / 2, m.w, m.h, 12);
    var sure = now < m.confirmUntil;
    g.fillStyle(sure ? 0xe0344f : 0xff8a5c, 1).fillRoundedRect(sx - m.w / 2, cy - m.h / 2, m.w, m.h, 12);
    m.up.txt.setPosition(ux, cy).setText(maxed ? '已滿級' : '▲ 升級 ' + cost).setVisible(true);
    m.sl.txt.setPosition(sx, cy).setText(sure ? '確定賣出？' : '賣出 +' + Math.floor(p.spent * 0.8)).setVisible(true);
    m.up.zone.setPosition(ux, cy); m.up.zone.input.enabled = !maxed;
    m.sl.zone.setPosition(sx, cy); m.sl.zone.input.enabled = true;
  };
  TD.Towers.prototype.tmenuTap = function (kind) {
    var m = this.tmenu, p = m.pad;
    if (!m.open || !p) return;
    if (kind === 'up') {
      this.upgrade(p);
      if (p.lvl >= C.maxLevel) this.closeTMenu(); else this.drawTMenu();
      return;
    }
    if (this.s.gt < m.confirmUntil) { this.closeTMenu(); this.sell(p); return; }
    m.confirmUntil = this.s.gt + 2500;
    this.drawTMenu();
  };
  TD.Towers.prototype.closeTMenu = function () {
    var m = this.tmenu;
    if (!m.open) return;
    m.open = false; m.pad = null; m.bg.setVisible(false);
    m.up.txt.setVisible(false); m.sl.txt.setVisible(false);
    m.up.zone.input.enabled = false; m.sl.zone.input.enabled = false;
  };

  /* 冰龍 Boss：凍住一座已蓋的塔 */
  TD.Towers.prototype.freezeRandom = function (time, ms) {
    var list = this.pads.filter(function (p) { return p.on && p.lvl > 0 && time >= p.frozenUntil; });
    if (!list.length) return;
    var p = list[Math.floor(Math.random() * list.length)];
    p.frozenUntil = time + ms;
    p.img.setTint(0x8fd8ff);
    this.s.parts.burst(p.x, p.y - 20, 14, 0xbfeaff, 130, 'star');
    this.s.floats.spawn(p.x, p.y - 60, '被冰凍！', '#bfeaff', 24);
    TD.audio.deny();
  };
  TD.Towers.prototype.buildType = function (ti) {
    var p = this.menu.pad, T = C.towers[ti];
    if (!p) return;
    if (!TD.spend(T.cost)) { this.deny(p); return; }
    this.closeMenu();
    p.type = ti; p.lvl = 1; p.spent = T.cost;
    this.show(p);
    p.kick = 1.6;
    this.celebrate(p, true);
    TD.state.built++;
    TD.audio.build(); TD.emit('built');
    this.dirty = true;
  };
  TD.Towers.prototype.deny = function (p) {
    p.shake = 1; this.dirty = true; TD.audio.deny(); TD.emit('deny');
  };
  TD.Towers.prototype.celebrate = function (p, first) {
    var fx = this.s.parts, T = C.towers[p.type];
    fx.burst(p.x, p.y - 10, first ? 10 : 16, 0xffd23f, 150, 'star');
    fx.burst(p.x, p.y - 10, 8, T.glow, 120, 'dot');
    if (p.lvl >= 3) fx.burst(p.x, p.y - 30, 8 + p.lvl * 3, 0xffffff, 190, 'star');
    if (p.lvl === C.maxLevel) this.s.cameras.main.shake(160, 0.004);
  };
  TD.Towers.prototype.show = function (p) {
    var T = C.towers[p.type];
    var fi = p.lvl - 1;
    while (fi > 0 && !this.s.textures.getFrame('a', T.frames[fi])) fi--;      // 該階的圖還沒做好就先用低一階的
    p.img.setFrame(T.frames[fi]).setVisible(true);
    for (var k = 0; k < p.pips.length; k++) p.pips[k].setVisible(k < p.lvl);
    p.base = C.towerH[p.lvl - 1] / p.img.height;
    p.img.setScale(p.base);
    p.glow.setTint(T.glow).setVisible(true);
    p.target = null; p.nextShot = 0;
  };

  /* ---------- 索敵與開火 ---------- */
  TD.Towers.prototype.inRange = function (p, b, r) {
    var dx = b.img.x - p.x, dy = b.img.y - p.y;
    return dx * dx + dy * dy <= r * r;
  };
  function overkill(b) { return b.untarget || (b.type !== 'boss' && b.pend >= b.layers); }

  TD.Towers.prototype.scan = function (p, r) {
    var fc = this.s.focus;
    if (fc && fc.active && !overkill(fc) && this.inRange(p, fc, r)) return fc;     // 玩家點了黃金地精：優先打它
    var best = null, bs = -1, list = this.s.balloons, frost = C.towers[p.type].kind === 'slow', gt = this.s.gt;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!b.active || overkill(b) || b.s <= 0 || !this.inRange(p, b, r)) continue;
      var sc = (b.pr || 0) * 1000 - (frost && gt < b.slowUntil ? 400 : 0);   // 離出口最近的優先（多路線用進度比例）；冰霜塔優先打還沒被減速的
      if (sc > bs) { bs = sc; best = b; }
    }
    return best;
  };

  /* 發射一顆子彈；成功回傳 true（子彈池滿了回傳 false） */
  TD.Towers.prototype.launch = function (p, tg, cfg, T, shot) {
    var k, bl = null;
    for (k = 0; k < this.bullets.length; k++) if (!this.bullets[k].on) { bl = this.bullets[k]; break; }
    if (!bl) return false;
    bl.on = true; bl.t = 0; bl.sx = p.x; bl.sy = p.y - 46; bl.ex = tg.img.x; bl.ey = tg.img.y; bl.tg = tg;
    bl.gen = tg.gen; bl.kind = T.kind; bl.cfg = cfg; bl.lv = p.lvl; bl.col = shot; bl.trailT = 0; bl.spin = Math.random() * 6;
    bl.dur = T.kind === 'splash' ? 300 : (T.kind === 'slow' ? 190 : 150);
    var fr = T.kind === 'single' ? 'star' : (T.kind === 'slow' ? 'star' : 'dot');
    var sc = T.kind === 'splash' ? 0.95 + 0.07 * p.lvl : (T.kind === 'slow' ? 0.5 + 0.08 * p.lvl : 0.5 + 0.08 * p.lvl);
    bl.img.setFrame(fr).setTint(T.kind === 'splash' ? 0xffe9b0 : shot).setScale(sc).setPosition(bl.sx, bl.sy).setVisible(true);
    bl.glow.setTint(shot).setScale(sc * 2.4).setAlpha(0.55).setPosition(bl.sx, bl.sy).setVisible(true);
    this.muzzle(p, T, shot);
    tg.pend += cfg.dmg;
    return true;
  };

  /* 發射時塔口的閃光：火砲噴火、冰霜冒冷氣、水晶放亮環 */
  TD.Towers.prototype.muzzle = function (p, T, col) {
    var s = this.s, fx = s.parts, lv = p.lvl, x = p.x, y = p.y - 48;
    if (T.kind === 'splash') { fx.burst(x, y, 4 + lv, 0xff9a4d, 110, 'dot'); fx.burst(x, y, 2, 0xffffff, 70, 'star'); s.rings.spawn(x, y, 4, 16 + lv * 3, 0xffc27a, 200, 4); }
    else if (T.kind === 'slow') { fx.burst(x, y, 3 + lv, 0xdff6ff, 70, 'star'); s.rings.spawn(x, y, 3, 14 + lv * 3, 0xbfeaff, 240, 3); }
    else { fx.burst(x, y, 2 + lv, col, 80, 'star'); s.rings.spawn(x, y, 3, 12 + lv * 3, col, 200, 3); }
  };
  /* 命中效果：水晶散星、冰霜擴散冰圈（火砲在戰場 explode、閃電在 chainStrike） */
  TD.Towers.prototype.hitFx = function (b, x, y) {
    var s = this.s, fx = s.parts, lv = b.lv, col = b.col;
    if (b.kind === 'single') {
      fx.burst(x, y, 4 + lv * 2, col, 120 + lv * 14, 'star'); fx.burst(x, y, 3, 0xffffff, 80, 'dot');
      s.rings.spawn(x, y, 5, 20 + lv * 5, col, 240, 3);
    } else if (b.kind === 'slow') {
      fx.burst(x, y, 6 + lv * 2, 0xdff6ff, 110, 'star');
      s.rings.spawn(x, y, 6, 34 + lv * 7, 0x9fe0ff, 380, 4); s.rings.spawn(x, y, 3, 18 + lv * 4, 0xffffff, 260, 2);
    }
  };

  /* 高階塔一次打多個目標：挑射程內離終點最近、還沒被預訂打爆的其他氣球 */
  TD.Towers.prototype.scanExtra = function (p, r, first, n, out) {
    out.length = 0;
    var list = this.s.balloons, i, j;
    for (j = 0; j < n; j++) {
      var best = null, bs = -1;
      for (i = 0; i < list.length; i++) {
        var b = list[i];
        if (!b.active || b === first || out.indexOf(b) >= 0 || overkill(b) || b.s <= 0 || !this.inRange(p, b, r)) continue;
        if ((b.pr || 0) > bs) { bs = b.pr || 0; best = b; }
      }
      if (!best) break;
      out.push(best);
    }
    return out;
  };

  TD.Towers.prototype.fire = function (p, tg, cfg) {
    var T = C.towers[p.type], shot = T.shot[p.lvl - 1], fx = this.s.parts;
    p.kick = 1;
    TD.audio.fire(p.type, p.lvl);
    fx.burst(p.x, p.y - 48, 2, shot, 60, 'star');
    if (T.kind === 'chain') { this.s.chainStrike(p, tg, cfg, shot); return true; }
    if (!this.launch(p, tg, cfg, T, shot)) return false;
    if (cfg.multi > 1) {
      var ex = this.scanExtra(p, cfg.range, tg, cfg.multi - 1, this._ex || (this._ex = []));
      for (var i = 0; i < ex.length; i++) this.launch(p, ex[i], cfg, T, shot);
    }
    return true;
  };

  TD.Towers.prototype.update = function (time, dt, gw, canShoot) {
    var S = TD.state, heat = C.heat[TD.heatTier()] * (time < S.boostUntil ? C.pace.restBoost : 1) * (time < S.orbBoostUntil ? 0.65 : 1), i;
    for (i = 0; i < this.pads.length; i++) {
      var p = this.pads[i];
      if (!p.on) continue;
      var can = p.lvl === 0 ? S.coins >= C.towers[0].cost : (this.costOf(p) > 0 && S.coins >= this.costOf(p));
      var maxed = p.lvl === C.maxLevel;
      // 圓台：買得起就發金光呼吸，買不起變淡；蓋滿的變成淡淡的底座光
      p.ring.setTint(maxed ? 0x9fe8ff : (can ? 0xffd23f : 0xffffff))
        .setAlpha(maxed ? 0.2 : (can ? 0.62 + 0.3 * gw : 0.32));
      if (p.shake > 0) { p.shake = Math.max(0, p.shake - dt * 0.004); p.ring.x = p.x + Math.sin(time * 0.06) * p.shake * 6; }
      else p.ring.x = p.x;
      if (p.lvl > 0) {
        if (p.kick > 0) p.kick = Math.max(0, p.kick - dt * 0.006);
        var k = p.kick;
        p.img.setScale(p.base * (1 - k * 0.07), p.base * (1 + k * 0.1));
        p.img.y = p.y + 10 + Math.sin(time * 0.003 + p.id * 1.9) * 1.6;
        p.glow.setPosition(p.x, p.img.y - 24).setScale(2.6 + 0.35 * Math.sin(time * 0.004 + p.id) + p.lvl * 0.4)
          .setAlpha((0.2 + 0.07 * p.lvl) * (0.8 + 0.2 * gw));
        if (p.frozenUntil && time >= p.frozenUntil) { p.frozenUntil = 0; p.img.clearTint(); }
        if (canShoot && time >= p.nextShot && time >= p.frozenUntil) {
          var cfg = this.cfgOf(p), tg = p.target, fc = this.s.focus;
          if (fc && fc.active && tg !== fc && !overkill(fc) && this.inRange(p, fc, cfg.range)) { tg = fc; p.target = fc; p.tgen = fc.gen; }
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
    if (this.dirty) { this.refreshLabels(); this.refreshMenu(); if (this.tmenu.open) this.drawTMenu(); }
  };

  TD.Towers.prototype.updateBullets = function (dt) {
    for (var i = 0; i < this.bullets.length; i++) {
      var b = this.bullets[i];
      if (!b.on) continue;
      b.t += dt;
      var tg = b.tg;
      if (b.t >= b.dur) {
        b.on = false; b.img.setVisible(false); b.glow.setVisible(false);
        if (b.kind !== 'splash') this.hitFx(b, tg.active && tg.gen === b.gen ? tg.img.x : b.ex, tg.active && tg.gen === b.gen ? tg.img.y : b.ey);
        tg.pend = Math.max(0, tg.pend - b.cfg.dmg);
        var alive = tg.active && tg.gen === b.gen;
        if (b.kind === 'splash') this.s.explode(alive ? tg.img.x : b.ex, alive ? tg.img.y : b.ey, b.cfg);
        else if (alive) {
          this.s.damage(tg, b.cfg.dmg);
          if (b.kind === 'slow' && tg.active) this.s.applySlow(tg, b.cfg.slow, b.cfg.slowMs);
        }
        continue;
      }
      var e = b.t / b.dur;
      if (tg.active && tg.gen === b.gen) { b.ex = tg.img.x; b.ey = tg.img.y; }   // 目標沒了就飛向它最後的位置
      var px = b.img.x, py = b.img.y;
      b.img.x = b.sx + (b.ex - b.sx) * e;
      b.img.y = b.sy + (b.ey - b.sy) * e - (b.kind === 'splash' ? Math.sin(e * 3.14) * 44 : (b.kind === 'slow' ? Math.sin(e * 3.14) * 14 : 0));
      b.glow.setPosition(b.img.x, b.img.y).setAlpha(0.45 + 0.2 * Math.sin(b.t * 0.05));
      b.spin += dt * (b.kind === 'single' ? 0.022 : (b.kind === 'slow' ? 0.008 : 0));
      if (b.kind === 'splash') b.img.rotation = Math.atan2(b.img.y - py, b.img.x - px);
      else b.img.rotation = b.spin;
      // 軌跡：依畫質降低密度
      b.trailT -= dt;
      if (b.trailT <= 0) {
        b.trailT = [24, 40, 80, 1e9][TD.Quality.level];
        var fx = this.s.parts, x = b.img.x, y = b.img.y;
        if (b.kind === 'splash') {
          fx.spawn(x, y, (Math.random() - 0.5) * 30, -30 - Math.random() * 30, 340, 0.55 + 0.05 * b.lv, 0.05, Math.random() < 0.5 ? 0xff7a3d : 0xffd27a, 'dot', -40);
        } else if (b.kind === 'slow') {
          fx.spawn(x, y, (Math.random() - 0.5) * 40, 20 + Math.random() * 30, 420, 0.3, 0.04, Math.random() < 0.5 ? 0xdff6ff : 0xffffff, 'star', 80);
        } else {
          fx.spawn(x, y, (Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24, 260, 0.3 + 0.03 * b.lv, 0.03, b.col, 'dot', 0);
        }
      }
    }
  };

  TD.Towers.prototype.refreshLabels = function () {
    this.dirty = false;
    var S = TD.state, minCost = C.towers[0].cost, i;
    for (i = 1; i < C.towers.length; i++) minCost = Math.min(minCost, C.towers[i].cost);
    for (i = 0; i < this.pads.length; i++) {
      var p = this.pads[i], cost = this.costOf(p);
      if (!p.on) continue;
      var can = p.lvl === 0 ? S.coins >= minCost : S.coins >= cost;
      var key = p.lvl + '|' + p.type + '|' + (can ? 1 : 0);
      if (key === p.key) continue;
      p.key = key;
      if (p.lvl === C.maxLevel) { p.label.setVisible(false); p.coin.setVisible(false); continue; }
      if (p.lvl === 0) {
        p.label.setVisible(true).setText('蓋塔').setColor(can ? '#ffffff' : '#ffc2cb').setX(p.x);
        p.coin.setVisible(false);
      } else {
        p.label.setVisible(true).setText('▲' + cost).setColor(can ? '#ffffff' : '#ffc2cb').setX(p.x + 14);
        p.coin.setVisible(true).setAlpha(can ? 1 : 0.6);
      }
    }
  };
})();
