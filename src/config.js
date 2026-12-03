/* 全部數值集中在這裡，調平衡只改這個檔 */
var TD = window.TD = window.TD || {};
TD.ASSET_V = '5';   // 圖集、地圖、背景圖的版本號：換任何圖片都要改，否則 CDN 與瀏覽器會拿舊的（assets 設了一年快取）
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
  reward: { base: 12, perCombo: 1, maxCombo: 4, wrongRatio: 0.5, bounty: 3 },
  comboIdleMs: 12000,                 // 超過這麼久沒答題，連擊開始衰減
  boss: { hp: 150, speed: 30, shieldMul: 0.25, stun: 3000, openMs: 9000, coin: 120 },   // 突破終點＝失敗
  lucky: { speed: 125, bonus: 60 },
  waveGap: 7000,                      // 最後一隻出發後，多久開始下一波
  firstWaveMs: 12000,                 // 沒蓋塔也最慢這時間開打第一波
  // 每波：groups 依序出怪（layer 層數、count 數量、gap 間隔 ms）
  waves: [
    { groups: [{ layer: 1, count: 12, gap: 800 }] },
    { groups: [{ layer: 1, count: 12, gap: 600 }, { layer: 2, count: 10, gap: 650 }] },
    { groups: [{ layer: 2, count: 24, gap: 420 }] },
    { groups: [{ layer: 2, count: 14, gap: 400 }, { layer: 3, count: 14, gap: 480 }], lucky: true },
    { groups: [{ layer: 3, count: 22, gap: 380 }, { layer: 4, count: 10, gap: 440 }] },
    { groups: [{ layer: 3, count: 18, gap: 340 }, { layer: 4, count: 16, gap: 380 }, { layer: 5, count: 6, gap: 500 }] },
    { groups: [{ layer: 4, count: 18, gap: 340 }, { layer: 5, count: 12, gap: 380 }] },
    { groups: [{ layer: 4, count: 12, gap: 420 }, { layer: 5, count: 8, gap: 500 }], boss: true }
  ],
  // 色調：到第幾波換什麼氛圍 [波, 顏色, alpha]
  tone: [[1, 0xffffff, 0], [5, 0xffc27a, 0.2], [7, 0xb79cff, 0.26], [8, 0xff9bb0, 0.22]]
};
