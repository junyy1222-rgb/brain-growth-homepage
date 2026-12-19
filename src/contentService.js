'use strict';
// 콘텐츠 워크플로: 편집(draft) → 검토 요청 → 관리자 승인(게시 live) / 반려, 이력 저장, 복원
const fs = require('fs');
const path = require('path');
const { db, audit, DATA_DIR } = require('./db');
const { defaultContent } = require('./defaultContent');

const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const MAX_REVISIONS = 100;

function ensureState() {
  const row = db.prepare('SELECT id FROM site_state WHERE id = 1').get();
  if (!row) {
    const json = JSON.stringify(defaultContent);
    db.prepare(`INSERT INTO site_state (id, draft_json, live_json, review_status, updated_by)
                VALUES (1, ?, ?, 'editing', 'system')`).run(json, json);
    db.prepare('INSERT INTO revisions (json, note, author) VALUES (?, ?, ?)').run(json, '초기 콘텐츠', 'system');
  }
}

function readState() {
  ensureState();
  return db.prepare('SELECT * FROM site_state WHERE id = 1').get();
}

function getLive() {
  return JSON.parse(readState().live_json);
}

function getDraftState() {
  const s = readState();
  return {
    draft: JSON.parse(s.draft_json),
    status: s.review_status,
    requested_by: s.requested_by,
    updated_by: s.updated_by,
    updated_at: s.updated_at,
  };
}

// 편집본 저장 (권한: editor 이상). 검토 요청 상태였다면 편집 상태로 되돌림
function saveDraft(user, content, note) {
  ensureState();
  const json = JSON.stringify(content);
  db.prepare(`UPDATE site_state SET draft_json = ?, review_status = 'editing', requested_by = NULL,
              updated_by = ?, updated_at = datetime('now','localtime') WHERE id = 1`)
    .run(json, user.username);
  audit(user.username, 'draft_save', { note: note || '' });
}

function requestReview(user) {
  db.prepare(`UPDATE site_state SET review_status = 'review', requested_by = ?,
              updated_at = datetime('now','localtime') WHERE id = 1`).run(user.username);
  audit(user.username, 'review_request', null);
}

// 승인(게시): 현재 게시본을 이력에 남기고 편집본을 게시
function publish(user, note) {
  const s = readState();
  db.exec('BEGIN');
  try {
    db.prepare('INSERT INTO revisions (json, note, author) VALUES (?, ?, ?)')
      .run(s.live_json, `게시 전 상태 (${note || '게시'})`, user.username);
    db.prepare(`UPDATE site_state SET live_json = draft_json, review_status = 'editing', requested_by = NULL,
                updated_at = datetime('now','localtime') WHERE id = 1`).run();
    pruneRevisions();
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  audit(user.username, 'publish', { note: note || '' });
}

// 반려: 검토 요청을 취소하고 편집 상태로 되돌림
function reject(user, reason) {
  db.prepare(`UPDATE site_state SET review_status = 'editing', requested_by = NULL,
              updated_at = datetime('now','localtime') WHERE id = 1`).run();
  audit(user.username, 'review_reject', { reason: reason || '' });
}

function pruneRevisions() {
  db.prepare(`DELETE FROM revisions WHERE id NOT IN
              (SELECT id FROM revisions ORDER BY id DESC LIMIT ?)`).run(MAX_REVISIONS);
}

function listRevisions() {
  return db.prepare('SELECT id, note, author, created_at FROM revisions ORDER BY id DESC LIMIT 50').all();
}

// 이전 버전 복원: 선택한 이력을 편집본으로 불러옴 (게시하려면 다시 승인 필요)
function restoreRevision(user, id) {
  const rev = db.prepare('SELECT json FROM revisions WHERE id = ?').get(id);
  if (!rev) return false;
  db.prepare(`UPDATE site_state SET draft_json = ?, review_status = 'editing', requested_by = NULL,
              updated_by = ?, updated_at = datetime('now','localtime') WHERE id = 1`).run(rev.json, user.username);
  audit(user.username, 'revision_restore', { revision: id });
  return true;
}

function getRevision(id) {
  return db.prepare('SELECT * FROM revisions WHERE id = ?').get(id);
}

// ---- 백업 ----
function ensureBackupDir() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function createBackup(user) {
  ensureBackupDir();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(BACKUP_DIR, `backup-${stamp}.db`);
  const escaped = file.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  audit(user.username, 'backup_create', { file: path.basename(file) });
  return path.basename(file);
}

function listBackups() {
  ensureBackupDir();
  return fs.readdirSync(BACKUP_DIR)
    .filter((f) => /^backup-.*\.db$/.test(f))
    .map((f) => {
      const st = fs.statSync(path.join(BACKUP_DIR, f));
      return { name: f, size: st.size, created: st.mtime.toISOString() };
    })
    .sort((a, b) => (a.created < b.created ? 1 : -1));
}

function backupPath(name) {
  if (!/^backup-[\w.-]+\.db$/.test(name)) return null;
  const p = path.join(BACKUP_DIR, name);
  return fs.existsSync(p) ? p : null;
}

function deleteBackup(user, name) {
  const p = backupPath(name);
  if (!p) return false;
  fs.unlinkSync(p);
  audit(user.username, 'backup_delete', { file: name });
  return true;
}

// 백업 파일에서 콘텐츠(게시본·편집본·이력)만 복원. 사용자 계정과 기록은 건드리지 않음.
function restoreFromBackup(user, name) {
  const p = backupPath(name);
  if (!p) return false;
  const escaped = p.replace(/'/g, "''");
  db.exec('BEGIN');
  try {
    db.exec(`ATTACH DATABASE '${escaped}' AS bk`);
    db.exec(`INSERT OR REPLACE INTO site_state SELECT * FROM bk.site_state`);
    db.exec('DELETE FROM revisions');
    db.exec(`INSERT INTO revisions (id, json, note, author, created_at)
             SELECT id, json, note, author, created_at FROM bk.revisions`);
    db.exec('DETACH DATABASE bk');
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('DETACH DATABASE bk'); } catch (_) { /* 무시 */ }
    db.exec('ROLLBACK');
    throw e;
  }
  audit(user.username, 'backup_restore', { file: name });
  return true;
}

module.exports = {
  ensureState, getLive, getDraftState, saveDraft, requestReview, publish, reject,
  listRevisions, restoreRevision, getRevision,
  createBackup, listBackups, backupPath, deleteBackup, restoreFromBackup,
};
