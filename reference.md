# 참고 문서 (버전업용)

새 버전 작업 시 먼저 이 문서를 읽으세요.

## 1. 프로젝트 개요

- 이름: 인지훈련 (작업기억 훈련 사이트 + CMS 관리자)
- 디자인 기준: https://yncedu.co.kr/#faq 의 색·서체·여백 감각을 참고하되 문구·구조는 새로 구성
- 스택: Node.js 22.5+ / Express 4 / multer / node:sqlite (내장 SQLite)
- 프론트엔드: 빌드 도구 없음, 정적 HTML·CSS·JS

## 2. 주요 파일 역할

| 파일 | 역할 |
|---|---|
| server.js | 라우트 정의. 공개 API, 인증, 관리자 API, /admin 제공 |
| src/db.js | DB 연결, 테이블 생성(`CREATE TABLE IF NOT EXISTS`), audit() |
| src/auth.js | scrypt 해시, 세션(쿠키 admin_session), requireRole() |
| src/contentService.js | 편집/검토/게시/반려/이력/백업 함수 |
| src/defaultContent.js | 콘텐츠 기본값 (스키마의 기준) |
| public/js/sections.js | 섹션별 HTML 생성 함수 (BUILDERS) |
| public/js/app.js | 콘텐츠 렌더링, 메뉴 스크롤 감시, 훈련 실행, 결과 저장 |
| public/js/records.js | 나의 기록 통계, 필터, 표, SVG 차트 |
| src/sessionService.js | 훈련 세션 발급, 서버 재채점, 백분위, 식물, 트로피, 응용 모드 해금 |
| public/js/runner.js | 훈련 준비 화면, 세션 시작·제출, 결과 표시 |
| public/js/games/engine-core.js | 자극 생성·채점 (브라우저와 서버가 공유하는 UMD 모듈) |
| public/js/games/*.js | 훈련 화면 6종 (window.TrainingGames) |
| public/admin/admin.js | 로그인, 메뉴, 콘텐츠 편집, 상태 표시 (window.Admin) |
| public/admin/admin-ops.js | 미리보기·검토, 이력, 업로드, 통계, 백업, 사용자, 감사, 비밀번호 |

## 3. 콘텐츠 스키마 (defaultContent 기준)

```
brand    { name, logo }
theme    { primary, primarySoft, ink, radius, font }
menu     [ { id, label, href, visible } ]
sections { hero|about|methods|train|record|guide|faq : { visible, order } }
hero     { eyebrow, title, lead, ctaPrimary, ctaSecondary, facts[] }
about    { title, body, points[], notice }
methods  { title, lead, items[] }   items: { id, game, no, name, category, summary, goal, how, enabled }
train    { title, lead }
record   { title, lead }
guide    { title, lead, steps[], tips[] }
faq      { title, items[] }   items: { q, a }
footer   { text }
```

새 섹션을 추가할 때는 다음 네 곳을 함께 고칩니다.
1. `defaultContent.js`에 기본값 추가
2. `sections.js`의 BUILDERS에 함수 추가
3. `app.js`는 `BUILDERS`에 있는 키를 자동으로 사용하므로 수정 불필요
4. `admin.js`의 JSON 편집기에 텍스트 영역 추가

## 4. 훈련 엔진 규약

과제 6종은 `engine-core.js`의 `buildPlan(game, seed, level, mode)`로 계획을 만들고, 같은 계획을 서버가 `finish` 때 재생성해 채점합니다. 클라이언트가 보낸 정답 값은 믿지 않습니다.

- 과제 ID: `digitrev`(거꾸로 숫자 기억), `sternberg`(기억 목록 확인), `delayed`(도형 잔상 비교), `recency`(순서 기억 판단), `opspan`(계산하며 단어 외우기), `nback`(N단계 전 기억 찾기)
- 과제 ID는 engine-core.js의 GAME_IDS, defaultContent.methods.items[].game, public/js/games/*.js의 G[id], sessionService.js의 PLANNED_MS가 같아야 합니다.
- 화면 모듈(`G[id].start(stage, ctx)`)은 `ctx.plan`(계획), `ctx.progress(0~1)`, `ctx.onExit(fn)`, `ctx.submit(responses)`를 씁니다. 응답은 시행당 하나씩 `{ answer, rtMs }`로 보냅니다.
- 난이도 규칙(runner.js, sessionService.js): 1단계부터 순서대로 정답률 80% 이상이어야 다음 단계가 열립니다(1 -> 2 -> 3). 통과 정답 수는 과제별 문항 수에서 계산합니다(`ceil(문항 수 × 0.8)`, 예: 음운 폭 8문항 → 7개 이상, 작동 폭 6문항 → 5개 이상, N-back 18문항 → 15개 이상). 3단계까지 통과하면 1~9단계를 자유롭게 고릅니다. 자동 상승/하락은 하지 않습니다. 저장 키는 localStorage `brain_levels_v2`입니다.

## 5. API 목록

공개: `GET /api/site`, `GET/POST/DELETE /api/results`
인증: `POST /api/auth/login|logout`, `GET /api/auth/me`, `POST /api/auth/password`
편집(editor 이상): `GET|PUT /api/admin/content`, `POST /api/admin/review/request`, `GET /api/admin/revisions`, `GET /api/admin/revisions/:id`, `POST /api/admin/upload`, `GET /api/admin/uploads`
관리자(admin): `POST /api/admin/review/publish|reject`, `POST /api/admin/revisions/:id/restore`, `GET /api/admin/audit`, `GET /api/admin/stats`, `GET|POST /api/admin/users`, `PATCH /api/admin/users/:id`, `GET|POST /api/admin/backups`, `GET /api/admin/backups/:name/download`, `POST /api/admin/backups/:name/restore`, `DELETE /api/admin/backups/:name`

## 6. 보안 기준

- 비밀번호: scrypt 해시 저장
- 세션: HttpOnly, SameSite=Strict, 기본 8시간 (`SESSION_HOURS`), `COOKIE_SECURE=1`이면 Secure
- 역할 검사: `requireRole('editor'|'admin')`
- 업로드: MIME 타입 화이트리스트, 5MB 제한, 파일명 무작위화
- 백업 이름: 정규식으로 경로 조작 차단
- 감사 로그: 저장, 게시, 복원, 백업, 계정 변경 기록

## 7. 알려진 제한 사항

- 원본 사이트의 디자인 요소 중 확인되지 않은 것은 재현하지 않았습니다. 색과 서체 토큰만 참고했습니다.
- 훈련 결과는 브라우저별 익명 ID 기준이라 기기 간 기록이 합쳐지지 않습니다.
- 편집 화면은 자주 쓰는 항목만 폼이고, 나머지는 JSON으로 편집합니다. 잘못된 JSON은 저장되지 않습니다.
- 동시 편집 잠금은 없습니다. 마지막 저장이 우선합니다.
- Pretendard 폰트는 CDN(jsDelivr)에서 불러옵니다. 오프라인 운영 시 로컬 파일로 바꾸세요.

## 8. 테스트

- `npm test`: `tests/api.test.js`(API 13건), `tests/engine.test.js`(과제 채점·계획 규칙 14건)
- 수동 확인 항목: 훈련 6종 실행, 모바일 메뉴, 미리보기 링크, 검토 → 승인 → 이력 복원 흐름

## 9. 버전 이력

- v1.0.0: 최초 구현 (사이트, 훈련 6종, 기록, 관리자 CMS, 백업, 문서)
