# 두뇌 성장 이야기

작업기억 인지훈련 웹사이트입니다. 작업기억 과제 6종을 단계별로 훈련하고, 서버가 채점한 결과를 기록·차트로 확인하며, 꾸준히 훈련할수록 식물이 자라는 구조입니다.

**서비스 주소**: https://brain-growth-homepage.vercel.app

![첫 화면](images/screenshot.png)

## 목차

- [주요 기능](#주요-기능)
- [훈련 과제](#훈련-과제)
- [난이도 해금과 통과 기준](#난이도-해금과-통과-기준)
- [기록과 보상](#기록과-보상)
- [기술 스택](#기술-스택)
- [빠른 시작](#빠른-시작)
- [환경변수](#환경변수)
- [디렉터리 구조](#디렉터리-구조)
- [API 요약](#api-요약)
- [테스트](#테스트)
- [배포](#배포)
- [데이터와 보안](#데이터와-보안)
- [문제 해결](#문제-해결)
- [문서](#문서)
- [라이선스](#라이선스)

## 주요 기능

- **작업기억 과제 6종**: 음운 폭, 스턴버그 탐색, 지연 일치, 최근성 판단, 작동 폭, N-back을 한 사이트에서 훈련합니다.
- **단계별 난이도**: 1단계부터 순서대로 통과해야 다음 단계가 열리고, 3단계까지 통과하면 1~9단계를 자유롭게 고릅니다.
- **서버 재채점**: 정답은 서버가 seed로 다시 만들어 채점합니다. 브라우저가 보낸 점수는 쓰지 않으므로 조작이 어렵습니다.
- **기록 대시보드**: 총 훈련 횟수, 최근 7회 평균, 전체 평균, 직전 7회 대비 변화를 보여줍니다.
- **점수 추세 차트**: 과제별로 색을 나눈 꺾은선 차트와 과제 필터로 흐름을 봅니다.
- **식물 키우기**: 정답 점수만큼 물방울이 쌓여 식물이 씨앗에서 황금 열매 나무까지 자랍니다.
- **트로피**: 세션 문항을 모두 맞히면(퍼펙트) 트로피가 기록됩니다.
- **기록 초기화**: 기록 목록만 숨깁니다. 물방울, 트로피, 단계 해금 기록은 유지됩니다.

## 훈련 과제

| 과제 ID | 이름 | 하는 일 | 문항 수 |
|---|---|---|---|
| `digitrev` | 음운 폭 과제 | 제시된 숫자를 거꾸로 입력 | 8 |
| `sternberg` | 스턴버그 탐색 과제 | 제시한 목록에 있던 항목인지 판단 | 12 |
| `delayed` | 지연 일치 과제 | 잔상 도형이 같은지 비교 | 12 |
| `recency` | 최근성 판단 과제 | 두 항목 중 더 늦게 나온 쪽 선택 | 12 |
| `opspan` | 작동 폭 과제 | 계산 문제를 풀면서 단어·값을 함께 기억 | 6 |
| `nback` | N-back 과제 | N단계 전과 같은 자극인지 판단 | 18 |

과제 계획은 서버와 브라우저가 같은 엔진(`public/js/games/engine-core.js`)으로 만듭니다. 클라이언트는 정답을 보내지 않고 응답만 보냅니다.

## 난이도 해금과 통과 기준

- **통과 기준**: 정답률 80% 이상. 필요한 정답 수는 `ceil(문항 수 × 0.8)`입니다.
- **해금 순서**: 과제마다 1단계 → 2단계 → 3단계를 차례로 통과합니다. 이후 1~9단계를 자유롭게 고를 수 있습니다.
- **자동 조절 없음**: 점수에 따라 난이도가 자동으로 오르거나 내려가지 않습니다. 단계는 직접 고릅니다.

| 과제 | 문항 수 | 통과 정답 수 |
|---|---|---|
| 음운 폭 | 8 | 7개 이상 |
| 스턴버그 탐색 | 12 | 10개 이상 |
| 지연 일치 | 12 | 10개 이상 |
| 최근성 판단 | 12 | 10개 이상 |
| 작동 폭 | 6 | 5개 이상 |
| N-back | 18 | 15개 이상 |

## 기록과 보상

- **점수**: 정답률(0~100점)입니다. 세션을 마치면 서버가 채점해 저장합니다.
- **물방울**: 세션 점수만큼 누적됩니다.
- **식물 단계**: 누적 물방울에 따라 씨앗 → 새싹(200) → 잎사귀(600) → 꽃봉오리(1500) → 황금 열매 나무(3000)로 자랍니다.
- **트로피**: 퍼펙트 세션마다 하나씩 기록됩니다.
- **기록 보기**: 최근 기록 50건을 과제 필터와 함께 표로 보여줍니다.

## 기술 스택

- Node.js 22.5 이상 (내장 `node:sqlite` 사용)
- Express 4
- 프론트엔드: 빌드 도구 없이 정적 HTML·CSS·JavaScript
- 데이터베이스: 로컬은 SQLite 파일, 배포는 Turso(libSQL)

## 빠른 시작

```bash
# 1. 의존성 설치
npm install

# 2. 실행
npm start
```

- 사이트: http://localhost:3000

개발 중에는 파일 변경 시 자동 재시작되는 `npm run dev`를 쓸 수 있습니다.

## 환경변수

| 변수 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `3000` | 서버 포트 |
| `DATA_DIR` | `./data` | 로컬 SQLite 저장 폴더 |
| `DB_PATH` | `DATA_DIR/site.db` | 로컬 SQLite 파일 경로 |
| `TURSO_DATABASE_URL` | (없음) | 설정하면 Turso DB에 연결 |
| `TURSO_AUTH_TOKEN` | (없음) | Turso 인증 토큰 (`TURSO_DATABASE_URL`과 함께 사용) |

`TURSO_DATABASE_URL`이 없으면 로컬 SQLite 파일을 사용합니다.

## 디렉터리 구조

```
server.js                 라우트 정의 (공개 API, 정적 파일)
vercel.json               Vercel 배포 설정
src/
  db.js                   DB 연결(Turso 또는 로컬 SQLite), 테이블 생성
  contentService.js       홈페이지 콘텐츠 읽기
  defaultContent.js       콘텐츠 기본값 (스키마 기준)
  sessionService.js       훈련 세션, 서버 재채점, 식물, 트로피, 단계 해금
public/
  index.html, train.html  사용자 화면
  js/sections.js          홈 섹션 HTML 생성
  js/runner.js            훈련 준비·진행·결과 화면
  js/games/*.js           과제 화면 6종
  js/records.js           나의 기록 (통계, 표, 차트)
tests/                    API·엔진 테스트
docs/                     배포, DB 문서
reference.md              개발 참고 (콘텐츠 스키마, 엔진 규약, API 목록)
```

## API 요약

| 구분 | 주요 엔드포인트 |
|---|---|
| 콘텐츠 | `GET /api/site` |
| 훈련 | `POST /api/sessions/start`, `POST /api/sessions/:id/finish` |
| 기록·식물 | `GET /api/plant`, `GET /api/unlocks`, `GET /api/trophies`, `GET|DELETE /api/results` |

## 테스트

```bash
npm test
```

`tests/api.test.js`(API)와 `tests/engine.test.js`(과제 채점·계획 규칙)를 실행합니다. 테스트는 로컬 SQLite 파일을 사용합니다.

Windows PowerShell에서 `npm`이 실행 정책 때문에 막히면 다음 명령으로 현재 사용자에 한해 허용할 수 있습니다.

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

또는 `node --test tests/api.test.js tests/engine.test.js`를 직접 실행합니다.

## 배포

현재 운영 환경은 **Vercel + Turso**입니다.

- Vercel: Express 앱을 서버리스 함수로 실행합니다(`vercel.json`).
- Turso: 훈련 기록, 식물, 트로피를 저장하는 libSQL 데이터베이스입니다. Vercel 프로젝트에 연동하면 `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`이 자동으로 설정됩니다.

직접 서버에 올릴 경우에는 파일이 유지되는 Node.js 환경에서 `npm start`를 실행하고, 필요하면 `DATA_DIR`로 데이터 폴더를 지정하세요. Nginx, HTTPS, pm2 예시는 [docs/deploy.md](docs/deploy.md)에 있습니다.

## 데이터와 보안

- 훈련 결과는 서버에서 채점하며, 클라이언트 점수는 신뢰하지 않습니다.
- 기록은 브라우저마다 생성되는 익명 ID로 구분합니다. 기기나 브라우저가 다르면 기록이 합쳐지지 않습니다.
- 개인정보(이름, 연락처 등)는 저장하지 않습니다.
- 로컬 DB 파일(`data/`)과 `.env*`, `.vercel/`은 저장소에서 제외됩니다.

## 문제 해결

- **포트 충돌**: `PORT`를 다른 값으로 지정하세요.
- **기록 API 오류(배포)**: Vercel 프로젝트에 Turso 연동이 되어 있는지, 환경변수 `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`이 설정되어 있는지 확인하세요.
- **폰트가 보이지 않음**: Pretendard 폰트를 CDN(jsDelivr)에서 불러옵니다. 오프라인이면 로컬 파일로 바꿔야 합니다.
- **`npm` 실행 오류(Windows)**: 위 테스트 섹션의 실행 정책 안내를 참고하세요.

## 문서

- [docs/deploy.md](docs/deploy.md): 배포, 환경변수, 리버스 프록시
- [docs/database.md](docs/database.md): 데이터베이스 구조
- [reference.md](reference.md): 개발 참고 (콘텐츠 스키마, 엔진 규약, API 목록, 알려진 제한)

## 라이선스

ISC
