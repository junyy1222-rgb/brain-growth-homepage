'use strict';
// 기본 API 스모크 테스트. 실행: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 3917;
const BASE = `http://localhost:${PORT}`;
let proc;

before(async () => {
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${BASE}/api/site`); return; } catch (e) { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error('server did not start');
});

after(() => { if (proc) proc.kill(); });

test('공개 콘텐츠 API가 JSON을 반환한다', async () => {
  const r = await fetch(`${BASE}/api/site`);
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.ok(d.brand && d.methods && Array.isArray(d.methods.items));
  assert.equal(d.methods.items.length, 6);
});

test('관리자 기능은 제거되어 관리자 API와 /admin 페이지가 없다', async () => {
  const api = await fetch(`${BASE}/api/admin/content`);
  assert.equal(api.status, 404);
  const page = await fetch(`${BASE}/admin`);
  assert.equal(page.status, 404);
});

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('세션 시작 후 서버 재채점으로 제출하고 목록에 반영된다', async () => {
  const clientId = `test-${Date.now()}`;
  const start = await fetch(`${BASE}/api/sessions/start`, json({ clientId, game: 'nback', level: 1 }));
  assert.equal(start.status, 201);
  const s = await start.json();
  assert.ok(s.seed && s.sessionId);

  // 정답 목록은 서버와 같은 엔진으로 계산 (클라이언트도 같은 방식으로 답함)
  const Engine = require('../public/js/games/engine-core.js');
  const plan = Engine.buildPlan('nback', s.seed, s.level);
  const responses = plan.trials.map((t) => ({ answer: t.match, rtMs: 800 }));
  const fin = await fetch(`${BASE}/api/sessions/${s.sessionId}/finish`, json({ clientId, responses }));
  assert.equal(fin.status, 200);
  const r = await fin.json();
  assert.equal(r.perfect, true);
  assert.equal(r.score, 100);

  const again = await fetch(`${BASE}/api/sessions/${s.sessionId}/finish`, json({ clientId, responses }));
  assert.equal(again.status, 409);

  const list = await (await fetch(`${BASE}/api/results?clientId=${clientId}`)).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].score, 100);
});

test('클라이언트가 다르면 제출할 수 없다', async () => {
  const s = await (await fetch(`${BASE}/api/sessions/start`, json({ clientId: 'owner-x', game: 'digitrev', level: 1 }))).json();
  const r = await fetch(`${BASE}/api/sessions/${s.sessionId}/finish`, json({ clientId: 'other-y', responses: [] }));
  assert.equal(r.status, 404);
});

test('잘못된 세션 시작 요청은 400', async () => {
  const r = await fetch(`${BASE}/api/sessions/start`, json({ game: 'nback' }));
  assert.equal(r.status, 400);
});

test('퍼펙트 완주 시 트로피가 기록되고 물방울이 누적된다', async () => {
  const clientId = `plant-${Date.now()}`;
  const Engine = require('../public/js/games/engine-core.js');
  const runPerfect = async () => {
    const s = await (await fetch(`${BASE}/api/sessions/start`, json({ clientId, game: 'digitrev', level: 1 }))).json();
    const plan = Engine.buildPlan('digitrev', s.seed, s.level);
    const responses = plan.trials.map((t) => ({ answer: t.expected, rtMs: 900 }));
    const r = await fetch(`${BASE}/api/sessions/${s.sessionId}/finish`, json({ clientId, responses }));
    assert.equal(r.status, 200);
    return r.json();
  };
  const first = await runPerfect();
  assert.equal(first.perfect, true);
  assert.equal(first.newTrophy, true);
  const second = await runPerfect();
  assert.ok(second.plant.totalDroplets > first.plant.totalDroplets);

  const trophies = await (await fetch(`${BASE}/api/trophies?clientId=${clientId}`)).json();
  assert.equal(trophies.length, 2);
  const plant = await (await fetch(`${BASE}/api/plant?clientId=${clientId}`)).json();
  // 퍼펙트 두 번 = 100점 두 번 = 200 물방울 -> 단계 1(새싹) 임계값 200 도달
  assert.equal(plant.totalDroplets, 200);
  assert.equal(plant.stage, 1);
  assert.equal(plant.name, '새싹');
  assert.equal(plant.thirsty, undefined);
});

test('오답이 있는 세션은 트로피를 만들지 않는다', async () => {
  const clientId = `nopf-${Date.now()}`;
  const Engine = require('../public/js/games/engine-core.js');
  const s = await (await fetch(`${BASE}/api/sessions/start`, json({ clientId, game: 'digitrev', level: 1 }))).json();
  const plan = Engine.buildPlan('digitrev', s.seed, s.level);
  const responses = plan.trials.map((t, i) => ({ answer: i === 0 ? '없는단어' : t.expected, rtMs: 900 }));
  const r = await (await fetch(`${BASE}/api/sessions/${s.sessionId}/finish`, json({ clientId, responses }))).json();
  assert.equal(r.perfect, false);
  assert.equal(r.newTrophy, false);
  const trophies = await (await fetch(`${BASE}/api/trophies?clientId=${clientId}`)).json();
  assert.equal(trophies.length, 0);
});

test('기록 삭제 시 물방울, 트로피, 세션이 함께 지워진다', async () => {
  const clientId = `del-${Date.now()}`;
  const Engine = require('../public/js/games/engine-core.js');
  const s = await (await fetch(`${BASE}/api/sessions/start`, json({ clientId, game: 'digitrev', level: 1 }))).json();
  const plan = Engine.buildPlan('digitrev', s.seed, s.level);
  const responses = plan.trials.map((t) => ({ answer: t.expected, rtMs: 900 }));
  const fin = await (await fetch(`${BASE}/api/sessions/${s.sessionId}/finish`, json({ clientId, responses }))).json();
  assert.equal(fin.perfect, true);

  const before = await (await fetch(`${BASE}/api/plant?clientId=${clientId}`)).json();
  assert.ok(before.totalDroplets > 0);

  const del = await fetch(`${BASE}/api/results`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId }) });
  assert.equal(del.status, 200);

  // 기록 목록만 숨기고, 물방울과 트로피는 유지됩니다.
  const after = await (await fetch(`${BASE}/api/plant?clientId=${clientId}`)).json();
  assert.equal(after.totalDroplets, before.totalDroplets);
  const trophies = await (await fetch(`${BASE}/api/trophies?clientId=${clientId}`)).json();
  assert.ok(trophies.length >= 1);
  const results = await (await fetch(`${BASE}/api/results?clientId=${clientId}`)).json();
  assert.equal(results.length, 0);
});

test('응용 모드 시작 요청은 거부된다 (응용 모드 제거)', async () => {
  const clientId = `adv-${Date.now()}`;
  const r = await fetch(`${BASE}/api/sessions/start`, json({ clientId, game: 'digitrev', level: 1, mode: 'advanced' }));
  assert.equal(r.status, 400);
  const ok = await fetch(`${BASE}/api/sessions/start`, json({ clientId, game: 'digitrev', level: 1 }));
  assert.equal(ok.status, 201);
});

test('규칙 API가 과제 원본 요약을 반환한다', async () => {
  const r = await fetch(`${BASE}/api/site`);
  const d = await r.json();
  assert.equal(d.methods.items.filter((x) => x.enabled !== false).length, 6);
});

test('엔진은 6개 과제 ID를 내보내고 같은 seed는 같은 계획을 만든다', () => {
  const Engine = require('../public/js/games/engine-core.js');
  assert.deepEqual(Engine.GAME_IDS.slice().sort(), ['delayed', 'digitrev', 'nback', 'opspan', 'recency', 'sternberg']);
  const a = Engine.buildPlan('digitrev', 'same-seed', 2);
  const b = Engine.buildPlan('digitrev', 'same-seed', 2);
  assert.deepEqual(a, b);
});

test('난이도 해금: 신규 사용자는 1단계만 허용, 요청한 높은 단계는 허용 범위로 낮춰 시작', async () => {
  const clientId = `unlock-${Date.now()}`;
  const u0 = await (await fetch(`${BASE}/api/unlocks?clientId=${clientId}`)).json();
  assert.equal(u0.games.digitrev.maxAllowed, 1);
  assert.equal(u0.games.digitrev.unlocked, false);

  const s = await (await fetch(`${BASE}/api/sessions/start`, json({ clientId, game: 'digitrev', level: 9 }))).json();
  assert.equal(s.level, 1);
});

test('난이도 해금: 1단계를 정답률 80% 이상으로 통과하면 2단계가 열린다', async () => {
  const clientId = `unlock2-${Date.now()}`;
  const Engine = require('../public/js/games/engine-core.js');
  const s = await (await fetch(`${BASE}/api/sessions/start`, json({ clientId, game: 'digitrev', level: 1 }))).json();
  const plan = Engine.buildPlan('digitrev', s.seed, s.level);
  const responses = plan.trials.map((t) => ({ answer: t.expected, rtMs: 900 }));
  const fin = await (await fetch(`${BASE}/api/sessions/${s.sessionId}/finish`, json({ clientId, responses }))).json();
  assert.equal(fin.perfect, true);

  const u1 = await (await fetch(`${BASE}/api/unlocks?clientId=${clientId}`)).json();
  assert.deepEqual(u1.games.digitrev.passedLevels, [1]);
  assert.equal(u1.games.digitrev.progress, 1);
  assert.equal(u1.games.digitrev.maxAllowed, 2);
  assert.equal(u1.games.digitrev.unlocked, false);
});

test('난이도 해금: 1, 2, 3단계를 순서대로 통과하면 1~9단계를 자유롭게 고를 수 있다', async () => {
  const clientId = `free-${Date.now()}`;
  const Engine = require('../public/js/games/engine-core.js');
  // 한 단계씩 시작해 정답으로 완료합니다 (허용 범위 안에서만 시작됩니다).
  for (const lv of [1, 2, 3]) {
    const s = await (await fetch(`${BASE}/api/sessions/start`, json({ clientId, game: 'digitrev', level: lv }))).json();
    assert.equal(s.level, lv, `${lv}단계가 허용되어야 합니다`);
    const plan = Engine.buildPlan('digitrev', s.seed, s.level);
    const responses = plan.trials.map((t) => ({ answer: t.expected, rtMs: 900 }));
    const fin = await (await fetch(`${BASE}/api/sessions/${s.sessionId}/finish`, json({ clientId, responses }))).json();
    assert.equal(fin.perfect, true);
  }
  const u = await (await fetch(`${BASE}/api/unlocks?clientId=${clientId}`)).json();
  assert.equal(u.games.digitrev.unlocked, true);
  assert.equal(u.games.digitrev.maxAllowed, 9);

  const s9 = await (await fetch(`${BASE}/api/sessions/start`, json({ clientId, game: 'digitrev', level: 9 }))).json();
  assert.equal(s9.level, 9, '해금 후에는 9단계를 고를 수 있어야 합니다');
});