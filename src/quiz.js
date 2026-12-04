/* 九九乘法答題引擎（DOM 答題區）
 * 流暢原則：判定與回饋同一幀完成；換題只改 textContent；難度計算放閒置時間；
 * 戰場完全不等答題，獎勵動畫由戰場自己非同步播放。 */
(function () {
  var TD = window.TD = window.TD || {};
  var Q = TD.quiz = { current: null, active: false };

  var panel, stemEl, tagEl, optEls;
  var facts = [], byKey = {}, mastery = {};
  var queue = [], recent = [], revenge = [];
  var asked = 0, level = 1, win = [], sinceChange = 0;
  var lockUntil = 0, shownAt = 0, answered = false, timer = 0;
  var weakPending = false, weakWait = 0;
  var STARTERS = [[3, 4], [2, 6], [5, 3]];
  var HARD = ['7×7', '8×8', '6×8', '7×9', '6×7', '8×9'];   // 最後一關的易混題，抽中機率加重

  for (var a = 2; a <= 9; a++) {
    for (var b = a; b <= 9; b++) {
      var p = a * b;
      var f = { a: a, b: b, p: p, lv: p <= 25 ? 1 : (p <= 48 ? 2 : 3), key: a + '×' + b };
      facts.push(f); byKey[f.key] = f;
    }
  }

  function rnd(n) { return Math.floor(Math.random() * n); }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = rnd(i + 1), t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  var idle = window.requestIdleCallback ? function (fn) { requestIdleCallback(fn, { timeout: 200 }); }
    : function (fn) { setTimeout(fn, 0); };

  /* ---- 出題 ---- */
  function weightOf(f) {
    var m = mastery[f.key] || { ok: 0, bad: 0 };
    var w = Math.max(0.3, 1 + 2 * m.bad - 0.3 * m.ok);
    return TD.CFG.tables && TD.CFG.tables.length > 6 && HARD.indexOf(f.key) >= 0 ? w * 1.8 : w;
  }
  function allowed() {          // 本關的題庫：a 或 b 在本關乘法表內；最後一關額外加重平方數與易混題
    var t = TD.CFG.tables;
    var list = t ? facts.filter(function (f) { return t.indexOf(f.a) >= 0 || t.indexOf(f.b) >= 0; }) : facts;
    return list.length ? list : facts;
  }
  function pickByLevel(lv) {
    var base = allowed(), pool = base.filter(function (f) { return f.lv === lv && recent.indexOf(f.key) < 0; });
    if (!pool.length) pool = base.filter(function (f) { return f.lv === lv; });
    if (!pool.length) pool = base.filter(function (f) { return recent.indexOf(f.key) < 0; });
    if (!pool.length) pool = base;
    var sum = 0, i;
    for (i = 0; i < pool.length; i++) sum += weightOf(pool[i]);
    var r = Math.random() * sum;
    for (i = 0; i < pool.length; i++) { r -= weightOf(pool[i]); if (r <= 0) return pool[i]; }
    return pool[pool.length - 1];
  }
  function distractors(f) {
    var a = f.a, b = f.b, p = f.p, c = [];
    function add(v) { if (v > 0 && v <= 99 && v !== p && c.indexOf(v) < 0) c.push(v); }
    shuffle([(a + 1) * b, (a - 1) * b, a * (b + 1), a * (b - 1), p + a, p - a, p + b, p - b,
      p + 10, p - 10, p + 1, p - 1, +String(p).split('').reverse().join('')]).forEach(add);
    var out = c.slice(0, 3), g = 0;
    while (out.length < 3 && g++ < 50) {
      var v = p + rnd(25) - 12;
      if (v > 0 && v !== p && out.indexOf(v) < 0) out.push(v);
    }
    return out;
  }
  function build(f, flags) {
    var opts = shuffle([f.p].concat(distractors(f)));
    var swap = Math.random() < 0.5;
    return {
      key: f.key, a: swap ? f.b : f.a, b: swap ? f.a : f.b, p: f.p,
      stem: (swap ? f.b : f.a) + ' × ' + (swap ? f.a : f.b) + ' = ?',
      options: opts, ans: opts.indexOf(f.p),
      bounty: !!(flags && flags.bounty), weak: !!(flags && flags.weak), lv: f.lv
    };
  }
  function make() {
    var f;
    if (Q._made < STARTERS.length) {     // 前三題固定從簡單題開始，讓新手先建立信心
      var s = STARTERS[Q._made], sf = byKey[Math.min(s[0], s[1]) + '×' + Math.max(s[0], s[1])];
      Q._made++;
      if (allowed().indexOf(sf) < 0) { f = pickByLevel(1); recent.push(f.key); return build(f); }
      return build(sf);
    }
    for (var i = 0; i < revenge.length; i++) {
      if (asked + queue.length >= revenge[i].due) {
        var r = revenge.splice(i, 1)[0];
        return build(byKey[r.key], { bounty: true });
      }
    }
    var lv = TD.state.clutch ? 1 : level, r2 = Math.random();
    if (!TD.state.clutch) lv = r2 < 0.7 ? level : (r2 < 0.9 ? Math.max(1, level - 1) : Math.min(3, level + 1));
    f = pickByLevel(lv);
    recent.push(f.key); if (recent.length > 4) recent.shift();
    Q._made++;
    return build(f);
  }
  function refill() { while (queue.length < 2) queue.push(make()); }

  /* ---- 難度與記錄（閒置時算，不卡換題） ---- */
  function adapt(ok, ms, q) {
    var m = mastery[q.key] || (mastery[q.key] = { ok: 0, bad: 0 });
    if (ok) m.ok++; else m.bad++;
    win.push({ ok: ok, ms: ms }); if (win.length > 5) win.shift();
    sinceChange++;
    if (win.length === 5 && sinceChange >= 5) {
      var good = win.filter(function (x) { return x.ok; }).length;
      var avg = win.reduce(function (s, x) { return s + x.ms; }, 0) / 5;
      if (good >= 4 && avg < 4500 && level < 3) { level++; sinceChange = 0; }
      else if ((good <= 2 || avg > 12000) && level > 1) { level--; sinceChange = 0; }
    }
    if (!ok && !q.bounty) revenge.push({ key: q.key, due: asked + 3 });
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
      q = build(pickByLevel(3), { weak: true });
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
    if (!Q.active || answered || now < lockUntil) return;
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
    var wait = ok ? 120 : 650;           // 答對立刻換題；答錯停一下看正解（戰場照跑）
    lockUntil = now + wait;
    clearTimeout(timer);
    timer = setTimeout(next, wait);
    idle(function () { adapt(ok, ms, q); });
  }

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
    try { mastery = JSON.parse(TD.store.get('td_mastery') || '{}') || {}; } catch (e) { mastery = {}; }
  };
  Q.start = function () {
    queue = []; recent = []; revenge = []; win = [];
    asked = 0; level = 1; sinceChange = 0; weakPending = false; weakWait = 0; Q._made = 0;
    Q.active = true;
    refill();
    next();
  };
  Q.stop = function () {
    Q.active = false; clearTimeout(timer);
    TD.store.set('td_mastery', JSON.stringify(mastery));
  };
  Q.requestWeak = function () { weakPending = true; weakWait = 0; };
  Q.pick = pick;                          // 測試用
  Q.level = function () { return level; };
})();
