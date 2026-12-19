/* 관리자 화면: 미리보기·검토, 변경 이력, 업로드, 통계, 백업, 사용자, 감사 로그, 비밀번호 */
(function () {
  'use strict';
  const A = window.Admin;
  const V = window.AdminViews;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (s) => String(s || '').replace('T', ' ').slice(0, 16);
  const ROLE = { admin: '관리자', editor: '편집자' };

  // ----- 미리보기 · 검토 -----
  V.preview = function () {
    const s = A.state;
    const canPublish = A.isAdmin();
    $('#panel').innerHTML = `
      <h2>미리보기 · 검토</h2>
      <p class="desc">편집본은 아래 링크에서 게시 전에 확인할 수 있습니다. 게시는 관리자만 할 수 있습니다.</p>
      <div class="card">
        <h3>현재 상태</h3>
        <p>상태: <b>${s.status === 'review' ? '검토 요청됨' : '편집 중'}</b>
          ${s.requested_by ? ` · 요청자: ${esc(s.requested_by)}` : ''}</p>
        <div class="toolbar">
          <a class="btn btn-ghost" href="/?preview=1" target="_blank" rel="noopener">편집본 미리보기 열기</a>
          <a class="btn btn-ghost" href="/" target="_blank" rel="noopener">게시본 보기</a>
        </div>
      </div>
      <div class="card">
        <h3>검토 및 게시</h3>
        <div class="toolbar">
          <button class="btn btn-ghost" id="btnReview" type="button" ${s.status === 'review' ? 'disabled' : ''}>검토 요청</button>
          ${canPublish ? `
          <button class="btn btn-primary" id="btnPublish" type="button" ${s.status !== 'review' ? 'disabled' : ''}>승인 후 게시</button>
          <button class="btn btn-danger" id="btnReject" type="button" ${s.status !== 'review' ? 'disabled' : ''}>반려</button>` : ''}
        </div>
        <label for="pNote">메모 (이력에 남음)</label>
        <input id="pNote" placeholder="예: 3월 이벤트 문구 반영">
        ${canPublish ? '' : '<p class="hint">게시와 반려는 관리자 권한이 필요합니다. 검토 요청 후 관리자에게 알려 주세요.</p>'}
      </div>`;

    const reload = async () => { await A.refreshState(); V.preview(); };
    const rv = $('#btnReview');
    if (rv) rv.addEventListener('click', async () => {
      try { await A.api('POST', '/api/admin/review/request'); A.toast('검토를 요청했습니다.'); reload(); }
      catch (e) { A.toast(e.message); }
    });
    const pub = $('#btnPublish');
    if (pub) pub.addEventListener('click', async () => {
      if (!confirm('편집본을 홈페이지에 게시할까요?')) return;
      try { await A.api('POST', '/api/admin/review/publish', { note: $('#pNote').value.trim() }); A.toast('게시했습니다.'); reload(); }
      catch (e) { A.toast(e.message); }
    });
    const rj = $('#btnReject');
    if (rj) rj.addEventListener('click', async () => {
      const reason = prompt('반려 사유를 입력하세요');
      if (reason === null) return;
      try { await A.api('POST', '/api/admin/review/reject', { reason }); A.toast('반려했습니다.'); reload(); }
      catch (e) { A.toast(e.message); }
    });
  };

  // ----- 변경 이력 -----
  V.revisions = async function () {
    const list = await A.api('GET', '/api/admin/revisions');
    $('#panel').innerHTML = `
      <h2>변경 이력</h2>
      <p class="desc">게시 직전의 게시본이 자동으로 저장됩니다. 복원하면 편집본으로 불러오며, 다시 승인해야 게시됩니다.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>번호</th><th>일시</th><th>작성자</th><th>메모</th><th></th></tr></thead>
        <tbody>${list.map((r) => `<tr>
          <td>#${r.id}</td><td>${esc(fmtDate(r.created_at))}</td><td>${esc(r.author)}</td><td>${esc(r.note)}</td>
          <td class="row end">
            <button class="btn btn-ghost btn-sm" data-view="${r.id}" type="button">보기</button>
            ${A.isAdmin() ? `<button class="btn btn-ghost btn-sm" data-restore="${r.id}" type="button">편집본으로 복원</button>` : ''}
          </td></tr>`).join('') || '<tr><td colspan="5" class="muted">이력이 없습니다.</td></tr>'}</tbody>
      </table></div>
      <div class="card" id="revView" hidden style="margin-top:16px"></div>`;

    document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', async () => {
      const r = await A.api('GET', `/api/admin/revisions/${b.dataset.view}`);
      const box = $('#revView');
      box.hidden = false;
      box.innerHTML = `<h3>이력 #${r.id}</h3><pre style="white-space:pre-wrap;font-size:12px;max-height:360px;overflow:auto">${esc(JSON.stringify(r.json, null, 2))}</pre>`;
    }));
    document.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm(`이력 #${b.dataset.restore}을(를) 편집본으로 불러올까요? 현재 편집본은 덮어씌워집니다.`)) return;
      try {
        await A.api('POST', `/api/admin/revisions/${b.dataset.restore}/restore`);
        A.toast('편집본으로 복원했습니다.');
        await A.refreshState();
        V.revisions();
      } catch (e) { A.toast(e.message); }
    }));
  };

  // ----- 이미지 업로드 -----
  V.uploads = async function () {
    const list = await A.api('GET', '/api/admin/uploads');
    $('#panel').innerHTML = `
      <h2>이미지 업로드</h2>
      <p class="desc">PNG, JPG, GIF, WEBP, SVG 파일(5MB 이하)을 올리면 주소가 발급됩니다. 콘텐츠의 로고 경로 등에 붙여 넣으세요.</p>
      <div class="card">
        <input type="file" id="upFile" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml">
        <div class="toolbar"><button class="btn btn-primary" id="btnUpload" type="button">업로드</button></div>
        <p id="upResult" class="small"></p>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>파일명</th><th>원본 이름</th><th>크기</th><th>올린 사람</th><th>일시</th></tr></thead>
        <tbody>${list.map((u) => `<tr>
          <td><a href="/uploads/${esc(u.filename)}" target="_blank" rel="noopener">${esc(u.filename)}</a></td>
          <td>${esc(u.original_name)}</td><td>${Math.round(u.size / 1024)} KB</td>
          <td>${esc(u.uploaded_by)}</td><td>${esc(fmtDate(u.created_at))}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">업로드 내역이 없습니다.</td></tr>'}</tbody>
      </table></div>`;

    $('#btnUpload').addEventListener('click', async () => {
      const f = $('#upFile').files[0];
      if (!f) { A.toast('파일을 선택하세요.'); return; }
      const fd = new FormData();
      fd.append('file', f);
      const r = await fetch('/api/admin/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) { A.toast(data.error || '업로드 실패'); return; }
      $('#upResult').innerHTML = `주소: <code>${esc(data.url)}</code>`;
      A.toast('업로드했습니다.');
      V.uploads();
    });
  };

  // ----- 훈련 통계 (관리자) -----
  V.stats = async function () {
    const s = await A.api('GET', '/api/admin/stats');
    const names = { digitrev: '음운 폭 과제', sternberg: '스턴버그 탐색 과제', delayed: '지연 일치 과제', recency: '최근성 판단 과제', opspan: '작동 폭 과제', nback: 'N-back 과제' };
    $('#panel').innerHTML = `
      <h2>훈련 통계</h2>
      <p class="desc">개인을 식별하지 않는 익명 집계입니다.</p>
      <div class="stat-row">
        <div class="stat"><div class="stat-l">총 훈련 횟수</div><div class="stat-v">${s.totals.sessions || 0}</div></div>
        <div class="stat"><div class="stat-l">참여 브라우저 수</div><div class="stat-v">${s.totals.users || 0}</div></div>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>훈련</th><th>횟수</th><th>평균 점수</th><th>평균 정답률</th></tr></thead>
        <tbody>${s.byGame.map((g) => `<tr><td>${esc(names[g.game] || g.game)}</td><td>${g.sessions}</td><td>${g.avgScore ?? '-'}</td><td>${g.accuracy != null ? g.accuracy + '%' : '-'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">데이터가 없습니다.</td></tr>'}</tbody>
      </table></div>`;
  };

  // ----- 백업·복원 (관리자) -----
  V.backups = async function () {
    const list = await A.api('GET', '/api/admin/backups');
    $('#panel').innerHTML = `
      <h2>백업 · 복원</h2>
      <p class="desc">백업은 데이터베이스 전체 사본입니다. 복원하면 콘텐츠와 이력이 백업 시점으로 되돌아갑니다. 계정과 훈련 기록은 유지됩니다.</p>
      <div class="toolbar"><button class="btn btn-primary" id="btnBackup" type="button">지금 백업 만들기</button></div>
      <div class="table-wrap"><table>
        <thead><tr><th>파일</th><th>크기</th><th>생성일</th><th></th></tr></thead>
        <tbody>${list.map((b) => `<tr>
          <td>${esc(b.name)}</td><td>${Math.round(b.size / 1024)} KB</td><td>${esc(fmtDate(b.created))}</td>
          <td class="row end">
            <a class="btn btn-ghost btn-sm" href="/api/admin/backups/${encodeURIComponent(b.name)}/download">다운로드</a>
            <button class="btn btn-ghost btn-sm" data-brestore="${esc(b.name)}" type="button">복원</button>
            <button class="btn btn-danger btn-sm" data-bdel="${esc(b.name)}" type="button">삭제</button>
          </td></tr>`).join('') || '<tr><td colspan="4" class="muted">백업이 없습니다.</td></tr>'}</tbody>
      </table></div>`;

    $('#btnBackup').addEventListener('click', async () => {
      try { await A.api('POST', '/api/admin/backups'); A.toast('백업을 만들었습니다.'); V.backups(); }
      catch (e) { A.toast(e.message); }
    });
    document.querySelectorAll('[data-brestore]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('이 백업으로 콘텐츠를 되돌릴까요? 현재 콘텐츠와 이력은 교체됩니다.')) return;
      try { await A.api('POST', `/api/admin/backups/${encodeURIComponent(b.dataset.brestore)}/restore`); A.toast('복원했습니다.'); await A.refreshState(); V.backups(); }
      catch (e) { A.toast(e.message); }
    }));
    document.querySelectorAll('[data-bdel]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('이 백업 파일을 삭제할까요?')) return;
      try { await A.api('DELETE', `/api/admin/backups/${encodeURIComponent(b.dataset.bdel)}`); A.toast('삭제했습니다.'); V.backups(); }
      catch (e) { A.toast(e.message); }
    }));
  };

  // ----- 사용자 관리 (관리자) -----
  V.users = async function () {
    const list = await A.api('GET', '/api/admin/users');
    $('#panel').innerHTML = `
      <h2>사용자 관리</h2>
      <p class="desc">관리자는 모든 기능을, 편집자는 콘텐츠 편집과 검토 요청만 할 수 있습니다.</p>
      <div class="card">
        <h3>계정 추가</h3>
        <div class="grid2">
          <div><label for="nU">아이디 (영문·숫자 3~30자)</label><input id="nU"></div>
          <div><label for="nN">표시 이름</label><input id="nN"></div>
          <div><label for="nP">초기 비밀번호 (8자 이상)</label><input id="nP" type="password"></div>
          <div><label for="nR">권한</label><select id="nR"><option value="editor">편집자</option><option value="admin">관리자</option></select></div>
        </div>
        <div class="toolbar"><button class="btn btn-primary" id="btnAddUser" type="button">계정 추가</button></div>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>아이디</th><th>이름</th><th>권한</th><th>상태</th><th>변경</th></tr></thead>
        <tbody>${list.map((u) => `<tr>
          <td>${esc(u.username)}${u.username === A.me.username ? ' <span class="muted small">(나)</span>' : ''}</td>
          <td>${esc(u.display_name)}</td><td>${ROLE[u.role] || esc(u.role)}</td>
          <td>${u.active ? '사용' : '<span class="muted">중지</span>'}</td>
          <td class="row end">
            <select data-role="${u.id}" style="width:auto">
              <option value="editor" ${u.role === 'editor' ? 'selected' : ''}>편집자</option>
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>관리자</option>
            </select>
            <button class="btn btn-ghost btn-sm" data-toggle="${u.id}" data-active="${u.active ? 1 : 0}" type="button">${u.active ? '사용 중지' : '사용 재개'}</button>
            <button class="btn btn-ghost btn-sm" data-pw="${u.id}" type="button">비밀번호 재설정</button>
          </td></tr>`).join('')}</tbody>
      </table></div>`;

    $('#btnAddUser').addEventListener('click', async () => {
      try {
        await A.api('POST', '/api/admin/users', {
          username: $('#nU').value.trim(), display_name: $('#nN').value.trim(),
          password: $('#nP').value, role: $('#nR').value,
        });
        A.toast('계정을 추가했습니다.');
        V.users();
      } catch (e) { A.toast(e.message); }
    });
    document.querySelectorAll('[data-role]').forEach((s) => s.addEventListener('change', async () => {
      try { await A.api('PATCH', `/api/admin/users/${s.dataset.role}`, { role: s.value }); A.toast('권한을 바꿨습니다.'); V.users(); }
      catch (e) { A.toast(e.message); V.users(); }
    }));
    document.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', async () => {
      const active = b.dataset.active !== '1';
      try { await A.api('PATCH', `/api/admin/users/${b.dataset.toggle}`, { active }); A.toast(active ? '재개했습니다.' : '중지했습니다.'); V.users(); }
      catch (e) { A.toast(e.message); }
    }));
    document.querySelectorAll('[data-pw]').forEach((b) => b.addEventListener('click', async () => {
      const pw = prompt('새 비밀번호 (8자 이상)');
      if (!pw) return;
      try { await A.api('PATCH', `/api/admin/users/${b.dataset.pw}`, { password: pw }); A.toast('비밀번호를 바꿨습니다.'); }
      catch (e) { A.toast(e.message); }
    }));
  };

  // ----- 감사 로그 (관리자) -----
  V.audit = async function () {
    const list = await A.api('GET', '/api/admin/audit');
    $('#panel').innerHTML = `
      <h2>감사 로그</h2>
      <p class="desc">최근 200건의 작업 기록입니다.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>일시</th><th>사용자</th><th>작업</th><th>상세</th></tr></thead>
        <tbody>${list.map((a) => `<tr>
          <td>${esc(fmtDate(a.created_at))}</td><td>${esc(a.username)}</td><td>${esc(a.action)}</td>
          <td class="small">${esc(a.detail)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">기록이 없습니다.</td></tr>'}</tbody>
      </table></div>`;
  };

  // ----- 내 비밀번호 -----
  V.password = function () {
    $('#panel').innerHTML = `
      <h2>내 비밀번호</h2>
      <p class="desc">주기적으로 바꾸고, 기본 비밀번호는 반드시 변경하세요.</p>
      <div class="card" style="max-width:420px">
        <label for="pCur">현재 비밀번호</label><input id="pCur" type="password" autocomplete="current-password">
        <label for="pNew">새 비밀번호 (8자 이상)</label><input id="pNew" type="password" autocomplete="new-password">
        <div class="toolbar"><button class="btn btn-primary" id="btnPw" type="button">변경</button></div>
      </div>`;
    $('#btnPw').addEventListener('click', async () => {
      try {
        await A.api('POST', '/api/auth/password', { current: $('#pCur').value, next: $('#pNew').value });
        A.toast('비밀번호를 바꿨습니다.');
        $('#pCur').value = ''; $('#pNew').value = '';
      } catch (e) { A.toast(e.message); }
    });
  };
})();
