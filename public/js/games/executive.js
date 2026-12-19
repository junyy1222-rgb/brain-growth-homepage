/* 복합·집행 훈련: sternberg(기억 목록 확인, 스턴버그 탐색), opspan(계산하며 단어 외우기, 작동 폭)
 * 서버 발급 계획(ctx.plan)을 따릅니다. 응답은 ctx.submit으로 제출합니다.
 */
(function () {
  'use strict';
  const U = window.TrainingUtil;
  const G = window.TrainingGames;

  G.sternberg = {
    id: 'sternberg',
    name: '스턴버그 탐색 과제',
    desc: '단어 목록을 차례로 기억하세요. 잠시 뒤 나오는 단어가 목록에 있었는지 판단합니다. F(불일치) / J(일치).',
    start(stage, ctx) {
      const plan = ctx.plan.trials;
      const timing = ctx.plan.timing;
      const TOTAL = plan.length;
      const responses = [];
      let i = 0, done = false, keyHandler = null, shownAt = 0, timer = null;
      ctx.onExit(() => {
        done = true;
        clearTimeout(timer);
        if (keyHandler) document.removeEventListener('keydown', keyHandler);
      });

      function next() {
        if (done) return;
        if (i >= TOTAL) return finish();
        const t = plan[i];
        const listEl = U.el('div', { class: 'word-stack' }, []);
        const msg = U.el('div', { class: 'stage-msg', text: '' });
        const panel = U.el('div', { class: 'game-stage' }, [msg, listEl]);
        stage.replaceChildren(panel);
        ctx.progress(i / TOTAL);

        (async () => {
          await U.sleep(400);
          for (const w of t.set) {
            if (done || !panel.isConnected) return;
            listEl.replaceChildren(U.el('span', { text: w }));
            await U.sleep(timing.show);
            listEl.replaceChildren();
            await U.sleep(timing.gap);
          }
          if (done || !panel.isConnected) return;
          msg.textContent = '';
          await U.sleep(timing.delay);
          if (done || !panel.isConnected) return;
          msg.textContent = '이 단어가 목록에 있었나요?';
          listEl.replaceChildren(U.el('span', { class: 'word-big', text: t.probe }));

          const submit = (val) => {
            if (done || panel.dataset.locked) return;
            panel.dataset.locked = '1';
            if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
            const rt = Math.round(performance.now() - shownAt);
            responses.push({ answer: val, rtMs: rt });
            msg.textContent = '응답 저장됨';
            panel.querySelectorAll('button').forEach((x) => (x.disabled = true));
            i++;
            ctx.progress(i / TOTAL);
            timer = setTimeout(next, 500);
          };
          panel.append(U.el('div', { class: 'answer-row' }, [
            U.el('button', { class: 'btn btn-ghost', text: '불일치 (F)', onclick: () => submit(false) }),
            U.el('button', { class: 'btn btn-primary', text: '일치 (J)', onclick: () => submit(true) }),
          ]));
          keyHandler = (e) => {
            const k = e.key.toLowerCase();
            if (k === 'f') { e.preventDefault(); submit(false); }
            else if (k === 'j') { e.preventDefault(); submit(true); }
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

  G.opspan = {
    id: 'opspan',
    name: '작동 폭 과제',
    desc: '식이 맞는지 판단하면서, 각 식의 계산 결과(답)를 기억하세요. 마지막에 답을 제시된 순서대로 고릅니다.',
    start(stage, ctx) {
      const plan = ctx.plan.trials;
      const TOTAL = plan.length;
      const responses = [];
      let i = 0, done = false, keyHandler = null, shownAt = 0, timer = null;
      ctx.onExit(() => {
        done = true;
        clearTimeout(timer);
        if (keyHandler) document.removeEventListener('keydown', keyHandler);
      });

      // 회상 보기: 정답 값들과 가까운 오답을 섞어 고르게 합니다
      function buildChoices(answers) {
        const correct = Array.from(new Set(answers));
        const decoys = [];
        answers.forEach((v) => {
          [v + 1, v - 1, v + 2].forEach((d) => {
            if (d >= 0 && !correct.includes(d) && !decoys.includes(d)) decoys.push(d);
          });
        });
        return correct.concat(decoys.slice(0, 3));
      }

      function next() {
        if (done) return;
        if (i >= TOTAL) return finish();
        const t = plan[i];
        const truths = [];
        let item = 0;
        let recallStart = 0;
        const shown = t.items.length;
        const msg = U.el('div', { class: 'stage-msg', text: '' });
        const exprEl = U.el('div', { class: 'word-big', text: '' });
        const wordEl = U.el('div', { class: 'stage-info', text: '' });
        const info = U.el('div', { class: 'stage-info', text: '' });
        const panel = U.el('div', { class: 'game-stage' }, [msg, exprEl, wordEl, info]);
        stage.replaceChildren(panel);
        ctx.progress(i / TOTAL);

        function judgeStep() {
          if (done) return;
          if (item >= shown) return recallStep();
          const it = t.items[item];
          msg.textContent = `식 ${item + 1} / ${shown}  ·  맞는 식인가요?`;
          exprEl.textContent = `${it.expr} = ${it.shown}`;
          wordEl.textContent = '';
          const yes = U.el('button', { class: 'btn btn-primary', text: '맞음 (F)', onclick: () => judge(true) });
          const no = U.el('button', { class: 'btn btn-ghost', text: '틀림 (J)', onclick: () => judge(false) });
          const row = U.el('div', { class: 'answer-row' }, [yes, no]);
          panel.append(row);
          if (keyHandler) document.removeEventListener('keydown', keyHandler);
          keyHandler = (e) => {
            const k = e.key.toLowerCase();
            if (k === 'f') { e.preventDefault(); judge(true); }
            else if (k === 'j') { e.preventDefault(); judge(false); }
          };
          document.addEventListener('keydown', keyHandler);
          shownAt = performance.now();

          function judge(val) {
            if (done) return;
            if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
            truths.push(val);
            row.remove();
            wordEl.textContent = '';
            item++;
            timer = setTimeout(judgeStep, 700);
          }
        }

        function recallStep() {
          if (done) return;
          msg.textContent = '식의 실제 계산 결과(정답값)를 순서대로 입력하세요';
          exprEl.textContent = '';
          wordEl.textContent = '';
          const inputs = [];
          const rows = t.answers.map((_, k) => {
            const inp = U.el('input', { class: 'digit-input', type: 'text', inputmode: 'numeric', 'aria-label': `${k + 1}번째 답` });
            inputs.push(inp);
            return U.el('label', { class: 'stage-info' }, [`${k + 1}번째 답 `, inp]);
          });
          const submit = U.el('button', { class: 'btn btn-primary', text: '확인' });
          const check = () => {
            if (done) return;
            if (inputs.some((x) => x.value.trim() === '')) return;
            const recalled = inputs.map((x) => Number(x.value.trim()));
            const rt = Math.round(performance.now() - recallStart);
            responses.push({ answer: { truths: truths.slice(), recalled: recalled }, rtMs: rt });
            msg.textContent = '응답 저장됨';
            i++;
            ctx.progress(i / TOTAL);
            timer = setTimeout(next, 500);
          };
          submit.addEventListener('click', check);
          inputs.forEach((x, k) => x.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { if (k < inputs.length - 1) inputs[k + 1].focus(); else check(); }
          }));
          panel.replaceChildren(msg, U.el('div', { class: 'game-stage' }, rows), U.el('div', { class: 'answer-row' }, [submit]));
          recallStart = performance.now();
          if (inputs[0]) inputs[0].focus();
        }
        judgeStep();
      }

      function finish() {
        done = true;
        ctx.submit(responses);
      }
      next();
    },
  };
})();
