/* 관리자 핵심: 로그인, 메뉴, 상태 표시, 콘텐츠 편집(편집본 저장 / 검토 요청 / 승인 / 반려) */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const A = window.Admin = {
    me: null,
    state: null,      // { draft, status, requested_by, updated_by, updated_at, live }
    tab: 'content',

    toast(msg) {
      const t = $('#toast');
      t.textContent = msg;
      t.hidden = false;
      clearTimeout(this._t);
      this._t = setTimeout(() => { t.hidden = true; }, 2400);
    },

    async api(method, url, body) {
      const opt = { method, credentials: 'same-origin', headers: {} };
      if (body !== undefined) {
        opt.headers['Content-Type'] = 'application/json';
        opt.body = JSON.stringify(body);
      }
      const r = await fetch(url, opt);
      let data = null;
      try { data = await r.json(); } catch (e) { /* 본문 없음 */ }
      if (r.status === 401) { A.showLogin(); throw new Error('로그인이 필요합니다.'); }
      if (!r.ok) throw new Error((data && data.error) || `요청 실패 (${r.status})`);
      return data;
    },

    isAdmin() { return A.me && A.me.role === 'admin'; },

    showLogin() {
      $('#appView').hidden = true;
      $('#loginView').hidden = false;
    },

    showApp() {
      $('#loginView').hidden = true;
      $('#appView').hidden = false;
      $('#whoami').textContent = `${A.me.display_name || A.me.username} (${A.me.role === 'admin' ? '관리자' : '편집자'})`;
      const items = [
        ['content', '콘텐츠 편집'],
        ['preview', '미리보기·검토'],
        ['revisions', '변경 이력'],
        ['uploads', '이미지 업로드'],
        ['stats', '훈련 통계'],
        ['backups', '백업·복원'],
        ['users', '사용자 관리'],
        ['audit', '감사 로그'],
        ['password', '내 비밀번호'],
      ];
      const nav = $('#sideNav');
      nav.innerHTML = '';
      items.forEach(([key, label]) => {
        // 관리자 전용 메뉴는 편집자에게 숨김
        const adminOnly = ['backups', 'users', 'audit', 'stats'].includes(key);
        if (adminOnly && !A.isAdmin()) return;
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.dataset.tab = key;
        b.addEventListener('click', () => A.go(key));
        nav.appendChild(b);
      });
      A.go(A.tab);
    },

    go(tab) {
      A.tab = tab;
      document.querySelectorAll('.side-nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      const view = (window.AdminViews || {})[tab];
      if (view) view();
    },

    async refreshState() {
      A.state = await A.api('GET', '/api/admin/content');
      A.renderStatus();
      return A.state;
    },

    renderStatus() {
      const s = A.state;
      if (!s) return;
      const label = { editing: '편집 중', review: '검토 요청됨' }[s.status] || s.status;
      const cls = s.status === 'review' ? 'review' : 'edit';
      $('#statusBox').innerHTML = `
        <span class="badge ${cls}">${esc(label)}</span>
        <span class="muted small">편집본: ${esc(s.updated_by || '-')} · ${esc(String(s.updated_at || '').slice(0, 16))}</span>
        ${s.requested_by ? `<span class="muted small">검토 요청: ${esc(s.requested_by)}</span>` : ''}
        <span class="badge live">게시본 운영 중</span>`;
    },

    // ----- 로그인 -----
    bindLogin() {
      $('#loginForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = $('#loginError');
        err.hidden = true;
        try {
          await A.api('POST', '/api/auth/login', { username: $('#lUser').value.trim(), password: $('#lPass').value });
          await A.boot();
        } catch (ex) {
          err.textContent = ex.message;
          err.hidden = false;
        }
      });
      $('#logoutBtn').addEventListener('click', async () => {
        await A.api('POST', '/api/auth/logout').catch(() => {});
        location.reload();
      });
    },

    async boot() {
      try {
        A.me = await fetch('/api/auth/me', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null));
      } catch (e) { A.me = null; }
      if (!A.me) { A.showLogin(); return; }
      await A.refreshState();
      A.showApp();
    },

    // ----- 콘텐츠 편집 -----
    // 자주 쓰는 항목은 폼으로, 나머지(섹션 문구, 훈련 목록, FAQ)는 JSON 편집기로 제공
    views: {},
  };

  window.AdminViews = {
    content() { A.views.content(); },
    preview() { A.views.preview(); },
  };

  A.views.content = function () {
    const d = A.state.draft;
    const panel = $('#panel');
    const sec = (key) => JSON.stringify(d[key], null, 2);
    panel.innerHTML = `
      <h2>콘텐츠 편집</h2>
      <p class="desc">수정은 <b>편집본</b>에 저장됩니다. 검토 요청 후 관리자가 승인해야 홈페이지에 게시됩니다.</p>
      <div class="card">
        <h3>기본 정보</h3>
        <div class="grid2">
          <div><label for="fBrand">브랜드 이름</label><input id="fBrand" value="${esc(d.brand.name)}"></div>
          <div><label for="fLogo">로고 경로</label><input id="fLogo" value="${esc(d.brand.logo || '')}"></div>
          <div><label for="fPrimary">포인트 색</label><input id="fPrimary" value="${esc((d.theme || {}).primary || '#2E7D4F')}"></div>
          <div><label for="fRadius">카드 둥글기(px)</label><input id="fRadius" type="number" min="0" max="40" value="${esc((d.theme || {}).radius ?? 18)}"></div>
        </div>
        <label for="fNote">변경 메모 (이력에 남음)</label>
        <input id="fNote" placeholder="예: 히어로 문구 수정">
        <div class="toolbar"><button class="btn btn-primary" id="btnSaveDraft" type="button">편집본 저장</button></div>
      </div>
      <div class="card">
        <h3>섹션 · 메뉴 (JSON)</h3>
        <p class="hint">sections(표시 여부·순서), menu(메뉴 라벨·링크·표시). 형식을 지켜 주세요.</p>
        <label for="jSections">sections</label><textarea id="jSections" rows="9">${esc(sec('sections'))}</textarea>
        <label for="jMenu">menu</label><textarea id="jMenu" rows="9">${esc(sec('menu'))}</textarea>
      </div>
      <div class="card">
        <h3>본문 문구 (JSON)</h3>
        <p class="hint">hero, about, methods(훈련 6종), record, faq, footer 등 문구를 수정합니다.</p>
        <label for="jHero">hero</label><textarea id="jHero" rows="8">${esc(sec('hero'))}</textarea>
        <label for="jAbout">about</label><textarea id="jAbout" rows="8">${esc(sec('about'))}</textarea>
        <label for="jMethods">methods</label><textarea id="jMethods" rows="14">${esc(sec('methods'))}</textarea>
        <label for="jFaq">faq</label><textarea id="jFaq" rows="8">${esc(sec('faq'))}</textarea>
        <div class="toolbar"><button class="btn btn-primary" id="btnSaveJson" type="button">JSON 적용 후 편집본 저장</button></div>
      </div>`;

    $('#btnSaveDraft').addEventListener('click', async () => {
      const next = JSON.parse(JSON.stringify(A.state.draft));
      next.brand.name = $('#fBrand').value.trim() || next.brand.name;
      next.brand.logo = $('#fLogo').value.trim();
      next.theme = { ...(next.theme || {}), primary: $('#fPrimary').value.trim(), radius: Number($('#fRadius').value) };
      await A.saveDraft(next, $('#fNote').value.trim());
    });

    $('#btnSaveJson').addEventListener('click', async () => {
      let next;
      try {
        next = JSON.parse(JSON.stringify(A.state.draft));
        next.sections = JSON.parse($('#jSections').value);
        next.menu = JSON.parse($('#jMenu').value);
        next.hero = JSON.parse($('#jHero').value);
        next.about = JSON.parse($('#jAbout').value);
        next.methods = JSON.parse($('#jMethods').value);
        next.faq = JSON.parse($('#jFaq').value);
      } catch (e) {
        A.toast('JSON 형식이 올바르지 않습니다: ' + e.message);
        return;
      }
      await A.saveDraft(next, 'JSON 편집');
    });
  };

  A.saveDraft = async function (draft, note) {
    try {
      await A.api('PUT', '/api/admin/content', { draft, note });
      await A.refreshState();
      A.toast('편집본을 저장했습니다.');
      A.go(A.tab);
    } catch (e) {
      A.toast(e.message);
    }
  };

  A.bindLogin();
  A.boot();
  window.Admin = A;
})();
