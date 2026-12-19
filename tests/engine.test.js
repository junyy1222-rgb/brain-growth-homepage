'use strict';
// 과제 엔진 단위 테스트: 계획 생성 규칙과 채점 규칙을 확인합니다. 실행: npm test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/js/games/engine-core.js');

const SEEDS = ['s1', 's2', 's3', 's4', 's5'];

function perfectAnswer(game, trial) {
  switch (game) {
    case 'digitrev': return trial.expected;
    case 'sternberg': return trial.match;
    case 'delayed': return trial.match;
    case 'recency': return trial.expected;
    case 'nback': return trial.match;
    case 'opspan': return {
      truths: trial.items.map((it) => it.truth),
      recalled: trial.answers.slice(),
    };
    default: throw new Error('unknown ' + game);
  }
}

function wrongAnswer(game, trial) {
  switch (game) {
    case 'digitrev': return trial.expected + '0';
    case 'sternberg': return !trial.match;
    case 'delayed': return !trial.match;
    case 'recency': return trial.expected === 'left' ? 'right' : 'left';
    case 'nback': return !trial.match;
    case 'opspan': return {
      truths: trial.items.map((it) => !it.truth),
      recalled: trial.answers.slice(),
    };
    default: throw new Error('unknown ' + game);
  }
}

for (const game of Engine.GAME_IDS) {
  test(`${game}: 정답 응답은 모두 맞고, 오답 응답은 채점에서 틀린다`, () => {
    const plan = Engine.buildPlan(game, 'grade-seed', 2, 'normal');
    const good = plan.trials.map((t) => ({ answer: perfectAnswer(game, t), rtMs: 900 }));
    const g = Engine.grade(plan, good);
    assert.equal(g.ok, true);
    assert.equal(g.perfect, true);
    assert.equal(g.correct, g.total);

    // 첫 번째 채점 대상 시행에만 오답을 넣습니다 (nback은 앞 N개가 채점 제외)
    const firstScored = Engine.scoredIndexes(plan)[0];
    const bad = plan.trials.map((t, i) => ({
      answer: i === firstScored ? wrongAnswer(game, t) : perfectAnswer(game, t),
      rtMs: 900,
    }));
    const b = Engine.grade(plan, bad);
    assert.equal(b.perfect, false);
    assert.equal(b.correct, b.total - 1);
  });
}

test('digitrev: 계획의 정답은 제시 숫자의 역순이다', () => {
  for (const seed of SEEDS) {
    const plan = Engine.buildPlan('digitrev', seed, 1);
    for (const t of plan.trials) {
      assert.equal(t.digits.length, 3, '레벨 1은 3자리');
      assert.equal(t.expected, t.digits.slice().reverse().join(''));
    }
  }
});

test('sternberg: 탐침이 세트에 있으면 match=true, 없으면 false', () => {
  for (const seed of SEEDS) {
    const plan = Engine.buildPlan('sternberg', seed, 2);
    for (const t of plan.trials) {
      assert.equal(t.set.length, 3, '레벨 2는 3개 세트');
      assert.equal(t.set.includes(t.probe), t.match);
    }
  }
});

test('delayed: match=true는 회전만 적용한 같은 도형, false는 다른 도형', () => {
  for (const seed of SEEDS) {
    const plan = Engine.buildPlan('delayed', seed, 1);
    for (const t of plan.trials) {
      const same = Engine.canonShape(t.first) === Engine.canonShape(t.second);
      assert.equal(same, t.match, '같음 판정과 실제 도형 일치 여부가 같아야 함');
    }
  }
});

test('recency: expected는 더 늦게 나온 항목의 위치(left/right)다', () => {
  for (const seed of SEEDS) {
    const plan = Engine.buildPlan('recency', seed, 1);
    for (const t of plan.trials) {
      const posOf = (w) => t.seq.indexOf(w);
      const laterSide = posOf(t.left) > posOf(t.right) ? 'left' : 'right';
      assert.equal(t.expected, laterSide);
      assert.notEqual(t.left, t.right);
    }
  }
});

test('opspan: 식 결과가 맞으면 truth=true, 틀리면 false (표시값 기준)', () => {
  for (const seed of SEEDS) {
    const plan = Engine.buildPlan('opspan', seed, 1);
    for (const t of plan.trials) {
      assert.equal(t.items.length, t.answers.length);
      for (const it of t.items) {
        const m = /^(\d+) ([+-]) (\d+)$/.exec(it.expr);
        const a = Number(m[1]), b = Number(m[3]);
        const real = m[2] === '+' ? a + b : a - b;
        assert.equal(it.shown === real, it.truth);
      }
    }
  }
});

test('opspan: 회상 순서가 틀리면 해당 시행은 오답', () => {
  const plan = Engine.buildPlan('opspan', 'order-seed', 1);
  const t = plan.trials[0];
  const swapped = t.answers.slice().reverse();
  const answers = plan.trials.map((x) => ({
    answer: { truths: x.items.map((it) => it.truth), recalled: x === t ? swapped : x.answers.slice() },
    rtMs: 900,
  }));
  const g = Engine.grade(plan, answers);
  assert.equal(g.perfect, false);
  assert.equal(g.correct, g.total - 1);
});

test('nback: 레벨 1은 2-back, 처음 N개는 채점 대상이 아니다', () => {
  const plan = Engine.buildPlan('nback', 'nb', 1);
  assert.equal(plan.trials[0].n, 2);
  assert.equal(plan.trials[0].scored, false);
  assert.equal(plan.trials[1].scored, false);
  assert.equal(plan.trials[2].scored, true);
});

test('delayed: 계산 문제가 있고 정답 식이 계산 결과를 가진다', () => {
  const plan = Engine.buildPlan('delayed', 'dl', 1);
  for (const t of plan.trials) {
    assert.equal(typeof t.calc, 'string');
    assert.ok(t.calc.length > 0);
    assert.ok(t.calcAnswer !== undefined);
  }
});

test('opspan: 채점은 판단 O/X와 실제 계산 결과 회상을 모두 맞아야 통과', () => {
  const plan = Engine.buildPlan('opspan', 'op', 1);
  for (const t of plan.trials.filter((x) => x.scored)) {
    const resp = { truths: t.items.map((it) => it.truth), recalled: t.answers.slice() };
    assert.equal(Engine.gradeTrial('opspan', t, resp), true);
  }
});
