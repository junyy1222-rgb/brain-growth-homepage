/* 시공간 훈련: 3 delayed(도형 잔상 비교, 지연 일치), 4 recency(순서 기억 판단, 최근성 판단)
 * 서버 발급 계획(ctx.plan)을 따릅니다. 응답은 ctx.submit으로 제출합니다.
 */
(function () {
  'use strict';
  const U = window.TrainingUtil;
  const G = window.TrainingGames;

  G.delayed = {
    id: 'delayed',
    name: '지연 일치 과제',
    desc: '처음 도형을 잠깐 본 뒤 숫자 계산을 풀고, 아까 도형과 같은 모양인지 판단하세요. 계산과 도형 판단을 함께 합니다. F(같음) / J(다름).',
    start(stage, ctx) {
      const plan = ctx.plan.trials;
      const timing = ctx.plan.timing;
      const TOTAL = plan.length;
      const responses = [];
      let i = 0, done = false, keyHandler = null, shownAt = 0, timer = null;
      ctx.onExit(() => { done = true; clearTimeout(timer); if (keyHandler) document.removeEventListener('keydown', keyHandler); });

      function next() {
        if (done) return;
        if (i >= TOTAL) return finish();
        const t = plan[i];
        const slot = U.el('div', { class: 'game-stage' }, []);
        stage.replaceChildren(slot);
        ctx.progress(i / TOTAL);

        // 1) 처음 도형 제시
        const firstWrap = U.el('div', { class: 'shape-pair' }, [U.shapeSvg(t.first, 120)]);
        slot.replaceChildren(firstWrap);

        // 2) 제시 후 지연 구간: 계산 식을 풀고 답을 입력
        timer = setTimeout(() => {
          if (done) return;
          const input = U.el('input', { class: 'digit-input', type: 'text', inputmode: 'numeric', 'aria-label': '계산 답 입력' });
          const submitCalc = () => {
            if (done || input.value.trim() === '') return;
            if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
            showSecond();
          };
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitCalc(); });
          slot.replaceChildren(
            U.el('div', { class: 'word-big', text: t.calc + ' = ?' }),
            U.el('div', { class: 'answer-row' }, [input, U.el('button', { class: 'btn btn-primary', text: '확인', onclick: submitCalc })])
          );
          input.focus();
        }, timing.show);

        // 3) 계산 후 두 번째 도형과 F/J 응답
        function showSecond() {
          if (done) return;
          slot.replaceChildren(
            U.el('div', { class: 'stage-msg', text: `${i + 1} / ${TOTAL}  ·  아까 도형과 같은가요?` }),
            U.shapeSvg(t.second, 120),
            U.el('div', { class: 'answer-row' }, [
              U.el('button', { class: 'btn btn-primary', text: '같음 (F)', onclick: () => answer(true) }),
              U.el('button', { class: 'btn btn-ghost', text: '다름 (J)', onclick: () => answer(false) }),
            ])
          );
          keyHandler = (e) => {
            const k = e.key.toLowerCase();
            if (k === 'f') { e.preventDefault(); answer(true); }
            else if (k === 'j') { e.preventDefault(); answer(false); }
          };
          document.addEventListener('keydown', keyHandler);
          shownAt = performance.now();
        }
      }

      function answer(val) {
        if (done) return;
        if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
        const rt = Math.round(performance.now() - shownAt);
        responses.push({ answer: val, rtMs: rt });
        i++;
        ctx.progress(i / TOTAL);
        timer = setTimeout(next, 500);
      }

      function finish() {
        done = true;
        ctx.submit(responses);
      }
      next();
    },
  };

  G.recency = {
    id: 'recency',
    name: '최근성 판단 과제',
    desc: '단어가 순서대로 나타납니다. 끝나면 두 단어 중 더 늦게 나온 단어를 고르세요. F(왼쪽) / J(오른쪽).',
    start(stage, ctx) {
      const plan = ctx.plan.trials;
      const timing = ctx.plan.timing;
      const TOTAL = plan.length;
      const responses = [];
      let i = 0, done = false, keyHandler = null, shownAt = 0;
      ctx.onExit(() => { done = true; if (keyHandler) document.removeEventListener('keydown', keyHandler); });

      function next() {
        if (done) return;
        if (i >= TOTAL) return finish();
        const t = plan[i];
        const big = U.el('div', { class: 'word-big', text: '' });
        const msg = U.el('div', { class: 'stage-msg', text: '' });
        const panel = U.el('div', { class: 'game-stage' }, [msg, big]);
        stage.replaceChildren(panel);
        ctx.progress(i / TOTAL);

        (async () => {
          await U.sleep(400);
          for (const w of t.seq) {
            if (done || !panel.isConnected) return;
            big.textContent = w;
            await U.sleep(timing.digitShow);
            big.textContent = '';
            await U.sleep(timing.digitGap);
          }
          if (done || !panel.isConnected) return;
          msg.textContent = '둘 중 더 늦게 나온 단어는?';
          const choose = (side) => {
            if (done || panel.dataset.locked) return;
            panel.dataset.locked = '1';
            if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
            const rt = Math.round(performance.now() - shownAt);
            responses.push({ answer: side, rtMs: rt });
            msg.textContent = '응답 저장됨';
            panel.querySelectorAll('button').forEach((x) => (x.disabled = true));
            i++;
            ctx.progress(i / TOTAL);
            setTimeout(next, 500);
          };
          panel.append(U.el('div', { class: 'answer-row' }, [
            U.el('button', { class: 'btn btn-ghost', text: `왼쪽: ${t.left} (F)`, onclick: () => choose('left') }),
            U.el('button', { class: 'btn btn-ghost', text: `오른쪽: ${t.right} (J)`, onclick: () => choose('right') }),
          ]));
          keyHandler = (e) => {
            const k = e.key.toLowerCase();
            if (k === 'f') { e.preventDefault(); choose('left'); }
            else if (k === 'j') { e.preventDefault(); choose('right'); }
          };
          document.addEventListener('keydown', keyHandler);
          shownAt = performance.now();
        })();
      }

      function finish() {
        done = true;
        ctx.submit(responses);
      }
      next();
    },
  };
})();
