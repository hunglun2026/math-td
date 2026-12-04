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
      running: false, paused: false, won: false, built: 0,
      energy: 0, skillUsed: 0, countdown: 0, setCount: 0, setPerfect: true, boostUntil: 0, orbBoostUntil: 0, sets: 0, kills: 0, bestStreak: 0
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
    var s = TD.state, R = C.reward, gold = 0, setDone = false, setBonusGold = 0;
    s.answered++;
    s.lastAnswerAt = performance.now();
    if (ok) {
      s.correct++;
      s.combo++;
      if (s.combo > s.maxCombo) s.maxCombo = s.combo;
      s.energy = Math.min(TD.energyNeed(), s.energy + 1);
      gold = R.base + Math.min(s.combo - 1, R.maxCombo) * R.perCombo;
      if (q.bounty) gold *= R.bounty;
      s.setCount++;
      if (TD.CFG.pace.rest && s.setCount >= R.setSize) {   // （一般模式）每答對 5 題結算一組：加獎金、全對多給大招氣、水晶回 1 命，再進入充能空檔
        setDone = s.wave > 0;                              // 準備時間還沒有敵人，不需要停下來，獎勵照給
        var perfect = s.setPerfect, bonus = perfect ? R.setPerfect : R.setBonus, healed = false;
        gold += bonus;
        if (perfect) s.energy = Math.min(TD.energyNeed(), s.energy + TD.CFG.pace.ultSetPerfect);
        if (TD.CFG.pace.setHeal && s.lives < TD.CFG.lives) { s.lives = Math.min(TD.CFG.lives, s.lives + TD.CFG.pace.setHeal); healed = true; TD.emit('hud'); }
        s.sets++; s.setCount = 0; s.setPerfect = true; setBonusGold = bonus;
        TD.emit('setdone', { bonus: bonus, perfect: perfect, healed: healed, rest: setDone });
      }
    } else {
      s.combo = TD.CFG.pace.comboDrop ? Math.max(0, s.combo - TD.CFG.pace.comboDrop) : 0;   // 一般模式連擊只降 2；高手模式歸零
      s.setPerfect = false;
      s.energy = Math.max(0, s.energy - 2);          // 答錯只扣 2 格，不歸零
      gold = Math.round(R.base * R.wrongRatio);
      s.wrong[q.key] = (s.wrong[q.key] || 0) + 1;
    }
    TD.addCoins(gold);
    return { ok: ok, gold: gold, combo: s.combo, tier: TD.heatTier(), setDone: setDone, setBonus: setBonusGold };
  };

  /* 三星：只看水晶剩多少血（過關 1 星、剩 60% 以上 2 星、剩 90% 以上 3 星） */
  TD.stars = function () {
    var s = TD.state;
    if (!s.won) return 0;
    var r = s.lives / TD.CFG.lives;
    return r >= 0.9 ? 3 : (r >= 0.6 ? 2 : 1);
  };

  /* ---- 排行榜：分數公式與裝置 id（伺服端用同一條公式驗證上限：1000*星+答對*20+最高連擊*10+剩命*30+波數*40） ---- */
  TD.score = function () {            // 輸掉的局也算分（星 0、命 0，但答對與連擊、撐到的波數都算），任何分數都能上榜
    var s = TD.state;
    return 1000 * TD.stars() + s.correct * 20 + s.maxCombo * 10 + s.lives * 30 + (s.wave || 0) * 40;
  };
  TD.cid = function () {
    var id = TD.store.get('td_cid');
    if (!id || id.length < 8) {
      id = 'c' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
      TD.store.set('td_cid', id);
    }
    return id;
  };

  /* ---- 大招：答對集氣，集滿後手動施放 ---- */
  TD.energyNeed = function () { return TD.CFG.pace.ultBase - TD.talentLevel('charge'); };
  TD.skillReady = function () { return TD.state.running && TD.state.energy >= TD.energyNeed(); };
  TD.useSkill = function (kind) {
    var s = TD.state;
    if (!TD.skillReady() || s.paused) return false;
    s.energy = 0; s.skillUsed++;
    if (kind === 'rain') TD.addCoins(80); else TD.emit('storm');
    TD.emit('skill', kind); TD.emit('hud');
    return true;
  };

  /* ---- 進度：每關最高星數、永久天賦（用星星換，可隨時重置） ---- */
  var TAL = {
    coin:   { name: '富豪起手', desc: '每關開局金幣', unit: '+', vals: [0, 30, 60, 100] },
    reward: { name: '算術賞金', desc: '每題答對基礎金幣', unit: '+', vals: [0, 2, 4, 6] },
    life:   { name: '堅固水晶', desc: '水晶生命', unit: '+', vals: [0, 3, 6, 10] },
    charge: { name: '神速充能', desc: '大招少集幾格', unit: '-', vals: [0, 1, 2, 3] }
  };
  TD.TALENTS = TAL;
  function load(k, def) { try { return JSON.parse(TD.store.get(k)) || def; } catch (e) { return def; } }
  function starKey() { return TD.mode === 'fun' ? 'td_stars_fun' : 'td_stars'; }       // 娛樂模式有自己的進度，從第 1 關開始逐關解鎖
  TD.starsOf = function (mainOnly) { var a = load(mainOnly ? 'td_stars' : starKey(), []); return TD.LEVELS.map(function (_, i) { return a[i] || 0; }); };
  TD.saveStars = function (i, n) {
    var a = TD.starsOf();
    if (n > a[i]) { a[i] = n; TD.store.set(starKey(), JSON.stringify(a)); }
  };
  TD.unlocked = function (i) { return i === 0 || TD.starsOf()[i - 1] >= 1; };
  TD.talentLevel = function (k) { return load('td_talents', {})[k] || 0; };
  TD.talentBonus = function (k) { return TD.mode === 'fun' ? 0 : TAL[k].vals[TD.talentLevel(k)]; };   // 天賦只用在答題模式，娛樂模式不加成
  TD.starsFree = function () {
    var total = TD.starsOf(true).reduce(function (a, b) { return a + b; }, 0), t = load('td_talents', {});      // 天賦只吃答題模式的星星
    return total - Object.keys(TAL).reduce(function (a, k) { return a + (t[k] || 0); }, 0);
  };
  TD.buyTalent = function (k) {
    var t = load('td_talents', {});
    if ((t[k] || 0) >= 3 || TD.starsFree() < 1) return false;
    t[k] = (t[k] || 0) + 1; TD.store.set('td_talents', JSON.stringify(t));
    return true;
  };
  TD.resetTalents = function () { TD.store.set('td_talents', '{}'); };

  TD.store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
})();
