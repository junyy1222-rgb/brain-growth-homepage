/* 훈련 실행 공용 모듈: 메인 페이지와 새 창(train.html)이 함께 사용합니다.
 * - 훈련 시작 전 "준비" 화면을 보여 주고, 버튼 또는 스페이스바로 시작합니다.
 * - 결과를 저장합니다. 난이도는 자동으로 바뀌지 않고, 서버가 허용한 단계 중에서 고릅니다.
 * window.GameRunner.open(stage, id, meta, handlers)
 */
(function () {

  'use strict';
  const G = window.TrainingGames;
  const U = window.TrainingUtil;

  function clientId() {
    let id = localStorage.getItem('brain_client_id');
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random().toString(36).slice(2));
      localStorage.setItem('brain_client_id', id);
    }
    return id;
  }

  function getLevels() {
    return JSON.parse(localStorage.getItem('brain_levels_v2') || '{}');
  }

  function setLevel(id, level) {
    const lv = getLevels();
    lv[id] = level;
    localStorage.setItem('brain_levels_v2', JSON.stringify(lv));
  }

  // 현재 실행 중인 훈련의 정리 함수 (다른 훈련으로 넘어갈 때 타이머 등을 끈다)
  let exitCurrent = null;
  let runToken = null;

  function stopCurrent() {
    runToken = null;
    if (exitCurrent) { exitCurrent(); exitCurrent = null; }
  }

  // 1->2->3단계를 순서대로 통과하면 난이도를 자유롭게 고를 수 있습니다. 자동 조절은 하지 않습니다.
  // 응시점 표시 시간(ms): 모든 과제 시작 전 중앙 고정점을 보여 준 뒤 천천히 시작합니다.
  const FIXATION_MS = 2000;
  const MAX_LEVEL = 9;

  // 서버가 판정한 과제별 허용 정보: { unlocked, maxAllowed, progress }
  async function fetchProgress(id) {
    const fallback = { unlocked: false, maxAllowed: 1, progress: 0, requiredCorrect: null, scoredCount: null };
    try {
      const r = await fetch(`/api/unlocks?clientId=${encodeURIComponent(clientId())}`);
      if (!r.ok) return fallback;
      const data = await r.json();
      const g = data && data.games && data.games[id];
      return g ? {
        unlocked: !!g.unlocked,
        maxAllowed: g.maxAllowed || 1,
        progress: g.progress || 0,
        requiredCorrect: g.requiredCorrect,
        scoredCount: g.scoredCount,
      } : fallback;
    } catch (e) {
      return fallback;
    }
  }

  // 준비 화면: 시작 버튼 또는 스페이스바/Enter 로 시작
  function showReady(stage, id, meta, handlers) {
    const level = getLevels()[id] || 1;
    const startBtn = U.el('button', { class: 'btn btn-primary btn-lg', text: '준비 완료, 시작 (Space)', onclick: () => begin('normal') });
    const picker = U.el('div', { class: 'level-picker', hidden: true });
    const guide = U.el('p', { class: 'hint', text: '난이도: 1단계부터 순서대로 통과하면 다음 단계가 열립니다.' });
    const box = U.el('div', { class: 'game-stage' }, [
      U.el('h3', { class: 'ready-title', text: (meta.no ? meta.no + '  ' : '') + meta.name }),
      meta.key ? U.el('p', { class: 'ready-key', text: meta.key }) : U.el('span', {}),
      U.el('p', { class: 'ready-goal', text: `목표: ${meta.goal || ''}` }),
      U.el('p', { class: 'ready-how', text: `방법: ${meta.how || ''}` }),
      guide,
      picker,
      U.el('div', { class: 'answer-row' }, [startBtn]),
      U.el('p', { class: 'hint', text: '준비되면 버튼을 누르거나 스페이스바를 누르세요.' }),
    ]);
    stage.replaceChildren(box);

    // 서버가 허용한 단계만 고를 수 있습니다. 1단계부터 순서대로 열리고, 3단계 통과 후 자유 선택입니다.
    fetchProgress(id).then((p) => {
      const top = p.unlocked ? MAX_LEVEL : p.maxAllowed;
      // 통과 기준: 정답률 80% 이상 = 문항 수 기준 필요 정답 수. 예: 8문항이면 7개 이상
      const need = p.scoredCount ? `${p.scoredCount}문항 중 ${p.requiredCorrect}개 이상 맞으면 통과` : '정답률 80% 이상이면 통과';
      if (p.progress === 0 && top <= 1) {
        guide.textContent = `난이도: 1단계부터 시작합니다. ${need}입니다. 통과하면 2단계가 열립니다.`;
      } else if (!p.unlocked) {
        guide.textContent = `난이도: 현재 ${top}단계까지 열려 있습니다. ${need}입니다. 통과하면 다음 단계가 열립니다.`;
      } else {
        guide.textContent = '난이도: 모든 단계를 자유롭게 고를 수 있습니다.';
      }
      picker.hidden = false;
      picker.replaceChildren(U.el('span', { class: 'hint', text: '난이도 선택: ' }));
      for (let lv = 1; lv <= MAX_LEVEL; lv++) {
        const allowed = lv <= top;
        picker.appendChild(U.el('button', {
          class: 'chip-btn' + (lv === Math.min(level, top) ? ' on' : ''),
          type: 'button',
          text: String(lv),
          disabled: !allowed,
          onclick: () => { if (!allowed) return; setLevel(id, lv); showReady(stage, id, meta, handlers); },
        }));
      }
    });

    function onKey(e) {
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
        // 입력란에 포커스가 있으면 방해하지 않음
        const t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
        e.preventDefault();
        begin();
      }
    }
    document.addEventListener('keydown', onKey);
    let started = false;
    function begin(mode) {
      if (started) return;
      started = true;
      document.removeEventListener('keydown', onKey);
      run(stage, id, meta, handlers, mode);
    }
    startBtn.focus();
    // 준비 화면을 떠날 때 키 리스너 정리
    exitCurrent = () => document.removeEventListener('keydown', onKey);
  }

  // 훈련 시작: 서버에서 세션(seed)을 받은 뒤 훈련을 실행합니다.
  // 서버 발급 계획이 없으면 시작하지 않습니다 (클라이언트 난수로 채점하면 조작 가능).
  async function run(stage, id, meta, handlers, mode) {
    const game = G[id];
    const exits = [];
    const runExits = () => { exits.splice(0).forEach((fn) => { try { fn(); } catch (e) { /* 무시 */ } }); };
    exitCurrent = runExits;
    const level = getLevels()[id] || 1;
    const m = mode || 'normal';
    stage.replaceChildren(U.el('p', { class: 'stage-info', text: '훈련을 준비하는 중입니다...' }));

    let session;
    try {
      const res = await fetch('/api/sessions/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: clientId(), game: id, level, mode: m }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'start failed');
      }
      session = await res.json();
    } catch (e) {
      stage.replaceChildren(U.el('div', { class: 'game-stage' }, [
        U.el('p', { text: `훈련을 시작하지 못했습니다: ${e.message}` }),
        U.el('button', { class: 'btn btn-primary', text: '다시 시도', onclick: () => showReady(stage, id, meta, handlers) }),
      ]));
      return;
    }

    if (handlers.onProgress) handlers.onProgress(0);
    const plan = window.EngineCore.buildPlan(id, session.seed, session.level);
    const ctx = {
      level: session.level,
      plan: plan,
      progress: (p) => { if (handlers.onProgress) handlers.onProgress(U.clamp(p, 0, 1)); },
      onExit: (fn) => exits.push(fn),
      // 훈련 모듈은 시행별 응답을 모아 submit으로 넘깁니다.
      submit: (responses) => { runExits(); exitCurrent = null; const activeMs = Math.round(performance.now() - (ctx.activeStart || performance.now())); onFinish(stage, id, meta, session, responses, handlers, activeMs); },
    };
    // 응시점: 시작 전 화면 중앙에 고정점(+)을 보여 주고 잠시 뒤 과제를 시작합니다.
    stage.replaceChildren(U.el('div', { class: 'fixation-wrap' }, [
      U.el('div', { class: 'fixation', text: '+', 'aria-hidden': 'true' }),
      U.el('p', { class: 'fixation-msg', text: '가운데 + 를 바라봐 주세요' }),
    ]));
    const token = {};
    runToken = token;
    await U.sleep(FIXATION_MS);
    if (runToken !== token) return;
    ctx.activeStart = performance.now();
    game.start(stage, ctx);
  }

  async function onFinish(stage, id, meta, session, responses, handlers, activeMs) {
    let r;
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(session.sessionId)}/finish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: clientId(), responses, activeMs }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'finish failed');
      }
      r = await res.json();
    } catch (e) {
      stage.replaceChildren(U.el('div', { class: 'game-stage' }, [
        U.el('p', { text: `기록 저장에 실패했습니다: ${e.message}` }),
      ]));
      if (handlers.toast) handlers.toast('기록 저장에 실패했습니다.');
      return;
    }

    if (handlers.onSaved) handlers.onSaved();
    if (handlers.toast) handlers.toast('기록이 저장되었습니다');

    // 식물 배지와 트로피 룸 갱신 신호. 훈련 창(train.html)과 메인 창은 다른 window이므로
    // localStorage 변경 이벤트(storage)로 메인 창에 알립니다.
    window.dispatchEvent(new CustomEvent('brain:trained', { detail: r }));
    try { localStorage.setItem('brain_trained_at', String(Date.now())); } catch (e) { /* 저장 불가 환경 무시 */ }

    const box = U.el('div', { class: 'result-box' }, [
      U.el('div', { class: 'big', text: `${r.score}점` }),
      U.el('p', { text: `${r.correct} / ${r.total} 정답` }),

      U.el('p', { text: r.perfect ? '퍼펙트 달성! 황금 트로피를 얻었습니다.' : '' }),
      U.el('p', { text: `물방울 +${r.droplets}` }),
    ]);
    const again = U.el('button', { class: 'btn btn-primary', text: '다시 하기', onclick: () => showReady(stage, id, meta, handlers) });
    const extra = handlers.resultButtons ? handlers.resultButtons(id) : [];
    stage.replaceChildren(U.el('div', { class: 'game-stage' }, [
      U.el('p', { class: 'kicker', text: meta.name || '' }),
      box,
      U.el('div', { class: 'answer-row' }, [again, ...extra]),
    ]));
    if (handlers.onProgress) handlers.onProgress(1);
    if (handlers.onLevel) handlers.onLevel(session.level);
  }

  window.GameRunner = {
    clientId,
    getLevels,
    open(stage, id, meta, handlers) {
      stopCurrent();
      if (!G[id]) return;
      showReady(stage, id, meta, handlers || {});
    },
    stop: stopCurrent,
  };
})();
