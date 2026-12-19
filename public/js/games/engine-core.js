/* Training engine core - shared by browser and Node (UMD).
 * Same (game, seed, level, mode) always produces the same plan.
 * Server issues seed at session start and re-generates the plan at finish time to grade.
 *
 * 과제 6종 (설계 문서 3절 기준):
 *   digitrev  거꾸로 숫자 기억 (음운 폭)
 *   sternberg 기억 목록 확인 (스턴버그 탐색)
 *   delayed   도형 잔상 비교 (지연 일치)
 *   recency   순서 기억 판단 (최근성 판단)
 *   opspan    계산하며 단어 외우기 (복합 작동 폭)
 *   nback     N단계 전 기억 찾기 (N-back, 기본 2-back)
 *
 * API:
 *   hashSeed(str) -> uint32
 *   createRng(seed) -> function returning [0,1)
 *   buildPlan(game, seed, level, mode) -> { game, level, mode, timing, trials: [...] }
 *   gradeTrial(game, trial, answer) -> boolean
 *   grade(plan, responses) -> { ok, total, correct, accuracy, avgRtMs, perfect }
 *   checkPlausibility(plan, responses, elapsedMs) -> { valid, reasons: [] }
 *   transformShape(points, rot, flip) -> normalized points
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EngineCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var GAME_IDS = ['digitrev', 'sternberg', 'delayed', 'recency', 'opspan', 'nback'];
  var MIN_RT_MS = 150;
  var MAX_RT_MS = 60000;
  var TOO_FAST_RATIO_LIMIT = 0.5;

  // 도형 풀: 3x3 격자 안의 무작위 패턴 (SVG로 그림)
  var SHAPE_POOL = [
    [[0, 0], [0, 1], [0, 2], [1, 2]],
    [[0, 0], [1, 0], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [1, 2], [0, 2]],
    [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]],
    [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]],
    [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
    [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
    [[0, 1], [1, 1], [2, 1], [2, 0], [2, 2]]
  ];
  var DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  var WORDS = ['사과', '바나나', '포도', '수박', '딸기', '참외', '우유', '고등어', '연필', '의자', '구름', '바다'];
  var OP_SIGNS = ['+', '-'];

  function hashSeed(str) {
    var h = 0x811c9dc5;
    var s = String(str);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  function createRng(seed) {
    var a = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rint(rng, lo, hi) {
    return lo + Math.floor(rng() * (hi - lo + 1));
  }

  function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }

  function shuffle(rng, arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function transformShape(points, rot, flip) {
    var pts = points.map(function (p) { return flip ? [-p[0], p[1]] : [p[0], p[1]]; });
    for (var i = 0; i < rot; i++) {
      pts = pts.map(function (p) { return [-p[1], p[0]]; });
    }
    var minX = Math.min.apply(null, pts.map(function (p) { return p[0]; }));
    var minY = Math.min.apply(null, pts.map(function (p) { return p[1]; }));
    return pts.map(function (p) { return [p[0] - minX, p[1] - minY]; });
  }

  // 시행 수 기본값 (응용 모드는 1.5배)
  var BASE_TRIALS = { digitrev: 8, sternberg: 12, delayed: 12, recency: 12, opspan: 6, nback: 20 };
  var ADVANCED_MULTIPLIER = 1.5;

  function trialCountFor(game, mode) {
    var base = BASE_TRIALS[game];
    return mode === 'advanced' ? Math.round(base * ADVANCED_MULTIPLIER) : base;
  }

  // 자극 제시 시간 (ms). 응용 모드는 더 짧게 보여 줍니다.
  var TIMING = {
    normal:   { show: 1000, gap: 400, delay: 2000, limit: 5000, digitShow: 1200, digitGap: 450 },
    advanced: { show: 600,  gap: 250, delay: 1200, limit: 3500, digitShow: 700, digitGap: 250 }
  };

  // N-back 제시 시간: 일반 모드보다 길게 두어 1단계부터 여유 있게 봅니다
  var NBACK_SHOW_MS = 2000;
  var NBACK_GAP_MS = 600;
  // 최근성 과제 제시 시간: 1단계가 쉽도록 단어를 조금 더 길게 보여 줍니다
  var RECENCY_SHOW_MS = 1500;
  var RECENCY_GAP_MS = 400;

  function timingFor(mode) {
    return TIMING[mode === 'advanced' ? 'advanced' : 'normal'];
  }

  // 도형 잔상 과제는 처음 도형을 더 오래 유지해야 하므로 지연 시간을 따로 둡니다.
  var DELAYED_HOLD_MS = 2000;

  // 도형 정규화: 회전·뒤집기 8가지 중 사전순 가장 작은 표현. 같은 도형이면 같은 값입니다.
  function canonShape(points) {
    var best = null;
    for (var flip = 0; flip < 2; flip++) {
      for (var rot = 0; rot < 4; rot++) {
        var pts = transformShape(points, rot, flip === 1);
        var key = pts.map(function (p) { return p[0] + ',' + p[1]; }).sort().join(';');
        if (best === null || key < best) best = key;
      }
    }
    return best;
  }

  var builders = {};

  // 1. 거꾸로 숫자 기억: 길이 level+2 (레벨 1 = 3자리)의 숫자를 보여 준 뒤 역순으로 입력
  builders.digitrev = function (rng, level, count) {
    var len = clamp((level || 1) + 2, 3, 9);
    var trials = [];
    for (var t = 0; t < count; t++) {
      var digits = [];
      for (var d = 0; d < len; d++) digits.push(pick(rng, DIGITS));
      trials.push({ digits: digits, scored: true, expected: digits.slice().reverse().join('') });
    }
    return trials;
  };

  // 2. 기억 목록 확인: 기억 세트(2~5개) 제시 -> 탐침 1개가 세트에 있는지 F/J로 판단
  builders.sternberg = function (rng, level, count) {
    var setSize = clamp((level || 1) + 1, 2, 5);
    var trials = [];
    for (var t = 0; t < count; t++) {
      var pool = shuffle(rng, WORDS);
      var set = pool.slice(0, setSize);
      var inSet = rng() < 0.5;
      var probe = inSet ? pick(rng, set) : pool[setSize];
      trials.push({ set: set, probe: probe, scored: true, match: inSet });
    }
    return trials;
  };

  // 3. 도형 잔상 비교: 도형 제시 -> 유지 구간 -> 비교 도형이 같은지 F/J로 판단
  builders.delayed = function (rng, level, count) {
    var trials = [];
    for (var t = 0; t < count; t++) {
      var a = rint(rng, 0, SHAPE_POOL.length - 1);
      var same = rng() < 0.5;
      var b = a;
      if (!same) {
        // 회전(뒤집기 포함)으로 같아지는 도형은 "다름" 후보에서 제외
        var candidates = SHAPE_POOL.map(function (_, k) { return k; }).filter(function (k) {
          return canonShape(SHAPE_POOL[k]) !== canonShape(SHAPE_POOL[a]);
        });
        b = pick(rng, candidates);
      }
      // 같음 판정은 회전만으로 만든 경우에만 성립하므로 뒤집기는 쓰지 않습니다.
      var rot = rint(rng, 0, 3);
      // 지연 구간에 풀 간단한 계산 (두 자리 이하 덧셈/뺄셈)
      var ca = rint(rng, 2, 19), cb = rint(rng, 2, 9);
      var cop = pick(rng, ['+', '-']);
      var cans = cop === '+' ? ca + cb : ca - cb;
      trials.push({
        first: SHAPE_POOL[a],
        second: transformShape(SHAPE_POOL[b], rot, false),
        calc: ca + ' ' + cop + ' ' + cb,
        calcAnswer: cans,
        scored: true,
        match: same
      });
    }
    return trials;
  };

  // 4. 순서 기억 판단: 순차 제시된 6개 중 두 항목을 보여 주고 더 늦게 나온 쪽 선택 (F=왼쪽, J=오른쪽)
  builders.recency = function (rng, level, count) {
    var size = clamp((level || 1) + 3, 4, 9);
    var trials = [];
    for (var t = 0; t < count; t++) {
      var seq = shuffle(rng, WORDS).slice(0, size);
      var i = rint(rng, 0, size - 2);
      var j = rint(rng, i + 1, size - 1);
      var swap = rng() < 0.5;
      var left = swap ? seq[j] : seq[i];
      var right = swap ? seq[i] : seq[j];
      trials.push({
        seq: seq,
        left: left,
        right: right,
        scored: true,
        // 더 늦게 나온 항목(index가 큰 쪽)을 골라야 함
        expected: swap ? 'left' : 'right'
      });
    }
    return trials;
  };

  // 5. 계산하며 답 기억하기: 연산 진위 판단 F/J 후, 각 식의 '참 결과 값'을 같은 순서로 기억해 회상
  builders.opspan = function (rng, level, count) {
    var setSize = clamp((level || 1) + 1, 2, 4);
    var trials = [];
    for (var t = 0; t < count; t++) {
      var items = [];
      var answers = [];
      for (var k = 0; k < setSize; k++) {
        var a = rint(rng, 1, 9), b = rint(rng, 1, 9);
        var sign = pick(rng, OP_SIGNS);
        var result = sign === '+' ? a + b : a - b;
        var truth = rng() < 0.5;
        var shownResult = result;
        if (!truth) shownResult = result + (rng() < 0.5 ? 1 : -1);
        items.push({ expr: a + ' ' + sign + ' ' + b, shown: shownResult, truth: truth });
        answers.push(result);
      }
      trials.push({ items: items, answers: answers, scored: true, expected: answers.slice() });
    }
    return trials;
  };

  // 6. N단계 전 기억 찾기 (N-back): 현재 자극이 N단계 전과 같은지 F/J
  builders.nback = function (rng, level, count) {
    // 레벨 1 = 2-back (시작 단계). 레벨이 오르면 N이 커집니다.
    var n = clamp((level || 1) + 1, 2, 5);
    var seq = [];
    var trials = [];
    for (var i = 0; i < count; i++) {
      if (i >= n && rng() < 0.35) seq.push(seq[i - n]);
      else seq.push(rint(rng, 0, SHAPE_POOL.length - 1));
    }
    for (var k = 0; k < count; k++) {
      trials.push({
        shape: SHAPE_POOL[seq[k]],
        n: n,
        scored: k >= n,
        match: k >= n ? seq[k] === seq[k - n] : null
      });
    }
    return trials;
  };

  function buildPlan(game, seed, level, mode) {
    if (GAME_IDS.indexOf(game) < 0) throw new Error('unknown game: ' + game);
    var rng = createRng(seed);
    var m = mode === 'advanced' ? 'advanced' : 'normal';
    var count = trialCountFor(game, m);
    return {
      game: game,
      level: level || 1,
      mode: m,
      timing: game === 'delayed'
        ? Object.assign({}, timingFor(m), { delay: DELAYED_HOLD_MS })
        : game === 'recency'
          ? Object.assign({}, timingFor(m), { digitShow: RECENCY_SHOW_MS, digitGap: RECENCY_GAP_MS })
        : game === 'nback'
          ? Object.assign({}, timingFor(m), { show: NBACK_SHOW_MS, gap: NBACK_GAP_MS })
          : timingFor(m),
      trials: builders[game](rng, level, count)
    };
  }

  function gradeTrial(game, trial, answer) {
    if (game === 'digitrev') return answer === trial.expected;
    if (game === 'sternberg') return answer === trial.match;
    if (game === 'delayed') return answer === trial.match;
    if (game === 'recency') return answer === trial.expected;
    if (game === 'nback') return answer === trial.match;
    if (game === 'opspan') {
      // 응답 형식: { truths: [true|false, ...], recalled: ['단어', ...] }
      if (!answer || !Array.isArray(answer.truths) || !Array.isArray(answer.recalled)) return false;
      var truthsOk = trial.items.every(function (it, idx) { return answer.truths[idx] === it.truth; });
      var recallOk = trial.answers.every(function (v, idx) { return Number(answer.recalled[idx]) === v; });
      return truthsOk && recallOk;
    }
    return false;
  }

  function scoredIndexes(plan) {
    var out = [];
    plan.trials.forEach(function (t, i) { if (t.scored) out.push(i); });
    return out;
  }

  function checkPlausibility(plan, responses, elapsedMs) {
    var reasons = [];
    if (!Array.isArray(responses) || responses.length !== plan.trials.length) {
      reasons.push('response_count_mismatch');
      return { valid: false, reasons: reasons };
    }
    var rts = responses.map(function (r) { return Number(r.rtMs); });
    var bad = rts.filter(function (v) { return !isFinite(v) || v < 0 || v > MAX_RT_MS; });
    if (bad.length) reasons.push('rt_out_of_range');
    var fast = rts.filter(function (v) { return v < MIN_RT_MS; }).length;
    if (rts.length && fast / rts.length > TOO_FAST_RATIO_LIMIT) reasons.push('too_fast');
    if (!isFinite(elapsedMs) || elapsedMs < 0) reasons.push('bad_elapsed');
    return { valid: reasons.length === 0, reasons: reasons };
  }

  function grade(plan, responses) {
    var plaus = checkPlausibility(plan, responses, 0);
    var idxs = scoredIndexes(plan);
    if (plaus.reasons.indexOf('response_count_mismatch') >= 0) {
      return { ok: false, error: 'response_count_mismatch' };
    }
    var correct = 0;
    var rtSum = 0;
    var rtCount = 0;
    idxs.forEach(function (i) {
      var r = responses[i] || {};
      if (gradeTrial(plan.game, plan.trials[i], r.answer)) correct++;
      var rt = Number(r.rtMs);
      if (isFinite(rt) && rt >= 0) { rtSum += rt; rtCount++; }
    });
    var total = idxs.length;
    var accuracy = total ? correct / total : 0;
    return {
      ok: true,
      total: total,
      correct: correct,
      accuracy: Math.round(accuracy * 1000) / 1000,
      avgRtMs: rtCount ? Math.round(rtSum / rtCount) : null,
      perfect: total > 0 && correct === total
    };
  }

  return {
    GAME_IDS: GAME_IDS,
    hashSeed: hashSeed,
    createRng: createRng,
    buildPlan: buildPlan,
    gradeTrial: gradeTrial,
    scoredIndexes: scoredIndexes,
    checkPlausibility: checkPlausibility,
    grade: grade,
    transformShape: transformShape,
    canonShape: canonShape
  };
});
