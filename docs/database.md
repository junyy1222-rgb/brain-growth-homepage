# 데이터베이스 구조

SQLite 파일: `data/site.db` (WAL 모드, 외래키 사용)

| 테이블 | 용도 | 주요 컬럼 |
|---|---|---|
| `site_state` | 홈페이지 콘텐츠 (행 1개, id=1) | draft_json, live_json, review_status, updated_at |
| `training_sessions` | 훈련 세션 (서버 발급 seed, 응답 원본) | id, client_id, game, level, mode, seed, status(open/finished/expired), correct, total, accuracy, score, responses_json, started_at, finished_at |
| `training_results` | 훈련 결과 (익명) | client_id, game, level, correct, total, score, duration_ms, created_at |
| `record_clears` | 기록 목록 초기화 시각 (기록만 숨김, 물방울·트로피 유지) | client_id, cleared_at |
| `trophies` | 완벽 수행 트로피 | id, client_id, session_id, game, earned_at |

`site_state`의 `draft_json`, `review_status` 등은 이전 관리자 기능의 흔적입니다. 현재 서버는 `live_json`만 읽습니다.

## 직접 확인하기

Node.js 22.5 이상에서 다음으로 조회할 수 있습니다.

```bash
node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('data/site.db');console.log(d.prepare('SELECT client_id,game,score FROM training_sessions LIMIT 5').all())"
```

서버를 실행 중일 때는 파일을 직접 수정하지 마세요.
