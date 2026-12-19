/* 시냅스 식물 배지와 트로피 룸.
 * - 헤더의 #plantBadge: 식물 단계와 누적 물방울을 보여 줍니다.
 * - #trophyBtn: 트로피 룸 모달을 엽니다. 데이터는 서버(/api/trophies)에서 가져옵니다.
 * window.PlantView.refresh(), window.PlantView.open()
 */
(function () {
  function fmtLocal(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  'use strict';
  const GAME_NAMES = {};
  // 식물 단계별 SVG 아이콘 (씨앗, 새싹, 잎사귀, 꽃봉오리, 황금 열매 나무)
  const SVG_OPEN = '<svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true" focusable="false">';
  const STAGE_ICON = [
    SVG_OPEN + '<ellipse cx="16" cy="20" rx="6" ry="4" fill="#6B4F3A"/></svg>',
    SVG_OPEN + '<path d="M16 26V14" stroke="#2E7D32" stroke-width="2.4" stroke-linecap="round"/><path d="M16 16c-5 0-7-3-7-6 5 0 7 2 7 6zM16 14c5 0 7-3 7-6-5 0-7 2-7 6z" fill="#43A047"/></svg>',
    SVG_OPEN + '<path d="M16 28V12" stroke="#2E7D32" stroke-width="2.4" stroke-linecap="round"/><path d="M16 22c-6 0-9-4-9-9 6 0 9 3 9 9zM16 17c6 0 9-4 9-9-6 0-9 3-9 9z" fill="#43A047"/></svg>',
    SVG_OPEN + '<path d="M16 28V14" stroke="#2E7D32" stroke-width="2.4" stroke-linecap="round"/><path d="M16 14c-4-6-4-10 0-11 4 1 4 5 0 11z" fill="#2E7D4F"/></svg>',
    SVG_OPEN + '<path d="M16 28V16" stroke="#6B4F3A" stroke-width="3" stroke-linecap="round"/><circle cx="16" cy="11" r="8" fill="#F5B400"/><circle cx="13" cy="9" r="2" fill="#FFF3B0"/></svg>',
  ];
  const TROPHY_ICON = SVG_OPEN.replace('width="22" height="22"', 'width="26" height="26"') +
    '<path d="M9 5h14v6a7 7 0 0 1-14 0z" fill="#F5B400"/><path d="M9 7H5a4 4 0 0 0 4 6M23 7h4a4 4 0 0 1-4 6" fill="none" stroke="#F5B400" stroke-width="2"/><rect x="14" y="18" width="4" height="5" fill="#F5B400"/><rect x="10" y="23" width="12" height="4" rx="1" fill="#F5B400"/></svg>';

  function clientId() { return window.GameRunner.clientId(); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  // 헤더 배지 갱신
  async function refresh() {
    const badge = document.getElementById('plantBadge');
    if (!badge) return null;
    try {
      const r = await fetch(`/api/plant?clientId=${encodeURIComponent(clientId())}`);
      if (!r.ok) throw new Error('plant load failed');
      const p = await r.json();
      const icon = STAGE_ICON[p.stage] || STAGE_ICON[0];
      // icon은 상수 SVG 문자열이므로 innerHTML에 넣어도 안전합니다.
      const nextText = p.next ? `다음 단계까지 ${Math.ceil(p.next.remaining)}` : '최고 단계';
      badge.innerHTML = `<span class="plant-icon" aria-hidden="true">${icon}</span>
        <span class="plant-text"><small>당신의 씨앗을 키워보세요</small><b>현재 성장단계: ${esc(p.name)}</b><small>${esc(Math.round(p.totalDroplets))} 물방울 · ${esc(nextText)}</small></span>`;
      badge.title = `${p.name}, 누적 물방울 ${Math.round(p.totalDroplets)}`;
      return p;
    } catch (e) {
      badge.innerHTML = '<span class="plant-text"><small>식물 상태를 불러오지 못했습니다</small></span>';
      return null;
    }
  }

  // 트로피 룸 모달
  async function open() {
    const modal = document.getElementById('trophyModal');
    const list = document.getElementById('trophyList');
    if (!modal || !list) return;
    modal.hidden = false;
    list.innerHTML = '<p class="trophy-empty">불러오는 중입니다...</p>';
    try {
      const r = await fetch(`/api/trophies?clientId=${encodeURIComponent(clientId())}`);
      if (!r.ok) throw new Error('trophy load failed');
      const items = await r.json();
      if (!items.length) {
        list.innerHTML = '<p class="trophy-empty">아직 트로피가 없습니다. 오답 없이 한 판을 완주하면 황금 트로피를 얻습니다.</p>';
        return;
      }
      list.innerHTML = items.map((t) => `
        <li class="trophy-item">
          <span class="trophy-icon">${TROPHY_ICON}</span>
          <div>
            <b>${esc(GAME_NAMES[t.game] || t.game)}</b>
            <small>${esc(fmtLocal(t.earnedAt))} · 포인트</small>
          </div>
        </li>`).join('');
    } catch (e) {
      list.innerHTML = '<p class="trophy-empty">트로피 목록을 불러오지 못했습니다.</p>';
    }
  }

  // 과제 카드의 해금 배지 갱신 (/api/unlocks)

  function close() {
    const modal = document.getElementById('trophyModal');
    if (modal) modal.hidden = true;
  }

  function bind() {
    const btn = document.getElementById('trophyBtn');
    if (btn) btn.addEventListener('click', open);
    const closeBtn = document.getElementById('trophyClose');
    if (closeBtn) closeBtn.addEventListener('click', close);
    const modal = document.getElementById('trophyModal');
    if (modal) {
      modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    }
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }

  // 게임 이름은 /api/site의 methods.items 에서 가져와 설정합니다.
  function setNames(items) {
    items.forEach((x) => { GAME_NAMES[x.game || x.id] = x.name; });
  }

  window.PlantView = { refresh, open, close, bind, setNames };
  document.addEventListener('DOMContentLoaded', () => {
    bind();
    refresh();
  });
  // 같은 창의 훈련 완료 이벤트와, 훈련 창(다른 window)의 storage 신호 모두 듣습니다.
  window.addEventListener('brain:trained', () => { refresh(); });
  window.addEventListener('storage', (e) => {
    if (e.key === 'brain_trained_at') { refresh(); }
  });
})();
