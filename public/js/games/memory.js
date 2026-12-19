/* 작업기억 훈련: 6 digitrev(거꾸로 숫자 기억), 1 nback(N단계 전 기억 찾기)
 * 서버가 발급한 계획(ctx.plan)을 그대로 따릅니다. 응답은 ctx.submit으로 제출합니다.
 */
(function () {
  'use strict';
  const U = window.TrainingUtil;
  const G = window.TrainingGames;

  G.nback = {
    id: 'nback',
    name: 'N-back 과제',
    desc: '지금 보이는 도형이 N단계 전 도형과 같으면 "같음", 다르면 "다름"을 누르세요. 키보드 F(같음) / J(다름)를 쓸 수 있습니다.',
    start(stage, ctx) {
      const plan = ctx.plan.trials;
      const TRIALS = plan.length;
      const n = plan[0].n;
      const timing = ctx.plan.timing;
      const responses = [];
      let idx = 0, accepting = false, timer = null, done = false, shownAt = 0;

      const msg = U.el('div', { class: 'stage-msg', text: '' });
      const box = U.el('div', { class: 'stage-big' });
      const info = U.el('div', { class: 'stage-info', text: '' });
      const yes = U.el('button', { class: 'btn btn-primary', onclick: () => answer(true), text: '같음 (F)' });
      const no = U.el('button', { class: 'btn btn-ghost', onclick: () => answer(false), text: '다름 (J)' });
      const setBtns = (on) => { yes.disabled = !on; no.disabled = !on; };
      stage.replaceChildren(U.el('div', { class: 'game-stage' }, [
        msg, box, info, U.el('div', { class: 'answer-row' }, [yes, no]),
      ]));
      setBtns(false);

      function onKey(e) {
        if (!accepting) return;
        const k = e.key.toLowerCase();
        if (k === 'f') { e.preventDefault(); answer(true); }
        else if (k === 'j') { e.preventDefault(); answer(false); }
      }
      document.addEventListener('keydown', onKey);
      ctx.onExit(() => { done = true; clearTimeout(timer); document.removeEventListener('keydown', onKey); });

      function show() {
        if (done) return;
        if (idx >= TRIALS) return finish();
        const t = plan[idx];
        box.replaceChildren(U.shapeSvg(t.shape, 110));
        info.textContent = '';
        msg.textContent = '';
        ctx.progress(idx / TRIALS);
        if (!t.scored) {
          setBtns(false);
          accepting = false;
          responses.push({ answer: null, rtMs: 0 });
          timer = setTimeout(() => { idx++; show(); }, timing.show);
          return;
        }
        info.textContent = `${idx + 1} / ${TRIALS}`;
        msg.textContent = `${n}단계 전 도형과 같은가요?`;
        setBtns(true);
        accepting = true;
        shownAt = performance.now();
        // 응답 제한시간 없음: 답할 때까지 기다립니다.
      }

      function answer(val) {
        if (!accepting || done) return;
        accepting = false;
        clearTimeout(timer);
        setBtns(false);
        const rt = Math.round(performance.now() - shownAt);
        responses.push({ answer: val, rtMs: rt });
        msg.textContent = val === null ? '시간 초과' : '응답 저장됨';
        idx++;
        timer = setTimeout(show, timing.gap);
      }

      function finish() {
        done = true;
        ctx.submit(responses);
      }
      show();
    },
  };

  G.digitrev = {
    id: 'digitrev',
    name: '음운 폭 과제 (역순 회상)',
    desc: '숫자가 한 개씩 나타납니다. 끝나면 본 순서의 반대로 입력하세요.',
    start(stage, ctx) {
      const plan = ctx.plan.trials;
      const TRIALS = plan.length;
      const timing = ctx.plan.timing;
      const responses = [];
      let idx = 0, done = false, shownAt = 0;
      ctx.onExit(() => { done = true; });

      function trial() {
        if (done) return;
        if (idx >= TRIALS) return finish();
        const t = plan[idx];
        const big = U.el('div', { class: 'stage-big', text: '' });
        const msg = U.el('div', { class: 'stage-msg', text: '' });
        const info = U.el('div', { class: 'stage-info', text: `${idx + 1} / ${TRIALS}  ·  ${t.digits.length}자리` });
        const input = U.el('input', { class: 'digit-input', type: 'text', inputmode: 'numeric', maxlength: String(t.digits.length), 'aria-label': '숫자 입력' });
        const submit = U.el('button', { class: 'btn btn-primary', onclick: check, text: '확인' });
        const row = U.el('div', { class: 'answer-row', hidden: true }, [input, submit]);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
        stage.replaceChildren(U.el('div', { class: 'game-stage' }, [msg, big, info, row]));
        ctx.progress(idx / TRIALS);

        (async () => {
          msg.textContent = `${t.digits.length}자리입니다`;
          await U.sleep(500);
          for (const d of t.digits) {
            if (done || !input.isConnected) return;
            big.textContent = String(d);
            await U.sleep(timing.digitShow);
            big.textContent = '';
            await U.sleep(timing.digitGap);
          }
          msg.textContent = '본 순서의 반대로 입력하세요';
          info.textContent = `${idx + 1} / ${TRIALS}`;
          row.hidden = false;
          shownAt = performance.now();
          input.focus();
        })();

        function check() {
          if (row.hidden || input.disabled) return;
          const rt = Math.round(performance.now() - shownAt);
          const typed = input.value.replace(/\D/g, '');
          responses.push({ answer: typed, rtMs: rt });
          input.disabled = true;
          submit.disabled = true;
          msg.textContent = '응답 저장됨';
          idx++;
          setTimeout(trial, 1000);
        }
      }

      function finish() {
        done = true;
        ctx.submit(responses);
      }
      trial();
    },
  };
})();
