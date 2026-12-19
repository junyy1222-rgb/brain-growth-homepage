'use strict';
// 서버 측 훈련 세션: 발급(start), 채점 및 제출(finish), 백분위 계산.
// 채점은 클라이언트 값을 믿지 않고 seed로 계획을 다시 만들어 수행합니다.
const crypto = require('crypto');
const { db } = require('./db');
const Engine = require('../public/js/games/engine-core.js');

const FINISH_GRACE_MS = 60 * 1000;      // 예상 시간 외 허용 여유
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2시간 안에 제출되지 않으면 만료

// 과제별 예상 소요 시간(ms). 제출 시간 검사에 사용합니다.
// 실제 진행 시간(준비, 기억 노출, 응답 대기 포함)을 넉넉히 잡습니다.
const PLANNED_MS = {
  digitrev: 8 * 6000,
  sternberg: 12 * 9000,
  delayed: 12 * 6000,
  recency: 12 * 7000,
  opspan: 6 * 15000,
  nback: 20 * 3000,
};


// 식물 단계 임계값 (누적 물방울 기준). 단계 0 = 씨앗.
const PLANT_STAGES = [
  { stage: 0, name: '씨앗', min: 0 },
  { stage: 1, name: '새싹', min: 200 },
  { stage: 2, name: '잎사귀', min: 600 },
  { stage: 3, name: '꽃봉오리', min: 1500 },
  { stage: 4, name: '황금 열매 나무', min: 3000 },
];

function plantStageOf(total) {
  let cur = PLANT_STAGES[0];
  for (const s of PLANT_STAGES) if (total >= s.min) cur = s;
  const next = PLANT_STAGES.find((s) => s.min > total) || null;
  return { ...cur, next: next ? { name: next.name, remaining: next.min - total } : null };
}

const stmt = {
  insertSession: db.prepare(`INSERT INTO training_sessions
    (id, client_id, game, level, seed, status, started_at, mode) VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`),
  getSession: db.prepare('SELECT * FROM training_sessions WHERE id = ?'),
  closeSession: db.prepare(`UPDATE training_sessions SET status = 'finished', finished_at = ?,
    trial_count = ?, correct = ?, accuracy = ?, avg_rt_ms = ?, score = ?, perfect = ?, droplets = ?, responses_json = ?
    WHERE id = ? AND status = 'open'`),
  expireSession: db.prepare(`UPDATE training_sessions SET status = 'expired', finished_at = ?
    WHERE id = ? AND status = 'open'`),
  addDroplets: db.prepare(`INSERT INTO plant_state (client_id, total_droplets, updated_at)
    VALUES (?, ?, ?) ON CONFLICT(client_id) DO UPDATE SET
    total_droplets = total_droplets + excluded.total_droplets, updated_at = excluded.updated_at`),
  getPlant: db.prepare('SELECT total_droplets, updated_at FROM plant_state WHERE client_id = ?'),
  insertTrophy: db.prepare(`INSERT OR IGNORE INTO trophies (client_id, session_id, game, earned_at)
    VALUES (?, ?, ?, ?)`),
  listTrophies: db.prepare(`SELECT id, game, session_id, earned_at FROM trophies
    WHERE client_id = ? ORDER BY earned_at DESC`),
  insertResult: db.prepare(`INSERT INTO training_results
    (client_id, game, level, correct, total, score, duration_ms) VALUES (?, ?, ?, ?, ?, ?, ?)`),
  // 규준 분포는 모드별로 분리합니다 (응용 모드는 제시 시간이 달라 일반 모드와 섞지 않음)
  expireOld: db.prepare(`UPDATE training_sessions SET status = 'expired'
    WHERE status = 'open' AND started_at < ?`),
};

// 점수 정의: 정답률(0~1) * 100. 퍼펙트 여부와 무관하게 동일 기준을 씁니다.
function scoreOf(grade) {
  return Math.round(grade.accuracy * 10000) / 100;
}

// 표준정규 누적분포 (Abramowitz-Stegun 근사)

