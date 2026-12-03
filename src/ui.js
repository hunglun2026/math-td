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
    if (S.coins !== shown.coin) { shown.coin = S.coins; el.coin.textContent = S.coins; }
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
    el.hint = $('hint'); el.banner = $('banner'); el.edge = $('edge'); el.panel = $('panel');
    var best = +(TD.store.get('td_best') || 0);
    $('bestLine').textContent = best ? '最佳成績　' + '⭐'.repeat(best) : '';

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
    $('scrStart').classList.remove('show'); $('scrEnd').classList.remove('show');
    el.panel.classList.remove('clutch', 'weak', 'bounty');
    shown = {};
    flush();
    hint('先點發光的圓台，蓋第一座塔！');
  };
})();
