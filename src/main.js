/* 啟動：建立 Phaser、接上開始／重玩按鈕 */
(function () {
  var TD = window.TD, C = TD.CFG;
  TD.quiz.init();
  TD.reset();
  TD.ui.init();

  TD.game = new Phaser.Game({
    type: Phaser.AUTO, parent: 'battle', width: C.W, height: C.H,
    backgroundColor: '#bfe8d6', disableContextMenu: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, roundPixels: false, powerPreference: 'high-performance' },
    loader: { imageLoadType: 'HTMLImageElement' },   // 用 img 標籤載圖，少一次 blob 解碼（需用網址開，file:// 會被 WebGL 擋）
    fps: { target: 60, smoothStep: true },
    input: { activePointers: 3 },
    scene: [TD.Battle]
  });

  var btn = document.getElementById('btnStart'), again = document.getElementById('btnAgain');
  btn.disabled = true; btn.textContent = '載入中…';
  TD.on('ready', function () { btn.disabled = false; btn.textContent = '開始遊戲'; });

  TD.start = function () {
    TD.audio.music(true);
    TD.audio.unlock();
    TD.reset();
    TD.ui.beginRun();
    TD.quiz.start();
    TD.game.scene.getScene('battle').startRun();
  };
  btn.addEventListener('pointerdown', function (e) { e.preventDefault(); if (!btn.disabled) TD.start(); });
  again.addEventListener('pointerdown', function (e) { e.preventDefault(); TD.start(); });
})();
