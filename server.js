'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');

const { db, audit, DATA_DIR } = require('./src/db');
const auth = require('./src/auth');
const content = require('./src/contentService');

const app = express();
const PORT = process.env.PORT || 3000;
const UPLOAD_DIR = path.join(__dirname, 'public', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_IMAGE = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'];
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '');
      cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ALLOWED_IMAGE.includes(file.mimetype)),
});

app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(auth.loadUser);

// ---------- 정적 파일 ----------
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

// ---------- 공개 API ----------
app.get('/api/site', (req, res) => {
  res.json(content.getLive());
});

// 훈련 세션: 서버가 seed를 발급하고, 제출된 응답을 서버에서 재채점합니다.
// 클라이언트가 보낸 정답/점수는 사용하지 않습니다.
const sessions = require('./src/sessionService');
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

// 과제별 완주 횟수와 응용 모드 해금 여부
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

// 이 브라우저의 훈련 기록 목록만 숨김 (물방울, 트로피, 난이도 해금 기록은 유지)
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

// ---------- 인증 ----------
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const r = auth.login(String(username || ''), String(password || ''));
  if (!r) return res.status(401).json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' });
  auth.setSessionCookie(res, r.token, r.expires);
  res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  if (req.user) auth.logout(req.user.token);
  auth.clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' });
  res.json({ username: req.user.username, display_name: req.user.display_name, role: req.user.role });
});

app.post('/api/auth/password', auth.requireRole('editor'), (req, res) => {
  const { current, next } = req.body || {};
  if (!next || String(next).length < 8) return res.status(400).json({ error: '새 비밀번호는 8자 이상이어야 합니다.' });
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!auth.verifyPassword(String(current || ''), row.password_hash)) {
    return res.status(400).json({ error: '현재 비밀번호가 맞지 않습니다.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(auth.hashPassword(String(next)), req.user.id);
  audit(req.user.username, 'password_change', null);
  res.json({ ok: true });
});

// ---------- 관리자: 콘텐츠 ----------
app.get('/api/admin/content', auth.requireRole('editor'), (req, res) => {
  res.json({ ...content.getDraftState(), live: content.getLive() });
});

app.put('/api/admin/content', auth.requireRole('editor'), (req, res) => {
  const draft = req.body && req.body.draft;
  if (!draft || typeof draft !== 'object' || !draft.brand || !Array.isArray(draft.menu)) {
    return res.status(400).json({ error: '콘텐츠 형식이 올바르지 않습니다.' });
  }
  content.saveDraft(req.user, draft, req.body.note);
  res.json({ ok: true });
});

app.post('/api/admin/review/request', auth.requireRole('editor'), (req, res) => {
  content.requestReview(req.user);
  res.json({ ok: true });
});

// 승인/게시 및 반려는 관리자만 가능 (편집자와 권한 분리)
app.post('/api/admin/review/publish', auth.requireRole('admin'), (req, res) => {
  const st = content.getDraftState();
  if (st.status !== 'review') return res.status(400).json({ error: '검토 요청된 내용이 없습니다.' });
  content.publish(req.user, (req.body || {}).note);
  res.json({ ok: true });
});

app.post('/api/admin/review/reject', auth.requireRole('admin'), (req, res) => {
  content.reject(req.user, (req.body || {}).reason);
  res.json({ ok: true });
});

app.get('/api/admin/revisions', auth.requireRole('editor'), (req, res) => {
  res.json(content.listRevisions());
});

app.get('/api/admin/revisions/:id', auth.requireRole('editor'), (req, res) => {
  const r = content.getRevision(Number(req.params.id));
  if (!r) return res.status(404).json({ error: '이력을 찾을 수 없습니다.' });
  res.json({ ...r, json: JSON.parse(r.json) });
});

app.post('/api/admin/revisions/:id/restore', auth.requireRole('admin'), (req, res) => {
  const ok = content.restoreRevision(req.user, Number(req.params.id));
  if (!ok) return res.status(404).json({ error: '이력을 찾을 수 없습니다.' });
  res.json({ ok: true });
});

// 감사 로그 (관리자 전용)
app.get('/api/admin/audit', auth.requireRole('admin'), (req, res) => {
  res.json(db.prepare('SELECT username, action, detail, created_at FROM audit_log ORDER BY id DESC LIMIT 200').all());
});

// 훈련 통계 (관리자 전용, 익명 집계)
app.get('/api/admin/stats', auth.requireRole('admin'), (req, res) => {
  const byGame = db.prepare(`SELECT game, COUNT(*) AS sessions, ROUND(AVG(score),1) AS avgScore,
                             ROUND(AVG(CASE WHEN total > 0 THEN correct*1.0/total END)*100,1) AS accuracy
                             FROM training_results GROUP BY game`).all();
  const totals = db.prepare(`SELECT COUNT(*) AS sessions, COUNT(DISTINCT client_id) AS users FROM training_results`).get();
  res.json({ totals, byGame });
});

// ---------- 관리자: 사용자 (admin 전용) ----------
app.get('/api/admin/users', auth.requireRole('admin'), (req, res) => {
  res.json(db.prepare('SELECT id, username, display_name, role, active, created_at FROM users ORDER BY id').all());
});

app.post('/api/admin/users', auth.requireRole('admin'), (req, res) => {
  const { username, display_name, password, role } = req.body || {};
  if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(String(username || ''))) return res.status(400).json({ error: '아이디는 영문·숫자 3~30자입니다.' });
  if (!password || String(password).length < 8) return res.status(400).json({ error: '비밀번호는 8자 이상이어야 합니다.' });
  if (!['admin', 'editor'].includes(role)) return res.status(400).json({ error: '권한이 올바르지 않습니다.' });
  try {
    db.prepare('INSERT INTO users (username, display_name, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(username, String(display_name || username).slice(0, 40), auth.hashPassword(String(password)), role);
  } catch (e) {
    return res.status(409).json({ error: '이미 존재하는 아이디입니다.' });
  }
  audit(req.user.username, 'user_create', { username, role });
  res.status(201).json({ ok: true });
});

app.patch('/api/admin/users/:id', auth.requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const { role, active, password } = req.body || {};
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
  if (id === req.user.id && (active === false || (role && role !== 'admin'))) {
    return res.status(400).json({ error: '본인 계정의 권한이나 활성 상태는 바꿀 수 없습니다.' });
  }
  if (role && ['admin', 'editor'].includes(role)) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  if (typeof active === 'boolean') {
    db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, id);
    if (!active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  if (password) {
    if (String(password).length < 8) return res.status(400).json({ error: '비밀번호는 8자 이상이어야 합니다.' });
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(auth.hashPassword(String(password)), id);
  }
  audit(req.user.username, 'user_update', { id, role, active, password: !!password });
  res.json({ ok: true });
});

// ---------- 관리자: 업로드 ----------
app.post('/api/admin/upload', auth.requireRole('editor'), (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ error: '업로드 실패: ' + err.message });
    if (!req.file) return res.status(400).json({ error: '허용되지 않은 파일이거나 파일이 없습니다. (이미지, 5MB 이하)' });
    db.prepare('INSERT INTO uploads (filename, original_name, mime, size, uploaded_by) VALUES (?, ?, ?, ?, ?)')
      .run(req.file.filename, req.file.originalname, req.file.mimetype, req.file.size, req.user.username);
    audit(req.user.username, 'upload', { file: req.file.filename });
    res.status(201).json({ url: `/uploads/${req.file.filename}` });
  });
});

