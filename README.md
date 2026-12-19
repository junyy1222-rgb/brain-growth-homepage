# 두뇌 성장 이야기

작업기억 인지훈련 웹사이트입니다. 사용자는 작업기억 과제 6종을 훈련하고, 기록과 식물 키우기로 꾸준함을 확인합니다.

![첫 화면](images/screenshot.png)

## 목차

- [주요 기능](#주요-기능)
- [기술 스택](#기술-스택)
- [빠른 시작](#빠른-시작)
- [환경변수](#환경변수)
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
- **기록 보기**: 과제별 필터, 표, 차트로 결과를 봅니다. "기록 초기화"는 목록만 숨기며 물방울과 트로피는 유지됩니다.

## 기술 스택

- Node.js 22.5 이상 (내장 `node:sqlite` 사용)
- Express 4
- 프론트엔드: 빌드 도구 없이 정적 HTML·CSS·JavaScript
- 데이터베이스: SQLite 파일 하나

## 빠른 시작

```bash
# 1. 의존성 설치 (운영용)
npm install --omit=dev

# 2. 실행
npm start
```

- 사이트: http://localhost:3000

개발 중에는 파일 변경 시 자동 재시작되는 `npm run dev`를 쓸 수 있습니다.

## 환경변수

| 변수 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `3000` | 서버 포트 |
| `DATA_DIR` | `./data` | DB 저장 폴더 |
| `DB_PATH` | `DATA_DIR/site.db` | DB 파일 경로를 따로 지정할 때 |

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
server.js                 라우트 정의 (공개 API, 정적 파일)
src/
  db.js                   DB 연결과 테이블 생성
  contentService.js       홈페이지 콘텐츠 읽기
  defaultContent.js       콘텐츠 기본값 (스키마 기준)
  sessionService.js       훈련 세션, 서버 재채점, 식물, 트로피, 단계 해금
public/
  index.html, train.html  사용자 화면
  js/sections.js          홈 섹션 HTML 생성
  js/runner.js            훈련 준비·진행·결과 화면
  js/games/*.js           과제 화면 6종
  js/records.js           나의 기록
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

## 데이터와 보안

- 데이터는 `data/site.db`에 저장되며 저장소에 포함되지 않습니다. `data/`는 소스와 분리해 백업하세요.
- 훈련 결과는 서버에서 채점하며, 클라이언트 값은 신뢰하지 않습니다.
- 훈련 결과는 브라우저별 익명 ID로 구분하므로 기기 간 기록이 합쳐지지 않습니다.

## 문제 해결

- **포트 충돌**: `PORT`를 다른 값으로 지정하세요.
- **폰트가 보이지 않음**: Pretendard 폰트를 CDN(jsDelivr)에서 불러옵니다. 오프라인이면 로컬 파일로 바꿔야 합니다.
- **`npm` 실행 오류(Windows)**: 위 테스트 섹션의 실행 정책 안내를 참고하세요.

## 문서

- [docs/deploy.md](docs/deploy.md): 배포, 환경변수, 리버스 프록시
- [docs/database.md](docs/database.md): 데이터베이스 구조
- [reference.md](reference.md): 개발 참고 (콘텐츠 스키마, 엔진 규약, API 목록, 알려진 제한)

## 라이선스

ISC
