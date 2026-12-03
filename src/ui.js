/* 介面層：HUD、提示泡泡、波次橫幅、開始／結算／暫停畫面。只改 textContent 與 class，不重建 DOM。 */
(function () {
  var TD = window.TD = window.TD || {};
  var C = TD.CFG, U = TD.ui = {};
  function $(id) { return document.getElementById(id); }
  var el = {}, shown = {}, dirty = false, hintT = 0, lastPop = 0;

  function restart(node, cls, ms) {       // 重新觸發 CSS 動畫
    node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls);
    if (ms) setTimeout(function () { node.classList.remove(cls); }, ms);
  }
  function hint(msg, ms) {
    el.hint.textContent = msg; el.hint.classList.add('show');
    clearTimeout(hintT);
    if (ms) hintT = setTimeout(function () { el.hint.classList.remove('show'); }, ms);
  }
  U.hint = hint;

  function flush() {
    dirty = false;
    var S = TD.state;
    if (S.coins !== shown.coin) {
      shown.coin = S.coins; el.coin.textContent = S.coins;
      var on = S.running && S.coins >= C.towers[0].cost;      // 夠蓋最便宜的塔（或升級）就提醒
      if (on !== shown.hintOn) { shown.hintOn = on; el.chint.classList.toggle('on', on); }
      if (on) el.chint.textContent = '金幣夠了，可以蓋塔／升級';
    }
    if (S.lives !== shown.life) { shown.life = S.lives; el.life.textContent = S.lives; }
    if (S.wave !== shown.wave) {
      shown.wave = S.wave;
      el.wave.textContent = S.wave ? '第 ' + S.wave + ' / ' + C.waves.length + ' 波' : '準備中';
    }
    if (S.combo !== shown.combo) {
      shown.combo = S.combo;
      var t = TD.heatTier();
      el.cbar.classList.toggle('on', S.combo >= 2);
      el.cbar.classList.toggle('hot', t === 1);
      el.cbar.classList.toggle('fire', t === 2);
      el.cfill.style.width = Math.min(S.combo, 10) * 10 + '%';
      el.ctext.textContent = S.combo >= 2 ? '連擊 ' + S.combo + (t === 2 ? '　暴走中' : (t === 1 ? '　水晶點燃' : '')) : '';
    }
  }

  /* ---- 小工具：用圖集裁出圖示、建立元素（全部走 textContent，不拼 HTML 字串） ---- */
  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  function sprite(frame, h) {
    var f = TD.ATLAS.frames[frame], d = mk('span', 'spr');
    if (!f) return d;
    var r = f.frame, sc = h / r.h, S = TD.ATLAS.meta.size;
    d.style.cssText = 'display:inline-block;width:' + (r.w * sc) + 'px;height:' + h + 'px;background-image:url(assets/atlas.webp?v=' + TD.ASSET_V + ');' +
      'background-size:' + (S.w * sc) + 'px ' + (S.h * sc) + 'px;background-position:' + (-r.x * sc) + 'px ' + (-r.y * sc) + 'px';
    return d;
  }
  function mockRow() { return mk('div', 'mock'); }

  /* ---- 遊戲說明（4 頁） ---- */
  var HOW = [
    { t: '答題賺金幣', body: function (b) {
      b.appendChild(mk('p', '', '畫面下方是乘法題，選對答案就會拿到金幣，連續答對還有加成。'));
      var m = mockRow(); m.appendChild(mk('div', 'mq', '7 × 8 = ?'));
      var o = mk('div', 'mo ok', '56'); m.appendChild(o); m.appendChild(mk('div', 'mo', '48')); b.appendChild(m);
      var c = mockRow(); c.appendChild(sprite('coin', 34)); c.appendChild(mk('span', '', '＋ 金幣，拿去蓋塔、升級'));
      b.appendChild(c);
      b.appendChild(mk('p', '', '答錯不會扣血，但金幣只有一半，會看到正確答案。'));
    } },
    { t: '蓋塔與升級', body: function (b) {
      b.appendChild(mk('p', '', '點發光的圓台，挑一種塔來蓋；蓋好的塔再點一下就能升級，最高 5 階。'));
      var g = mk('div', 'tgrid');
      C.towers.forEach(function (T) {
        var card = mk('div', 'tcard'); card.appendChild(sprite(T.frames[1], 56));
        var tx = mk('div'); tx.appendChild(mk('div', 'nm', T.name)); tx.appendChild(mk('div', 'ds', T.desc));
        card.appendChild(tx); g.appendChild(card);
      });
      b.appendChild(g);
      b.appendChild(mk('p', '', '不同的氣球要搭配不同的塔，多試幾種組合！'));
    } },
    { t: '連擊讓塔更強', body: function (b) {
      b.appendChild(mk('p', '', '連續答對 5 題，水晶點燃；10 題，暴走！所有塔都會打得更快。'));
      var m = mockRow(); m.style.flexDirection = 'column'; m.style.alignItems = 'stretch';
      var b1 = mk('div', 'bar hot'), i1 = mk('i'); i1.style.width = '55%'; b1.appendChild(i1);
      var b2 = mk('div', 'bar fire'), i2 = mk('i'); i2.style.width = '100%'; b2.appendChild(i2);
      m.appendChild(b1); m.appendChild(b2); b.appendChild(m);
      b.appendChild(mk('p', '', '超過 12 秒沒答題，連擊會慢慢退掉，記得常常答題。'));
      var r = mockRow(); r.appendChild(sprite('balloon_r', 54)); r.appendChild(sprite('crown', 26));
      r.appendChild(mk('span', '', '答錯的題目，氣球會戴上小皇冠'));
      b.appendChild(r);
      b.appendChild(mk('p', '', '幾題後同一題會變成「復仇題」，答對得 3 倍金幣，還能轟飛皇冠氣球。'));
    } },
    { t: 'Boss 與弱點題', body: function (b) {
      var r = mockRow(); r.appendChild(sprite('boss', 84)); r.appendChild(sprite('shield', 72)); b.appendChild(r);
      b.appendChild(mk('p', '', '第 8 波有 Boss，它的護盾會擋掉大部分攻擊。'));
      var m = mockRow(); m.appendChild(mk('div', 'mq gold', '6 × 9 = ?')); b.appendChild(m);
      b.appendChild(mk('p', '', '看到「金色題目」就是弱點題，答對才能破盾，趁機全力輸出！'));
      b.appendChild(mk('p', '', 'Boss 衝過終點，這一關就失敗了，加油！'));
    } }
  ];
  var howPage = 0, howFromGame = false, howWasPaused = false;
  function renderHow() {
    var p = HOW[howPage], body = $('howBody'), dots = $('howDots');
    $('howTitle').textContent = p.t;
    body.textContent = ''; p.body(body); body.scrollTop = 0;
    dots.textContent = '';
    HOW.forEach(function (_, i) { dots.appendChild(mk('i', i === howPage ? 'on' : '')); });
    $('btnPrev').style.visibility = howPage === 0 ? 'hidden' : 'visible';
    $('btnNext').textContent = howPage === HOW.length - 1 ? '知道了' : '下一頁';
  }
  U.openHow = function (fromGame) {
    howFromGame = !!(fromGame && TD.state.running);
    if (howFromGame) { howWasPaused = TD.state.paused; TD.state.paused = true; }
    howPage = 0; renderHow();
    $('scrHow').classList.add('show');
  };
  U.closeHow = function () {
    $('scrHow').classList.remove('show');
    if (howFromGame) { TD.state.paused = howWasPaused; howFromGame = false; }
  };

  /* ---- 歡迎畫面：漂浮氣球 ---- */
  function floaters() {
    var box = $('floaters'), names = ['balloon_r', 'balloon_b', 'balloon_g', 'balloon_y'];
    for (var i = 0; i < 9; i++) {
      var h = 52 + (i * 37) % 40, s = sprite(names[i % 4], h);
      s.classList.add('fl');
      s.style.left = (4 + (i * 11.3) % 88) + '%';
      s.style.animationDuration = (11 + (i * 3) % 8) + 's';
      s.style.animationDelay = '-' + ((i * 2.7) % 12) + 's';
      box.appendChild(s);
    }
  }
  function updateBest() {
    var best = +(TD.store.get('td_best') || 0);
    $('bestLine').textContent = best ? '最佳成績　' + '⭐'.repeat(best) : '';
  }

  function stars(n) {
    var s = '';
    for (var i = 0; i < 3; i++) s += '<span class="' + (i < n ? '' : 'off') + '">⭐</span>';
    return s;
  }
  function showEnd(won) {
    var S = TD.state, st = TD.stars(), acc = S.answered ? Math.round(S.correct / S.answered * 100) : 0;
    $('endTitle').textContent = won ? '守住了！' : '再接再厲';
    $('endStars').innerHTML = stars(st);
    $('endStats').innerHTML = '<div><b>' + acc + '%</b>正確率</div><div><b>' + S.maxCombo + '</b>最高連擊</div><div><b>' + S.answered + '</b>答題數</div>';
    var wr = Object.keys(S.wrong).sort(function (a, b) { return S.wrong[b] - S.wrong[a]; }).slice(0, 3);
    var box = $('endWeak');
    if (wr.length) {
      var h = '<h4>下次多練這幾題</h4>';
      wr.forEach(function (k) {
        var p = k.split('×');
        h += p[0] + ' × ' + p[1] + ' = ' + (p[0] * p[1]) + '　<small>錯 ' + S.wrong[k] + ' 次</small><br>';
      });
      box.innerHTML = h;
    } else box.innerHTML = answeredAll(S);
    var best = +(TD.store.get('td_best') || 0);
    if (st > best) TD.store.set('td_best', st);
    $('scrEnd').classList.add('show');
  }
  function answeredAll(S) { return S.answered ? '<h4>全部答對</h4>九九乘法很穩，下次挑戰更高連擊！' : ''; }

  U.init = function () {
    el.coin = $('hudCoin'); el.life = $('hudLife'); el.wave = $('hudWave');
    el.cbar = $('comboBar'); el.cfill = $('comboFill'); el.ctext = $('comboText');
    el.chint = $('coinHint'); el.hint = $('hint'); el.banner = $('banner'); el.edge = $('edge'); el.panel = $('panel');
    floaters(); updateBest();
    $('btnHow').addEventListener('pointerdown', function (e) { e.preventDefault(); U.openHow(false); });
    $('btnHelp').addEventListener('pointerdown', function (e) { e.preventDefault(); U.openHow(true); });
    $('btnHowClose').addEventListener('pointerdown', function (e) { e.preventDefault(); U.closeHow(); });
    $('btnPrev').addEventListener('pointerdown', function (e) { e.preventDefault(); if (howPage > 0) { howPage--; renderHow(); } });
    $('btnNext').addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (howPage < HOW.length - 1) { howPage++; renderHow(); } else U.closeHow();
    });
    $('btnHome').addEventListener('pointerdown', function (e) {
      e.preventDefault(); $('scrEnd').classList.remove('show'); updateBest(); $('scrStart').classList.add('show');
    });

    TD.on('hud', function () { if (!dirty) { dirty = true; requestAnimationFrame(flush); } });
    TD.on('coinarrive', function () {
      var n = performance.now();
      if (n - lastPop < 140) return;
      lastPop = n; restart($('chipCoin'), 'pop', 320);
    });
    TD.on('wave', function (d) {
      el.banner.innerHTML = '第 ' + d.n + ' 波' + (d.boss ? '<small>Boss 來了</small>' : '');
      restart(el.banner, 'run', 1700);
    });
    TD.on('leak', function () {
      restart($('chipLife'), 'hurt', 520);
      el.edge.className = 'alert'; setTimeout(function () { el.edge.className = ''; }, 380);
    });
    TD.on('boss', function () {
      el.edge.className = 'boss'; setTimeout(function () { el.edge.className = ''; }, 700);
      hint('金色題目是弱點題，答對就能破盾！', 6500);
    });
    TD.on('shieldback', function () { hint('護盾又回來了，再答金色題！', 3200); });
    TD.on('shieldbreak', function () { hint('破盾了！趁現在全力輸出', 2600); });
    TD.on('clutch', function (on) { el.panel.classList.toggle('clutch', on); });
    TD.on('built', function () {
      if (TD.state.built === 1) hint('答對題目賺金幣，連對還能點燃水晶', 7000);
    });
    TD.on('deny', function () { hint('金幣不夠，先答題賺金幣！', 2200); });
    TD.on('end', function (d) { setTimeout(function () { showEnd(d.won); }, d.won ? 900 : 500); });

    $('btnSound').addEventListener('pointerdown', function (e) {
      e.preventDefault();
      this.textContent = TD.audio.toggle() ? '🔊' : '🔇';
    });
    $('btnSound').textContent = TD.audio.isOn() ? '🔊' : '🔇';
    $('btnResume').addEventListener('pointerdown', function () {
      TD.state.paused = false; $('scrPause').classList.remove('show'); TD.audio.unlock();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && TD.state.running && !TD.state.paused) {
        TD.state.paused = true; $('scrPause').classList.add('show');
      }
    });
    flush();
  };

  U.beginRun = function () {
    $('scrStart').classList.remove('show'); $('scrEnd').classList.remove('show'); $('scrHow').classList.remove('show');
    el.panel.classList.remove('clutch', 'weak', 'bounty');
    shown = {};
    flush();
    hint('先點發光的圓台，蓋第一座塔！');
  };
})();
