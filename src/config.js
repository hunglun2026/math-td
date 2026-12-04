/* 全部數值集中在這裡，調平衡只改這個檔 */
var TD = window.TD = window.TD || {};
TD.BUILD = 'v1.12.0';           // 三段式版本號，顯示在「?」說明頁底部。小改動加最後一位，新功能加中間，大改版加第一位（v1.9 之前是 b1~b9）
TD.ASSET_V = '8';   // 圖集、地圖、背景圖的版本號：換任何圖片都要改，否則 CDN 與瀏覽器會拿舊的（assets 設了一年快取）
TD.SPEED = +((/[?&]speed=([\d.]+)/.exec(location.search) || [0, 1])[1]);   // 測試用：?speed=3 讓遊戲時間加速
TD.CFG = {
  W: 540, H: 720,
  lives: 20,
  startCoins: 300,
  // 塔種：cost 蓋塔費用、up 升 2~5 階的費用；tiers 每階的數值（共 5 階）
  //   dmg 每發剝掉幾層、every 發射間隔 ms、range 射程 px
  //   slow 減速後速度倍率、slowMs 減速時間；splash 爆炸半徑；chain 連鎖數、chainR 連鎖距離；multi 一次打幾個目標
  maxLevel: 5,
  towers: [
    { id: 'crystal', name: '水晶塔', desc: '單體穩定輸出，什麼氣球都能打', kind: 'single', glow: 0x9fe8ff,
      frames: ['tower1', 'tower2', 'tower3', 'tower4', 'tower5'], cost: 90, up: [110, 160, 230, 330],
      shot: [0x7fe9ff, 0xb79cff, 0xffd23f, 0xff9ee0, 0xffffff],
      tiers: [{ dmg: 1, every: 800, range: 125 }, { dmg: 2, every: 750, range: 140 }, { dmg: 3, every: 700, range: 155 },
              { dmg: 3, every: 520, range: 170, multi: 2 }, { dmg: 4, every: 380, range: 185, multi: 3 }] },
    { id: 'frost', name: '冰霜塔', desc: '冰彈命中後讓氣球慢下來', kind: 'slow', glow: 0xb8ecff,
      frames: ['frost1', 'frost2', 'frost3', 'frost4', 'frost5'], cost: 100, up: [120, 170, 240, 340],
      shot: [0xbfeaff, 0xa5e0ff, 0xe8f8ff, 0xc9b5ff, 0xffffff],
      tiers: [{ dmg: 1, every: 900, range: 125, slow: 0.55, slowMs: 1800 },
              { dmg: 1, every: 800, range: 140, slow: 0.45, slowMs: 2400 },
              { dmg: 2, every: 700, range: 155, slow: 0.35, slowMs: 3000 },
              { dmg: 2, every: 560, range: 170, slow: 0.3, slowMs: 3400, multi: 2 },
              { dmg: 3, every: 420, range: 185, slow: 0.25, slowMs: 3800, multi: 3 }] },
    { id: 'fire', name: '火砲塔', desc: '爆炸會波及周圍，一次打一群', kind: 'splash', glow: 0xffb27a,
      frames: ['fire1', 'fire2', 'fire3', 'fire4', 'fire5'], cost: 130, up: [140, 200, 290, 420],
      shot: [0xff9a4d, 0xff7a3d, 0xff5a3d, 0xffb347, 0xffe27a],
      tiers: [{ dmg: 1, every: 1300, range: 130, splash: 46 },
              { dmg: 2, every: 1250, range: 145, splash: 56 },
              { dmg: 3, every: 1200, range: 160, splash: 68 },
              { dmg: 3, every: 1050, range: 175, splash: 86 },
              { dmg: 4, every: 900, range: 190, splash: 104 }] },
    { id: 'bolt', name: '閃電塔', desc: '閃電會連鎖跳到附近的氣球', kind: 'chain', glow: 0xfff08a,
      frames: ['bolt1', 'bolt2', 'bolt3', 'bolt4', 'bolt5'], cost: 150, up: [160, 220, 310, 450],
      shot: [0xffe84d, 0xffe84d, 0xfff7a8, 0xfff2a0, 0xffffff],
      tiers: [{ dmg: 1, every: 1000, range: 135, chain: 2, chainR: 70 },
              { dmg: 1, every: 900, range: 150, chain: 3, chainR: 80 },
              { dmg: 2, every: 800, range: 165, chain: 4, chainR: 90 },
              { dmg: 2, every: 700, range: 180, chain: 5, chainR: 100 },
              { dmg: 3, every: 600, range: 195, chain: 6, chainR: 110 }] }
  ],
  towerH: [86, 100, 114, 126, 138],   // 各階顯示高度 px
  heat: [1, 0.72, 0.55],              // 連擊點燃：發射間隔倍率（0 / 5連 / 10連）
  // 氣球：index = 剩餘層數 1~6（紅 藍 綠 黃 紫 粉）
  layerTint: [0xffffff, 0xff4d6d, 0x4cc9f0, 0x5fdc7a, 0xffd23f, 0xb36bff, 0xff8fd8],
  layerSpeed: [0, 70, 85, 104, 126, 140, 158],
  popCoin: 1,                         // 每剝掉一層給的金幣
  // 答題節奏（2026-12-05）：答完停一下才出下一題，每答對 5 題進入「水晶充能」空檔讓玩家看戰場
  reward: { base: 14, perCombo: 1, maxCombo: 4, wrongRatio: 0, bounty: 3, setSize: 5, setBonus: 25, setPerfect: 40 },
  pace: { correctMs: 750, wrongMs: 1400, restMs: 3500, restLockMs: 1500, restBoost: 0.8, ultBase: 10, ultSetPerfect: 2 },
  comboIdleMs: 12000,                 // 超過這麼久沒答題，連擊開始衰減
  lucky: { speed: 125, bonus: 80 },
  waveGap: 10000,                     // 最後一隻出發後，最慢多久開始下一波
  clearGap: 3000,                     // 場上氣球全清光後，最慢多久開始下一波（兩者取先到的）
  firstWaveMs: 12000,                 // 沒蓋塔也最慢這時間開打第一波
  // 以下由 TD.setLevel() 依關卡填入：waves、tone、boss、startCoins、tables
  waves: [], tone: [], boss: null, tables: null
};

