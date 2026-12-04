/* 介面層：HUD、提示泡泡、波次橫幅、開始／結算／暫停畫面。只改 textContent 與 class，不重建 DOM。 */
(function () {
  var TD = window.TD = window.TD || {};
  var C = TD.CFG, U = TD.ui = {};
  function $(id) { return document.getElementById(id); }
  var el = {}, shown = {}, dirty = false, hintT = 0, lastPop = 0;
  var ICONS = { slime: 'slime', dash: 'ico_boots', fly: 'ico_balloon', ghost: 'ico_ghost', healer: 'ico_heal', lucky: 'ico_bag', boss: 'ico_boss' };
  var NAMES = { slime: '分裂', dash: '暴衝', fly: '飛行', ghost: '幽靈', healer: '補血', lucky: '寶藏', boss: 'Boss' };
  var TIPS = {
    slime: '史萊姆被打爆會分裂成兩隻，濺射塔最划算', dash: '沙蟲會突然暴衝，別只守在入口',
    fly: '飛行氣球不走路，直線飛向水晶', ghost: '幽靈走到一半才現形，冰霜塔能讓它提早現形',
    healer: '祭司會幫周圍的氣球補層，先打掉它', lucky: '點一下黃金地精，所有塔都會集火它'
  };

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
      if (on) el.chint.textContent = '可以蓋塔了';
    }
    if (S.lives !== shown.life) { shown.life = S.lives; el.life.textContent = S.lives; }
    if (S.wave !== shown.wave || S.countdown !== shown.cd) {
      shown.wave = S.wave; shown.cd = S.countdown;
      var cd = S.countdown > 0 ? S.countdown : 0;
      el.wave.textContent = S.wave
        ? '第' + S.wave + '/' + C.waves.length + '波' + (cd ? ' · ' + cd + '秒' : '')
        : '準備 ' + (cd ? cd + '秒' : '');
      el.wave.classList.toggle('cd', cd > 0 && cd <= 5);
    }
    var need = TD.energyNeed(), en = Math.min(S.energy, need), ready = TD.skillReady();
    if (en !== shown.en || need !== shown.need || ready !== shown.ready) {
      if (ready && !shown.ready) { TD.audio.skillReady(); TD.audio.voice('skillReady'); }
      shown.en = en; shown.need = need; shown.ready = ready;
      if (el.gems.children.length !== need) { el.gems.textContent = ''; for (var g = 0; g < need; g++) el.gems.appendChild(mk('i')); }
      for (var g2 = 0; g2 < need; g2++) el.gems.children[g2].className = g2 < en ? 'on' : '';
      el.storm.disabled = el.rain.disabled = !ready;
      el.storm.classList.toggle('ready', ready); el.rain.classList.toggle('ready', ready);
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
      if (TD.mode === 'fun') b.appendChild(mk('p', '', '娛樂模式沒有題目。打倒氣球會掉金幣，點一下撿起來（連續撿有加成，沒撿也會自動收一部分）。一樣從第 1 關開始，過關才開下一關；這個模式不上排行榜、天賦不加成。'));
      else if (TD.mode === 'normal') b.appendChild(mk('p', '', '答錯沒有金幣，但不會扣血，會顯示正確答案。每答對 5 題，水晶會充能一下，全部的塔變快，趁機看看戰場、蓋塔。'));
      else b.appendChild(mk('p', '', '答錯不會扣血，但金幣只有一半，會看到正確答案。高手模式沒有停頓，答得越快賺得越多。'));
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
      b.appendChild(mk('p', '', '每一關的最後一波有 Boss，它的護盾會擋掉大部分攻擊。'));
      var m = mockRow(); m.appendChild(mk('div', 'mq gold', '6 × 9 = ?')); b.appendChild(m);
      b.appendChild(mk('p', '', '看到「金色題目」就是弱點題，答對才能破盾，趁機全力輸出！'));
      b.appendChild(mk('p', '', 'Boss 衝過終點，這一關就失敗了，加油！'));
    } },
    { t: '大招、賣塔與寶藏', body: function (b) {
      b.appendChild(mk('p', '', '答對題目會集氣，集滿就能放大招：「雷冰風暴」打全場，或「金幣雨」直接拿 80 金幣。答錯只扣 2 格。'));
      var r = mockRow(); r.appendChild(sprite('goblin', 64)); r.appendChild(mk('span', '', '黃金地精：點它，所有塔集火！')); b.appendChild(r);
      b.appendChild(mk('p', '', '點已蓋好的塔，可以升級，也可以賣出拿回 8 成金幣，賣出要按兩次確認。'));
      b.appendChild(mk('p', '', '戰場上會隨機浮出寶物，7 秒內點一下就拿到：寶藏（金幣）、靴子（塔狂熱）、星星（全場冰凍）、愛心（水晶回血）。連續打倒敵人還有「連殺」提示。'));
      b.appendChild(mk('p', '', '過關的星星可以換永久天賦，在選關畫面點「天賦」。'));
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
    var total = TD.starsOf().reduce(function (a, b) { return a + b; }, 0);
    $('bestLine').textContent = total ? '已收集星星　' + total + ' / ' + TD.LEVELS.length * 3 : '';
  }

  /* ---- 選關 ---- */
  var CARD_BG = ['linear-gradient(135deg,#3f9b5a,#9be07a)', 'linear-gradient(135deg,#d9902f,#f6d27a)', 'linear-gradient(135deg,#5b8fd0,#cfe9ff)', 'linear-gradient(135deg,#3a2a4a,#e0553a)',
    'linear-gradient(135deg,#2a3a7a,#7f8fe0)', 'linear-gradient(135deg,#b8602a,#ffb27a)', 'linear-gradient(135deg,#3a6aa0,#b79cff)', 'linear-gradient(135deg,#5a1a2a,#ff6a4a)',
    'linear-gradient(135deg,#6aaae0,#ffe0f0)', 'linear-gradient(135deg,#3a2a6a,#c070ff)'];
  U.showLevels = function () {
    var box = $('lvList'), st = TD.starsOf(), total = st.reduce(function (a, b) { return a + b; }, 0);
    box.textContent = '';
    TD.LEVELS.forEach(function (L, i) {
      var ok = TD.unlocked(i), card = mk('button', 'lvcard' + (ok ? '' : ' lock'));
      card.style.backgroundImage = CARD_BG[i];
      card.appendChild(mk('div', 'no', String(i + 1)));
      var tx = mk('div', 'tx'); tx.appendChild(mk('div', 'nm', L.name)); tx.appendChild(mk('div', 'sb', ok ? L.sub : '先通過上一關')); card.appendChild(tx);
      var sp = mk('div', 'st');
      if (ok) { sp.classList.add('stars3'); fillStars(sp, st[i], 20); }
      else sp.textContent = '未解鎖';
      if (TD.ATLAS.frames['card' + (i % 4)]) { var cs = sprite('card' + (i % 4), 44); card.appendChild(cs); }
      card.appendChild(sp);
      if (ok) card.addEventListener('pointerdown', function (e) { e.preventDefault(); TD.start(i); });
      box.appendChild(card);
    });
    renderMode();
    $('lvStars').textContent = '';
    $('lvStars').appendChild(starSprite(true, 22)); $('lvStars').appendChild(document.createTextNode(' ' + total));
    $('talFree').textContent = '★ ' + TD.starsFree();
    $('scrStart').classList.remove('show'); $('scrEnd').classList.remove('show');
    $('scrLevels').classList.add('show');
  };

  /* ---- 模式切換（一般模式／高手模式） ---- */
  function renderMode() {
    var box = $('modeBox'); box.textContent = '';
    ['normal', 'expert', 'fun'].forEach(function (k) {
      var b = mk('button', 'mbtn' + (TD.mode === k ? ' on' : ''), TD.MODES[k].name);
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); TD.setMode(k); U.showLevels(); });   // 換模式後整頁重畫（娛樂模式全部關卡開放）
      box.appendChild(b);
    });
    $('modeDesc').textContent = TD.MODES[TD.mode].desc;
  }

  /* ---- 天賦 ---- */
  function renderTal() {
    var box = $('talList'); box.textContent = '';
    $('talSub').textContent = '可用星星：' + TD.starsFree();
    Object.keys(TD.TALENTS).forEach(function (k) {
      var T = TD.TALENTS[k], lv = TD.talentLevel(k), row = mk('div', 'talRow'), tx = mk('div', 'tx');
      row.appendChild(sprite('tal_' + k, 44));
      tx.appendChild(mk('div', 'tn', T.name));
      var nowV = T.vals[lv], nextV = T.vals[Math.min(3, lv + 1)];
      tx.appendChild(mk('div', 'td', T.desc + '　' + T.unit + nowV + (lv < 3 ? ' → ' + T.unit + nextV : '（滿級）')));
      var pp = mk('div', 'pp'); for (var i = 0; i < 3; i++) pp.appendChild(mk('i', i < lv ? 'on' : '')); tx.appendChild(pp);
      row.appendChild(tx);
      var b = mk('button', '', lv >= 3 ? '滿級' : '升級 1★'); b.disabled = lv >= 3 || TD.starsFree() < 1;
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); if (TD.buyTalent(k)) { renderTal(); $('talFree').textContent = '★ ' + TD.starsFree(); } });
      row.appendChild(b); box.appendChild(row);
    });
  }

  function starSprite(on, h) {         // 星星圖示；圖集沒有就退回文字星星
    var has = TD.ATLAS.frames[on ? 'tal_star' : 'tal_staroff'];
    return has ? sprite(on ? 'tal_star' : 'tal_staroff', h) : mk('span', on ? '' : 'off', '⭐');
  }
  function fillStars(box, n, h) {
    box.textContent = '';
    for (var i = 0; i < 3; i++) { var w = mk('span', 'sw'); w.appendChild(starSprite(i < n, h)); box.appendChild(w); }
  }
  function showEnd(won) {
    var S = TD.state, st = TD.stars(), acc = S.answered ? Math.round(S.correct / S.answered * 100) : 0;
    $('endTitle').textContent = won ? '守住了！' : '再接再厲';
    $('btnNextLv').style.display = won && TD.levelIndex + 1 < TD.LEVELS.length ? '' : 'none';
    fillStars($('endStars'), st, 54);
    submitted = false; rankMsg('');
    $('endScore').textContent = '本局分數　' + TD.score();
    $('nameRow').style.display = '';
    $('btnSubmit').disabled = false;
    $('inpName').value = TD.store.get('td_name') || '';
    $('endBoardTitle').textContent = TD.level.name + '　排行榜';
    var fun = TD.mode === 'fun';                                    // 娛樂模式沒有答題，不算分、不上榜
    ['endStats', 'endWeak', 'endScore', 'nameRow', 'rankMsg', 'endBoardTitle', 'endBoard', 'btnBoardEnd'].forEach(function (id) { $(id).style.display = fun ? 'none' : ''; });
    if (!fun) {
      fillBoard($('endBoard'), String(TD.levelIndex));              // 結束就直接顯示目前的排行榜
      if ($('inpName').value) submitScore();                        // 已經有暱稱就直接自動上榜
    }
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
    $('scrEnd').classList.add('show');
  }
  function answeredAll(S) { return S.answered ? '<h4>全部答對</h4>九九乘法很穩，下次挑戰更高連擊！' : ''; }

  /* ---- 排行榜（API：POST /api/score、GET /api/top） ---- */
  function api(path, opt) {
    var c = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (c) c.abort(); }, 8000);
    opt = opt || {}; if (c) opt.signal = c.signal;
    return fetch(path, opt).then(function (r) { clearTimeout(t); return r.json(); })
      .catch(function () { clearTimeout(t); return { ok: false, error: 'net' }; });
  }
  var ERR = { name: '這個暱稱不能用，換一個吧', rate: '按太快了，等幾秒再試', range: '分數資料有問題，無法上榜', format: '資料格式不對', net: '連不上排行榜，晚點再試' };
  var submitted = false;
  function rankMsg(t, ok) { var m = $('rankMsg'); m.textContent = t; m.className = 'rankMsg' + (ok ? ' ok' : ''); }
  function submitScore() {
    var name = $('inpName').value.trim(), S = TD.state;
    if (!name) { rankMsg('先輸入暱稱再按上榜'); return; }
    if (submitted) return;
    $('btnSubmit').disabled = true; rankMsg('送出中…');
    api('/api/score', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cid: TD.cid(), name: name, level: TD.levelIndex, score: TD.score(), stars: TD.stars(), correct: S.correct, answered: S.answered, maxCombo: S.maxCombo, lives: S.lives, wave: S.wave, mode: TD.MODES[TD.mode].api })
    }).then(function (r) {
      if (r && r.ok) {
        submitted = true; TD.store.set('td_name', name);
        fillBoard($('endBoard'), String(TD.levelIndex));
        rankMsg('本關第 ' + r.rank + ' 名' + (r.total_rank ? '，總榜第 ' + r.total_rank + ' 名' : '') + (r.best ? '，新紀錄！' : ''), true);
      } else { $('btnSubmit').disabled = false; rankMsg(ERR[r && r.error] || ERR.net); }
    });
  }
  var boardLv = 'all', boardMode = null;
  function renderBoardTabs() {
    var box = $('boardTabs'); box.textContent = '';
    var items = [['all', '總榜']].concat(TD.LEVELS.map(function (L, i) { return [String(i), (i + 1) + ' ' + L.name]; }));
    items.forEach(function (it) {
      var b = mk('button', it[0] === String(boardLv) ? 'on' : '', it[1]);
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); loadBoard(it[0]); });
      box.appendChild(b);
    });
  }
  function fillBoard(list, lv, emptyMsg, mode) {          // 把榜單畫進指定容器（總榜、單關榜、結算畫面共用）
    list.textContent = ''; list.appendChild(mk('div', 'boardEmpty', '載入中…'));
    return api('/api/top?level=' + lv + '&mode=' + (mode || TD.MODES[TD.mode].api)).then(function (r) {
      list.textContent = '';
      if (!r || !r.ok) { list.appendChild(mk('div', 'boardEmpty', ERR.net)); return; }
      if (!r.list.length) { list.appendChild(mk('div', 'boardEmpty', emptyMsg || '還沒有人上榜，第一名等你！')); return; }
      var me = TD.store.get('td_name') || '';
      r.list.forEach(function (e, i) {
        var row = mk('div', 'brow' + (me && e.name === me ? ' me' : '')), no = mk('span', 'bno r' + Math.min(i + 1, 4), String(i + 1));
        row.appendChild(no); row.appendChild(mk('span', 'bnm', e.name));
        var info = String(lv) === 'all' ? (e.levels ? e.levels + ' 關' : '') : (e.stars ? '★'.repeat(e.stars) : '');
        row.appendChild(mk('span', 'bst', info)); row.appendChild(mk('span', 'bsc', String(e.score)));
        list.appendChild(row);
      });
    });
  }
  function loadBoard(lv) {
    boardLv = lv; renderBoardTabs();
    fillBoard($('boardList'), lv, null, boardMode);
  }
  function renderBoardMode() {          // 榜單上方的模式切換：正常榜／高手榜
    var box = $('boardMode'); box.textContent = '';
    ['normal', 'expert'].forEach(function (k) {
      var code = TD.MODES[k].api, b = mk('button', 'mbtn' + (boardMode === code ? ' on' : ''), TD.MODES[k].name + '榜');
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); boardMode = code; renderBoardMode(); loadBoard(boardLv); });
      box.appendChild(b);
    });
  }
  U.showBoard = function (lv) {
    boardMode = TD.MODES[TD.mode].api; renderBoardMode();
    $('scrBoard').classList.add('show'); loadBoard(lv === undefined ? 'all' : String(lv));
  };

  function pauseUI() {                  // 暫停鈕的字與圖示隨狀態切換
    var on = !!TD.state.paused, b = $('btnPause');
    b.classList.toggle('on', on); $('pauseTxt').textContent = on ? '繼續' : '暫停';
  }
  U.init = function () {
    el.coin = $('hudCoin'); el.life = $('hudLife'); el.wave = $('hudWave');
    el.cbar = $('comboBar'); el.cfill = $('comboFill'); el.ctext = $('comboText');
    el.chint = $('coinHint'); el.hint = $('hint'); el.banner = $('banner'); el.edge = $('edge'); el.panel = $('panel');
    floaters(); updateBest();
    $('buildTag').textContent = '水晶保衛戰 ' + TD.BUILD;
    $('btnHow').addEventListener('pointerdown', function (e) { e.preventDefault(); U.openHow(false); });
    $('btnPause').addEventListener('pointerdown', function (e) {       // 暫停鈕是開關：再按一次就繼續
      e.preventDefault();
      if (!TD.state.running) return;
      if (TD.state.paused) { TD.state.paused = false; $('scrPause').classList.remove('show'); TD.audio.unlock(); }
      else { TD.state.paused = true; $('scrPause').classList.add('show'); }
      pauseUI();
    });
    $('btnHelp').addEventListener('pointerdown', function (e) { e.preventDefault(); U.openHow(true); });
    $('btnHowClose').addEventListener('pointerdown', function (e) { e.preventDefault(); U.closeHow(); });
    $('btnPrev').addEventListener('pointerdown', function (e) { e.preventDefault(); if (howPage > 0) { howPage--; renderHow(); } });
    $('btnNext').addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (howPage < HOW.length - 1) { howPage++; renderHow(); } else U.closeHow();
    });
    $('btnHome').addEventListener('pointerdown', function (e) { e.preventDefault(); updateBest(); U.showLevels(); });
    $('btnNextLv').addEventListener('pointerdown', function (e) { e.preventDefault(); TD.start(TD.levelIndex + 1); });
    $('btnLvBack').addEventListener('pointerdown', function (e) { e.preventDefault(); $('scrLevels').classList.remove('show'); updateBest(); $('scrStart').classList.add('show'); });
    $('btnBoard').addEventListener('pointerdown', function (e) { e.preventDefault(); U.showBoard('all'); });
    $('btnBoardEnd').addEventListener('pointerdown', function (e) { e.preventDefault(); U.showBoard(TD.levelIndex); });
    $('btnBoardClose').addEventListener('pointerdown', function (e) { e.preventDefault(); $('scrBoard').classList.remove('show'); });
    $('btnSubmit').addEventListener('pointerdown', function (e) { e.preventDefault(); submitScore(); });
    $('inpName').addEventListener('keydown', function (e) { if (e.key === 'Enter') submitScore(); });
    $('btnTal').addEventListener('pointerdown', function (e) { e.preventDefault(); renderTal(); $('scrTal').classList.add('show'); });
    $('btnTalClose').addEventListener('pointerdown', function (e) { e.preventDefault(); $('scrTal').classList.remove('show'); U.showLevels(); });
    $('btnTalReset').addEventListener('pointerdown', function (e) { e.preventDefault(); TD.resetTalents(); renderTal(); });
    el.gems = $('gems'); el.storm = $('btnStorm'); el.rain = $('btnRain'); el.prev = $('preview');
    el.storm.insertBefore(sprite('skill_storm', 26), el.storm.firstChild);
    el.rain.insertBefore(sprite('skill_rain', 26), el.rain.firstChild);
    el.storm.addEventListener('pointerdown', function (e) { e.preventDefault(); TD.useSkill('storm'); });
    el.rain.addEventListener('pointerdown', function (e) { e.preventDefault(); TD.useSkill('rain'); });

    TD.on('hud', function () { if (!dirty) { dirty = true; requestAnimationFrame(flush); } });
    TD.on('coinarrive', function () {
      var n = performance.now();
      if (n - lastPop < 140) return;
      lastPop = n; restart($('chipCoin'), 'pop', 320);
    });
    TD.on('wave', function (d) {
      el.banner.innerHTML = '第 ' + d.n + ' 波' + (d.boss ? '<small>Boss 來了</small>' : '');
      restart(el.banner, 'run', 1700);
      if (d.n === 1) TD.audio.voice('waveStart');
      // 新敵人第一次登場：給一句提示（記在本機，同一種只講一次）
      var seen; try { seen = JSON.parse(TD.store.get('td_seen') || '{}') || {}; } catch (e) { seen = {}; }
      for (var i = 0; i < d.types.length; i++) {
        var t = d.types[i];
        if (t !== 'boss' && !seen[t] && TIPS[t]) { seen[t] = 1; TD.store.set('td_seen', JSON.stringify(seen)); hint(TIPS[t], 6500); TD.audio.warn(); break; }
      }
    });
    TD.on('preview', function (d) {
      el.prev.textContent = '';
      if (!d || !d.types.length) { el.prev.classList.remove('on'); return; }
      var wb = mk('b'); wb.appendChild(sprite('ico_warn', 20)); wb.appendChild(document.createTextNode('下一波')); el.prev.appendChild(wb);
      d.types.forEach(function (t) {
        var sp = mk('span', t === 'boss' ? 'boss' : ''); sp.appendChild(sprite(ICONS[t], 20)); sp.appendChild(document.createTextNode(NAMES[t] || t)); el.prev.appendChild(sp);
      });
      el.prev.classList.add('on');
    });
    TD.on('leak', function () {
      restart($('chipLife'), 'hurt', 520);
      el.edge.className = 'alert'; setTimeout(function () { el.edge.className = ''; }, 380);
    });
    TD.on('boss', function () {
      el.edge.className = 'boss'; setTimeout(function () { el.edge.className = ''; }, 700);
      hint('金色題目是弱點題，答對就能破盾！', 6500); TD.audio.voice('boss');
    });
    TD.on('setdone', function (d) {
      var t = '組獎勵 +' + d.bonus + ' 金幣';
      if (d.perfect) t = '全對！組獎勵 +' + d.bonus + ' 金幣，大招多 2 格';
      if (d.healed) t += '，水晶回 1 命';
      $('restR').textContent = t;
    });
    TD.on('rest', function (on) { if (on) hint('5 題完成！趁現在看戰場、蓋塔或升級', 3200); });
    TD.on('shieldback', function () { hint('護盾又回來了，再答金色題！', 3200); });
    TD.on('shieldbreak', function () { hint('破盾了！趁現在全力輸出', 2600); TD.audio.voice('shieldBreak'); });
    TD.on('clutch', function (on) { el.panel.classList.toggle('clutch', on); });
    TD.on('built', function () {
      if (TD.state.built === 1) hint(TD.mode === 'fun' ? '很好！打倒氣球會掉金幣，記得點一下撿起來' : '答對題目賺金幣，連對還能點燃水晶', 7000);
    });
    TD.on('deny', function () { hint('金幣不夠，先答題賺金幣！', 2200); });
    TD.on('end', function (d) { setTimeout(function () { showEnd(d.won); }, d.won ? 900 : 500); });

    $('btnSound').addEventListener('pointerdown', function (e) {
      e.preventDefault();
      this.textContent = TD.audio.toggle() ? '🔊' : '🔇';
    });
    $('btnSound').textContent = TD.audio.isOn() ? '🔊' : '🔇';
    $('btnResume').addEventListener('pointerdown', function () {
      TD.state.paused = false; $('scrPause').classList.remove('show'); TD.audio.unlock(); pauseUI();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && TD.state.running && !TD.state.paused) {
        TD.state.paused = true; $('scrPause').classList.add('show'); pauseUI();
      }
    });
    flush();
  };

  U.beginRun = function () {
    $('scrStart').classList.remove('show'); $('scrEnd').classList.remove('show'); $('scrHow').classList.remove('show');
    el.panel.classList.remove('clutch', 'weak', 'bounty');
    shown = {};
    flush();
    el.prev.classList.remove('on');
    hint(TD.mode === 'fun' ? '先蓋塔！打倒氣球會掉金幣，點一下撿起來' : '趁準備時間，快點答題賺金幣，再蓋塔！', 8000);
    if (TD.levelIndex > 0) setTimeout(function () { if (TD.state.running && !TD.state.paused) hint(TD.level.newTip, 6000); }, 8600);
  };
})();