// 응용 모드 규칙 (제안안): 같은 과제라도 시행 수를 늘리고, 기준 난이도를 한 단계 올립니다.
// 응용 모드는 해금된 과제에서만 시작할 수 있고, 완주 횟수 집계는 일반 모드와 분리합니다.
const ADVANCED_LEVEL_BONUS = 1;
const ADVANCED_TRIAL_MULTIPLIER = 1.5;
const MODES = ['normal', 'advanced'];

function startSession({ clientId, game, level, mode }) {
  const m = mode || 'normal';
  if (!clientId || !Engine.GAME_IDS.includes(game) || !MODES.includes(m)) {
    const e = new Error('잘못된 요청입니다.');
    e.status = 400;
    throw e;
  }
  // 응용 모드는 제거되었습니다. 일반 모드만 시작할 수 있습니다.
  if (m !== 'normal') {
    const e = new Error('응용 모드는 지원하지 않습니다.');
    e.status = 400;
    throw e;
  }
  // 1 -> 2 -> 3단계 순서 통과 후에만 다음 단계가 열리고, 3단계 통과 후에는 자유 선택입니다.
  const requested = Math.max(1, Math.min(9, Math.floor(Number(level)) || 1));
  const maxAllowed = getUnlocks(clientId).games[game].maxAllowed;
  const base = Math.min(requested, maxAllowed);
  const lv = m === 'advanced' ? Math.min(9, base + ADVANCED_LEVEL_BONUS) : base;
  const id = crypto.randomUUID();
  const seed = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  stmt.expireOld.run(now - SESSION_TTL_MS);
  stmt.insertSession.run(id, clientId, game, lv, seed, now, m);
  const trialCount = advancedTrialCount(game, seed, lv, m);
  return { sessionId: id, seed, level: lv, game, mode: m, trialCount };
}

// 응용 모드는 시행 수를 늘립니다. 계획 생성 시 같은 규칙을 써서 서버가 재현할 수 있게 합니다.
function advancedTrialCount(game, seed, level, mode) {
  const plan = Engine.buildPlan(game, seed, level, mode);
  return plan.trials.length;
}

function finishSession(sessionId, clientId, responses, activeMs) {
  const row = stmt.getSession.get(sessionId);
  if (!row || row.client_id !== clientId) {
    const e = new Error('세션을 찾을 수 없습니다.');
    e.status = 404;
    throw e;
  }
  if (row.status !== 'open') {
    const e = new Error('이미 제출된 세션입니다.');
    e.status = 409;
    throw e;
  }
  const now = Date.now();
  const elapsed = now - row.started_at;
  const limit = (PLANNED_MS[row.game] || 60000) + FINISH_GRACE_MS;
  if (elapsed > limit) {
    // 시간 초과 세션은 분포에서 제외되도록 expired로 표시합니다.
    stmt.expireSession.run(now, row.id);
    const e = new Error('제한 시간이 지나 제출이 거부되었습니다.');
    e.status = 410;
    throw e;
  }

  const plan = Engine.buildPlan(row.game, row.seed, row.level, row.mode);
  // 소요 시간: 클라이언트가 보낸 실제 훈련 시간(준비 화면 대기 제외)을 우선 사용합니다.
  const durMs = Number.isFinite(Number(activeMs)) && Number(activeMs) > 0 && Number(activeMs) <= elapsed ? Math.round(Number(activeMs)) : elapsed;
  const plaus = Engine.checkPlausibility(plan, responses, elapsed);
  if (!plaus.valid) {
    const e = new Error('유효하지 않은 응답입니다: ' + plaus.reasons.join(', '));
    e.status = 422;
    throw e;
  }

  const grade = Engine.grade(plan, responses);
  if (!grade.ok) {
    const e = new Error('응답 형식이 올바르지 않습니다.');
    e.status = 422;
    throw e;
  }

  const score = scoreOf(grade);
  const perfect = grade.perfect ? 1 : 0;
  const droplets = score; // 물방울 = 누적 경험치, 점수와 동일한 값을 지급

  // 세션 닫기, 물방울 적립, 트로피 기록을 한 트랜잭션으로 묶습니다.
  db.exec('BEGIN');
  try {
    const update = stmt.closeSession.run(
      now, grade.total, grade.correct, grade.accuracy, grade.avgRtMs, score, perfect, droplets, JSON.stringify(responses), row.id
    );
    if (update.changes === 0) {
      db.exec('ROLLBACK');
      const e = new Error('이미 제출된 세션입니다.');
      e.status = 409;
      throw e;
    }
    stmt.insertResult.run(row.client_id, row.game, row.level, grade.correct, grade.total, score, durMs);
    stmt.addDroplets.run(row.client_id, droplets, now);
    if (perfect) stmt.insertTrophy.run(row.client_id, row.id, row.game, now);
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (_) { /* 이미 롤백됨 */ }
    throw e;
  }

  const plant = getPlant(row.client_id);
  return {
    sessionId: row.id,
    game: row.game,
    level: row.level,
    total: grade.total,
    correct: grade.correct,
    accuracy: grade.accuracy,
    avgRtMs: grade.avgRtMs,
    score,
    perfect: grade.perfect,
    droplets,
    durationMs: durMs,
    plant,
    newTrophy: !!perfect,
  };
}

