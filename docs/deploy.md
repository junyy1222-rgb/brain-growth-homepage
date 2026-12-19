# 배포 방법

## 1. 서버 준비

- Node.js 22.5 이상 설치 (`node -v`로 확인)
- 프로젝트 파일을 서버에 복사한 뒤 `npm install --omit=dev` 실행

## 2. 환경변수

| 변수 | 기본값 | 설명 |
|---|---|---|
| `PORT` | 3000 | 서버 포트 |
| `ADMIN_USER` | admin | 최초 관리자 아이디 (계정이 없을 때만 사용) |
| `ADMIN_PASSWORD` | (없음, 필수) | 최초 실행 시 만들 관리자 비밀번호. 8자 이상. 설정하지 않으면 서버가 시작되지 않습니다 |
| `DATA_DIR` | ./data | DB와 백업 저장 위치 |
| `DB_PATH` | DATA_DIR/site.db | DB 파일 경로 (별도 지정 시) |
| `SESSION_HOURS` | 8 | 로그인 세션 유지 시간 |
| `COOKIE_SECURE` | 미설정 | `1`이면 세션 쿠키에 `Secure` 속성 추가 (HTTPS 운영 시 필수) |

예시 (Linux):

```bash
export PORT=3000
export ADMIN_USER=owner
export ADMIN_PASSWORD='강력한-비밀번호-입력'
export DATA_DIR=/var/lib/injihun/data
npm start
```

Windows PowerShell 예시:

```powershell
$env:ADMIN_PASSWORD = '강력한-비밀번호-입력'
npm start
```

## 3. 프로세스 관리

상시 실행은 pm2 등을 권장합니다.

```bash
npm i -g pm2
pm2 start server.js --name injihun
pm2 save
```

## 4. 리버스 프록시와 HTTPS

Nginx 예시:

```nginx
server {
  listen 443 ssl;
  server_name example.com;
  client_max_body_size 6m;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
  }
}
```

로그인 쿠키는 `HttpOnly`, `SameSite=Strict`로 설정되어 있습니다. HTTPS로 서비스할 때는 `COOKIE_SECURE=1`을 설정하세요.

## 5. 배포 후 확인

1. `/api/site`가 JSON을 반환하는지 확인
2. `/admin`에서 기본 관리자로 로그인하고 비밀번호 변경
3. 백업 한 번 실행 후 다운로드 가능 여부 확인

## 6. 갱신 배포

1. 백업 메뉴에서 백업 생성
2. 새 파일 복사 (`data/` 폴더는 덮어쓰지 않기)
3. `npm install --omit=dev` 후 재시작

## 주의

- `data/`와 `public/uploads/`는 소스와 분리해서 보관하세요.
- 기본 비밀번호로 공개 운영하지 마세요.
