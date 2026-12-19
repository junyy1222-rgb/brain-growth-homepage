'use strict';
// 데이터베이스 연결 (libSQL 클라이언트).
// - 운영(Vercel): TURSO_DATABASE_URL, TURSO_AUTH_TOKEN 환경변수로 Turso DB에 연결
// - 로컬 개발/테스트: 환경변수가 없으면 data/site.db 파일 DB를 사용
const fs = require('fs');
const path = require('path');
const { createClient } = require('@libsql/client');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'site.db');

const REMOTE_URL = process.env.TURSO_DATABASE_URL || '';
let url;
if (REMOTE_URL) {
  url = REMOTE_URL;
} else {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  url = 'file:' + DB_PATH;
}

const db = createClient({
  url,
  authToken: process.env.TURSO_AUTH_TOKEN || undefined,
});

const SCHEMA = `
-- 사이트 설정 1행: 편집본(draft)과 게시본(live)을 분리해 저장
CREATE TABLE IF NOT EXISTS site_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  draft_json TEXT NOT NULL,
  live_json TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'editing',
  requested_by TEXT,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS training_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id TEXT NOT NULL,
  game TEXT NOT NULL,
  level INTEGER,
  correct INTEGER,
  total INTEGER,
  score REAL,
  duration_ms INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_tr_client ON training_results(client_id, game, id);

CREATE TABLE IF NOT EXISTS training_sessions (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  game TEXT NOT NULL,
  level INTEGER NOT NULL,
  seed TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  trial_count INTEGER,
  correct INTEGER,
  accuracy REAL,
  avg_rt_ms INTEGER,
  score REAL,
  perfect INTEGER NOT NULL DEFAULT 0,
  droplets INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_ts_game_status ON training_sessions(game, status, score);
CREATE INDEX IF NOT EXISTS idx_ts_client ON training_sessions(client_id, status);

CREATE TABLE IF NOT EXISTS plant_state (
  client_id TEXT PRIMARY KEY,
  total_droplets REAL NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS trophies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id TEXT NOT NULL,
  session_id TEXT NOT NULL UNIQUE,
  game TEXT NOT NULL,
  earned_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trophy_client ON trophies(client_id, earned_at);

CREATE TABLE IF NOT EXISTS record_clears (
  client_id TEXT PRIMARY KEY,
  cleared_at INTEGER NOT NULL
);
`;

// 스키마 생성과 구버전 열 마이그레이션. 여러 번 호출해도 안전합니다.
let readyPromise = null;
function ready() {
  if (!readyPromise) readyPromise = init();
  return readyPromise;
}

async function init() {
  await db.executeMultiple(SCHEMA);
  await ensureColumn('training_sessions', 'mode', "ALTER TABLE training_sessions ADD COLUMN mode TEXT NOT NULL DEFAULT 'normal'");
  await ensureColumn('training_sessions', 'responses_json', 'ALTER TABLE training_sessions ADD COLUMN responses_json TEXT');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_ts_mode ON training_sessions(game, mode, status)');
}

// 서버리스에서는 여러 인스턴스가 동시에 시작할 수 있으므로, 이미 추가된 열이면 무시합니다.
async function ensureColumn(table, column, alterSql) {
  const r = await db.execute({
    sql: "SELECT 1 AS x FROM pragma_table_info(?) WHERE name = ?",
    args: [table, column],
  });
  if (r.rows.length > 0) return;
  try {
    await db.execute(alterSql);
  } catch (e) {
    if (!/duplicate column/i.test(String(e && e.message))) throw e;
  }
}

module.exports = { db, ready, DATA_DIR, DB_PATH };
