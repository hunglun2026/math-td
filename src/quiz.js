/* 九九乘法答題引擎（DOM 答題區）
 * 流暢原則：判定與回饋同一幀完成；換題只改 textContent；難度計算放閒置時間；
 * 戰場完全不等答題，獎勵動畫由戰場自己非同步播放。
 * 出題（2026-12-04 改）：前面幾關先照乘法表「由小到大依序」出（2×1、2×2、2×3…），算過的不重複；
 * 之後（或沒有依序設定的關卡）從題庫抽，由簡單開始、逐步放進較難的題，並避開最近問過的題（a×b 與 b×a 算同一題）。 */
(function () {
  var TD = window.TD = window.TD || {};
  var Q = TD.quiz = { current: null, active: false };

  var panel, stemEl, tagEl, optEls;
  var mastery = {};
  var pool = [], byKey = {}, seqList = [], seqI = 0, seen = {}, recent = [], revenge = [];
  var queue = [];
  var asked = 0, lockUntil = 0, shownAt = 0, answered = false, timer = 0, restT = 0, skipT = 0;
  var weakPending = false, weakWait = 0;
  var HARD = ['7×7', '8×8', '6×8', '7×9', '6×7', '8×9'];   // 易混題，最後幾關抽中機率加重

  function rnd(n) { return Math.floor(Math.random() * n); }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = rnd(i + 1), t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  var idle = window.requestIdleCallback ? function (fn) { requestIdleCallback(fn, { timeout: 200 }); }
    : function (fn) { setTimeout(fn, 0); };
  function nkey(a, b) { return Math.min(a, b) + '×' + Math.max(a, b); }

  /* ---- 題庫：本關乘法表（含複習用的表）各乘 1～9，a×b 與 b×a 只留一題 ---- */
  function mkFact(a, b) {
    var p = a * b;
    return { a: a, b: b, p: p, key: nkey(a, b), lv: p <= 25 ? 1 : (p <= 48 ? 2 : 3) };
  }
  function buildPool() {
    var C = TD.CFG, L = TD.level || {}, T = (C.tables || [2, 3, 4, 5, 6, 7, 8, 9]).slice(), m, f;
    pool = []; byKey = {}; seqList = []; seqI = 0; seen = {}; recent = []; revenge = [];
    T.sort(function (x, y) { return x - y; }).forEach(function (t) {
      for (m = 1; m <= 9; m++) {
        f = mkFact(t, m);
        if (!byKey[f.key]) { byKey[f.key] = f; pool.push(f); }
      }
    });
    pool.sort(function (x, y) { return x.p - y.p || x.a - y.a; });
    if (L.seq) {                                         // 依序出題：主要的表由小到大，每張表 ×1 到 ×9
      var prim = (L.primary || T).slice().sort(function (x, y) { return x - y; }), used = {};
      prim.forEach(function (t) {
        for (m = 1; m <= 9; m++) {
          var k = nkey(t, m);
          if (used[k]) continue;
          used[k] = 1; seqList.push(mkFact(t, m));
        }
      });
    }
  }

  /* ---- 出題 ---- */
  function weightOf(f) {
    var m = mastery[f.key] || { ok: 0, bad: 0 };
    var w = Math.max(0.3, 1 + 2 * m.bad - 0.3 * m.ok);
    return TD.levelIndex >= 3 && HARD.indexOf(f.key) >= 0 ? w * 1.8 : w;
  }
  function allowedCount() {         // 目前開放多少題：由簡單開始，隨題數慢慢放進難的
    if (seqList.length && seqI >= seqList.length) return pool.length;
    var base = Math.min(pool.length, 14 + Math.floor(asked * 0.9));
    return TD.state && TD.state.clutch ? Math.min(base, 18) : base;
  }
  function pickFromBag(hard) {
    var n = allowedCount(), list = pool.slice(0, n), win = Math.min(10, Math.floor(n / 2));
    if (hard) {
      list = pool.filter(function (f) { return f.lv === 3; });
      if (!list.length) list = pool.slice(-6);
      win = Math.min(win, 3);
    }
    if (TD.state && TD.state.clutch) { var easy = list.filter(function (f) { return f.lv === 1; }); if (easy.length) list = easy; }
    var rc = recent.slice(-win);
    var cand = list.filter(function (f) { return rc.indexOf(f.key) < 0 && !seen[f.key]; });
    if (!cand.length) {                // 這批都問過了：重新洗牌，但仍避開最近問過的
      list.forEach(function (f) { delete seen[f.key]; });
      cand = list.filter(function (f) { return rc.indexOf(f.key) < 0; });
    }
    if (!cand.length) cand = list;
    var sum = 0, i;
    for (i = 0; i < cand.length; i++) sum += weightOf(cand[i]);
    var r = Math.random() * sum;
    for (i = 0; i < cand.length; i++) { r -= weightOf(cand[i]); if (r <= 0) return cand[i]; }
    return cand[cand.length - 1];
  }
  function distractors(f) {
    var a = f.a, b = f.b, p = f.p, c = [];
    function add(v) { if (v > 0 && v <= 99 && v !== p && c.indexOf(v) < 0) c.push(v); }
    shuffle([(a + 1) * b, (a - 1) * b, a * (b + 1), a * (b - 1), p + a, p - a, p + b, p - b,
      p + 10, p - 10, p + 1, p - 1, +String(p).split('').reverse().join('')]).forEach(add);
    var out = c.slice(0, 3), g = 0;
    while (out.length < 3 && g++ < 60) {
      var v = p + rnd(25) - 12;
      if (v > 0 && v !== p && out.indexOf(v) < 0) out.push(v);
    }
    return out;
  }
  function build(f, flags) {
    var opts = shuffle([f.p].concat(distractors(f)));
    var swap = !!(flags && flags.swap);
    return {
      key: f.key, a: swap ? f.b : f.a, b: swap ? f.a : f.b, p: f.p,
      stem: (swap ? f.b : f.a) + ' × ' + (swap ? f.a : f.b) + ' = ?',
      options: opts, ans: opts.indexOf(f.p),
      bounty: !!(flags && flags.bounty), weak: !!(flags && flags.weak), lv: f.lv
    };
  }
  function swapOk(f) { return TD.levelIndex >= 2 && f.a > 1 && f.b > 1 && Math.random() < 0.5; }   // 前兩關固定「表在前」，之後才隨機換邊（有 1 的題不換）
  function remember(f) { recent.push(f.key); if (recent.length > 24) recent.shift(); seen[f.key] = 1; }
  function make() {
    var f;
    for (var i = 0; i < revenge.length; i++) {          // 答錯的題：隔幾題後以「復仇題」再出一次
      if (asked + 2 >= revenge[i].due) {
        var r = revenge.splice(i, 1)[0];
        remember(r.f);
        return build(r.f, { bounty: true });
      }
    }
    if (seqI < seqList.length) { f = seqList[seqI++]; remember(f); return build(f); }
    f = pickFromBag(false); remember(f);
    return build(f, { swap: swapOk(f) });
  }
  function refill() { while (queue.length < 2) queue.push(make()); }

  /* ---- 記錄（閒置時算，不卡換題） ---- */
  function adapt(ok, ms, q) {
    var m = mastery[q.key] || (mastery[q.key] = { ok: 0, bad: 0 });
    if (ok) m.ok++; else m.bad++;
    if (!ok && !q.bounty && byKey[q.key]) revenge.push({ f: byKey[q.key], due: asked + 4 });
    if (q.weak && !ok) { weakPending = true; weakWait = 1; }
  }

  /* ---- 畫面 ---- */
  function render(q) {
    stemEl.textContent = q.stem;
    for (var i = 0; i < 4; i++) {
      optEls[i].textContent = q.options[i];
      optEls[i].dataset.state = 'idle';
    }
    panel.classList.toggle('weak', q.weak);
    panel.classList.toggle('bounty', q.bounty);
    panel.classList.toggle('clutch', !!TD.state.clutch);
    tagEl.textContent = q.weak ? '弱點鎖定　答對破盾' : (q.bounty ? '復仇懸賞　金幣 x3' : '能量校準');
  }
  function next() {
    if (!Q.active) return;
    var q;
    if (weakPending && weakWait <= 0) {
      weakPending = false;
      var hf = pickFromBag(true); remember(hf);
      q = build(hf, { weak: true });
    } else {
      if (weakPending) weakWait--;
      if (TD.state.clutch && queue.length && queue[0].lv > 1) queue.length = 0;
      q = queue.shift() || make();
    }
    asked++;
    Q.current = q;
    render(q);
    answered = false;
    shownAt = performance.now();
    lockUntil = shownAt + 120;           // 換題後 120ms 內不判定，防止連點誤判
    idle(refill);
  }

  function pick(i) {
    var now = performance.now();
    if (!Q.active || Q.resting || answered || now < lockUntil || TD.state.paused) return;
    answered = true;
    var q = Q.current, ok = (i === q.ans), ms = now - shownAt, el = optEls[i];
    el.dataset.state = ok ? 'correct' : 'wrong';
    if (!ok) optEls[q.ans].dataset.state = 'reveal';
    var res = TD.answer(q, ok);
    TD.audio[ok ? 'ding' : 'wrong'](res.combo);
    var r = el.getBoundingClientRect();
    requestAnimationFrame(function () {
      TD.emit('answer', { ok: ok, res: res, q: q, cx: r.left + r.width / 2, cy: r.top });
      if (ok && q.weak) TD.emit('weak');
    });
    var P = TD.CFG.pace, sp = TD.SPEED || 1, wait = (ok ? P.correctMs : P.wrongMs) / sp;   // 測試加速時停頓也跟著縮短   // 答完停一下：看金幣飛上去、看戰場；答錯多停一點看正解
    lockUntil = now + wait;
    clearTimeout(timer);
    timer = setTimeout(res.setDone ? startRest : next, wait);
    idle(function () { adapt(ok, ms, q); });
  }

  /* ---- 題組空檔：答對 5 題後收起題目，讓玩家看戰場、蓋塔；1.5 秒後可提前跳過 ---- */
  function startRest() {
    if (!Q.active) return;
    var P = TD.CFG.pace;
    Q.resting = true;
    panel.classList.add('rest'); panel.classList.remove('canskip');
    TD.emit('rest', true);
    clearTimeout(restT); clearTimeout(skipT);
    var sp = TD.SPEED || 1;
    skipT = setTimeout(function () { panel.classList.add('canskip'); }, P.restLockMs / sp);
    restT = setTimeout(endRest, P.restMs / sp);
  }
  function endRest() {
    if (!Q.resting) return;
    clearTimeout(restT); clearTimeout(skipT);
    Q.resting = false;
    panel.classList.remove('rest', 'canskip');
    TD.emit('rest', false);
    next();
  }
  Q.skipRest = function () { if (Q.resting && panel.classList.contains('canskip')) endRest(); };

  /* ---- 對外 ---- */
  Q.init = function () {
    panel = document.getElementById('panel');
    stemEl = document.getElementById('stem');
    tagEl = document.getElementById('tag');
    optEls = [].slice.call(document.querySelectorAll('.opt'));
    optEls.forEach(function (el, i) {
      el.addEventListener('pointerdown', function (e) { e.preventDefault(); pick(i); });
    });
    window.addEventListener('keydown', function (e) {
      var k = +e.key;
      if (k >= 1 && k <= 4) pick(k - 1);
    });
    var sk = document.getElementById('btnSkipRest');
    if (sk) sk.addEventListener('pointerdown', function (e) { e.preventDefault(); Q.skipRest(); });
    try { mastery = JSON.parse(TD.store.get('td_mastery') || '{}') || {}; } catch (e) { mastery = {}; }
  };
  Q.start = function () {
    if (TD.CFG.pace.quiz === false) {                    // 娛樂模式：不出題，收起答題區
      Q.active = false; Q.resting = false; clearTimeout(timer); clearTimeout(restT); clearTimeout(skipT);
      panel.classList.remove('rest', 'canskip'); panel.classList.add('noquiz');
      return;
    }
    panel.classList.remove('noquiz');
    buildPool();
    clearTimeout(restT); clearTimeout(skipT); Q.resting = false; panel.classList.remove('rest', 'canskip');
    queue = []; asked = 0; weakPending = false; weakWait = 0;
    Q.active = true;
    refill();
    next();
  };
  Q.stop = function () {
    Q.active = false; clearTimeout(timer); clearTimeout(restT); clearTimeout(skipT); Q.resting = false;
    if (panel) panel.classList.remove('rest', 'canskip');
    TD.store.set('td_mastery', JSON.stringify(mastery));
  };
  Q.requestWeak = function () { weakPending = true; weakWait = 0; };
  Q.pick = pick;                          // 測試用
  Q.level = function () { return Math.min(3, 1 + Math.floor(asked / 25)); };
  Q.debugPlan = function () { return { seq: seqList.map(function (f) { return f.a + '×' + f.b; }), pool: pool.length }; };   // 測試用
})();
