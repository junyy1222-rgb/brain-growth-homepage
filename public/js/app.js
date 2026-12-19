/* 사용자 사이트 메인 스크립트
 * - /api/site(게시본) 또는 미리보기(?preview=1, 관리자 로그인 필요)의 콘텐츠로 화면을 조립합니다.
 * - 훈련 결과는 브라우저 clientId 로 서버에 저장하고, 난이도는 정답률에 따라 자동 조절합니다.
 */
(function () {
  'use strict';
  const { BUILDERS, esc, visibleItems } = window.SiteSections;
  const G = window.TrainingGames;
  const U = window.TrainingUtil;
  const RV = window.RecordView;
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const PREVIEW = params.get('preview') === '1';

  const state = { site: null };
  const clientId = () => window.GameRunner.clientId();

  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.hidden = true; }, 2200);
  }
  window.toastMessage = toast;

  function applyTheme(t) {
    const root = document.documentElement.style;
    if (t.primary) root.setProperty('--primary', t.primary);
    if (t.primarySoft) root.setProperty('--primary-soft', t.primarySoft);
    if (t.ink) root.setProperty('--ink', t.ink);
    if (t.radius != null) root.setProperty('--radius', t.radius + 'px');
    if (t.font) root.setProperty('--font', `"${t.font}", "Pretendard Variable", Pretendard, system-ui, sans-serif`);
  }

  function render(c) {
    state.site = c;
    applyTheme(c.theme || {});
    $('#brandName').textContent = c.brand.name;
    $('#brandMark').classList.toggle('has-img', !!c.brand.logo);
    if (c.brand.logo) $('#brandMark').style.backgroundImage = `url("${c.brand.logo}")`;
    document.title = `${c.brand.name} | 작업기억 인지훈련`;

    // 섹션: 표시 여부와 순서를 관리자 설정에서 결정
    const order = Object.entries(c.sections)
      .filter(([, v]) => v.visible)
      .sort((a, b) => a[1].order - b[1].order)
      .map(([k]) => k)
      .filter((k) => BUILDERS[k]);
    $('#main').innerHTML = order.map((k) => BUILDERS[k](c)).join('');

    // 메뉴: 보이는 메뉴 중 해당 섹션이 화면에 있는 것만
    const shown = new Set(order.map((k) => (k === 'hero' ? 'home' : k)));
    $('#nav').innerHTML = c.menu
      .filter((m) => m.visible && shown.has(m.id))
      .map((m) => `<a href="${esc(m.href)}" data-id="${esc(m.id)}">${esc(m.label)}</a>`).join('');
    $('#footer').innerHTML = `<div class="container">${esc((c.footer || {}).text || '')}</div>`;

    RV.setNames(c.methods.items);
    if (window.PlantView) window.PlantView.setNames(c.methods.items);
    bind();
    spy();
    RV.load(clientId()).then(() => { RV.draw(); RV.drawPlant(); });
    RV.draw();
    RV.drawPlant();
    // 같은 창 또는 훈련 창에서 기록이 바뀌면 기록 화면도 다시 불러옵니다.
    window.addEventListener('storage', (e) => {
      if (e.key !== 'brain_trained_at') return;
      RV.load(clientId()).then(() => { RV.draw(); RV.drawPlant(); });
    });
  }

  function bind() {
    document.querySelectorAll('[data-goto-game]').forEach((node) => {
      const go = (e) => {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        selectGame(node.getAttribute('data-goto-game'));
      };
      node.addEventListener('click', go);
      node.addEventListener('keydown', go);
    });
    const clear = document.getElementById('clearRecords');
    if (clear) {
      clear.addEventListener('click', () => {
        if (window.confirm('이 브라우저의 훈련 기록을 모두 삭제할까요?')) RV.clear(clientId());
      });
    }
    const toggle = $('#menuToggle');
    toggle.onclick = () => {
      const open = $('#nav').classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
    };
    $('#nav').querySelectorAll('a').forEach((a) => a.addEventListener('click', () => {
      $('#nav').classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    }));
  }

  function spy() {
    const links = [...document.querySelectorAll('#nav a')];
    const secs = links.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    const onScroll = () => {
      let cur = null;
      secs.forEach((s) => { if (s.getBoundingClientRect().top < 160) cur = '#' + s.id; });
      links.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === cur));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // ---------- 훈련 실행 (공용 runner 사용) ----------
  function gameMeta(id) {
    return state.site.methods.items.find((x) => (x.game || x.id) === id);
  }

  // 훈련 카드를 누르면 새 창(train.html)에서 독립 실행
  function selectGame(id) {
    if (!gameMeta(id) || !G[id]) return;
    // 화면 전체 크기로 연다 (팝업 위치를 0,0으로 맞춤)
    const W = window.screen.availWidth || window.screen.width;
    const H = window.screen.availHeight || window.screen.height;
    const w = window.open(`/train.html?game=${encodeURIComponent(id)}`, 'brain_train',
      `width=${W},height=${H},left=0,top=0,resizable=yes,scrollbars=yes`);
    if (!w) toast('팝업이 차단되었습니다. 브라우저에서 팝업을 허용해 주세요.');
  }

  // ---------- 시작 ----------
  async function start() {
    const url = PREVIEW ? '/api/admin/content' : '/api/site';
    let data;
    try {
      const r = await fetch(url, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('load failed');
      data = await r.json();
    } catch (e) {
      $('#main').innerHTML = '<div class="container" style="padding:80px 0"><div class="empty">콘텐츠를 불러오지 못했습니다. 서버 상태를 확인하세요.</div></div>';
      return;
    }
    if (PREVIEW) {
      $('#previewBar').hidden = false;
      render(data.draft);
    } else {
      render(data);
    }
  }

  start();
})();
