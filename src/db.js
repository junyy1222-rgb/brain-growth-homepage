'use strict';
// SQLite 데이터베이스 (Node.js 내장 node:sqlite 사용, 별도 DB 서버 불필요)
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'site.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'backups'), { recursive: true });

const db = new DatabaseSync(DB_PATH);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','editor')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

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

CREATE TABLE IF NOT EXISTS revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  json TEXT NOT NULL,
  note TEXT,
  author TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS uploads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  original_name TEXT,
  mime TEXT,
  size INTEGER,
  uploaded_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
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
`);

// 응용 모드 구분 컬럼 (기존 DB에는 CREATE TABLE IF NOT EXISTS로 추가되지 않으므로 별도 마이그레이션)
const hasMode = db.prepare("SELECT 1 AS x FROM pragma_table_info('training_sessions') WHERE name = 'mode'").get();
if (!hasMode) {
  db.exec("ALTER TABLE training_sessions ADD COLUMN mode TEXT NOT NULL DEFAULT 'normal'");
}
db.exec('CREATE INDEX IF NOT EXISTS idx_ts_mode ON training_sessions(game, mode, status)');
// 응답 원본 저장 열 (채점 검증용). 기존 DB에도 추가됩니다.
const hasResp = db.prepare("SELECT 1 AS x FROM pragma_table_info('training_sessions') WHERE name = 'responses_json'").get();
if (!hasResp) {
  db.exec("ALTER TABLE training_sessions ADD COLUMN responses_json TEXT");
}

function audit(username, action, detail) {
  db.prepare('INSERT INTO audit_log (username, action, detail) VALUES (?, ?, ?)')
    .run(username || 'system', action, detail ? JSON.stringify(detail) : null);
}

module.exports = { db, audit, DATA_DIR, DB_PATH };
