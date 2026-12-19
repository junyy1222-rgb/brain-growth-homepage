# 데이터베이스 구조

SQLite 파일: `data/site.db` (WAL 모드, 외래키 사용)

| 테이블 | 용도 | 주요 컬럼 |
|---|---|---|
| `users` | 관리자·편집자 계정 | id, username(유일), display_name, password_hash(scrypt), role(admin/editor), active, created_at |
| `sessions` | 로그인 세션 | token(PK), user_id, expires_at |
| `site_state` | 현재 콘텐츠 상태 (행 1개, id=1) | draft_json(편집본), live_json(게시본), review_status(editing/review), requested_by, updated_by, updated_at |
| `revisions` | 게시 전 이력 (최대 100개) | id, json, note, author, created_at |
| `uploads` | 업로드 파일 기록 | filename, original_name, mime, size, uploaded_by, created_at |
| `audit_log` | 작업 감사 로그 | username, action, detail(JSON 문자열), created_at |
| `training_sessions` | 훈련 세션 (서버 발급 seed, 응답 원본) | id, client_id, game, level, mode, seed, status(open/finished/expired), correct, total, accuracy, score, responses_json, started_at, finished_at |
| `training_results` | 훈련 결과 (익명) | client_id, game, level, correct, total, score, duration_ms, created_at |
| `record_clears` | 기록 목록 초기화 시각 (기록만 숨김, 물방울·트로피 유지) | client_id, cleared_at |
| `trophies` | 완벽 수행 트로피 | id, client_id, session_id, game, earned_at |

## 콘텐츠 흐름

- 저장: `draft_json` 갱신
- 검토 요청: `review_status = 'review'`
- 승인: 현재 `live_json`을 `revisions`에 저장한 뒤 `live_json = draft_json`
- 반려: `review_status = 'editing'`
- 복원: 선택한 이력을 `draft_json`으로 불러옴

## 백업 방식

`VACUUM INTO`로 `data/backups/backup-YYYY-MM-DDTHH-mm-ss-sssZ.db`를 만듭니다. 복원 시에는 콘텐츠(`site_state`, `revisions`)만 교체하며, `users`, `sessions`, `training_results`는 유지합니다.

## 직접 확인하기

Node.js 22.5 이상에서 다음으로 조회할 수 있습니다.

```bash
node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('data/site.db');console.log(d.prepare('SELECT username,role FROM users').all())"
```

서버를 실행 중일 때는 파일을 직접 수정하지 마세요.
