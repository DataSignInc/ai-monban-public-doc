/* =========================================
   AI MONBAN Column — 右サイドの追従（PCのみ）
   サイドバーの下端が画面の下端に来た位置で止める（webtru の記事ページと同じ動き）。
   サイドバーが画面より短いときは、ヘッダーの下に止める。
   SP（768px以下）では追従しない（style.css 側でも position: static にしている）。
   ========================================= */
(function () {
  'use strict';

  var inner = document.getElementById('columnSidebar');
  if (!inner) return;

  var header = document.getElementById('header');
  var pc = window.matchMedia('(min-width: 769px)');
  var GAP = 24;

  function update() {
    if (!pc.matches) {
      inner.style.position = '';
      inner.style.top = '';
      return;
    }
    var headerH = header ? header.offsetHeight : 0;
    var topWhenShort = headerH + GAP;
    var topWhenTall = window.innerHeight - inner.offsetHeight - GAP;
    inner.style.position = 'sticky';
    inner.style.top = Math.min(topWhenShort, topWhenTall) + 'px';
  }

  update();
  window.addEventListener('resize', update);
  window.addEventListener('load', update);
  if (pc.addEventListener) pc.addEventListener('change', update);
  // 画像の読み込みなどでサイドバーの高さが変わったときにも合わせる
  if ('ResizeObserver' in window) new ResizeObserver(update).observe(inner);
})();