/* 新敵人（type）：n 普通、slime 死後分裂 2 隻 mini、dash 週期暴衝、fly 直線飛向水晶、ghost 半途才顯形、healer 幫周圍補層、lucky 黃金地精
 * 每波 groups 依序出怪：layer 層數、count 數量、gap 間隔 ms、type 預設 n */
function G(layer, count, gap, type) { return { layer: layer, count: count, gap: gap, type: type || 'n' }; }
var BOSS_BASE = { speed: 30, shieldMul: 0.25, stun: 3000, openMs: 9000, coin: 120 };
function boss(o) { var b = {}, k; for (k in BOSS_BASE) b[k] = BOSS_BASE[k]; for (k in o) b[k] = o[k]; return b; }

TD.LEVELS = [
  { id: 'forest', seq: true, ring: 0, name: '晨曦森林', sub: '2、3、5 的乘法', tables: [2, 3, 5], startCoins: 360, newTip: '氣球破掉會分裂成兩隻小的，用濺射塔最划算',
    bg: 0xbfe8d6, ambient: 'forest',
    boss: boss({ hp: 150, frame: 'boss', name: '森林巨木王' }),
    tone: [[1, 0xffffff, 0], [5, 0xffc27a, 0.2], [7, 0xb79cff, 0.26], [8, 0xff9bb0, 0.22]],
    waves: [
      { groups: [G(1, 12, 800)] },
      { groups: [G(1, 12, 600), G(2, 10, 650)] },
      { groups: [G(2, 14, 420), G(2, 5, 900, 'slime')] },
      { groups: [G(2, 14, 400), G(3, 14, 480)], lucky: true },
      { groups: [G(3, 22, 380), G(4, 10, 440), G(2, 4, 1000, 'slime')] },
      { groups: [G(3, 18, 340), G(4, 16, 380), G(5, 6, 500)] },
      { groups: [G(4, 18, 340), G(5, 12, 380), G(2, 6, 900, 'slime')], lucky: true },
      { groups: [G(4, 12, 420), G(5, 8, 500)], boss: true }
    ] },
  { id: 'desert', seq: true, ring: 1, name: '黃金沙丘', sub: '4、6 的乘法', tables: [4, 6, 2, 3], primary: [4, 6], startCoins: 320, newTip: '沙蟲會突然暴衝，別只在入口蓋塔',
    bg: 0xf3d9a0, ambient: 'desert',
    boss: boss({ hp: 185, frame: 'boss2', name: '黃金聖甲蟲' }),
    tone: [[1, 0xffffff, 0], [5, 0xffd9a0, 0.2], [8, 0xffb27a, 0.24], [9, 0xff9bb0, 0.22]],
    waves: [
      { groups: [G(2, 14, 700)] },
      { groups: [G(2, 12, 560), G(3, 8, 620, 'dash')] },
      { groups: [G(3, 18, 420), G(2, 4, 900, 'slime')] },
      { groups: [G(3, 12, 420, 'dash'), G(3, 14, 460)], lucky: true },
      { groups: [G(3, 20, 380), G(4, 10, 440, 'dash')] },
      { groups: [G(4, 18, 360), G(3, 8, 700, 'slime'), G(5, 4, 520)] },
      { groups: [G(4, 14, 380, 'dash'), G(5, 10, 420)], lucky: true },
      { groups: [G(4, 20, 340), G(5, 10, 400, 'dash')] },
      { groups: [G(4, 12, 420), G(5, 8, 500)], boss: true }
    ] },
  { id: 'ice', seq: true, ring: 2, name: '迷霧冰原', sub: '7、8、9 的乘法', tables: [7, 8, 9], startCoins: 340, newTip: '飛行氣球直線飛向水晶，幽靈要走到一半才現形',
    bg: 0xdcecf7, ambient: 'ice',
    boss: boss({ hp: 240, frame: 'boss3', name: '極光冰龍', special: 'freeze' }),
    tone: [[1, 0xffffff, 0], [6, 0xd0e0ff, 0.2], [9, 0xb79cff, 0.26], [10, 0xff9bb0, 0.2]],
    waves: [
      { groups: [G(2, 14, 640)] },
      { groups: [G(3, 8, 800, 'fly'), G(2, 10, 560)] },
      { groups: [G(3, 18, 420), G(3, 6, 800, 'ghost')] },
      { groups: [G(3, 10, 700, 'fly'), G(3, 14, 440)], lucky: true },
      { groups: [G(3, 16, 400), G(4, 8, 700, 'ghost'), G(2, 4, 900, 'slime')] },
      { groups: [G(4, 12, 640, 'fly'), G(4, 14, 400)] },
      { groups: [G(4, 16, 380), G(4, 8, 640, 'ghost'), G(5, 4, 520)], lucky: true },
      { groups: [G(4, 10, 600, 'fly'), G(5, 12, 420), G(4, 6, 700, 'ghost')] },
      { groups: [G(5, 14, 380), G(4, 10, 560, 'fly')] },
      { groups: [G(4, 12, 440), G(5, 8, 500)], boss: true }
    ] },
  { id: 'lava', ring: 3, name: '熔岩魔城', sub: '2～9 全部乘法', tables: [2, 3, 4, 5, 6, 7, 8, 9], startCoins: 360, newTip: '祭司會幫周圍氣球補層，先打掉它',
    bg: 0x2a2233, ambient: 'lava',
    boss: boss({ hp: 330, frame: 'boss4', name: '熔岩魔王', special: 'summon' }),
    tone: [[1, 0xffffff, 0], [6, 0xffb27a, 0.2], [10, 0xff7a5a, 0.26], [12, 0xff5a6a, 0.28]],
    waves: [
      { groups: [G(2, 14, 620)] },
      { groups: [G(3, 10, 520), G(3, 3, 1000, 'healer')] },
      { groups: [G(3, 12, 480, 'dash'), G(2, 5, 800, 'slime')] },
      { groups: [G(4, 14, 420), G(3, 8, 640, 'fly')], lucky: true },
      { groups: [G(4, 16, 400), G(4, 5, 900, 'healer'), G(3, 6, 700, 'ghost')] },
      { groups: [G(4, 16, 380, 'dash'), G(5, 8, 460)] },
      { groups: [G(4, 14, 380), G(4, 6, 700, 'fly'), G(4, 5, 900, 'healer')], lucky: true },
      { groups: [G(5, 14, 380), G(4, 6, 700, 'ghost'), G(3, 8, 640, 'slime')] },
      { groups: [G(5, 14, 360, 'dash'), G(4, 8, 600, 'fly'), G(4, 5, 900, 'healer')] },
      { groups: [G(5, 16, 340), G(5, 6, 800, 'healer'), G(4, 6, 700, 'ghost')] },
      { groups: [G(5, 18, 340), G(4, 8, 560, 'fly'), G(4, 8, 560, 'dash')], lucky: true },
      { groups: [G(5, 10, 420), G(5, 8, 500, 'dash')], boss: true }
    ] }
];

