/* 훈련 창: ?game=id 로 훈련을 열고, 상단 버튼으로 다른 훈련으로 전환합니다. */
(function () {
  'use strict';
  const { esc } = window.SiteSections || { esc: (s) => String(s) };
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  let items = [];
  let currentId = null;

  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.hidden = true; }, 2200);
  }

  function metaOf(id) {
    return items.find((x) => (x.game || x.id) === id);
  }

  // 상단 전환 버튼: 모든 훈련을 나열하고 현재 항목을 표시
  function renderSwitch() {
    $('#switch').innerHTML = items.map((x) => {
      const id = x.game || x.id;
      return `<button type="button" class="tw-btn ${id === currentId ? 'on' : ''}" data-id="${esc(id)}" title="${esc(x.name)}">
        <span class="tw-no">${esc(x.no)}</span><span class="tw-name">${esc(x.name)}</span></button>`;
    }).join('');
    document.querySelectorAll('#switch .tw-btn').forEach((b) => {
      b.addEventListener('click', () => openGame(b.dataset.id));
    });
  }

  // 훈련 열기: 같은 창 안에서 교체 (새 창을 띄우지 않음)
  function openGame(id) {
    const meta = metaOf(id);
    if (!meta) return;
    currentId = id;
    history.replaceState(null, '', `/train.html?game=${encodeURIComponent(id)}`);
    document.title = `${meta.name} | 인지훈련: 식물키우기`;
    $('#gameTitle').textContent = meta.name;
    $('#gameDesc').textContent = meta.summary || '';
    $('#gameMeta').innerHTML = '';
    $('#gameProgress').style.width = '0%';
    renderSwitch();
    window.GameRunner.open($('#gameStage'), id, meta, {
      onProgress: (p) => { $('#gameProgress').style.width = Math.round(p * 100) + '%'; },
      toast,
      onLevel: (lv) => {
        $('#gameMeta').innerHTML = `<span class="badge">난이도 ${lv}</span>`;
      },
    });
  }

  async function start() {
    try {
      const r = await fetch('/api/site');
      const site = await r.json();
      items = site.methods.items.filter((x) => x.enabled !== false);
    } catch (e) {
      $('#gameStage').innerHTML = '<div class="empty">훈련 목록을 불러오지 못했습니다. 서버 상태를 확인하세요.</div>';
      return;
    }
    const first = params.get('game');
    const id = metaOf(first) ? first : (items[0] && (items[0].game || items[0].id));
    if (!id) return;
    openGame(id);
  }

  start();
})();
