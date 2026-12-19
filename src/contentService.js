'use strict';
// 홈페이지 콘텐츠 읽기 전용. 관리자 편집 기능은 제거되었고, 콘텐츠는 기본값(defaultContent)을 사용합니다.
const { db } = require('./db');
const { defaultContent } = require('./defaultContent');

async function ensureState() {
  const r = await db.execute('SELECT id FROM site_state WHERE id = 1');
  if (r.rows.length === 0) {
    const json = JSON.stringify(defaultContent);
    await db.execute({
      sql: `INSERT INTO site_state (id, draft_json, live_json, review_status, updated_by)
            VALUES (1, ?, ?, 'editing', 'system')`,
      args: [json, json],
    });
  }
}

async function getLive() {
  await ensureState();
  const r = await db.execute('SELECT live_json FROM site_state WHERE id = 1');
  return JSON.parse(r.rows[0].live_json);
}

module.exports = { ensureState, getLive };
