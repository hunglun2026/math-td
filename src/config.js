/* 全部數值集中在這裡，調平衡只改這個檔 */
var TD = window.TD = window.TD || {};
TD.SPEED = +((/[?&]speed=([\d.]+)/.exec(location.search) || [0, 1])[1]);   // 測試用：?speed=3 讓遊戲時間加速
TD.CFG = {
  W: 540, H: 720,
  lives: 20,
  startCoins: 100,
  buildCost: 100,
  upCost: [150, 260],            // 1→2、2→3 的升級費用
  // 塔：dmg 每發剝掉幾層；every 發射間隔 ms；range 射程 px（戰場座標）
  tower: [
    { dmg: 1, every: 800, range: 125, shot: 0x7fe9ff },
    { dmg: 2, every: 750, range: 140, shot: 0xb79cff },
    { dmg: 3, every: 700, range: 155, shot: 0xffd23f }
  ],
  towerH: [86, 100, 114],        // 顯示高度 px
  heat: [1, 0.72, 0.55],         // 連擊點燃：發射間隔倍率（0 / 5連 / 10連）
  // 氣球：index = 剩餘層數 1~4（紅 藍 綠 黃）
  layerTint: [0xffffff, 0xff4d6d, 0x4cc9f0, 0x5fdc7a, 0xffd23f],
  layerSpeed: [0, 70, 85, 104, 126],
  popCoin: 1,                    // 每剝掉一層給的金幣
  reward: { base: 6, perCombo: 1, maxCombo: 4, wrongRatio: 0.5, bounty: 3 },
  comboIdleMs: 12000,            // 超過這麼久沒答題，連擊開始衰減
  boss: { hp: 250, speed: 30, shieldMul: 0.25, stun: 3000, openMs: 9000, coin: 120 },   // 突破終點＝失敗
  lucky: { speed: 125, bonus: 60 },
  waveGap: 7000,                 // 最後一隻出發後，多久開始下一波
  firstWaveMs: 12000,            // 沒蓋塔也最慢這時間開打第一波
  // 每波：groups 依序出怪（layer 層數、count 數量、gap 間隔 ms）
  waves: [
    { groups: [{ layer: 1, count: 10, gap: 900 }] },
    { groups: [{ layer: 1, count: 10, gap: 650 }, { layer: 2, count: 8, gap: 750 }] },
    { groups: [{ layer: 2, count: 20, gap: 480 }] },
    { groups: [{ layer: 2, count: 12, gap: 450 }, { layer: 3, count: 12, gap: 540 }], lucky: true },
    { groups: [{ layer: 3, count: 22, gap: 440 }] },
    { groups: [{ layer: 3, count: 16, gap: 400 }, { layer: 4, count: 18, gap: 440 }] },
    { groups: [{ layer: 3, count: 18, gap: 360 }, { layer: 4, count: 26, gap: 380 }] },
    { groups: [{ layer: 3, count: 16, gap: 520 }], boss: true }
  ],
  // 色調：到第幾波換什麼氛圍 [波, 顏色, alpha]
  tone: [[1, 0xffffff, 0], [5, 0xffc27a, 0.2], [7, 0xb79cff, 0.26], [8, 0xff9bb0, 0.22]]
};
