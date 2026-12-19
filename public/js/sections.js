/* 섹션 HTML 템플릿. 모든 문구는 콘텐츠(DB)에서 가져옵니다. window.SiteSections 로 노출합니다. */
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gid = (m) => esc(m.game || m.id);
  const visibleItems = (c) => c.methods.items.filter((x) => x.enabled !== false);

  function hero(c) {
    const h = c.hero;
    const list = visibleItems(c).map((m) => `
      <li><button type="button" data-goto-game="${gid(m)}"><span class="no">${esc(m.no)}</span>
        <span><b>${esc(m.name)}</b><small>${esc(m.summary || '')}</small></span></button></li>`).join('');
    return `
    <section class="hero" id="home">
      <div class="hero-grid-bg" aria-hidden="true"></div>
      <div class="container hero-inner">
        <div>
          <h1>${String(esc(h.title)).replace(/^(매일 20분)/, '<span class="accent">$1</span>').replace(/\n/g, '<br>')}</h1>
          <p class="lead">${esc(h.lead)}</p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="#methods">${esc(h.ctaSecondary)} <span aria-hidden="true">→</span></a>
          </div>
          <ul class="hero-facts">
            ${h.facts.map((f) => `<li><strong>${esc(f.title)}</strong><span>${esc(f.desc)}</span></li>`).join('')}
          </ul>
        </div>
        <div class="hero-panel">
          <div class="hero-panel-title">6가지 훈련 바로가기</div>
          <ul class="hero-mini">${list}</ul>
        </div>
      </div>
    </section>`;
  }

  function about(c) {
    const a = c.about;
    return `
    <section class="section section-dark" id="about">
      <div class="container">
        <p class="kicker">ABOUT</p>
        <h2>${esc(a.title)}</h2>
        <div class="section-desc">${String(a.body || '').split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
        <div class="tip-box">
          <p class="tip-label">인지훈련 Tip</p>
          <div class="points">
            ${a.points.map((p, i) => `<article class="point"><span class="point-no">0${i + 1}</span><h3>${esc(p.title)}</h3><p>${esc(p.desc)}</p></article>`).join('')}
          </div>
        </div>
        <p class="notice">${esc(a.notice)}</p>
      </div>
    </section>`;
  }

  function methods(c) {
    const m = c.methods;
    return `
    <section class="section" id="methods">
      <div class="container">
        <div class="section-head">
          <p class="kicker">METHODS</p>
          <h2>${esc(m.title)}</h2>
          <p class="section-desc">${esc(m.lead)}</p>
        </div>
        <div class="cards">
          ${visibleItems(c).map((x) => `
          <article class="mcard" data-goto-game="${gid(x)}" tabindex="0" role="button" aria-label="${esc(x.name)} 훈련하기">
            <div class="mcard-top"><span class="mcard-no">${esc(x.no)}</span></div>
            <h3>${esc(x.name)}</h3>
            <p>${esc(x.summary)}</p>
            <div class="mcard-detail"><b>목표</b> · ${esc(x.goal)}<br><b>방법</b> · ${esc(x.how)}</div>
            <span class="mcard-go">훈련하기 →</span>
          </article>`).join('')}
        </div>
      </div>
    </section>`;
  }

  function record(c) {
    return `
    <section class="section" id="record">
      <div class="container">
        <div class="section-head">
          <p class="kicker">RECORD</p>
          <h2>${esc(c.record.title)}</h2>
          <p class="section-desc">${esc(c.record.lead)}</p>
        </div>
        <div class="stat-row" id="statRow"></div>
        <div class="stat-row" id="plantStatRow"></div>
        <div class="chart-card">
          <h3>최근 점수 추세</h3>
          <div class="chart-legend" id="chartLegend"></div>
          <div id="chartBox"></div>
        </div>
        <div class="filter-row" id="filterRow" style="margin-top:20px"></div>
        <div class="table-wrap" id="recordTable"></div>
        <div style="margin-top:16px;text-align:right">
          <button class="btn btn-danger btn-sm" id="clearRecords" type="button">이 브라우저 기록 초기화</button>
        </div>
      </div>
    </section>`;
  }

  function faq(c) {
    return `
    <section class="section section-tint" id="faq">
      <div class="container">
        <div class="section-head">
          <p class="kicker">FAQ</p>
          <h2>${esc(c.faq.title)}</h2>
        </div>
        <div class="faq">
          ${c.faq.items.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
        </div>
      </div>
    </section>`;
  }

  // 인라인 훈련 섹션은 제거됨 (훈련은 새 창 train.html 에서만 실행)
  const BUILDERS = { hero, about, methods, record, faq };
  window.SiteSections = { BUILDERS, esc, visibleItems };
})();
