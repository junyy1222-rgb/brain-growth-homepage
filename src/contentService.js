'use strict';
// 홈페이지 콘텐츠 읽기 전용. 관리자 편집 기능은 제거되었고, 콘텐츠는 기본값(defaultContent)을 사용합니다.
const { db } = require('./db');
const { defaultContent } = require('./defaultContent');

function ensureState() {
  const row = db.prepare('SELECT id FROM site_state WHERE id = 1').get();
  if (!row) {
    const json = JSON.stringify(defaultContent);
    db.prepare(`INSERT INTO site_state (id, draft_json, live_json, review_status, updated_by)
                VALUES (1, ?, ?, 'editing', 'system')`).run(json, json);
  }
}

function getLive() {
  ensureState();
  return JSON.parse(db.prepare('SELECT live_json FROM site_state WHERE id = 1').get().live_json);
}

module.exports = { ensureState, getLive };