/* 第 5 到 10 關：沿用前四關的地圖與敵人，換成全乘法表、更硬的波次與 Boss；9、10 關用新地圖（沒有新圖時退回舊圖） */
function autoWaves(n, l0, kinds, bossLayer) {
  var out = [], i;
  for (i = 0; i < n; i++) {
    var L = Math.min(5, l0 - 1 + Math.floor((i + 1) / 3)), gs = [G(L, 10 + Math.round(i * 1.3), Math.max(320, 540 - i * 16))];
    if (i % 2 === 1) gs.push(G(Math.max(3, L - 1), 4 + Math.ceil(i / 2), 660, kinds[i % kinds.length]));
    if (i === n - 1) { out.push({ groups: [G(bossLayer, 12, 420), G(5, 8, 460, kinds[0])], boss: true }); break; }
    out.push({ groups: gs, lucky: i % 3 === 2 });
  }
  return out;
}
var ALL = [2, 3, 4, 5, 6, 7, 8, 9];
TD.LEVELS.push(
  { id: 'forest2', ring: 0, name: '雙路森林', sub: '兩個入口　全部乘法', map: 6, tables: ALL, startCoins: 360, newTip: '兩個入口都會來敵人，塔蓋在匯流口最有效', bg: 0x2a3a5a, ambient: 'forest',
    boss: boss({ hp: 240, frame: 'boss', name: '月夜樹王', special: 'summon' }), tone: [[1, 0x9fb0e0, 0.3], [8, 0x7f8fe0, 0.34]], waves: autoWaves(10, 3, ['slime', 'dash', 'healer'], 4) },
  { id: 'desert2', ring: 1, name: '綠洲環道', sub: '分兩路繞綠洲　全部乘法', map: 7, tables: ALL, startCoins: 380, newTip: '敵人分左右兩路繞綠洲，綠洲裡的塔兩邊都打得到', bg: 0xe7b66a, ambient: 'desert',
    boss: boss({ hp: 270, frame: 'boss2', name: '風暴甲蟲', special: 'freeze' }), tone: [[1, 0xffc27a, 0.2], [9, 0xff8a5a, 0.28]], waves: autoWaves(11, 3, ['dash', 'fly', 'slime', 'ghost'], 4) },
  { id: 'ice2', ring: 2, name: '雙路冰原', sub: '兩條路匯流　全部乘法', map: 8, tables: ALL, startCoins: 400, newTip: '兩條路在中間匯合，匯合點是守備重點', bg: 0xbfd3ee, ambient: 'ice',
    boss: boss({ hp: 290, frame: 'boss3', name: '極光冰龍王', special: 'freeze+summon' }), tone: [[1, 0xc0d0ff, 0.22], [10, 0xb79cff, 0.3]], waves: autoWaves(11, 3, ['fly', 'ghost', 'healer', 'slime'], 5) },
  { id: 'lava2', ring: 3, name: '三叉熔岩', sub: '三個入口　全部乘法', map: 9, tables: ALL, startCoins: 420, newTip: '三個入口同時進攻，匯流口後面蓋滿塔', bg: 0x2a1a2a, ambient: 'lava',
    boss: boss({ hp: 300, frame: 'boss4', name: '深淵魔王', special: 'freeze+summon' }), tone: [[1, 0xffb27a, 0.22], [10, 0xff5a6a, 0.3]], waves: autoWaves(12, 4, ['healer', 'dash', 'fly', 'ghost', 'slime'], 5) },
  { id: 'sky', ring: 2, name: '雲端天空城', sub: '全部乘法 高手', map: 4, tables: ALL, startCoins: 440, newTip: '天空城的敵人什麼都有', bg: 0xcfe8ff, ambient: 'ice',
    boss: boss({ hp: 440, frame: 'boss3', name: '天空守衛', special: 'freeze+summon' }), tone: [[1, 0xffffff, 0], [10, 0xffd9a0, 0.22]], waves: autoWaves(12, 4, ['fly', 'healer', 'dash', 'ghost', 'slime'], 5) },
  { id: 'temple', ring: 3, name: '水晶神殿', sub: '終極挑戰', map: 5, tables: ALL, startCoins: 480, newTip: '最後一關，全部本事都拿出來', bg: 0x3a2a5a, ambient: 'lava',
    boss: boss({ hp: 460, frame: 'boss5', name: '黑暗水晶', special: 'freeze+summon' }), tone: [[1, 0xc9b5ff, 0.2], [12, 0xff7aa0, 0.3]], waves: autoWaves(14, 4, ['healer', 'fly', 'ghost', 'dash', 'slime'], 5) }
);

