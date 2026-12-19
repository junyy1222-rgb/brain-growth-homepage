'use strict';
const path = require('path');
const express = require('express');

const { db, DATA_DIR } = require('./src/db');
const content = require('./src/contentService');
const sessions = require('./src/sessionService');

const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// ---------- 정적 파일 ----------
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

// ---------- 공개 API ----------
app.get('/api/site', (req, res) => {
  res.json(content.getLive());
});

// 훈련 세션: 서버가 seed를 발급하고, 제출된 응답을 서버에서 재채점합니다.
// 클라이언트가 보낸 정답/점수는 사용하지 않습니다.
const rateBucket = new Map();
function rateLimit(req, res, next) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const hit = rateBucket.get(key) || { count: 0, reset: now + 60000 };
  if (now > hit.reset) { hit.count = 0; hit.reset = now + 60000; }
  hit.count++;
  rateBucket.set(key, hit);
  if (rateBucket.size > 10000) rateBucket.clear();
  if (hit.count > 30) return res.status(429).json({ error: '요청이 너무 많습니다. 잠시 후 다시 시도하세요.' });
  next();
}

function sendError(res, e) {
  if (e.status) return res.status(e.status).json({ error: e.message });
  console.error(e);
  return res.status(500).json({ error: '서버 오류가 발생했습니다.' });
}

app.post('/api/sessions/start', rateLimit, (req, res) => {
  try {
    const b = req.body || {};
    res.status(201).json(sessions.startSession({
      clientId: String(b.clientId || '').slice(0, 64),
      game: String(b.game || ''),
      level: b.level,
      mode: String(b.mode || 'normal'),
    }));
  } catch (e) { sendError(res, e); }
});

app.post('/api/sessions/:id/finish', rateLimit, (req, res) => {
  try {
    const b = req.body || {};
    res.json(sessions.finishSession(
      String(req.params.id || '').slice(0, 64),
      String(b.clientId || '').slice(0, 64),
      Array.isArray(b.responses) ? b.responses : [],
      b.activeMs
    ));
  } catch (e) { sendError(res, e); }
});

// 식물 상태와 트로피 목록 (익명 clientId 기준)
app.get('/api/plant', (req, res) => {
  try {
    const clientId = String(req.query.clientId || '').slice(0, 64);
    if (!clientId) return res.status(400).json({ error: '잘못된 요청입니다.' });
    res.json(sessions.getPlant(clientId));
  } catch (e) { sendError(res, e); }
});

// 과제별 완주 횟수와 단계 해금 여부
app.get('/api/unlocks', (req, res) => {
  try {
    const clientId = String(req.query.clientId || '').slice(0, 64);
    if (!clientId) return res.json(sessions.getUnlocks(''));
    res.json(sessions.getUnlocks(clientId));
  } catch (e) { sendError(res, e); }
});

app.get('/api/trophies', (req, res) => {
  try {
    const clientId = String(req.query.clientId || '').slice(0, 64);
    if (!clientId) return res.json([]);
    res.json(sessions.listTrophies(clientId));
  } catch (e) { sendError(res, e); }
});

app.get('/api/results', (req, res) => {
  const clientId = String(req.query.clientId || '').slice(0, 64);
  if (!clientId) return res.json([]);
  const cl = db.prepare('SELECT cleared_at FROM record_clears WHERE client_id = ?').get(clientId);
  const since = cl ? cl.cleared_at : 0;
  const rows = db.prepare(`SELECT game, level, correct, trial_count AS total, score, avg_rt_ms, perfect,
                                  finished_at, (finished_at - started_at) AS duration_ms
                            FROM training_sessions WHERE client_id = ? AND status = 'finished' AND finished_at > ?
                            ORDER BY finished_at DESC LIMIT 200`).all(clientId, since);
  res.json(rows.map((r) => ({
    game: r.game, level: r.level, correct: r.correct, total: r.total, score: r.score,
    avg_rt_ms: r.avg_rt_ms, perfect: r.perfect, duration_ms: r.duration_ms,
    created_at: new Date(r.finished_at).toISOString(),
  })));
});

// 이 브라우저의 훈련 기록 목록만 숨김 (물방울, 트로피, 단계 해금 기록은 유지)
app.delete('/api/results', (req, res) => {
  const clientId = String((req.body || {}).clientId || '').slice(0, 64);
  if (!clientId) return res.status(400).json({ error: '잘못된 요청입니다.' });
  try {
    db.prepare('INSERT INTO record_clears (client_id, cleared_at) VALUES (?, ?) ON CONFLICT(client_id) DO UPDATE SET cleared_at = excluded.cleared_at').run(clientId, Date.now());
  } catch (e) {
    return sendError(res, e);
  }
  res.json({ ok: true });
});

// 알 수 없는 API
app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: '서버 오류가 발생했습니다.' });
});

// 최초 실행 준비 (콘텐츠 기본값 생성)
content.ensureState();

app.listen(PORT, () => {
  console.log(`인지훈련 서버 실행: http://localhost:${PORT}`);
  console.log(`데이터 폴더: ${DATA_DIR}`);
});

module.exports = app;