app.get('/api/admin/uploads', auth.requireRole('editor'), (req, res) => {
  res.json(db.prepare('SELECT filename, original_name, size, uploaded_by, created_at FROM uploads ORDER BY id DESC LIMIT 200').all());
});

// ---------- 관리자: 백업 (admin 전용) ----------
app.get('/api/admin/backups', auth.requireRole('admin'), (req, res) => {
  res.json(content.listBackups());
});

app.post('/api/admin/backups', auth.requireRole('admin'), (req, res) => {
  res.status(201).json({ name: content.createBackup(req.user) });
});

app.get('/api/admin/backups/:name/download', auth.requireRole('admin'), (req, res) => {
  const p = content.backupPath(req.params.name);
  if (!p) return res.status(404).json({ error: '백업 파일이 없습니다.' });
  res.download(p);
});

app.post('/api/admin/backups/:name/restore', auth.requireRole('admin'), (req, res) => {
  if (!content.restoreFromBackup(req.user, req.params.name)) return res.status(404).json({ error: '백업 파일이 없습니다.' });
  res.json({ ok: true });
});

app.delete('/api/admin/backups/:name', auth.requireRole('admin'), (req, res) => {
  if (!content.deleteBackup(req.user, req.params.name)) return res.status(404).json({ error: '백업 파일이 없습니다.' });
  res.json({ ok: true });
});

// ---------- 관리자 페이지 라우팅 ----------
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html'));
});

// 알 수 없는 API
app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: '서버 오류가 발생했습니다.' });
});

// 최초 실행 준비
const created = auth.ensureDefaultAdmin(); // 최초 실행 시 ADMIN_PASSWORD가 없으면 여기서 중단됩니다.
content.ensureState();

app.listen(PORT, () => {
  console.log(`인지훈련 서버 실행: http://localhost:${PORT}`);
  console.log(`관리자 페이지: http://localhost:${PORT}/admin`);
  console.log(`데이터 폴더: ${DATA_DIR}`);
  if (created) {
    console.log(`[최초 관리자 계정 생성] 아이디: ${created.username}`);
    // 비밀번호는 출력하지 않습니다. ADMIN_PASSWORD로 설정한 값을 사용하세요.
  }
});

module.exports = app;
