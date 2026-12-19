/* 훈련 엔진 공통 유틸. 각 게임 파일은 window.TrainingGames 에 자신을 등록합니다.
 * 게임 인터페이스: game.start(stageEl, ctx)
 *   ctx.level            : 현재 난이도
 *   ctx.progress(0~1)    : 진행률 표시
 *   ctx.finish({ correct, total, level, durationMs })
 *   ctx.onExit(fn)       : 화면을 떠날 때 정리 함수 등록
 */
(function () {
  'use strict';
  window.TrainingGames = window.TrainingGames || {};
  const U = {};

  U.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  U.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  U.shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  U.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // 간단한 DOM 생성기. text 속성은 textContent로 넣어 안전하게 처리합니다.
  U.el = function (tag, attrs, children) {
    const node = document.createElement(tag);
    Object.keys(attrs || {}).forEach((k) => {
      const v = attrs[k];
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (v === true) node.setAttribute(k, '');
      else if (v === false || v == null) { /* 생략 */ }
      else node.setAttribute(k, v);
    });
    (children || []).forEach((c) => node.append(c));
    return node;
  };

  // 도형: 칸 좌표 목록을 SVG로 그립니다.
  U.shapeSvg = function (points, size) {
    const cell = 30;
    const maxX = Math.max(...points.map((p) => p[0]));
    const maxY = Math.max(...points.map((p) => p[1]));
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    const w = (maxX + 1) * cell + 8;
    const h = (maxY + 1) * cell + 8;
    const width = size || 120;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', width);
    svg.setAttribute('height', (width * h) / w);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', '도형');
    points.forEach(([x, y]) => {
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', 4 + x * cell + 2);
      r.setAttribute('y', 4 + y * cell + 2);
      r.setAttribute('width', cell - 4);
      r.setAttribute('height', cell - 4);
      r.setAttribute('rx', 5);
      r.setAttribute('fill', '#2E7D4F');
      svg.append(r);
    });
    return svg;
  };

  // 좌표 변환: 뒤집기(좌우 반전) 후 90도 회전 횟수만큼 회전
  U.transform = function (points, rot, flip) {
    let pts = points.map(([x, y]) => (flip ? [-x, y] : [x, y]));
    for (let i = 0; i < rot; i++) pts = pts.map(([x, y]) => [-y, x]);
    const minX = Math.min(...pts.map((p) => p[0]));
    const minY = Math.min(...pts.map((p) => p[1]));
    return pts.map(([x, y]) => [x - minX, y - minY]);
  };

  window.TrainingUtil = U;
})();
