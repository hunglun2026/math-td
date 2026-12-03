/* 環境動態：只用程式讓一張靜態地圖活起來（雲影、水面反光、螢火蟲、日夜色調）。
 * 全部共用圖集小圖，沒有 Tween 常駐，效能降級時依序關掉。 */
(function () {
  var TD = window.TD = window.TD || {};
  var C = TD.CFG;

  TD.Ambient = function (scene) {
    this.s = scene;
    var i;
    this.clouds = [];
    for (i = 0; i < 3; i++) {
      this.clouds.push(scene.add.image(-100 + i * 260, 130 + i * 220, 'a', 'cloud')
        .setScale(2.7 + i * 0.4, 2.1).setTint(0x2a4a7a).setAlpha(0.13).setDepth(1));
    }
    var G = [[430, 104], [468, 122], [500, 96], [50, 655], [96, 690], [36, 702], [505, 650], [520, 700]];   // 池塘與河流上
    this.glints = G.map(function (p, k) {
      var im = scene.add.image(p[0], p[1], 'a', 'star').setDepth(2).setAlpha(0);
      im.ph = k * 1.7; return im;
    });
    this.flies = [];
    var F = [[110, 430], [440, 560], [180, 640], [400, 120], [90, 260]];
    for (i = 0; i < F.length; i++) {
      var f = scene.add.image(F[i][0], F[i][1], 'a', 'dot').setTint(0xfff2a8).setDepth(3).setScale(0.55);
      f.cx = F[i][0]; f.cy = F[i][1]; f.ph = i * 2.3; f.f1 = 0.8 + i * 0.13; f.f2 = 1.1 - i * 0.09;
      this.flies.push(f);
    }
    this.petals = [];
    for (i = 0; i < 12; i++) {
      var pt = scene.add.image(Math.random() * 560, Math.random() * 740, 'a', 'dot')
        .setTint(i % 2 ? 0xffd6e8 : 0xfff4c2).setScale(0.26 + Math.random() * 0.12).setDepth(48).setAlpha(0.85);
      pt.vx = 16 + Math.random() * 14; pt.vy = 22 + Math.random() * 18; pt.ph = Math.random() * 6;
      this.petals.push(pt);
    }
    this.beams = [];
    for (i = 0; i < 2; i++) {
      var bm = scene.add.image(380 + i * 120, 120, 'a', 'cloud').setTint(0xfff3b0).setScale(1.0, 6.5)
        .setRotation(0.55).setBlendMode(Phaser.BlendModes.ADD).setDepth(3).setAlpha(0.07);
      bm.ph = i * 2; this.beams.push(bm);
    }
    this.bflies = [];
    var BF = [[0xff9ec7, 150, 200], [0xffe27a, 400, 470], [0x9fe0ff, 250, 600]];
    for (i = 0; i < BF.length; i++) {
      var bf = scene.add.image(BF[i][1], BF[i][2], 'a', 'star').setTint(BF[i][0]).setScale(0.3).setDepth(47);
      bf.cx = BF[i][1]; bf.cy = BF[i][2]; bf.ph = i * 2.1; this.bflies.push(bf);
    }
    this.tone = scene.add.rectangle(270, 360, 540, 720, 0xffffff, 0)
      .setBlendMode(Phaser.BlendModes.MULTIPLY).setDepth(59);
    this.toneCol = 0xffffff; this.toneA = 0;
  };

  TD.Ambient.prototype.update = function (time, dt, q) {
    var i, d = dt * 0.001, c;
    for (i = 0; i < this.clouds.length; i++) {
      c = this.clouds[i];
      c.x += (6 + i * 3) * d; if (c.x > 700) c.x = -170;
      c.setVisible(q < 1);
    }
    for (i = 0; i < this.glints.length; i++) {
      var g = this.glints[i], a = Math.max(0, Math.sin(time * 0.002 + g.ph));
      a = a * a * a;
      g.setAlpha(a).setScale(0.25 + 0.45 * a).setVisible(q < 2);
    }
    for (i = 0; i < this.petals.length; i++) {
      var pt = this.petals[i];
      pt.x += pt.vx * d + Math.sin(time * 0.002 + pt.ph) * 14 * d; pt.y += pt.vy * d;
      if (pt.y > 740 || pt.x > 570) { pt.x = -20 - Math.random() * 160; pt.y = -20 - Math.random() * 100; }
      pt.setVisible(q < 1);
    }
    for (i = 0; i < this.beams.length; i++) {
      var bm = this.beams[i];
      bm.setAlpha(0.05 + 0.04 * Math.sin(time * 0.0007 + bm.ph)).setVisible(q < 1);
    }
    for (i = 0; i < this.bflies.length; i++) {
      var bf = this.bflies[i];
      bf.x = bf.cx + Math.sin(time * 0.0006 + bf.ph) * 70; bf.y = bf.cy + Math.cos(time * 0.0009 + bf.ph) * 40;
      bf.setScale(0.08 + 0.26 * Math.abs(Math.sin(time * 0.018 + bf.ph)), 0.3).setRotation(Math.sin(time * 0.0009 + bf.ph) * 0.6).setVisible(q < 1);
    }
    for (i = 0; i < this.flies.length; i++) {
      var f = this.flies[i];
      f.x = f.cx + Math.sin(time * 0.0007 * f.f1 + f.ph) * 42;
      f.y = f.cy + Math.cos(time * 0.0011 * f.f2 + f.ph) * 26;
      f.setAlpha(0.45 + 0.45 * Math.sin(time * 0.004 + f.ph)).setVisible(q < 2);
    }
  };

  /* 依波數換氛圍：白天 → 黃昏 → 夜 → Boss 紅紫 */
  TD.Ambient.prototype.setWave = function (n, instant) {
    var T = C.tone, pick = T[0];
    for (var i = 0; i < T.length; i++) if (n >= T[i][0]) pick = T[i];
    var self = this, c0 = this.toneCol, a0 = this.toneA, c1 = pick[1], a1 = pick[2];
    if (this.tw) this.tw.stop();
    if (instant) { this.apply(c1, a1); return; }
    this.tw = this.s.tweens.addCounter({
      from: 0, to: 100, duration: 2500,
      onUpdate: function (tw) {
        var v = tw.getValue(), col = Phaser.Display.Color.Interpolate.ColorWithColor(
          Phaser.Display.Color.IntegerToColor(c0), Phaser.Display.Color.IntegerToColor(c1), 100, v);
        self.apply(Phaser.Display.Color.GetColor(col.r, col.g, col.b), a0 + (a1 - a0) * v / 100);
      }
    });
  };
  TD.Ambient.prototype.apply = function (col, a) {
    this.toneCol = col; this.toneA = a;
    this.tone.setFillStyle(col, a);
  };
})();
