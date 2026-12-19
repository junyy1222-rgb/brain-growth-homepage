# 배포 방법

## 1. 서버 준비

- Node.js 22.5 이상 설치 (`node -v`로 확인)
- 프로젝트 파일을 서버에 복사한 뒤 `npm install --omit=dev` 실행

## 2. 환경변수

| 변수 | 기본값 | 설명 |
|---|---|---|
| `PORT` | 3000 | 서버 포트 |
| `DATA_DIR` | ./data | DB 저장 위치 |
| `DB_PATH` | DATA_DIR/site.db | DB 파일 경로 (별도 지정 시) |

예시 (Linux):

```bash
export PORT=3000
export DATA_DIR=/var/lib/injihun/data
npm start
```

Windows PowerShell 예시:

```powershell
$env:DATA_DIR = 'C:\injihun\data'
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
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
  }
}
```

## 5. 배포 후 확인

1. `/api/site`가 JSON을 반환하는지 확인
2. 훈련 한 세션을 실행해 기록이 저장되는지 확인

## 6. 갱신 배포

1. `data/` 폴더를 백업
2. 새 파일 복사 (`data/` 폴더는 덮어쓰지 않기)
3. `npm install --omit=dev` 후 재시작

## 주의

- `data/`는 소스와 분리해서 보관하세요.
- 서버리스 환경(Vercel 등)은 SQLite 파일이 유지되지 않아 적합하지 않습니다.