// 식물 상태 조회: 누적 물방울, 단계
// 규칙 기반 코치 피드백: 정답률, 빠른 응답 비율, 퍼펙트 여부로 문구를 고릅니다.
function coachMessage() {
  return [];
}

function getPlant(clientId) {
  const row = stmt.getPlant.get(clientId);
  const total = row ? row.total_droplets : 0;
  return { totalDroplets: total, ...plantStageOf(total) };
}

// 자유 난이도 해금: 과제마다 1단계부터 차례로 정답률 80% 이상을 기록해야 합니다.
// 1, 2, 3단계를 모두 통과하면 난이도를 자유롭게 고를 수 있습니다.
const UNLOCK_LEVELS = [1, 2, 3];
const UNLOCK_ACCURACY = 0.8;
// 일반 모드 완료 세션(과제, 단계, 정답률)만 봅니다.
const stmtPassRows = db.prepare(`SELECT game, level, accuracy FROM training_sessions
  WHERE client_id = ? AND status = 'finished' AND mode = 'normal' AND accuracy >= ?`);

// 1단계 -> 2단계 -> 3단계를 순서대로 통과해야 하며, 통과 후에는 1~9단계를 자유롭게 고릅니다.
function getUnlocks(clientId) {
  const games = {};
  Engine.GAME_IDS.forEach((g) => { games[g] = { passedLevels: [], progress: 0, unlocked: false, maxAllowed: 1 }; });
  stmtPassRows.all(clientId, UNLOCK_ACCURACY).forEach((r) => {
    if (games[r.game] && !games[r.game].passedLevels.includes(r.level)) games[r.game].passedLevels.push(r.level);
  });
  Engine.GAME_IDS.forEach((g) => {
    // 통과에 필요한 정답 수(정답률 80% 이상, 문항 수 기준). 준비 화면 안내에 씁니다.
    const scored = Engine.buildPlan(g, 'unlock-info', 1).trials.filter((t) => t.scored).length;
    games[g].scoredCount = scored;
    games[g].requiredCorrect = Math.ceil(scored * UNLOCK_ACCURACY);
    const passed = games[g].passedLevels;
    // 연속 통과 개수: 1단계부터 끊기지 않고 통과한 단계 수
    let progress = 0;
    while (progress < UNLOCK_LEVELS.length && passed.includes(UNLOCK_LEVELS[progress])) progress++;
    games[g].progress = progress;
    games[g].unlocked = progress >= UNLOCK_LEVELS.length;
    // 해금 전에는 다음 단계 하나만 허용, 해금 후에는 전 단계 허용
    games[g].maxAllowed = games[g].unlocked ? 9 : Math.min(UNLOCK_LEVELS.length, progress + 1);
    games[g].passedLevels.sort((x, y) => x - y);
  });
  return { requiredLevels: UNLOCK_LEVELS, accuracy: UNLOCK_ACCURACY, games };
}

function listTrophies(clientId) {
  return stmt.listTrophies.all(clientId).map((t) => ({
    id: t.id, game: t.game, sessionId: t.session_id, earnedAt: new Date(t.earned_at).toISOString(),
  }));
}


module.exports = {
  startSession, finishSession, getPlant, listTrophies, plantStageOf, PLANT_STAGES, getUnlocks,
};
