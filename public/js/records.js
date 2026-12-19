/* 나의 기록: 서버에 저장된 훈련 결과를 불러와 통계, 필터, 표, SVG 차트로 보여줍니다. */
(function () {
  // 서버는 UTC ISO 문자열을 주므로 사용자 로컬 시각(YYYY-MM-DD HH:mm)으로 바꿉니다.
  function fmtLocalDT(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  'use strict';
  const { esc } = window.SiteSections;
  const COLORS = ['#2E7D4F', '#111111', '#6B6B73', '#7FB896', '#3A3A3F', '#B3B3BA'];
  const RecordView = {
    records: [],
    filter: 'all',
    names: {},

    setNames(items) {
      this.names = {};
      items.forEach((x) => { this.names[x.game || x.id] = x.name; });
    },
    gameName(id) { return this.names[id] || id; },

    async load(clientId) {
      try {
        const r = await fetch(`/api/results?clientId=${encodeURIComponent(clientId)}`);
        this.records = r.ok ? await r.json() : [];
      } catch (e) {
        this.records = [];
      }
      return this.records;
    },

    async clear(clientId) {
      const r = await fetch('/api/results', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId }),
      });
      if (!r.ok) {
        if (window.toastMessage) window.toastMessage('기록 삭제에 실패했습니다.');
        return;
      }
      this.records = [];
      // 식물 배지와 트로피 룸도 함께 초기화되도록 갱신 신호를 보냅니다.
      try { localStorage.setItem('brain_trained_at', String(Date.now())); } catch (e) { /* 무시 */ }
      if (window.PlantView) await window.PlantView.refresh();
      this.draw();
      this.drawPlant();
    },

    // 식물/물방울/트로피 통계 (서버 /api/plant, /api/trophies)
    async drawPlant() {
      const row = document.getElementById('plantStatRow');
      if (!row || !window.GameRunner) return;
      const id = window.GameRunner.clientId();
      try {
        const [pr, tr] = await Promise.all([
          fetch(`/api/plant?clientId=${encodeURIComponent(id)}`),
          fetch(`/api/trophies?clientId=${encodeURIComponent(id)}`),
        ]);
        const p = pr.ok ? await pr.json() : null;
        const trophies = tr.ok ? await tr.json() : [];
        const droplets = p ? Math.round(p.totalDroplets) : 0;
        const stageName = p ? p.name : '-';
        const nextText = p && p.next ? `다음 단계까지 ${Math.ceil(p.next.remaining)}` : (p ? '최고 단계' : '');
        row.innerHTML = `
          <div class="stat"><div class="stat-l">누적 물방울</div><div class="stat-v red">${droplets}</div></div>
          <div class="stat"><div class="stat-l">시냅스 식물</div><div class="stat-v plant-stage-name">${esc(stageName)}</div><div class="stat-sub">${esc(nextText)}</div></div>
          <div class="stat"><div class="stat-l">황금 트로피</div><div class="stat-v">${trophies.length}</div></div>`;
      } catch (e) {
        row.innerHTML = '';
      }
    },

    draw() {
      const statRow = document.getElementById('statRow');
      if (!statRow) return;
      const recs = this.records.slice().reverse(); // 오래된 순
      const avg = (arr) => (arr.length ? Math.round(arr.reduce((s, x) => s + (x.score || 0), 0) / arr.length) : 0);
      const last7 = recs.slice(-7);
      const prev7 = recs.slice(-14, -7);
      const diff = prev7.length ? avg(last7) - avg(prev7) : null;
      statRow.innerHTML = `
        <div class="stat"><div class="stat-l">총 훈련 횟수</div><div class="stat-v">${recs.length}</div></div>
        <div class="stat"><div class="stat-l">최근 7회 평균</div><div class="stat-v red">${avg(last7)}</div></div>
        <div class="stat"><div class="stat-l">전체 평균</div><div class="stat-v">${avg(recs)}</div></div>
        <div class="stat"><div class="stat-l">직전 7회 대비</div><div class="stat-v">${diff == null ? '-' : (diff > 0 ? '+' : '') + diff}</div></div>`;

      const games = [...new Set(recs.map((r) => r.game))];
      const f = this.filter;
      document.getElementById('filterRow').innerHTML = [['all', '전체'], ...games.map((g) => [g, this.gameName(g)])]
        .map(([k, v]) => `<button class="chip-btn ${f === k ? 'on' : ''}" data-filter="${esc(k)}">${esc(v)}</button>`).join('');
      document.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => {
        this.filter = b.getAttribute('data-filter');
        this.draw();
      }));

      const shown = f === 'all' ? recs : recs.filter((r) => r.game === f);
      this.drawChart(shown, games);

      const rows = this.records.filter((r) => f === 'all' || r.game === f).slice(0, 50);
      document.getElementById('recordTable').innerHTML = rows.length ? `
        <table class="rec">
          <thead><tr><th>날짜</th><th>훈련</th><th>난이도</th><th>정답</th><th>점수</th></tr></thead>
          <tbody>${rows.map((r) => `<tr>
      <td>${esc(fmtLocalDT(r.created_at))}</td>
            <td>${esc(this.gameName(r.game))}</td>
            <td>${esc(r.level)}</td>
            <td>${esc(r.correct)}/${esc(r.total)}</td>
            <td>${esc(r.score)}</td></tr>`).join('')}</tbody>
        </table>` : '<div class="empty">아직 기록이 없습니다. 훈련을 한 번 마치면 여기에 쌓입니다.</div>';
    },

    // 점수 추세 꺾은선 차트 (SVG). 게임별 색상으로 구분합니다.
    drawChart(recs, games) {
      const box = document.getElementById('chartBox');
      const legend = document.getElementById('chartLegend');
      if (!recs.length) {
        box.innerHTML = '<div class="chart-empty">훈련 기록이 쌓이면 차트가 표시됩니다.</div>';
        legend.innerHTML = '';
        return;
      }
      const W = 900, H = 260, P = { l: 40, r: 16, t: 16, b: 30 };
      const n = recs.length;
      const x = (i) => P.l + (n <= 1 ? (W - P.l - P.r) / 2 : (i * (W - P.l - P.r)) / (n - 1));
      const y = (v) => P.t + (1 - Math.max(0, Math.min(100, v)) / 100) * (H - P.t - P.b);
      const color = (g) => COLORS[games.indexOf(g) % COLORS.length];
      let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="점수 추세 차트">`;
      [0, 25, 50, 75, 100].forEach((v) => {
        svg += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" stroke="#E7E7EA"/>`;
        svg += `<text x="${P.l - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#6B6B73">${v}</text>`;
      });
      // 게임별로 선을 나눠 그림 (같은 게임끼리 연결)
      games.forEach((g) => {
        const pts = recs.map((r, i) => (r.game === g ? [x(i), y(r.score || 0), r] : null)).filter(Boolean);
        if (pts.length > 1) {
          svg += `<polyline fill="none" stroke="${color(g)}" stroke-width="2.5" points="${pts.map((p) => `${p[0]},${p[1]}`).join(' ')}"/>`;
        }
        pts.forEach((p) => {
          svg += `<circle cx="${p[0]}" cy="${p[1]}" r="4.5" fill="${color(g)}"><title>${esc(this.gameName(g))} · ${esc(p[2].score)}점</title></circle>`;
        });
      });
      svg += '</svg>';
      box.innerHTML = svg;
      legend.innerHTML = games.map((g) => `<span><i style="background:${color(g)}"></i>${esc(this.gameName(g))}</span>`).join('');
    },
  };

  window.RecordView = RecordView;
})();
