# 두뇌 성장 이야기

작업기억 인지훈련 웹사이트와 관리자(CMS) 페이지입니다. 사용자는 작업기억 과제 6종을 훈련하고, 기록과 식물 키우기로 꾸준함을 확인합니다. 관리자는 `/admin`에서 홈 화면 콘텐츠를 편집하고 검토·게시·백업합니다.

![첫 화면](images/screenshot.png)

## 목차

- [주요 기능](#주요-기능)
- [기술 스택](#기술-스택)
- [빠른 시작](#빠른-시작)
- [환경변수](#환경변수)
- [관리자 계정](#관리자-계정)
- [훈련 과제](#훈련-과제)
- [통과 기준과 식물 단계](#통과-기준과-식물-단계)
- [디렉터리 구조](#디렉터리-구조)
- [API 요약](#api-요약)
- [테스트](#테스트)
- [배포](#배포)
- [데이터와 보안](#데이터와-보안)
- [문제 해결](#문제-해결)
- [문서](#문서)
- [라이선스](#라이선스)

## 주요 기능

- **훈련 과제 6종**: 음운 폭, 스턴버그 탐색, 지연 일치, 최근성 판단, 작동 폭, N-back
- **난이도 단계**: 1단계부터 순서대로 통과해야 다음 단계가 열리고, 3단계까지 통과하면 1~9단계를 자유롭게 고릅니다.
- **기록과 보상**: 서버가 정답을 다시 채점해 저장하고, 정답에 따라 물방울이 쌓여 식물이 자랍니다. 완벽 세션에는 트로피가 주어집니다.
- **기록 보기**: 날짜·과제별 필터, 표, 차트로 결과를 봅니다. "기록 초기화"는 목록만 숨기며 물방울과 트로피는 유지됩니다.
- **관리자 CMS**: 섹션별 콘텐츠 편집, 미리보기, 검토 요청 → 게시/반려, 이력 복원, 이미지 업로드, 사용자 관리, 감사 로그, 백업·복원

## 기술 스택

- Node.js 22.5 이상 (내장 `node:sqlite` 사용)
- Express 4, multer
- 프론트엔드: 빌드 도구 없이 정적 HTML·CSS·JavaScript
- 데이터베이스: SQLite 파일 하나

## 빠른 시작

```bash
# 1. 의존성 설치 (운영용)
npm install --omit=dev

# 2. 관리자 비밀번호를 설정하고 실행 (8자 이상 필수)
# Linux / macOS
export ADMIN_PASSWORD='직접-정한-비밀번호'
npm start

# Windows PowerShell
$env:ADMIN_PASSWORD = '직접-정한-비밀번호'
npm start
```

- 사이트: http://localhost:3000
- 관리자: http://localhost:3000/admin

`ADMIN_PASSWORD`가 없으면 서버는 시작되지 않습니다. 이것은 기본 비밀번호로 공개 운영되는 일을 막기 위한 동작입니다.

개발 중에는 파일 변경 시 자동 재시작되는 `npm run dev`를 쓸 수 있습니다.

## 환경변수

| 변수 | 기본값 | 설명 |
|---|---|---|
| `ADMIN_PASSWORD` | 없음 (필수) | 최초 실행 시 만들 관리자 비밀번호. 8자 이상 |
| `ADMIN_USER` | `admin` | 최초 관리자 아이디. 계정이 이미 있으면 무시됩니다 |
| `PORT` | `3000` | 서버 포트 |
| `DATA_DIR` | `./data` | DB와 백업 저장 폴더 |
| `DB_PATH` | `DATA_DIR/site.db` | DB 파일 경로를 따로 지정할 때 |
| `SESSION_HOURS` | `8` | 관리자 로그인 유지 시간 |
| `COOKIE_SECURE` | 미설정 | `1`이면 세션 쿠키에 `Secure` 속성 추가 (HTTPS 운영 시 필수) |

자세한 배포 설정은 [docs/deploy.md](docs/deploy.md)를 참고하세요.

## 관리자 계정

- 처음 실행하면 `ADMIN_USER`(기본 `admin`) 아이디와 `ADMIN_PASSWORD`로 관리자 계정이 만들어집니다.
- 역할은 두 종류입니다.
  - `editor`: 콘텐츠 편집, 검토 요청, 업로드
  - `admin`: 게시·반려, 이력 복원, 백업, 사용자 관리, 감사 로그
- 첫 로그인 후 비밀번호를 바꾸세요. 관리자 메뉴에서 변경할 수 있습니다.

운영 절차는 [docs/admin-guide.md](docs/admin-guide.md)에 있습니다.

## 훈련 과제

| 과제 ID | 이름 | 설명 |
|---|---|---|
| `digitrev` | 음운 폭 과제 | 제시된 숫자를 거꾸로 입력 |
| `sternberg` | 스턴버그 탐색 과제 | 기억 목록에 있었는지 판단 |
| `delayed` | 지연 일치 과제 | 잔상 도형이 같은지 비교 |
| `recency` | 최근성 판단 과제 | 더 늦게 나온 쪽 선택 |
| `opspan` | 작동 폭 과제 | 계산 문제를 풀면서 단어·값 기억 |
| `nback` | N-back 과제 | N단계 전과 같은 자극인지 판단 |

과제 계획은 서버와 브라우저가 같은 엔진(`public/js/games/engine-core.js`)으로 만듭니다. 서버는 저장된 계획을 다시 생성해 채점하므로 클라이언트가 보낸 정답 값은 신뢰하지 않습니다.

## 통과 기준과 식물 단계

**통과 기준**: 정답률 80% 이상. 맞춰야 하는 정답 수는 `ceil(문항 수 × 0.8)`입니다.

| 과제 | 문항 수 | 통과 정답 수 |
|---|---|---|
| 음운 폭 | 8 | 7개 이상 |
| 스턴버그 탐색 | 12 | 10개 이상 |
| 지연 일치 | 12 | 10개 이상 |
| 최근성 판단 | 12 | 10개 이상 |
| 작동 폭 | 6 | 5개 이상 |
| N-back | 18 | 15개 이상 |

- 자동으로 난이도가 오르거나 내려가지 않습니다.
- 단계 해금 정보는 `/api/unlocks`에서 받으며, 로컬 저장 키는 `brain_levels_v2`입니다.

**식물 단계**: 누적 물방울 수에 따라 씨앗 → 새싹(200) → 잎사귀(600) → 꽃봉오리(1500) → 황금 열매 나무(3000)로 자랍니다.

## 디렉터리 구조

```
server.js                 라우트 정의 (공개 API, 인증, 관리자 API, /admin)
src/
  db.js                   DB 연결, 테이블 생성, 감사 로그
  auth.js                 비밀번호 해시(scrypt), 세션, 역할 검사
  contentService.js       콘텐츠 편집·검토·게시·이력·백업
  defaultContent.js       콘텐츠 기본값 (스키마 기준)
  sessionService.js       훈련 세션, 서버 재채점, 식물, 트로피, 단계 해금
public/
  index.html, train.html  사용자 화면
  js/sections.js          홈 섹션 HTML 생성
  js/runner.js            훈련 준비·진행·결과 화면
  js/games/*.js           과제 화면 6종
  js/records.js           나의 기록
  admin/                  관리자 화면
tests/                    API·엔진 테스트
docs/                     배포, 관리자, DB 문서
reference.md              개발 참고 (콘텐츠 스키마, 엔진 규약, API 목록)
```

## API 요약

| 구분 | 주요 엔드포인트 |
|---|---|
| 공개 | `GET /api/site`, `GET /api/plant`, `GET /api/unlocks`, `GET /api/trophies`, `GET|DELETE /api/results`, `POST /api/sessions/start`, `POST /api/sessions/:id/finish` |
| 인증 | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/password` |
| 편집 (editor 이상) | `GET|PUT /api/admin/content`, `POST /api/admin/review/request`, `GET /api/admin/revisions`, `POST /api/admin/upload`, `GET /api/admin/uploads` |
| 관리자 (admin) | `POST /api/admin/review/publish`, `POST /api/admin/review/reject`, `POST /api/admin/revisions/:id/restore`, `GET /api/admin/audit`, `GET /api/admin/stats`, `GET|POST /api/admin/users`, `PATCH /api/admin/users/:id`, `GET|POST /api/admin/backups`, `POST /api/admin/backups/:name/restore`, `DELETE /api/admin/backups/:name` |

## 테스트

```bash
npm test
```

`tests/api.test.js`(API)와 `tests/engine.test.js`(과제 채점·계획 규칙)를 실행합니다.

Windows PowerShell에서 `npm`이 실행 정책 때문에 막히면 다음 명령으로 현재 사용자에 한해 허용할 수 있습니다.

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

또는 `node --test tests/api.test.js tests/engine.test.js`를 직접 실행합니다.

## 배포

- 서버형 Node.js 환경이 필요합니다. 데이터가 SQLite 파일에 저장되므로 파일이 유지되는 호스팅을 선택하세요.
- 서버리스 환경(Vercel 등)은 파일이 매번 초기화될 수 있어 적합하지 않습니다.
- Nginx 리버스 프록시, HTTPS, pm2 설정 예시는 [docs/deploy.md](docs/deploy.md)에 있습니다.
- HTTPS로 서비스할 때는 `COOKIE_SECURE=1`을 설정하세요.

## 데이터와 보안

- 데이터는 `data/site.db`에 저장되며 저장소에 포함되지 않습니다. `data/`, `public/uploads/`는 소스와 분리해 백업하세요.
- 비밀번호는 scrypt로 해시해 저장하며, 코드나 저장소에 비밀번호를 넣지 않습니다.
- 세션 쿠키는 `HttpOnly`, `SameSite=Strict`이며 기본 8시간 유지됩니다.
- 업로드는 MIME 타입 화이트리스트와 5MB 제한을 적용하고, 파일명을 무작위로 바꿉니다.
- 백업 파일명은 정규식으로 검사해 경로 조작을 막습니다.
- 저장, 게시, 복원, 백업, 계정 변경은 감사 로그에 남습니다.
- 훈련 결과는 브라우저별 익명 ID로 구분하므로 기기 간 기록이 합쳐지지 않습니다.

## 문제 해결

- **서버가 시작되지 않음**: `ADMIN_PASSWORD`가 설정되었는지, 8자 이상인지 확인하세요.
- **포트 충돌**: `PORT`를 다른 값으로 지정하세요.
- **관리자 로그인 실패**: 처음 한 번만 계정이 만들어집니다. 이미 계정이 있으면 `ADMIN_PASSWORD`를 바꿔도 적용되지 않으니 관리자 메뉴에서 비밀번호를 변경하세요.
- **폰트가 보이지 않음**: Pretendard 폰트를 CDN(jsDelivr)에서 불러옵니다. 오프라인이면 로컬 파일로 바꿔야 합니다.
- **`npm` 실행 오류(Windows)**: 위 테스트 섹션의 실행 정책 안내를 참고하세요.

## 문서

- [docs/deploy.md](docs/deploy.md): 배포, 환경변수, 리버스 프록시
- [docs/admin-guide.md](docs/admin-guide.md): 관리자 사용법
- [docs/database.md](docs/database.md): 데이터베이스 구조
- [reference.md](reference.md): 개발 참고 (콘텐츠 스키마, 엔진 규약, API 목록, 알려진 제한)

## 라이선스

ISC