/* 兩種玩法（2026-12-05 Steve：新節奏叫「一般模式」，原本的叫「高手模式」，兩套分開保留）
 * normal 一般模式：答完停一下、每答對 5 題水晶充能讓玩家看戰場、答錯沒金幣（與 geminiA 討論後的新節奏）
 * expert 高手模式：原本的流暢玩法，答題不間斷、答錯給一半金幣、手快的人賺更多
 * api：排行榜分榜用的代碼（e 高手、n 正常） */
TD.MODES = {
  normal: {
    name: '一般模式', desc: '答完會停一下，每答對 5 題水晶充能 5 秒，有時間看戰場、蓋塔', api: 'n',
    reward: { base: 14, perCombo: 1, maxCombo: 4, wrongRatio: 0, bounty: 3, setSize: 5, setBonus: 25, setPerfect: 40 },
    pace: { quiz: true, correctMs: 750, wrongMs: 1400, rest: true, restMs: 5000, restLockMs: 1500, restBoost: 0.8, ultBase: 10, ultSetPerfect: 2, comboDrop: 2, setHeal: 1, passive: 0, orbsPerWave: 1 },
    waveGap: 10000, clearGap: 3000
  },
  expert: {
    name: '高手模式', desc: '答題不間斷，手越快賺越多（原本的玩法）', api: 'e',
    reward: { base: 12, perCombo: 1, maxCombo: 4, wrongRatio: 0.5, bounty: 3, setSize: 5, setBonus: 0, setPerfect: 0 },
    pace: { quiz: true, correctMs: 120, wrongMs: 650, rest: false, restMs: 0, restLockMs: 0, restBoost: 1, ultBase: 8, ultSetPerfect: 0, comboDrop: 0, setHeal: 0, passive: 0, orbsPerWave: 1 },
    waveGap: 7000, clearGap: 1e9
  },
  fun: {            // 完全不答題：金幣隨時間自動增加，大招自己慢慢充能，Boss 沒有護盾；不記星星、不上排行榜、全部關卡開放
    name: '娛樂模式', desc: '沒有題目！打倒氣球會掉金幣，點一下撿起來，從第 1 關開始闖關', api: 'f',
    reward: { base: 0, perCombo: 0, maxCombo: 0, wrongRatio: 0, bounty: 1, setSize: 5, setBonus: 0, setPerfect: 0 },
    pace: { quiz: false, correctMs: 0, wrongMs: 0, rest: false, restMs: 0, restLockMs: 0, restBoost: 1, ultBase: 10, ultSetPerfect: 0, comboDrop: 0, setHeal: 0,
      passive: 3, passiveMs: 2000, energyMs: 6000, killsPerEnergy: 10, streakCoin: 8, orbsPerWave: 2, pickBase: 4, pickPerLayer: 2, pickLife: 3600, pickAuto: 0.4, waveBonus: 30 },
    waveGap: 9000, clearGap: 3000
  }
};
(function () {
  var m = null;
  try { m = (/[?&]mode=(normal|expert|fun)/.exec(location.search) || [])[1] || localStorage.getItem('td_mode'); } catch (e) {}
  TD.mode = TD.MODES[m] ? m : 'normal';
})();
TD.setMode = function (m) {
  if (!TD.MODES[m]) return;
  TD.mode = m;
  try { localStorage.setItem('td_mode', m); } catch (e) {}
};
TD.applyMode = function () {        // 把目前模式的數值放進 TD.CFG（每關開始時呼叫）
  var M = TD.MODES[TD.mode], C = TD.CFG, k;
  C.reward = {}; C.pace = {};
  for (k in M.reward) C.reward[k] = M.reward[k];
  for (k in M.pace) C.pace[k] = M.pace[k];
  C.waveGap = M.waveGap; C.clearGap = M.clearGap;
};

/* 切換關卡：把該關資料放進 TD.CFG，戰場、答題、介面都從 TD.CFG 讀 */
TD.setLevel = function (i) {
  var L = TD.LEVELS[i], C = TD.CFG;
  TD.applyMode();
  TD.levelIndex = i; TD.level = L;
  C.waves = L.waves; C.tone = L.tone; C.boss = L.boss; C.tables = L.tables;
  C.startCoins = L.startCoins + TD.talentBonus('coin');
  C.lives = 20 + TD.talentBonus('life') + (TD.mode === 'fun' ? 10 : 0);   // 娛樂模式水晶多 10 點命，輕鬆玩
  C.reward.base = TD.MODES[TD.mode].reward.base + TD.talentBonus('reward');
  C.firstWaveMs = 20000;          // 後面的關卡給多一點時間蓋第一批塔
  return L;
};
