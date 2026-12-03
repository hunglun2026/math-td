/* 遊戲狀態與規則：事件匯流排、金幣、連擊、評星。畫面與答題都只透過這裡溝通。 */
(function () {
  var TD = window.TD = window.TD || {};
  var C = TD.CFG;
  var bus = new EventTarget();

  TD.on = function (name, fn) { bus.addEventListener(name, function (e) { fn(e.detail); }); };
  TD.emit = function (name, detail) { bus.dispatchEvent(new CustomEvent(name, { detail: detail })); };

  TD.state = {};
  TD.reset = function () {
    TD.state = {
      coins: C.startCoins, lives: C.lives, wave: 0,
      combo: 0, maxCombo: 0, answered: 0, correct: 0, wrong: {},
      lastAnswerAt: performance.now(), clutch: false,
      running: false, paused: false, won: false, built: 0
    };
    TD.emit('hud');
  };

  TD.heatTier = function () {            // 0 平常 1 點燃 2 暴走
    var c = TD.state.combo;
    return c >= 10 ? 2 : (c >= 5 ? 1 : 0);
  };
  TD.addCoins = function (n) { TD.state.coins += n; TD.emit('hud'); };
  TD.spend = function (n) {
    if (TD.state.coins < n) return false;
    TD.state.coins -= n; TD.emit('hud');
    return true;
  };
  TD.loseLife = function (n) {
    var s = TD.state;
    s.lives = Math.max(0, s.lives - n);
    TD.emit('hud');
  };

  /* 一題作答的結算：回傳這題拿到的金幣等資訊 */
  TD.answer = function (q, ok) {
    var s = TD.state, R = C.reward, gold = 0;
    s.answered++;
    s.lastAnswerAt = performance.now();
    if (ok) {
      s.correct++;
      s.combo++;
      if (s.combo > s.maxCombo) s.maxCombo = s.combo;
      gold = R.base + Math.min(s.combo - 1, R.maxCombo) * R.perCombo;
      if (q.bounty) gold *= R.bounty;
    } else {
      s.combo = 0;
      gold = Math.round(R.base * R.wrongRatio);
      s.wrong[q.key] = (s.wrong[q.key] || 0) + 1;
    }
    TD.addCoins(gold);
    return { ok: ok, gold: gold, combo: s.combo, tier: TD.heatTier() };
  };

  TD.stars = function () {
    var s = TD.state;
    if (!s.won) return 0;
    var acc = s.answered ? s.correct / s.answered : 0;
    return acc >= 0.9 ? 3 : (acc >= 0.7 ? 2 : 1);
  };

  TD.store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
})();
